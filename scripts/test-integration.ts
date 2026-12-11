import "dotenv/config";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";

const key = z.string().min(32).parse(process.env.JWT_ACCESS_SECRET);
const token = jwt.sign({ userId: randomUUID(), role: "ADMIN" }, key, {
  algorithm: "HS256", issuer: "orderflow-auth", audience: "orderflow-api", expiresIn: "5m",
});
const child = spawn(process.execPath, ["--import", "tsx", "--test", "tests/integration/platform.test.ts"], {
  stdio: "inherit", env: { ...process.env, TEST_ADMIN_TOKEN: token },
});
child.on("exit", (code) => { process.exitCode = code ?? 1; });
