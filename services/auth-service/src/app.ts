import { randomUUID } from "node:crypto";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";

import authRoutes from "./routes/auth.routes";
import { errorHandler } from "./middleware/error.middleware";
import { createLogger } from "@orderflow/logger";

const app = express();
const logger = createLogger("auth-service");

app.disable("x-powered-by");

app.use(helmet());

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
    genReqId: (req) => String(req.headers["x-request-id"] || randomUUID()),
  }),
);

app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

app.get("/health", (_req, res) => {
  res.json({
    success: true,
    service: "auth-service",
    status: "healthy",
  });
});

app.use("/", authRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

app.use(errorHandler);

export default app;
