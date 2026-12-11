import "dotenv/config";
import { randomUUID } from "node:crypto";
import express, {
  type ErrorRequestHandler,
  type Request,
  type RequestHandler,
  type Router,
} from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import pinoHttp from "pino-http";
import { createLogger } from "@orderflow/logger";
import { Pool, type PoolClient } from "pg";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const identity = z.object({
  userId: z.uuid(),
  role: z.enum(["CUSTOMER", "ADMIN"]),
});
type Identity = z.infer<typeof identity>;

export function actor(req: Request, admin = false): Identity {
  if (!req.headers.authorization?.startsWith("Bearer ")) {
    throw new HttpError(401, "Access token required");
  }
  let user: Identity;
  try {
    user = identity.parse(
      jwt.verify(req.headers.authorization.slice(7), jwtSecret(), {
        algorithms: ["HS256"],
        issuer: "orderflow-auth",
        audience: "orderflow-api",
      }),
    );
  } catch {
    throw new HttpError(401, "Invalid or expired access token");
  }
  if (admin && user.role !== "ADMIN") throw new HttpError(403, "Access denied");
  return user;
}

function jwtSecret() {
  return z.string().min(32).parse(process.env.JWT_ACCESS_SECRET);
}

export const productId = z.uuid();
export const quantity = z.number().int().min(1).max(100);
export const item = z.object({ productId, quantity });
export const requestId = (req: Request) => String(req.id);
export const data =
  (handler: (req: Request) => unknown, status = 200): RequestHandler =>
  async (req, res) => {
    res.status(status).json({ success: true, data: await handler(req) });
  };

export function database(
  name: "product" | "inventory" | "order" | "payment" | "notification",
) {
  const url = new URL(z.string().url().parse(process.env.DATABASE_URL));
  url.pathname = `/${name}_db`;
  const pool = new Pool({
    connectionString: url.href,
    max: 5,
    connectionTimeoutMillis: 3000,
  });
  const logger = createLogger(`${name}-service`);
  pool.on("error", () => logger.warn("Idle database connection lost"));
  return pool;
}

export async function transaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function serve(name: string, port: number, router: Router) {
  jwtSecret();
  const logger = createLogger(name);
  const app = express();
  app.disable("x-powered-by");
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => {
        const supplied = req.headers["x-request-id"];
        return typeof supplied === "string" &&
          /^[a-zA-Z0-9-]{1,80}$/.test(supplied)
          ? supplied
          : randomUUID();
      },
      serializers: {
        req: (req) => ({ id: req.id, method: req.method }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use((req, res, next) => {
    res.setHeader("x-request-id", requestId(req));
    next();
  });
  app.use(express.json({ limit: "100kb" }));
  app.get(
    "/health",
    data(() => ({ service: name })),
  );
  app.use(router);
  app.use((_req, _res, next) => next(new HttpError(404, "Route not found")));
  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    req,
    res,
    next,
  ) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) {
      res.status(error.status).json({ success: false, message: error.message });
    } else if (error instanceof z.ZodError) {
      res
        .status(400)
        .json({
          success: false,
          message: "Invalid request",
          issues: error.issues.map(({ path, message }) => ({ path, message })),
        });
    } else if (
      error instanceof SyntaxError &&
      "status" in error &&
      error.status === 400
    ) {
      res
        .status(400)
        .json({ success: false, message: "Invalid JSON request body" });
    } else if (
      typeof error === "object" &&
      error &&
      "code" in error &&
      error.code === "23505"
    ) {
      res
        .status(409)
        .json({ success: false, message: "Record already exists" });
    } else {
      logger.error(
        {
          requestId: req.id,
          errorType: error instanceof Error ? error.name : "unknown",
        },
        "Request failed",
      );
      res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
  };
  app.use(errorHandler);
  return app.listen(port, "127.0.0.1", () =>
    logger.info({ port }, "Listening"),
  );
}
