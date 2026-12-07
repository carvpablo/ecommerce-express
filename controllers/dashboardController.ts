import { Request, Response } from "express";
import { prisma } from "../db.js";

const CATEGORY_LABELS: Record<string, string> = {
  "PERIFÉRICO": "Periféricos",
  MONITOR: "Monitores",
  MOUSEPAD: "Mousepads",
  CADEIRA: "Cadeiras",
  "ACESSÓRIO": "Acessórios",
};

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function percentDelta(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export const getDashboardStats = async (_req: Request, res: Response) => {
  try {
    const [orders, products] = await Promise.all([
      prisma.order.findMany({
        include: {
          items: {
            include: {
              product: {
                select: {
                  name: true,
                  type: true,
                },
              },
            },
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      }),
      prisma.product.findMany({
        select: {
          id: true,
          stock: true,
        },
      }),
    ]);

    const now = new Date();
    const msPerDay = 24 * 60 * 60 * 1000;
    const thirtyDaysAgo = new Date(now.getTime() - 30 * msPerDay);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * msPerDay);

    const totalRevenue = orders.reduce((sum, o) => sum + o.total, 0);
    const totalOrders = orders.length;
    const averageOrderValue =
      totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;
    const totalStockUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const lowStockCount = products.filter((p) => p.stock <= 5).length;

    // Comparação dos últimos 30 dias vs 30 dias anteriores
    const current30 = orders.filter((o) => o.createdAt >= thirtyDaysAgo);
    const previous30 = orders.filter(
      (o) => o.createdAt >= sixtyDaysAgo && o.createdAt < thirtyDaysAgo,
    );

    const current30Revenue = current30.reduce((sum, o) => sum + o.total, 0);
    const previous30Revenue = previous30.reduce((sum, o) => sum + o.total, 0);

    const current30Aov =
      current30.length > 0 ? current30Revenue / current30.length : 0;
    const previous30Aov =
      previous30.length > 0 ? previous30Revenue / previous30.length : 0;

    // Série diária dos últimos 90 dias (receita em reais e número de pedidos)
    const dailyMap = new Map<
      string,
      { revenueCents: number; ordersCount: number; itemsCount: number }
    >();

    for (let i = 89; i >= 0; i--) {
      const d = new Date(now.getTime() - i * msPerDay);
      dailyMap.set(toDateKey(d), {
        revenueCents: 0,
        ordersCount: 0,
        itemsCount: 0,
      });
    }

    for (const order of orders) {
      const key = toDateKey(order.createdAt);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.revenueCents += order.total;
        bucket.ordersCount += 1;
        bucket.itemsCount += order.items.reduce(
          (sum, item) => sum + item.quantity,
          0,
        );
      }
    }

    const dailyRevenue = Array.from(dailyMap.entries()).map(([date, val]) => ({
      date,
      revenue: Number((val.revenueCents / 100).toFixed(2)),
      orders: val.ordersCount,
      items: val.itemsCount,
    }));

    // Participação na receita por categoria
    const categoryTotals = new Map<string, number>();
    let itemsRevenueTotal = 0;

    for (const order of orders) {
      for (const item of order.items) {
        const lineTotal = item.price * item.quantity;
        const rawType = item.product?.type ?? "OUTROS";
        const label = CATEGORY_LABELS[rawType] ?? "Outros";
        categoryTotals.set(label, (categoryTotals.get(label) ?? 0) + lineTotal);
        itemsRevenueTotal += lineTotal;
      }
    }

    const categoryMix = Array.from(categoryTotals.entries())
      .map(([category, cents]) => ({
        category,
        revenue: Number((cents / 100).toFixed(2)),
        share:
          itemsRevenueTotal > 0
            ? Math.round((cents / itemsRevenueTotal) * 100)
            : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // Resumo enxuto de pedidos para exportação CSV no dashboard
    const ordersExport = orders.map((order) => ({
      orderNumber: order.orderNumber,
      createdAt: order.createdAt.toISOString(),
      total: Number((order.total / 100).toFixed(2)),
      itemsCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    }));

    return res.status(200).json({
      kpis: {
        totalRevenue,
        revenueDelta: percentDelta(current30Revenue, previous30Revenue),
        totalOrders,
        ordersDelta: percentDelta(current30.length, previous30.length),
        averageOrderValue,
        aovDelta: percentDelta(current30Aov, previous30Aov),
        totalProducts: products.length,
        totalStockUnits,
        lowStockCount,
      },
      dailyRevenue,
      categoryMix,
      ordersExport,
    });
  } catch (err) {
    console.error("Failed to fetch dashboard stats:", err);
    return res
      .status(500)
      .json({ error: "Failed to fetch dashboard statistics" });
  }
};
