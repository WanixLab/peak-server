# Wanix Server Template

NestJS 11 backend template for the evaluation platform. 16 feature modules grouped
into 5 categories, JWT auth with Valkey-backed account lockout & idle timeout,
Prisma + PostgreSQL, Scalar API docs, and Docker Compose for **dev / prod / uat / test**.

## Stack

| Concern | Choice |
|---|---|
| Framework | NestJS 11 (Express) |
| Database | PostgreSQL + Prisma |
| Cache / session | Valkey (Redis protocol) via `ioredis` |
| Auth | `@nestjs/passport` + `passport-jwt` + `@nestjs/jwt` (JWT only — no Authentik) |
| Password | `bcrypt` |
| Validation | `class-validator` / `class-transformer` + global `ValidationPipe` |
| Config | `@nestjs/config` + `joi` schema validation |
| API docs | `@nestjs/swagger` (OpenAPI) rendered by **Scalar** at `/docs` |
| Security | `helmet`, `@nestjs/throttler` (global rate limit) |
| Logging | `nestjs-pino` |
| Unit / integration test | Jest + Supertest |
| E2E test | Playwright (`/e2e`) |
| Manual API test | Bruno collection (`/bruno`) |

## Folder structure

```
src/
├── config/                     # configuration() + joi validation schema
├── database/                   # PrismaModule / PrismaService (global)
├── redis/                      # RedisModule → ioredis client (global, Valkey)
├── app.module.ts               # wires config, logger, throttler + all 16 modules
├── main.ts                     # helmet, CORS, ValidationPipe, Swagger→Scalar
└── modules/
    ├── setup/                  # 1 auth  2 organization  3 subject  4 member  5 group-permission
    ├── dynamic-form-core/      # 6 form-builder  7 template-library  8 scoring-rubric
    ├── operation/              # 9 evaluator-assignment  10 evaluation  11 comment
    ├── output/                 # 12 dashboard  13 view-score  15 export-report
    └── support/                # 14 audit-log  16 notification
```

Each module follows the `nest g resource` layout (`*.module.ts`, `*.controller.ts`,
`*.service.ts`, `*.service.spec.ts`, `dto/`, `entities/`). `auth` additionally has
`strategies/` (JWT) and `guards/`. Every stub controller exposes `GET /api/<module>/health`.

## Getting started (local, without Docker)

```bash
npm install
cp .env.example .env        # then fill in DATABASE_URL, VALKEY_*, JWT secrets
npm run prisma:pull         # introspect the existing DB → typed Prisma client
npm run start:dev
```

- API base: `http://localhost:3000/api`
- API docs (Scalar): `http://localhost:3000/docs`

`.env` (gitignored) is read by `@nestjs/config` for local runs. It holds the real
connection secrets; `.env.development` / `.env.test` are committed with safe defaults
for the Docker stacks.

## Database workflow — Prisma introspection (DB managed externally via pgAdmin)

The schema is owned by the database (created/edited in pgAdmin or via SQL), not by
Prisma migrations. Prisma is used purely as a **type-safe query client**:

```bash
# 1. create / change tables in pgAdmin (or run SQL)
# 2. pull the live schema into prisma/schema.prisma and regenerate the client:
npm run prisma:pull
```

`prisma db pull` overwrites `prisma/schema.prisma` from the actual database, so the
generated client always matches the real tables. Do **not** run `prisma migrate` in
this mode (it would try to own the schema). The `prisma:migrate` / `prisma:push`
scripts remain available if you later want Prisma to manage DDL instead.

> The starter `User` model in `prisma/schema.prisma` and the seed are placeholders —
> they get replaced by whatever `db pull` finds. Adjust `AuthService` (`prisma.user`)
> to match your real table/column names after the first pull.

## Docker Compose — one file per environment

```bash
# Dev — hot reload, source mounted, ports exposed
docker compose -f docker-compose.dev.yml up --build

# Test — ephemeral (tmpfs) Postgres+Valkey, runs jest + e2e then exits
docker compose -f docker-compose.test.yml up --build --abort-on-container-exit

# UAT — production image, isolated data/env (app on :3100)
cp .env.uat.example .env.uat && docker compose -f docker-compose.uat.yml up --build -d

# Prod — production image, restart policies
cp .env.production.example .env.production && docker compose -f docker-compose.prod.yml up --build -d
```

`.env.development` and `.env.test` are committed (non-secret defaults).
`.env.production` and `.env.uat` are gitignored — copy them from the `.example` files
and set real secrets. The Dockerfile is multi-stage (`development` / `build` /
`production` targets).

## Testing

```bash
npm test            # unit (Jest) — mocked, no infra needed
npm run test:cov    # coverage
npm run test:e2e    # integration (Jest + Supertest) — needs Postgres + Valkey
npm run test:playwright   # E2E — needs a running stack (BASE_URL)
```

Bruno collection lives in `/bruno` (plain-text `.bru`, commit-friendly) — open it in
the Bruno desktop app and select the `local` environment.

## Auth: account lockout & idle timeout (FR #1)

Implemented **per-user in Valkey** (not `@nestjs/throttler`) so timing is configurable
per account:

- **Lockout** — `AuthService` counts failed logins under `auth:fail:<email>` over a
  sliding window (`AUTH_LOCKOUT_WINDOW_SEC`). After `AUTH_LOCKOUT_MAX_ATTEMPTS`, the
  account is locked (`auth:lock:<email>`) for `AUTH_LOCKOUT_DURATION_SEC` and returns
  `403` with the remaining seconds.
- **Idle timeout** — on login a session key `auth:session:<userId>` is set with TTL
  `AUTH_IDLE_TIMEOUT_SEC`; the `JwtStrategy` refreshes it on every authenticated
  request and rejects once it expires.

`@nestjs/throttler` is still enabled globally (`THROTTLE_*`) as a coarse request-rate
limit — the two are complementary. All values are in `.env` / `src/config/configuration.ts`.
