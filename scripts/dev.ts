import { spawn, type ChildProcess } from "node:child_process";

const services = [
  "api-gateway",
  "auth-service",
  "product-service",
  "cart-service",
  "inventory-service",
  "order-service",
  "payment-service",
  "notification-service",
];
const children: ChildProcess[] = [];
let closing = false;

function stop(code: number) {
  if (closing) return;
  closing = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
}

for (const service of services) {
  const auth = service === "auth-service";
  const entry = auth ? "src/index.ts" : `services/${service}/src/index.ts`;
  const child = spawn(process.execPath, ["--import", "tsx", entry], {
    cwd: auth ? "services/auth-service" : process.cwd(),
    stdio: "inherit",
  });
  children.push(child);
  child.on("exit", (code) => stop(code || 1));
  child.on("error", () => stop(1));
}

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
