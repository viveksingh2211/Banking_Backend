# Banking API — Node.js + Express + Supabase (Postgres)

REST backend for the Vault banking web app. JWT auth, role-based access
(CUSTOMER / ADMIN), and ACID-safe fund transfers with `SELECT … FOR UPDATE`
row locking — implemented as a Postgres function and called from Node.

Data layer: the server connects **directly to Supabase Postgres** with the
`pg` driver (via `DATABASE_URL`), authenticating as the `postgres` role — which
is not subject to RLS. Auth is our own (bcrypt + JWT), not Supabase Auth.

> Why a direct connection (not the supabase-js client)? The service uses the DB
> password rather than the service-role API key. RLS is enabled on every table
> so the public anon/publishable key can't read or write anything; only the
> server (as `postgres`) has access. To switch to the supabase-js client
> instead, add the `service_role` secret key and swap the data layer back.

## Prerequisites

- Node.js 18+
- A Supabase project (https://supabase.com)

## Setup

```bash
cd banking-backend
npm install
copy .env.example .env        # then fill in DATABASE_URL + JWT_SECRET (see below)

npm run db:push               # applies schema.sql (tables + transfer_funds())
npm run db:check              # verifies the schema is present
npm run seed                  # 1 admin + 2 customers
npm run dev                   # API on http://localhost:5000
```

### `.env`

- `DATABASE_URL` — Supabase → **Project Settings → Database → Connection string
  → URI**. URL-encode special characters in the password (`#` → `%23`,
  `@` → `%40`).
- `JWT_SECRET` — any long random string.

`npm run db:push` applies `schema.sql` over that connection, so you don't need
to open the SQL Editor (though you can paste `schema.sql` there instead).

## Seeded logins (password for all: `Passw0rd123`)

| Role | Email | Account | Balance |
|---|---|---|---|
| ADMIN | admin@vault.local | — | — |
| CUSTOMER | alice@vault.local | 400000000001 | 48,500.00 |
| CUSTOMER | bob@vault.local | 400000000002 | 26,500.00 |

## Endpoints

All responses use `{ success, message, data }`. Every route except
register/login requires `Authorization: Bearer <JWT>`.

| Method | Route | Access |
|---|---|---|
| POST | `/api/auth/register` | public |
| POST | `/api/auth/login` | public |
| GET | `/api/auth/me` | customer/admin |
| GET/PUT | `/api/users/profile` | owner |
| PUT | `/api/users/change-password` | owner |
| GET | `/api/accounts` | owner |
| GET | `/api/accounts/:id/balance` | owner |
| GET/POST | `/api/beneficiaries` | owner |
| PUT/DELETE | `/api/beneficiaries/:id` | owner |
| POST | `/api/transactions/transfer` | owner |
| GET | `/api/transactions` (page, limit, type, status, from, to) | owner |
| GET | `/api/admin/customers` | ADMIN |
| GET | `/api/admin/customers/:id` | ADMIN |
| GET | `/api/admin/transactions` | ADMIN |
| PATCH | `/api/admin/customers/:id/status` | ADMIN |

Try every endpoint from `requests.http` (VS Code REST Client) or import it
into Postman.

## How the ACID transfer works

The critical logic lives in the Postgres function `transfer_funds()`
(defined in `schema.sql`), invoked from
`src/controllers/transactionController.js` via
`select * from transfer_funds(...)`. A Postgres function body runs in a single
implicit transaction:

1. Node pre-checks ownership (beneficiary + sender belong to the caller) — this
   also gives it the ids needed to write a FAILED audit row if things go wrong.
2. Inside the function: both account rows are locked with `SELECT … FOR UPDATE`,
   **in ascending id order** so two crossing transfers (A→B while B→A) can't
   deadlock.
3. Business rules are checked against the *locked* balances: valid amount,
   active accounts, not self, sufficient funds. Any violation `RAISE`s and the
   whole function rolls back — nothing is written.
4. Debit sender → credit receiver (if internal) → insert the SUCCESS ledger row
   with `balance_after`, then the function commits.
5. If the call errors, Node maps the Postgres exception to a friendly HTTP error
   and records a `FAILED` ledger row for audit.

Transfers to beneficiaries whose account number isn't on the platform are
treated as external: the sender is debited and `to_account_id` stays NULL.

**Verified:** firing two simultaneous 30,000 transfers against a 48,500 balance,
the row lock serialises them — exactly one succeeds, the other fails with
"Insufficient funds", and the final balance is 18,500.

## Security rules enforced

- Ownership scoping on every query (`where user_id = $1`) — ids from the client
  are never trusted.
- `password_hash` is only read in `login` / `change-password` and never passes
  through a serializer, so it cannot appear in any response.
- Admin routes: JWT + `role === 'ADMIN'` guard.
- Deactivated users are cut off on their next request (auth middleware
  re-fetches the user), and deactivation freezes their account.
- All money columns are `numeric(15,2)` — never float.
- **RLS is enabled on every table with no policies**; the server connects as
  `postgres` (full access), but the public anon/publishable key gets nothing.
- CORS locked to `http://localhost:5173` (the Vite frontend).

## Connecting the frontend

In the React app: `VITE_API_URL=http://localhost:5000/api` (see
`../.env.example`). The frontend's axios instance already attaches the JWT and
handles 401s. Response bodies are camelCase (mapped from Postgres snake_case by
`src/utils/serializers.js`).

## Structure

```
banking-backend/
  schema.sql            Postgres DDL + transfer_funds() (applied by db:push)
  requests.http         every endpoint, ready to fire
  scripts/
    applySchema.js      db:push — applies schema.sql via a direct pg connection
    initDb.js           db:check — verifies schema + RPC are applied
    seed.js             admin + 2 customers + sample data
  src/
    config/             env.js (config + warnings), db.js (pg pool + helpers)
    controllers/        auth, user, account, beneficiary, transaction, admin
    routes/             one file per resource, express-validator chains inline
    middleware/         auth (JWT), role (admin guard), validate, errorHandler
    utils/              ApiResponse, serializers, generateAccountNumber, generateReferenceNo
    app.js              express wiring: cors → json → routes → 404 → errorHandler
    server.js           boot: check DB connection, then listen
```
