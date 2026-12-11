import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";
import { createProxyMiddleware } from "http-proxy-middleware";
import { createLogger } from "@orderflow/logger";
import { config } from "./config";

const app = express();
const logger = createLogger("api-gateway");

app.disable("x-powered-by");

app.use(helmet());

app.use(
  cors({
    origin: config.origins,
    credentials: true,
  }),
);

app.use(
  pinoHttp({
    logger,
    genReqId: () => randomUUID(),
    serializers: {
      req: (req) => ({ id: req.id, method: req.method }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  }),
);

app.use((req, res, next) => {
  const requestId = String(req.id);

  req.headers["x-request-id"] = requestId;
  res.setHeader("x-request-id", requestId);

  next();
});

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many requests",
    },
  }),
);

// Gateway health check
app.get("/health", (_req, res) => {
  res.json({
    success: true,
    service: "api-gateway",
    status: "healthy",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// Forward requests to microservices
const routes = [
  { path: "/api/auth", target: config.services.auth },
  { path: "/api/products", target: config.services.products },
  { path: "/api/cart", target: config.services.cart },
  { path: "/api/inventory", target: config.services.inventory },
  { path: "/api/orders", target: config.services.orders },
  { path: "/api/payments", target: config.services.payments },
  {
    path: "/api/notifications",
    target: config.services.notifications,
  },
];

for (const route of routes) {
  app.use(
    route.path,
    createProxyMiddleware({
      target: route.target,
      changeOrigin: true,
      proxyTimeout: 10000,
      timeout: 10000,

      on: {
        error: (err, _req, res) => {
          logger.error({ err }, "Microservice unavailable");

          if ("writeHead" in res && !res.headersSent) {
            res.writeHead(503, {
              "Content-Type": "application/json",
            });

            res.end(
              JSON.stringify({
                success: false,
                message: "Service temporarily unavailable",
              }),
            );
          } else {
            res.destroy();
          }
        },
      },
    }),
  );
}

// Unknown routes
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

app.listen(config.port, "127.0.0.1", () => {
  logger.info({ port: config.port }, "API Gateway started successfully");
});
