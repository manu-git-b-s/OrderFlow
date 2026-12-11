# Architecture

```mermaid
flowchart LR
    Customer[Customer web] --> Gateway
    Admin[Admin web] --> Gateway
    Gateway --> Auth
    Gateway --> Product
    Gateway --> Cart
    Gateway --> Inventory
    Gateway --> Order
    Gateway --> Payment
    Gateway --> Notification
    Order -->|Cart snapshot| Cart
    Order -->|Live price quote| Product
    Cart --> Redis
    Product --> Redis
    Auth --> AuthDB[(auth_db)]
    Product --> ProductDB[(product_db)]
    Inventory --> InventoryDB[(inventory_db)]
    Order --> OrderDB[(order_db)]
    Payment --> PaymentDB[(payment_db)]
    Notification --> NotificationDB[(notification_db)]
    Order <--> Kafka
    Inventory <--> Kafka
    Payment <--> Kafka
    Kafka --> Notification
```

```mermaid
sequenceDiagram
    participant Customer
    participant Order
    participant Inventory
    participant Payment
    participant Notifications
    Customer->>Order: Checkout with idempotency key
    Order-->>Customer: 202 with order ID
    Order->>Inventory: order.created
    alt Stock available
        Inventory->>Payment: inventory.reserved
        alt Payment approved
            Payment->>Order: payment.completed
            Order->>Inventory: order.confirmed
        else Payment declined
            Payment->>Inventory: payment.failed
            Inventory->>Order: inventory.released
        end
    else Insufficient stock
        Inventory->>Order: inventory.failed
    end
    Order->>Notifications: notification.requested
    Order-->>Customer: Updated order status
```

### Data ownership and checkout

Each service owns its schema and accesses its own database. Auth keeps the existing Prisma schema and client. The commerce repositories use PostgreSQL SQL migrations and parameterized queries so stock locks, conditional transitions, and outbox writes are explicit. The local instance shares a PostgreSQL server across the databases to reduce memory use. Cart uses a Redis hash with a seven-day write-refreshed TTL. Checkout snapshots the cart and server-quoted prices without consuming the cart, so a cancelled order can be retried. The maximum order total fits an integer column and JavaScript's exact integer range.

### Transaction boundaries and concurrency

Each Saga handler inserts the event ID into its inbox, applies its business operations, and enqueues outgoing messages in one transaction. The outbox relay relays committed rows and marks them published after Kafka acknowledges them. A crash between those steps can deliver the same event again. Event IDs, unique order/payment/reservation keys, and conditional state transitions prevent double application. Related messages use order IDs as Kafka keys. The state machine handles cross-topic ordering, where a payment event may reach Order before its copy of `inventory.reserved`.

Inventory locks stock rows in product-ID order and checks every line before it decrements units. A unique reservation row protects the same order across delivery retries. Release claims that row by status in the same transaction as the stock increments. Refunds use that path and can release inventory that was already committed.

### Transport, visibility and tradeoffs

The gateway forwards request IDs. Saga events persist the checkout or refund request ID for log correlation. Invalid Kafka envelopes send metadata to a dead-letter topic. Outbox publication retries with a delay. Kafka uses a single local broker. There is no deployment configuration for authenticated Kafka or managed infrastructure.

The order event stream authenticates before reading the order and checks ownership on lookups. Its bounded stream polls the service's authoritative state and emits only changes. This keeps reconnections simple and avoids a Kafka consumer per browser tab. A customer notification is an in-app record. No external email or payment provider is needed.
