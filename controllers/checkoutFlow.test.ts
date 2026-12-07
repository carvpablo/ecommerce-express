import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Estado em memória simulando o PostgreSQL para o fluxo completo
let dbProduct = {
  id: "prod-1",
  name: "Teclado Mecânico RGB",
  price: 29990,
  description: "Switches azuis",
  type: "PERIFÉRICO",
  stock: 5,
};

let dbCartItems: Array<{
  id: string;
  cartId: string;
  productId: string;
  quantity: number;
  product: typeof dbProduct;
}> = [];

let dbOrders: Array<{
  id: string;
  orderNumber: number;
  total: number;
  userId: string;
  createdAt: Date;
  items: Array<{
    id: string;
    productId: string;
    quantity: number;
    price: number;
    product: typeof dbProduct;
  }>;
  user: { name: string; email: string };
}> = [];

const mockStripeSessionsCreate = vi.fn();
const mockStripeParseEventNotification = vi.fn();
const mockStripeRefundsCreate = vi.fn();
const mockResendEmailsSend = vi.fn();

const mockTx = {
  cart: {
    findUnique: vi.fn(async ({ where }: any) => {
      if (where.userId !== "user-1") return null;
      return {
        id: "cart-1",
        userId: "user-1",
        products: dbCartItems.map((i) => ({ ...i, product: { ...dbProduct } })),
      };
    }),
  },
  product: {
    updateMany: vi.fn(async ({ where, data }: any) => {
      if (where.id === dbProduct.id && dbProduct.stock >= where.stock.gte) {
        dbProduct.stock -= data.stock.decrement;
        return { count: 1 };
      }
      return { count: 0 };
    }),
  },
  order: {
    create: vi.fn(async ({ data }: any) => {
      const created = {
        id: `order-${dbOrders.length + 1}`,
        orderNumber: dbOrders.length + 1,
        total: data.total,
        userId: data.userId,
        createdAt: new Date(),
        items: data.items.create.map((it: any, idx: number) => ({
          id: `oi-${idx + 1}`,
          ...it,
          product: { ...dbProduct },
        })),
        user: { name: "Pablo", email: "pablo@example.com" },
      };
      dbOrders.push(created);
      return created;
    }),
  },
  cartItem: {
    deleteMany: vi.fn(async ({ where }: any) => {
      const before = dbCartItems.length;
      dbCartItems = dbCartItems.filter((i) => i.cartId !== where.cartId);
      return { count: before - dbCartItems.length };
    }),
  },
};

const mockPrisma = {
  user: {
    create: vi.fn(async ({ data }: any) => ({
      id: "user-1",
      name: data.name,
      email: data.email,
      password: data.password,
      role: "USER",
      createdAt: new Date(),
      cart: { id: "cart-1", userId: "user-1" },
    })),
  },
  cart: {
    findUnique: mockTx.cart.findUnique,
  },
  cartItem: {
    upsert: vi.fn(async ({ create }: any) => {
      const item = {
        id: "ci-1",
        cartId: create.cartId,
        productId: create.productId,
        quantity: create.quantity,
        product: { ...dbProduct },
      };
      dbCartItems = [item];
      return item;
    }),
  },
  order: {
    findMany: vi.fn(async ({ where }: any) =>
      dbOrders.filter((o) => o.userId === where.userId),
    ),
  },
  $transaction: vi.fn(async (fn: any) => fn(mockTx)),
};

vi.mock("../db.js", () => ({
  prisma: mockPrisma,
}));

vi.mock("stripe", () => {
  return {
    default: class MockStripe {
      checkout = {
        sessions: {
          create: mockStripeSessionsCreate,
        },
      };
      refunds = {
        create: mockStripeRefundsCreate,
      };
      parseEventNotification = mockStripeParseEventNotification;
    },
  };
});

vi.mock("resend", () => {
  return {
    Resend: class MockResend {
      emails = {
        send: mockResendEmailsSend,
      };
    },
  };
});

const { default: app } = await import("../app.js");

describe("Fluxo completo de compra (Auth -> Carrinho -> Checkout -> Webhook -> Pedido)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbProduct = {
      id: "prod-1",
      name: "Teclado Mecânico RGB",
      price: 29990,
      description: "Switches azuis",
      type: "PERIFÉRICO",
      stock: 5,
    };
    dbCartItems = [];
    dbOrders = [];

    process.env.JWT_SECRET = "test-jwt-secret";
    process.env.STRIPE_SECRET_KEY = "sk_test_mock";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_mock";
    process.env.RESEND_API_KEY = "re_test_mock";
  });

  it("completa cadastro, adição ao carrinho, checkout Stripe, webhook, baixa de estoque, e-mail e consulta do pedido", async () => {
    // 1. Cadastro do usuário
    const signInRes = await request(app).post("/auth/signin").send({
      name: "Pablo",
      email: "pablo@example.com",
      password: "Password123!",
    });
    expect(signInRes.status).toBe(201);
    const cookie = signInRes.headers["set-cookie"];
    expect(cookie).toBeDefined();

    // 2. Adicionar 2 unidades do produto ao carrinho
    const cartRes = await request(app)
      .post("/cart")
      .set("Cookie", cookie)
      .send({
        cartId: "cart-1",
        productId: "prod-1",
        quantity: 2,
      });
    expect(cartRes.status).toBe(200);
    expect(dbCartItems).toHaveLength(1);

    // 3. Criar sessão do Stripe Checkout
    mockStripeSessionsCreate.mockResolvedValue({
      id: "cs_test_123",
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });

    const checkoutRes = await request(app)
      .post("/checkout")
      .set("Cookie", cookie)
      .send({});

    expect(checkoutRes.status).toBe(200);
    expect(checkoutRes.body.url).toBe(
      "https://checkout.stripe.com/c/pay/cs_test_123",
    );
    expect(mockStripeSessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "payment",
        metadata: { userId: "user-1" },
      }),
    );

    // 4. Webhook da Stripe confirmando o pagamento
    mockStripeParseEventNotification.mockReturnValue({
      type: "v1.checkout.session.completed",
      fetchRelatedObject: vi.fn().mockResolvedValue({
        id: "cs_test_123",
        payment_intent: "pi_test_123",
        metadata: { userId: "user-1" },
      }),
    });
    mockResendEmailsSend.mockResolvedValue({
      data: { id: "email-123" },
      error: null,
    });

    const webhookRes = await request(app)
      .post("/webhook")
      .set("stripe-signature", "t=123,v1=fake_sig")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ id: "evt_123" }));

    expect(webhookRes.status).toBe(200);
    // Estoque caiu de 5 para 3
    expect(dbProduct.stock).toBe(3);
    // Carrinho foi esvaziado
    expect(dbCartItems).toHaveLength(0);
    // E-mail de confirmação enviado com nome do produto
    expect(mockResendEmailsSend).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Pedido #1 confirmado - E-Shop",
        html: expect.stringContaining("Teclado Mecânico RGB"),
      }),
    );

    // 5. Consultar pedidos do usuário e confirmar que o pedido foi gerado
    const ordersRes = await request(app).get("/orders").set("Cookie", cookie);

    expect(ordersRes.status).toBe(200);
    expect(ordersRes.body.orders).toHaveLength(1);
    expect(ordersRes.body.orders[0]).toMatchObject({
      orderNumber: 1,
      total: 59980,
      userId: "user-1",
    });
  });

  it("emite estorno automático na Stripe se o produto ficar sem estoque antes do webhook", async () => {
    // Simula carrinho com 2 unidades, mas estoque restante = 1 (outro comprador levou antes)
    dbProduct.stock = 1;
    dbCartItems = [
      {
        id: "ci-1",
        cartId: "cart-1",
        productId: "prod-1",
        quantity: 2,
        product: { ...dbProduct },
      },
    ];

    mockStripeParseEventNotification.mockReturnValue({
      type: "v1.checkout.session.completed",
      fetchRelatedObject: vi.fn().mockResolvedValue({
        id: "cs_test_oos",
        payment_intent: "pi_test_refund_999",
        metadata: { userId: "user-1" },
      }),
    });
    mockStripeRefundsCreate.mockResolvedValue({ id: "re_refund_1" });

    const webhookRes = await request(app)
      .post("/webhook")
      .set("stripe-signature", "t=123,v1=fake_sig")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ id: "evt_oos" }));

    expect(webhookRes.status).toBe(200);
    expect(webhookRes.body.refunded).toBe(true);
    expect(mockStripeRefundsCreate).toHaveBeenCalledWith({
      payment_intent: "pi_test_refund_999",
    });
    expect(dbOrders).toHaveLength(0);
    expect(dbProduct.stock).toBe(1);
  });
});
