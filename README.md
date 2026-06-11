# Cylinder Tracking System — Keystone.js 6 Backend

Production-ready backend: **Keystone.js 6 · PostgreSQL · Prisma · GraphQL · TypeScript**, with JWT auth, RBAC, audit logging, an append-only movement ledger, soft delete, file upload, and dashboard/report APIs.

---

## 1. Quick start

```bash
# 1. Install
npm install

# 2. Configure
cp .env.example .env          # then edit DATABASE_URL, secrets

# 3. Create the database (PostgreSQL must be running)
createdb cylinder_tracking    # or use any Postgres client

# 4. Generate Prisma client + types and run migrations
npm run dev                   # first run auto-creates the schema (dev)
#   …or explicitly:
#   npm run migrate:gen       # create & apply a migration

# 5. Seed demo data (admin, roles, masters, cylinders)
npm run seed

# 6. Open
#   GraphQL API + Playground →  http://localhost:3000/api/graphql
#   Admin UI                 →  http://localhost:3000
```

Default admin (from `.env`): `admin@cylinder.local` / `ChangeMe@12345`.

---

## 2. Architecture / folder structure

```
keystone-backend/
├── keystone.ts                 # Keystone config (db, server, session, storage)
├── schema.ts                   # re-exports lists + custom GraphQL
├── src/
│   ├── access/
│   │   ├── roles.ts            # roles + capability permission matrix
│   │   └── index.ts            # access-control helpers (operation/filter/field)
│   ├── auth/
│   │   └── session.ts          # JWT session strategy + sign/verify
│   ├── lists/                  # all Keystone lists (one file per module)
│   │   ├── User.ts  Brand.ts  PartnerAgency.ts  CylinderWeightConfig.ts
│   │   ├── Warehouse.ts  Outlet.ts  Cylinder.ts
│   │   ├── AgencyReceipt.ts  Distribution.ts  OutletTransfer.ts  Return.ts
│   │   ├── CylinderMovement.ts  Issue.ts  AuditLog.ts
│   │   └── index.ts            # aggregates lists
│   ├── hooks/
│   │   └── audit.ts            # withAudit() factory + logAudit()
│   ├── services/
│   │   ├── numbering.ts        # document number generator (AGR-/DST-/…)
│   │   └── movement.ts         # ledger writer + moveCylinder()
│   ├── graphql/
│   │   ├── auth.ts             # login/logout/changePassword/reset
│   │   ├── dashboard.ts        # dashboard aggregation queries
│   │   ├── reports.ts          # reports + PDF/Excel/CSV export
│   │   └── index.ts            # extendGraphqlSchema
│   ├── utils/
│   │   ├── commonFields.ts     # tracking fields (timestamps + soft delete)
│   │   ├── hooks.ts            # mergeHooks() composer
│   │   └── export.ts           # CSV / Excel / PDF builders
│   ├── seed/seed.ts            # idempotent seed
│   └── types/index.ts          # Session / Role types
└── prisma/schema.reference.prisma   # human reference (real one is auto-generated)
```

> **Prisma schema is auto-generated** by Keystone from the lists into
> `node_modules/.prisma/client` + a `schema.prisma`. You do not hand-edit it.
> A human-readable reference is in `prisma/schema.reference.prisma`.

---

## 3. Authentication (JWT)

Tokens are issued by a **custom `login` mutation** and verified on every request
by a stateless JWT session strategy (`Authorization: Bearer <token>`).

```graphql
mutation {
  login(email: "admin@cylinder.local", password: "ChangeMe@12345") {
    token  id  name  email  role
  }
}
```

Send the token on subsequent requests:
```
Authorization: Bearer <token>
```

Other auth mutations: `logout`, `changePassword(currentPassword, newPassword)`,
`requestPasswordReset(email)`, `resetPassword(token, newPassword)`.

---

## 4. Roles & permissions (RBAC)

| Role | Key capabilities |
|---|---|
| **Super Admin** | Everything |
| **Warehouse Manager** | Cylinders, agency receipt, distribution, returns, issues + resolve, reports |
| **Outlet Manager** | Distribution, outlet transfer, issues, reports |
| **Operator** | All operations (receipt/distribution/transfer/return), report issues |
| **Viewer** | Read-only: dashboards & reports |

Defined in `src/access/roles.ts` (capability matrix) and enforced by
`src/access/index.ts` helpers on every list's `access` + custom resolvers.

---

## 5. Business logic (hooks)

Every operation automatically updates cylinder state **and** writes an
append-only **Cylinder Movement Ledger** entry (`src/services/movement.ts`):

| Operation | Cylinder result | Movement type |
|---|---|---|
| Agency Receipt | → warehouse, status `ASSIGNED` | `AGENCY_RECEIPT` |
| Distribution | → outlet, status `AT_OUTLET` | `DISTRIBUTION` |
| Outlet Transfer | → destination outlet | `OUTLET_TRANSFER` |
| Return (accepted, gas=0) | status `AVAILABLE`, RFID released | `RETURN` |
| Return (rejected, gas>0) | stays `AT_OUTLET` | `RETURN` |
| Issue (damage/leakage) | — | `DAMAGE` |

Other hooks: **gas weight auto-calc** (`CylinderWeightConfig`), **weight history**
(supersede prior active config), **document numbering**, **audit logging** on all
CRUD, and **soft delete** via `deletedAt` + access filters.

---

## 6. Dashboard API

```graphql
query {
  dashboardStats {
    totalCylinders filledCylinders emptyCylinders
    warehouseStock outletStock inTransit
    damagedCylinders leakageCount lowWeightCount openIssues
  }
  brandWiseDistribution { brand count assigned atOutlet available }
  dailyMovementStats(days: 7) { date agencyReceipt distribution outletTransfer returned }
  stockAnalysis { location type stock }
}
```

---

## 7. Reports API (with export)

```graphql
query {
  generateReport(
    reportType: STOCK            # CYLINDER_MOVEMENT | STOCK | DAMAGE | COST_ANALYSIS
    format: EXCEL                # JSON | CSV | EXCEL | PDF
    filter: { brandId: "…", warehouseId: "…", dateFrom: "2026-06-01", status: "AT_OUTLET" }
  ) {
    rowCount
    rows                         # JSON rows for on-screen tables
    file { filename mimeType base64 }   # populated for CSV/EXCEL/PDF
  }
}
```
Decode `file.base64` on the client to download the file.

---

## 8. Production notes

- Set strong `SESSION_SECRET` and `JWT_SECRET` (32+ chars).
- Use `npm run migrate:deploy` (not `dev`) in production.
- Swap local file storage for S3 in `keystone.ts` → `storage`.
- Put the API behind HTTPS; restrict `server.cors.origin`.
- Audit log & movement ledger are append-only (no update/delete).
