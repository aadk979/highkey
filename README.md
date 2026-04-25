# HighKey Backend

Production-grade Express.js backend for the HighKey e-commerce platform.

## Stack

- **Runtime**: Node.js + Express 5
- **ORM**: Prisma 7 + PostgreSQL
- **Payments**: Stripe SDK (Checkout Sessions, webhooks)
- **Auth**: JWT (access + refresh tokens) + bcrypt
- **Validation**: Zod
- **Logging**: Pino
- **Security**: Helmet, CORS, express-rate-limit

## Architecture

```
routes → controllers → services → models → Prisma
```

- **Controllers**: Parse HTTP input/output only
- **Services**: Business rules, Prisma transactions, audit logging
- **Models**: Prisma queries only — the sole layer allowed to talk to the DB

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your DATABASE_URL, Stripe keys, JWT secrets

# 3. Run Prisma migration
npx prisma migrate dev --name init

# 4. Generate Prisma client
npx prisma generate

# 5. Seed the super admin
npm run db:seed

# 6. Start dev server
npm run dev
```

## API Endpoints

### Public
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v1/products` | List active products |
| GET | `/api/v1/products/:slug` | Product detail |
| GET | `/api/v1/collection-locations` | List active collection locations |
| POST | `/api/v1/checkout/quote` | Compute cart totals + promo |
| POST | `/api/v1/checkout/session` | Create order + Stripe Checkout |
| GET | `/api/v1/orders/:publicToken` | Public order lookup |

### Admin Auth
| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/v1/admin/auth/login` | Login |
| POST | `/api/v1/admin/auth/refresh` | Refresh token |
| POST | `/api/v1/admin/auth/logout` | Logout |
| GET | `/api/v1/admin/auth/me` | Current profile |

### Admin Resources
Products, Collection Locations, Promotions — full CRUD + activate/deactivate + image management.

### Admin Orders
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/v1/admin/orders` | List/filter orders |
| GET | `/api/v1/admin/orders/:id` | Order detail |
| PATCH | `/api/v1/admin/orders/:id/status` | Update status |
| POST | `/api/v1/admin/orders/:id/cancel` | Cancel order |
| POST | `/api/v1/admin/orders/:id/refunds` | Create refund |

### Webhook
| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/v1/webhooks/stripe` | Stripe webhook receiver |

### Health
| Method | Path | Purpose |
|--------|------|---------|
| GET | `/health` | Liveness check |
| GET | `/ready` | Readiness with DB check |

## Environment Variables

See `.env` for the full list of required environment variables.

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start with file watching |
| `npm start` | Production start |
| `npm run db:migrate` | Run Prisma migrations |
| `npm run db:seed` | Seed super admin |
| `npm run db:studio` | Prisma Studio GUI |
