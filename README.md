# E-Shop — Back-end API (`ecommerce-express`)

API RESTful do e-commerce **E-Shop.**, desenvolvida em **Node.js**, **Express 5**, **TypeScript**, **Prisma ORM** (PostgreSQL), **Stripe Checkout + Webhooks**, **Resend** e testes automatizados com **Vitest + Supertest**.

---

## Tecnologias Principais

- **Runtime & Framework:** Node.js + Express 5 (ES Modules)
- **Linguagem:** TypeScript
- **Banco de Dados & ORM:** PostgreSQL + Prisma ORM (`@prisma/client`)
- **Autenticação & Controle de Acesso (RBAC):** JWT (`jsonwebtoken`) em Cookie `HttpOnly` (`jwtToken`), `bcryptjs`, `role` (`USER` | `ADMIN`) e middleware `requireAdmin`
- **Pagamentos & Concorrência:** Stripe SDK (`stripe.checkout.sessions`, verificação de webhook via `express.raw` + `stripe.parseEventNotification` e estorno automático via `stripe.refunds`)
- **E-mails Transacionais:** Resend (`resend`) com template HTML de confirmação de pedido
- **Testes:** Vitest + Supertest

---

## Arquitetura e Principais Fluxos

1. **Autenticação & RBAC (`/auth`):**
   - `POST /auth/signin` cria o usuário (`role: USER` por padrão) junto com um `Cart` exclusivo e define o cookie `jwtToken` (`HttpOnly`, `sameSite: "none"` e `secure: true` em produção; `sameSite: "lax"` em desenvolvimento).
   - `POST /auth/login` e `POST /auth/signin` incluem `role` no JWT e retornam `{ name, role }` para o front-end.
   - O middleware `requireAdmin` protege rotas administrativas retornando `403 Forbidden` para usuários comuns.

2. **Catálogo & Avaliações (`/products`):**
   - Listagem e detalhes de produtos com estoque real, categoria (`ProductType`: `PERIFÉRICO`, `MONITOR`, `MOUSEPAD`, `CADEIRA`, `ACESSÓRIO`), média (`averageRating`) e total de avaliações (`ratingsCount`).
   - `POST /products/:id/rating` permite avaliar de **1 a 5 estrelas** (com `upsert` único por usuário e produto), **restrito a clientes que realmente compraram o produto** (`OrderItem`).

3. **Carrinho (`/cart`):**
   - Adição, atualização de quantidade e remoção de itens (`CartItem`) vinculados ao usuário autenticado.

4. **Checkout, Concorrência de Estoque, Webhook & E-mail (`/checkout` e `/webhook`):**
   - `POST /checkout` pré-valida o estoque antes de criar a sessão no **Stripe Checkout** e envia `metadata: { userId }`.
   - `POST /webhook` valida a assinatura `stripe-signature` no body bruto (`express.raw`) e, no evento `v1.checkout.session.completed`, executa `createOrderForUser(userId)` dentro de uma `prisma.$transaction`:
     - Ordena os itens por `productId` (evita *deadlocks*) e faz **decremento atômico condicional** (`updateMany` com `stock: { gte: item.quantity }`) para impedir *overselling* / estoque negativo;
     - Cria o registro em `Order` e `OrderItem` e limpa os itens do carrinho (`CartItem`);
     - Envia um e-mail HTML de confirmação via **Resend** com o número do pedido, itens, preços unitários, subtotais e total em `R$`;
     - Caso o item tenha esgotado por concorrência antes do webhook chegar (`409`), dispara **estorno automático** na Stripe via `stripe.refunds.create`.

5. **Dashboard Administrativo (`/dashboard`):**
   - Rota protegida por `validateToken` + `requireAdmin` que agrega KPIs reais (receita total, pedidos, ticket médio, estoque, variação dos últimos 30 dias), série diária dos últimos 90 dias, participação de receita por categoria e dados para exportação CSV.

---

## Estrutura de Pastas

```text
ecommerce-express/
├── controllers/          # Lógica das rotas + suítes de testes (*.test.ts)
│   ├── authController.ts / authController.test.ts
│   ├── cartController.ts
│   ├── checkoutController.ts / checkoutFlow.test.ts
│   ├── dashboardController.ts / dashboardController.test.ts
│   ├── orderController.ts
│   ├── productsController.ts / productsController.test.ts
│   └── userController.ts
├── middlewares/          # validateToken (JWT) e requireAdmin (RBAC)
├── prisma/
│   ├── migrations/       # Histórico de migrations SQL
│   ├── schema.prisma     # User (com Role), Product (com ProductType), Rating, Cart, Order
│   └── seed.js           # Seed idempotente com 17 produtos nas 5 categorias
├── routes/               # Definição das rotas Express
├── types/                # Extensões de tipos do Express (req.user com role)
├── util/                 # createOrderForUser (atômico), generateToken, orderEmailTemplate
├── API_DOCUMENTATION.md  # Documentação detalhada de endpoints e payloads
├── app.ts                # Configuração de middlewares/rotas (exporta app para testes)
└── db.ts                 # Instância compartilhada do PrismaClient
```

---

## Variáveis de Ambiente (`.env`)

Crie um arquivo `.env` na raiz de `ecommerce-express`:

```env
DATABASE_URL="postgresql://usuario:senha@localhost:5432/ecommerce?schema=public"
JWT_SECRET="sua_chave_secreta_jwt"
PORT=3000
NODE_ENV="development"
FRONTEND_URL="http://localhost:5173"

# Stripe (modo teste / sandbox)
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."

# Resend (e-mails de confirmação de pedido)
RESEND_API_KEY="re_..."
```

---

## Como Rodar Localmente

1. **Instale as dependências:**
   ```bash
   npm install
   ```

2. **Gere o Prisma Client e aplique as migrations:**
   ```bash
   npx prisma generate
   npx prisma migrate dev
   ```

3. **(Opcional) Popule o banco com os 17 produtos iniciais:**
   ```bash
   node prisma/seed.js
   ```

4. **Inicie o servidor em modo de desenvolvimento:**
   ```bash
   npm run dev
   ```
   O servidor ficará disponível em `http://localhost:3000`.

5. **Rode a suíte de testes automatizados (Vitest + Supertest):**
   ```bash
   npm test
   # ou em modo watch:
   npm run test:watch
   ```

6. **Para testar o webhook da Stripe localmente:**
   ```bash
   stripe login
   stripe listen --all-thin --forward-to localhost:3000/webhook
   ```
   *(No Windows com Smart App Control, também é possível rodar via Docker: `docker run --rm -it -e STRIPE_API_KEY="sk_test_..." stripe/stripe-cli listen --all-thin --forward-to host.docker.internal:3000/webhook`.)*

---

## Principais Endpoints

| Método | Rota | Acesso | Descrição |
| :--- | :--- | :---: | :--- |
| `POST` | `/auth/signin` | Público | Cadastra usuário (`USER`), cria carrinho e define cookie `jwtToken` |
| `POST` | `/auth/login` | Público | Autentica usuário, retorna `name`/`role` e define cookie `jwtToken` |
| `POST` | `/auth/logout` | Público | Remove o cookie `jwtToken` |
| `GET` | `/products` | Público | Lista todos os produtos com `averageRating` e `ratingsCount` |
| `GET` | `/products/:id` | Público | Detalhes do produto + `averageRating`, `ratingsCount`, `userRating` e `canRate` |
| `POST` | `/products/:id/rating` | Autenticado (comprador) | Cria/atualiza avaliação de 1 a 5 estrelas (apenas para quem comprou) |
| `GET` | `/cart` | Autenticado | Retorna o carrinho do usuário |
| `POST` | `/cart` | Autenticado | Adiciona item ao carrinho |
| `PATCH` | `/cart/:id` | Autenticado | Atualiza a quantidade de um item no carrinho |
| `DELETE` | `/cart/:id` | Autenticado | Remove um item do carrinho |
| `POST` | `/checkout` | Autenticado | Valida estoque, cria sessão no Stripe Checkout e retorna a URL |
| `POST` | `/webhook` | Assinatura Stripe | Processa `v1.checkout.session.completed`, cria pedido, envia e-mail ou estorna |
| `GET` | `/orders` | Autenticado | Lista os pedidos do usuário autenticado |
| `GET` | `/orders/:id` | Autenticado | Retorna os detalhes de um pedido específico |
| `GET` | `/dashboard` | **ADMIN** | Métricas de receita, pedidos, categorias, estoque e exportação CSV |

Para exemplos completos de requisição e resposta, consulte [API_DOCUMENTATION.md](./API_DOCUMENTATION.md).

---

## Deploy (Render)

- **Build Command:**
  ```bash
  npm install --include=dev && npx prisma generate && npm run build
  ```
- **Start Command:**
  ```bash
  npm run start
  ```
- Configure `NODE_ENV=production`, `FRONTEND_URL` (domínio da Vercel sem `/` no final), `RESEND_API_KEY` e `STRIPE_WEBHOOK_SECRET` (segredo do endpoint `https://seu-servico.onrender.com/webhook` no Dashboard da Stripe).
