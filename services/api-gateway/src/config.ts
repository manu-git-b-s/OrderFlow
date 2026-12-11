import "dotenv/config";

export const config = {
  origins: (
    process.env.WEB_ORIGINS ?? "http://localhost:5173,http://localhost:5174"
  ).split(","),
  port: Number(process.env.PORT || 4000),

  services: {
    auth: process.env.AUTH_SERVICE_URL || "http://127.0.0.1:4001",

    products: process.env.PRODUCT_SERVICE_URL || "http://127.0.0.1:4002",

    cart: process.env.CART_SERVICE_URL || "http://127.0.0.1:4003",

    inventory: process.env.INVENTORY_SERVICE_URL || "http://127.0.0.1:4004",

    orders: process.env.ORDER_SERVICE_URL || "http://127.0.0.1:4005",

    payments: process.env.PAYMENT_SERVICE_URL || "http://127.0.0.1:4006",

    notifications:
      process.env.NOTIFICATION_SERVICE_URL || "http://127.0.0.1:4007",
  },
};
