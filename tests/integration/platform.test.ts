import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Kafka } from "kafkajs";

const root = process.env.TEST_API_URL ?? "http://localhost:4000/api";
const suffix = randomUUID();
const password = "OrderFlow-Test42!";
type Session = { token: string; cookie: string; userId: string };

async function api(
  path: string,
  options: {
    body?: unknown;
    method?: string;
    token?: string;
    cookie?: string;
    key?: string;
  } = {},
) {
  const response = await fetch(root + path, {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    headers: {
      ...(options.body === undefined
        ? {}
        : { "content-type": "application/json" }),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.key ? { "idempotency-key": options.key } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(7000),
  });
  const payload = await response.json();
  return { response, ...payload };
}

async function customer(name: string): Promise<Session> {
  const email = `${name}-${suffix}@example.test`;
  const registration = await api("/auth/register", {
    body: { name, email, password },
  });
  assert.equal(registration.response.status, 201, registration.message);
  assert.ok(!("passwordHash" in registration.data));
  const login = await api("/auth/login", { body: { email, password } });
  assert.equal(login.response.status, 200, login.message);
  const cookie = login.response.headers.get("set-cookie") ?? "";
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Path=\/api\/auth/);
  return {
    token: login.data.accessToken,
    cookie: cookie.split(";")[0],
    userId: login.data.user.id,
  };
}

async function until<T>(read: () => Promise<T>, ready: (value: T) => boolean) {
  const deadline = Date.now() + 25_000;
  do {
    const result = await read();
    if (ready(result)) return result;
    await new Promise((resolve) => setTimeout(resolve, 300));
  } while (Date.now() < deadline);
  throw new Error("Timed out waiting for the Saga");
}

test("Auth works through the gateway and only one refresh wins", async () => {
  const session = await customer("auth");
  const me = await api("/auth/me", { token: session.token });
  assert.equal(me.data.id, session.userId);
  assert.equal((await api("/auth/me")).response.status, 401);
  const rotate = () =>
    api("/auth/refresh", { method: "POST", cookie: session.cookie });
  const results = await Promise.all([rotate(), rotate()]);
  assert.deepEqual(
    results.map((result) => result.response.status).sort(),
    [200, 401],
  );
  const current = results.find((result) => result.response.ok);
  assert.ok(current);
  const cookie = (current.response.headers.get("set-cookie") ?? "").split(
    ";",
  )[0];
  assert.ok(cookie !== session.cookie, "Refresh cookie should rotate");
  assert.equal(
    (await api("/auth/logout", { method: "POST", cookie })).response.status,
    200,
  );
  assert.equal(
    (await api("/auth/refresh", { method: "POST", cookie })).response.status,
    401,
  );
});

test("Checkout confirms, compensates failed payment, rejects overselling and deduplicates deliveries", async () => {
  const token = process.env.TEST_ADMIN_TOKEN;
  assert.ok(token, "Set TEST_ADMIN_TOKEN using the local test runner");
  const [alice, bob] = await Promise.all([customer("alice"), customer("bob")]);
  assert.equal(
    (await api("/inventory", { token: alice.token })).response.status,
    403,
  );
  const category = await api("/products/categories", {
    token,
    body: { name: `Integration ${suffix}` },
  });
  assert.equal(category.response.status, 201, category.message);
  const filtered = `/products?categoryId=${category.data.id}&sort=price-asc`;
  assert.deepEqual((await api(filtered)).data.products, []);
  const product = await api("/products", {
    token,
    body: {
      name: "Test item",
      description: "Concurrency",
      price: 1299,
      categoryId: category.data.id,
    },
  });
  assert.equal(product.response.status, 201, product.message);
  const id = product.data.id as string;
  assert.equal((await api(filtered)).data.products[0].id, id);
  assert.equal(
    (
      await api(`/inventory/${id}`, {
        method: "PUT",
        token,
        body: { available: 1 },
      })
    ).response.status,
    200,
  );

  for (const session of [alice, bob]) {
    assert.equal(
      (
        await api(`/cart/items/${id}`, {
          method: "PUT",
          token: session.token,
          body: { quantity: 1 },
        })
      ).response.status,
      200,
    );
  }
  const place = async (
    session: Session,
    simulation: string,
    key = randomUUID(),
  ) => {
    const result = await api("/orders", {
      token: session.token,
      key,
      body: { simulation },
    });
    assert.equal(result.response.status, 202, result.message);
    return result.data.id as string;
  };
  const terminal = async (id: string, session: Session) =>
    until(
      async () => (await api(`/orders/${id}`, { token: session.token })).data,
      (order) => ["CONFIRMED", "CANCELLED"].includes(order?.status),
    );
  const stock = async () =>
    (await api("/inventory", { token })).data.find(
      (row: { productId: string }) => row.productId === id,
    ).available;
  const failed = await place(alice, "failure");
  assert.equal((await terminal(failed, alice)).status, "CANCELLED");
  assert.equal(await stock(), 1);
  assert.equal(
    (await api(`/payments/${failed}`, { token: alice.token })).data.status,
    "FAILED",
  );

  const key = randomUUID();
  const [first, retry, second] = await Promise.all([
    place(alice, "success", key),
    place(alice, "success", key),
    place(bob, "success"),
  ]);
  assert.equal(first, retry);
  const [aliceOrder, bobOrder] = await Promise.all([
    terminal(first, alice),
    terminal(second, bob),
  ]);
  assert.deepEqual([aliceOrder.status, bobOrder.status].sort(), [
    "CANCELLED",
    "CONFIRMED",
  ]);
  assert.equal(await stock(), 0);
  assert.equal(
    (await api(`/orders/${first}`, { token: bob.token })).response.status,
    404,
  );
  const winner = aliceOrder.status === "CONFIRMED" ? alice : bob;
  const winningId = aliceOrder.status === "CONFIRMED" ? first : second;
  const losingId = winningId === first ? second : first;
  assert.equal(
    (await api(`/payments/${losingId}`, { token })).response.status,
    404,
  );
  assert.equal(
    (await api(`/payments/${winningId}`, { token })).data.status,
    "COMPLETED",
  );
  const stream = await fetch(`${root}/orders/${winningId}/events`, {
    headers: { authorization: `Bearer ${winner.token}` },
    signal: AbortSignal.timeout(7000),
  });
  assert.match(stream.headers.get("content-type") ?? "", /text\/event-stream/);
  assert.match(await stream.text(), /"status":"CONFIRMED"/);

  const kafka = new Kafka({
    clientId: "orderflow-integration",
    brokers: ["localhost:9092"],
  });
  const producer = kafka.producer();
  await producer.connect();
  try {
    const value = JSON.stringify({
      id: randomUUID(),
      orderId: winningId,
      userId: winner.userId,
      correlationId: suffix,
      items: [{ productId: id, quantity: 1 }],
      total: 1299,
      simulation: "success",
    });
    await producer.send({
      topic: "inventory.reserved",
      messages: [
        { key: winningId, value },
        { key: winningId, value },
      ],
    });
    const marker = JSON.stringify({
      ...JSON.parse(value),
      id: randomUUID(),
      orderId: randomUUID(),
    });
    await producer.send({
      topic: "inventory.reserved",
      messages: [{ key: winningId, value: marker }],
    });
    const markerId = JSON.parse(marker).orderId as string;
    await until(
      () => api(`/payments/${markerId}`, { token }),
      (payment) => payment.response.status === 200,
    );
  } finally {
    await producer.disconnect();
  }
  const payments = await api("/payments", { token });
  assert.equal(
    payments.data.filter(
      (entry: { order_id: string }) => entry.order_id === winningId,
    ).length,
    1,
  );
  await until(
    () => api("/notifications", { token: winner.token }),
    (result) =>
      result.data.some(
        (entry: { order_id: string }) => entry.order_id === winningId,
      ),
  );
  assert.equal((await api(`/payments/${winningId}/refund`, { token: winner.token, method: "POST" })).response.status, 403);
  const refunds = await Promise.all([1, 2].map(() => api(`/payments/${winningId}/refund`, { token, method: "POST" })));
  assert.deepEqual(refunds.map((result) => result.data.status), ["REFUNDED", "REFUNDED"]);
  await until(() => api(`/orders/${winningId}`, { token }), (result) => result.data.status === "CANCELLED");
  assert.equal(await stock(), 1);
  const archived = await api(`/products/${id}`, { token, method: "DELETE" });
  assert.equal(archived.response.status, 200);
  assert.deepEqual((await api(filtered)).data.products, []);
});
