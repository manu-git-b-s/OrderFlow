# Progress

## Completed

- Audited the existing workspace and preserved the staged and unstaged Auth implementation. Confirmed that the Auth manifest and lockfile include `cookie-parser`. Verified Auth through the gateway and reduced sensitive HTTP log fields.
- Added product and category endpoints, catalog pagination and filtering, Redis-backed caching, cache invalidation, and a Redis cart with atomic line updates.
- Added Inventory, Order, Payment, and Notification services. Checkout snapshots current prices in integer cents and uses a UUID idempotency key. Inventory uses transactions and ordered row locks. The Saga confirms approved payments, cancels insufficient-stock orders, and releases inventory after simulated declines and refunds.
- Added typed Kafka contracts, inbox deduplication, transactional outboxes, retry behavior, and a dead-letter topic for malformed envelopes.
- Built the customer and admin React apps. Customers can register, sign in, shop, check out, and track order status. Administrators can list and archive products, update stock, inspect orders and payments, and issue simulated refunds.
- Added demo seeding, account promotion, API and architecture documentation, and a GitHub Actions workflow.

## Local verification

| Command or check | Result |
| --- | --- |
| `npm run typecheck` | Passed across backend, frontend, and test code. |
| `npm run migrate` | Auth migration current. The five commerce schemas, refund migration, and Kafka topics were provisioned against the existing local containers. |
| `npm run seed:demo` | Passed. Three sample products are available with initial stock. |
| `npm test` | Two unit tests passed for event validation and catalog inputs. |
| `npm run test:integration` | Two integration tests passed. Covered Auth and concurrent token rotation, visibility and ownership, catalog cache invalidation, payment decline and stock restoration, last-unit contention, duplicate submission and delivery, notifications, SSE, and idempotent refund. |
| `npm run build` | Both frontend bundles built. Vite emitted third-party module directive warnings. |
| `npm run test:e2e` | One Chromium test passed. Covered admin inventory setup, storefront registration and cart, live order confirmation, admin order inspection, and customer-visible cancellation after refund. |
| `npm ci --dry-run --ignore-scripts --offline --no-audit --no-fund` | Passed lockfile validation. |
| GitHub Actions | Workflow added. A hosted runner has yet to execute it. |

## Known issues and next steps

- `npm audit` reported four high-severity entries in the Prisma 6.19.3 toolchain and its dependency chain. The suggested automatic update changes the Prisma major version. Preserve the requested version pending a deliberate upgrade.
- KafkaJS emitted a Node timer warning during local connections. Publishers, consumers, and checkout tests completed.
- The checkout cart is retained as a reusable selection. Notifications stay in the application. The initial local infrastructure uses one Kafka broker and one PostgreSQL server.
- Browser and integration tests create identifiable fixture records in the configured stores. Existing data and Docker volumes were preserved.
