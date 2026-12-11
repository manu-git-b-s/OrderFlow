# Implementation plan

1. Audit workspaces and verify registration, login, refresh rotation and logout through the gateway.
2. Implement the product catalog, atomic inventory, and Redis cart behind the existing gateway routes.
3. Implement typed Kafka messages, durable outboxes, and the order, payment, and notification services. Verify successful checkout, compensation, duplicate delivery, and contention.
4. Build customer and admin applications with live order tracking.
5. Add CI, API and architecture documentation, and verify the full local journey.

Use ports 4000–4007 for the gateway and services, and 5173–5174 for the browser applications. Each persistent service owns its database. Cart state lives in Redis.
