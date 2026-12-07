import jwt from "jsonwebtoken";
import { prisma } from "../db.js";
import { Request, Response } from "express";

function summarizeRatings(ratings: { stars: number }[]) {
  const ratingsCount = ratings.length;
  if (ratingsCount === 0) {
    return { averageRating: 0, ratingsCount: 0 };
  }
  const sum = ratings.reduce((acc, r) => acc + r.stars, 0);
  return {
    averageRating: Number((sum / ratingsCount).toFixed(1)),
    ratingsCount,
  };
}

function getOptionalUserId(req: Request): string | null {
  try {
    const authHeader = req.headers.authorization;
    const token =
      req.cookies?.jwtToken ||
      (authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : null);
    const secret = process.env.JWT_SECRET;
    if (!token || !secret) return null;
    const decoded = jwt.verify(token, secret) as { id?: string };
    return decoded?.id ?? null;
  } catch {
    return null;
  }
}

export const getProducts = async (req: Request, res: Response) => {
  try {
    const rawProducts = await prisma.product.findMany({
      include: {
        ratings: {
          select: {
            stars: true,
          },
        },
      },
    });

    const products = rawProducts.map(({ ratings, ...product }) => ({
      ...product,
      ...summarizeRatings(ratings),
    }));

    return res.status(200).json({ products });
  } catch (err) {
    return res.status(500).json({ error: "Error fetching data" });
  }
};

async function hasPurchasedProduct(
  userId: string,
  productId: string,
): Promise<boolean> {
  const orderItem = await prisma.orderItem.findFirst({
    where: {
      productId,
      order: {
        userId,
      },
    },
    select: { id: true },
  });
  return Boolean(orderItem);
}

export const getProductsById = async (req: Request, res: Response) => {
  const id = req.params.id;

  if (typeof id !== "string") {
    return res.status(400).json({ error: "Invalid Id" });
  }

  try {
    const response = await prisma.product.findUnique({
      where: {
        id,
      },
      include: {
        ratings: {
          select: {
            stars: true,
            userId: true,
          },
        },
      },
    });

    if (!response) {
      return res.status(404).json({ error: "Product not found" });
    }

    const { ratings, ...product } = response;
    const userId = getOptionalUserId(req);
    const userRating = userId
      ? (ratings.find((r) => r.userId === userId)?.stars ?? null)
      : null;
    const canRate = userId ? await hasPurchasedProduct(userId, id) : false;

    return res.status(200).json({
      product: {
        ...product,
        ...summarizeRatings(ratings),
        userRating,
        canRate,
      },
    });
  } catch (err) {
    return res.status(404).json({ error: "Product not found" });
  }
};

export const rateProduct = async (req: Request, res: Response) => {
  const productId = req.params.id;
  const userId = req.user?.id;
  const stars = Number(req.body?.stars);

  if (typeof productId !== "string") {
    return res.status(400).json({ error: "Invalid product ID" });
  }

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
    return res
      .status(400)
      .json({ error: "A avaliação deve ser um número inteiro de 1 a 5." });
  }

  try {
    const productExists = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!productExists) {
      return res.status(404).json({ error: "Product not found" });
    }

    const purchased = await hasPurchasedProduct(userId, productId);
    if (!purchased) {
      return res.status(403).json({
        error: "Apenas clientes que compraram este produto podem avaliá-lo.",
      });
    }

    await prisma.rating.upsert({
      where: {
        userId_productId: {
          userId,
          productId,
        },
      },
      update: { stars },
      create: {
        userId,
        productId,
        stars,
      },
    });

    const stats = await prisma.rating.aggregate({
      where: { productId },
      _avg: { stars: true },
      _count: { stars: true },
    });

    return res.status(200).json({
      averageRating: Number((stats._avg.stars ?? 0).toFixed(1)),
      ratingsCount: stats._count.stars,
      userRating: stars,
    });
  } catch (err) {
    console.error("Error saving rating:", err);
    return res.status(500).json({ error: "Failed to save product rating" });
  }
};

export const addProduct = async (req: Request, res: Response) => {
  try {
    const { name, price, description, stock } = req.body;

    if (!name || !price || !description || !stock) {
      return res.status(400).json({ error: "Insert valid data" });
    }

    const addProduct = await prisma.product.create({
      data: {
        name,
        price,
        description,
        stock,
      },
    });
    return res
      .status(201)
      .json({ success: "Product created", data: addProduct });
  } catch (err) {
    return res.status(500).json({ error: "Error creating product" });
  }
};

interface updateBodyProduct {
  name: string;
  price: number;
  description: string;
  stock: number;
}

export const updateProduct = async (
  req: Request<{ id: string }, {}, updateBodyProduct>,
  res: Response,
) => {
  try {
    const { name, price, description, stock } = req.body;
    const id = req.params.id;

    const update = await prisma.product.update({
      where: {
        id,
      },
      data: {
        name,
        price,
        description,
        stock,
      },
    });
    return res.status(200).json({ success: "Product updated", data: update });
  } catch (err: any) {
    if (err.code === "P2025") {
      return res.status(404).json({ error: "Product not found" });
    }
    return res.status(500).json({ error: "Failed to update product" });
  }
};

export const deleteProduct = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    if (typeof id !== "string") {
      return res.status(400).json({ error: "Invalid Id" });
    }
    const deleteProduct = await prisma.product.delete({
      where: {
        id,
      },
    });
    return res.status(200).json({ success: "Product deleted successfully" });
  } catch (err: any) {
    if (err.code === "P2025") {
      return res.status(404).json({ error: "Product id not found" });
    }
    return res.status(500).json({ error: "Failed to delete product" });
  }
};
