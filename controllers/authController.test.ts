import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import bcrypt from "bcryptjs";

const mockPrisma = {
  user: {
    create: vi.fn(),
    findUnique: vi.fn(),
  },
};

vi.mock("../db.js", () => ({
  prisma: mockPrisma,
}));

// Importa app após registrar o mock do prisma
const { default: app } = await import("../app.js");

describe("Auth Routes (/auth)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = "test-jwt-secret";
  });

  describe("POST /auth/signin", () => {
    it("cria um novo usuário, define o cookie jwtToken e retorna 201", async () => {
      mockPrisma.user.create.mockResolvedValue({
        id: "user-1",
        name: "Pablo",
        email: "pablo@example.com",
        password: "hashed-password",
        role: "USER",
        createdAt: new Date(),
      });

      const res = await request(app).post("/auth/signin").send({
        name: "Pablo",
        email: "pablo@example.com",
        password: "Password123!",
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        message: "User created successfully",
        name: "Pablo",
        role: "USER",
      });

      const setCookie = res.headers["set-cookie"];
      expect(setCookie).toBeDefined();
      expect(Array.isArray(setCookie) ? setCookie.join(";") : setCookie).toContain(
        "jwtToken=",
      );
    });

    it("retorna 400 quando o e-mail já está cadastrado", async () => {
      mockPrisma.user.create.mockRejectedValue({ code: "P2002" });

      const res = await request(app).post("/auth/signin").send({
        name: "Pablo",
        email: "duplicado@example.com",
        password: "Password123!",
      });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Email already registered");
    });
  });

  describe("POST /auth/login", () => {
    it("autentica usuário válido, define cookie jwtToken e retorna name e role", async () => {
      const hashedPassword = await bcrypt.hash("SenhaCorreta123", 4);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: "admin-1",
        name: "Admin",
        email: "admin@example.com",
        password: hashedPassword,
        role: "ADMIN",
        createdAt: new Date(),
      });

      const res = await request(app).post("/auth/login").send({
        email: "admin@example.com",
        password: "SenhaCorreta123",
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        message: "User logged successfully",
        name: "Admin",
        role: "ADMIN",
      });
      const setCookie = res.headers["set-cookie"];
      expect(setCookie).toBeDefined();
      expect(Array.isArray(setCookie) ? setCookie.join(";") : setCookie).toContain(
        "jwtToken=",
      );
    });

    it("retorna 401 quando a senha está incorreta", async () => {
      const hashedPassword = await bcrypt.hash("SenhaCorreta123", 4);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: "user-1",
        name: "Pablo",
        email: "pablo@example.com",
        password: hashedPassword,
        role: "USER",
        createdAt: new Date(),
      });

      const res = await request(app).post("/auth/login").send({
        email: "pablo@example.com",
        password: "SenhaErrada",
      });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe("Invalid email or password");
    });

    it("retorna 401 quando o usuário não existe", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      const res = await request(app).post("/auth/login").send({
        email: "inexistente@example.com",
        password: "123",
      });

      expect(res.status).toBe(401);
      expect(res.body.error).toBe("Invalid email or password");
    });
  });

  describe("POST /auth/logout", () => {
    it("retorna 200 e limpa o cookie jwtToken", async () => {
      const res = await request(app).post("/auth/logout");

      expect(res.status).toBe(200);
      expect(res.body.message).toBe("Logout successful");
      const setCookie = res.headers["set-cookie"];
      expect(setCookie).toBeDefined();
      expect(Array.isArray(setCookie) ? setCookie.join(";") : setCookie).toContain(
        "jwtToken=;",
      );
    });
  });
});
