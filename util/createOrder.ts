import { prisma } from "../db.js";

export class OrderError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Cria um pedido a partir do carrinho do usuário, decrementa o estoque e limpa o carrinho.
 */
export async function createOrderForUser(userId: string) {
  return prisma.$transaction(async (tx) => {
    const cart = await tx.cart.findUnique({
      where: {
        userId,
      },
      include: {
        products: {
          include: { product: true },
        },
      },
    });

    if (!cart || cart.products.length === 0) {
      throw new OrderError("Your cart is empty", 400);
    }

    // Ordena por productId para evitar deadlocks em transações concorrentes
    const sortedItems = [...cart.products].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    // Decremento atômico condicional: o PostgreSQL trava cada linha durante o UPDATE
    // e garante que duas compras simultâneas nunca deixem o estoque negativo.
    for (const item of sortedItems) {
      const updated = await tx.product.updateMany({
        where: {
          id: item.productId,
          stock: {
            gte: item.quantity,
          },
        },
        data: {
          stock: {
            decrement: item.quantity,
          },
        },
      });

      if (updated.count === 0) {
        throw new OrderError(
          `Insufficient stock for product "${item.product.name}".`,
          409,
        );
      }
    }

    const total = sortedItems.reduce((acc, curr) => {
      return acc + curr.product.price * curr.quantity;
    }, 0);

    const order = await tx.order.create({
      data: {
        total,
        userId,
        items: {
          create: sortedItems.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            price: item.product.price,
          })),
        },
      },
      include: {
        items: {
          include: {
            product: true,
          },
        },
        user: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    });

    await tx.cartItem.deleteMany({
      where: {
        cartId: cart.id,
      },
    });

    return order;
  });
}
