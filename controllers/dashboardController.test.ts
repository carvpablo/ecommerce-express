import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const mockPrisma = {
  order: {
    findMany: vi.fn(),
  },
  product: {
    findMany: vi.fn(),
  },
};

vi.mock("../db.js", () => ({
  prisma: mockPrisma,
}));

const { default: app } = await import("../app.js");

function makeAuthCookie(payload: { id: string; role: "USER" | "ADMIN" }) {
  const token = jwt.sign(payload, "test-jwt-secret", { expiresIn: "1h" });
  return `jwtToken=${token}`;
}

describe("Dashboard Routes (/dashboard)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = "test-jwt-secret";
  });

  it("retorna 401 quando não há token", async () => {
    const res = await request(app).get("/dashboard");
    expect(res.status).toBe(401);
  });

  it("retorna 403 para usuário comum (role USER)", async () => {
    const cookie = makeAuthCookie({ id: "user-1", role: "USER" });
    const res = await request(app).get("/dashboard").set("Cookie", cookie);
    expect(res.status).toBe(403);
  });

  it("retorna 200 com KPIs e séries para ADMIN", async () => {
    const cookie = makeAuthCookie({ id: "admin-1", role: "ADMIN" });
    mockPrisma.order.findMany.mockResolvedValue([
      {
        orderNumber: 1,
        total: 29990,
        createdAt: new Date(),
        items: [
          {
            quantity: 1,
            price: 29990,
            product: { name: "Teclado", type: "PERIFÉRICO" },
          },
        ],
      },
    ]);
    mockPrisma.product.findMany.mockResolvedValue([
      { id: "p-1", stock: 10 },
      { id: "p-2", stock: 3 },
    ]);

    const res = await request(app).get("/dashboard").set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body.kpis).toMatchObject({
      totalRevenue: 29990,
      totalOrders: 1,
      averageOrderValue: 29990,
      totalProducts: 2,
      totalStockUnits: 13,
      lowStockCount: 1,
    });
    expect(res.body.dailyRevenue).toHaveLength(90);
    expect(res.body.categoryMix).toEqual([
      { category: "Periféricos", revenue: 299.9, share: 100 },
    ]);
  });
});
