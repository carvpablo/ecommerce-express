import bcrypt from "bcryptjs";
import { prisma } from "../db.js";
import { generateToken } from "../util/generateToken.js";
import { Request, Response } from "express";

export const signIn = async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;

    const hashPassword = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashPassword,
        cart: {
          create: {},
        },
      },
      include: {
        cart: true,
      },
    });

    generateToken(user, res);

    return res.status(201).json({
      message: "User created successfully",
      name: user.name,
      role: user.role,
    });
  } catch (err: any) {
    if (err.code === "P2002") {
      return res.status(400).json({ error: "Email already registered" });
    }
    return res.status(500).json({ error: "Error creating user" });
  }
};

export const logIn = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({
      where: {
        email,
      },
    });

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const compareHash = await bcrypt.compare(password, user.password);

    if (!compareHash) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    generateToken(user, res);

    return res.status(200).json({
      message: "User logged successfully",
      name: user.name,
      role: user.role,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Error logging in" });
  }
};

export const logOut = async (req: Request, res: Response) => {
  try {
    const isProduction = process.env.NODE_ENV === "production";

    res.clearCookie("jwtToken", {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? "none" : "lax",
    });

    return res.status(200).json({ message: "Logout successful" });
  } catch (err) {
    return res.status(500).json({ error: "Failed to log out" });
  }
};
