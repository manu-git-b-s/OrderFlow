# OrderFlow

OrderFlow is a local e-commerce platform with a React storefront, an admin dashboard, and an event-driven checkout. A PostgreSQL-backed Saga reserves stock, runs a simulated payment, and confirms the order or releases its inventory. Customers track order status through the gateway.

## Run locally

Use Node.js 26, npm, and Docker Compose. The Compose file runs only infrastructure. The APIs and frontends run as host processes.

1. Run `npm ci`.
2. Create local configuration from [.env.example](.env.example) and [services/auth-service/.env.example](services/auth-service/.env.example). Use the same random `JWT_ACCESS_SECRET` in both files. Generate one with `openssl rand -hex 32`. Match both database URLs to the Compose credentials. Keep the Auth URL pointed at `auth_db`.
3. Run the following from the repository root.

   ```sh
   npm run prisma:generate
   docker compose up -d --wait
   npm run migrate
   npm run seed:demo
   npm run dev
   ```

4. Start the apps in separate terminals.

   ```sh
   npm run dev -w @orderflow/customer-web
   npm run dev -w @orderflow/admin-web
   ```

Open [the storefront](http://localhost:5173) and register a customer. To create an administrator, register a separate account through the storefront, run `npm run admin:promote -- you@example.com`, then sign in to [the admin dashboard](http://localhost:5174) again. Use separate browser profiles to keep both accounts signed in at once. Local cookies are shared across ports on the same hostname.

To demonstrate both Saga paths, place one order with **Approve payment** and one with **Decline payment**. Check the customer order history and compare available stock and payment records in the admin dashboard. A simulated payment can be refunded from the dashboard.

| Process | Port | Data store |
| --- | ---: | --- |
| Storefront | 5173 | API gateway |
| Admin dashboard | 5174 | API gateway |
| Gateway | 4000 | — |
| Auth | 4001 | `auth_db` |
| Product | 4002 | `product_db` and Redis cache |
| Cart | 4003 | Redis |
| Inventory | 4004 | `inventory_db` |
| Order | 4005 | `order_db` |
| Payment | 4006 | `payment_db` |
| Notification | 4007 | `notification_db` |

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run test:integration
npx playwright install chromium
npm run test:e2e
```

Keep the APIs running for integration and browser tests. Playwright starts the two Vite processes when needed. The suites create uniquely named records in the configured development databases. Use an isolated Compose project on a CI runner for disposable test data.

- [HTTP API](docs/api/README.md)
- [System architecture and design decisions](docs/architecture/README.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Verification and remaining work](docs/PROGRESS.md)
