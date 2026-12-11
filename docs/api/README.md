# HTTP API

Send requests to `http://localhost:4000/api`. Most successful endpoints return `{ "success": true, "data": ... }`. Errors return `success: false` and a message. The gateway returns an `x-request-id` header and forwards the ID to the service.

Use `Authorization: Bearer <access token>` on authenticated routes. Browser refresh and logout use the `HttpOnly` cookie issued by Auth. Successful checkout returns HTTP 202 while the Saga processes the order. Monetary fields are integer USD cents.

| Method and path | Access | Input and response |
| --- | --- | --- |
| `POST /auth/register` | Public | `name`, `email`, `password`. Creates a customer. |
| `POST /auth/login` | Public | `email`, `password`. Returns user and access token and sets refresh cookie. |
| `POST /auth/refresh` | Refresh cookie | Rotates the refresh cookie and returns an access token. |
| `POST /auth/logout` | Refresh cookie | Revokes refresh token and clears cookie. |
| `GET /auth/me` | Authenticated | Current user profile. |
| `GET /products` | Public | Optional `categoryId`, `search`, `page`, `limit`, `sort` including `name`, `price-asc`, `price-desc`. Returns `products`, `page` and `hasMore`. |
| `GET /products/:id` | Public | Active product details. |
| `GET /products/categories` | Public | List categories. |
| `POST /products/categories` | Admin | `name`. Creates a category. |
| `GET /products/admin` | Admin | Paginated catalog including archived products. |
| `POST /products`, `PUT /products/:id` | Admin | `name`, `description`, `price`, `categoryId`, optional `active`. |
| `DELETE /products/:id` | Admin | Archives a product and invalidates catalog cache. |
| `POST /products/quote` | Authenticated | `ids` array. Returns currently sellable names and prices. |
| `GET /cart` | Customer identity | Returns the signed-in user's cart lines. |
| `PUT /cart/items/:id` | Customer identity | Sets absolute `quantity` from 1 to 100. |
| `DELETE /cart/items/:id` | Customer identity | Removes a line. |
| `GET /inventory` | Admin | Lists available inventory. |
| `PUT /inventory/:id` | Admin | Sets the absolute `available` stock count. |
| `POST /orders` | Authenticated | Supply a UUID `Idempotency-Key` header and `{ "simulation": "success" }` or `"failure"`. Checkout uses the current server-side cart. A retry with the same key returns the original order. |
| `GET /orders` | Owner or admin | Orders, newest first, 50 per `page`. |
| `GET /orders/:id` | Owner or admin | Order snapshot and status. |
| `GET /orders/:id/events` | Owner or admin | Server-sent events. The initial snapshot and changed statuses are sent as JSON in `data:` frames. |
| `GET /payments` | Admin | Payments, newest first, 50 per `page`. |
| `GET /payments/:id` | Owner or admin | Payment by order ID. |
| `POST /payments/:id/refund` | Admin | Refunds an approved simulated payment and starts inventory compensation. Repeating it returns the existing refund. |
| `GET /notifications` | Authenticated | Signed-in user's in-app notices, 50 per `page`. |

Order states are `PENDING`, `AWAITING_PAYMENT`, `CANCELLING`, `CONFIRMED` and `CANCELLED`. Inventory rejection cancels the order without creating a payment. A payment decline or refund reaches cancellation after Inventory commits the release.
