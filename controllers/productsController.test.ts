import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";

const mockPrisma = {
  product: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  orderItem: {
    findFirst: vi.fn(),
  },
  rating: {
    upsert: vi.fn(),
    aggregate: vi.fn(),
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

describe("Products & Ratings Routes (/products)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = "test-jwt-secret";
  });

  describe("GET /products", () => {
    it("retorna produtos com média e contagem de avaliações", async () => {
      mockPrisma.product.findMany.mockResolvedValue([
        {
          id: "prod-1",
          name: "Teclado Mecânico RGB",
          price: 29990,
          description: "Switches azuis",
          type: "PERIFÉRICO",
          stock: 10,
          ratings: [{ stars: 5 }, { stars: 4 }],
        },
        {
          id: "prod-2",
          name: "Mousepad",
          price: 7990,
          description: "Extra grande",
          type: "MOUSEPAD",
          stock: 20,
          ratings: [],
        },
      ]);

      const res = await request(app).get("/products");

      expect(res.status).toBe(200);
      expect(res.body.products).toHaveLength(2);
      expect(res.body.products[0]).toMatchObject({
        id: "prod-1",
        averageRating: 4.5,
        ratingsCount: 2,
      });
      expect(res.body.products[1]).toMatchObject({
        id: "prod-2",
        averageRating: 0,
        ratingsCount: 0,
      });
    });
  });

  describe("POST /products/:id/rating", () => {
    it("retorna 401 se o usuário não estiver autenticado", async () => {
      const res = await request(app)
        .post("/products/prod-1/rating")
        .send({ stars: 5 });

      expect(res.status).toBe(401);
    });

    it("retorna 400 se a nota estiver fora do intervalo de 1 a 5", async () => {
      const cookie = makeAuthCookie({ id: "user-1", role: "USER" });

      const res = await request(app)
        .post("/products/prod-1/rating")
        .set("Cookie", cookie)
        .send({ stars: 6 });

      expect(res.status).toBe(400);
    });

    it("retorna 403 se o usuário nunca comprou o produto", async () => {
      const cookie = makeAuthCookie({ id: "user-1", role: "USER" });
      mockPrisma.product.findUnique.mockResolvedValue({ id: "prod-1" });
      mockPrisma.orderItem.findFirst.mockResolvedValue(null);

      const res = await request(app)
        .post("/products/prod-1/rating")
        .set("Cookie", cookie)
        .send({ stars: 5 });

      expect(res.status).toBe(403);
      expect(mockPrisma.rating.upsert).not.toHaveBeenCalled();
    });

    it("salva a avaliação e retorna a nova média quando o usuário comprou o produto", async () => {
      const cookie = makeAuthCookie({ id: "user-1", role: "USER" });
      mockPrisma.product.findUnique.mockResolvedValue({ id: "prod-1" });
      mockPrisma.orderItem.findFirst.mockResolvedValue({ id: "order-item-1" });
      mockPrisma.rating.upsert.mockResolvedValue({ id: "r-1", stars: 5 });
      mockPrisma.rating.aggregate.mockResolvedValue({
        _avg: { stars: 4.67 },
        _count: { stars: 3 },
      });

      const res = await request(app)
        .post("/products/prod-1/rating")
        .set("Cookie", cookie)
        .send({ stars: 5 });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        averageRating: 4.7,
        ratingsCount: 3,
        userRating: 5,
      });
    });
  });
});
