import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eventEnvelope } from "../../packages/platform/src/events";
import { listInput, productInput } from "../../services/product-service/src/validation";

const event = {
  id: randomUUID(),
  orderId: randomUUID(),
  userId: randomUUID(),
  correlationId: randomUUID(),
  items: [{ productId: randomUUID(), quantity: 1 }],
  total: 1299,
  simulation: "success",
};

test("event contract accepts an order and rejects duplicate lines, zero quantity and fractional money", () => {
  assert.equal(eventEnvelope.safeParse(event).success, true);
  assert.equal(eventEnvelope.safeParse({ ...event, items: [...event.items, ...event.items] }).success, false);
  assert.equal(eventEnvelope.safeParse({ ...event, items: [{ ...event.items[0], quantity: 0 }] }).success, false);
  assert.equal(eventEnvelope.safeParse({ ...event, total: 12.99 }).success, false);
});

test("catalog inputs have stable defaults and constrain sort and price", () => {
  assert.deepEqual(listInput.parse({}), { search: "", sort: "name", page: 1, limit: 20 });
  assert.equal(listInput.safeParse({ sort: "arbitrary", page: "0" }).success, false);
  assert.equal(productInput.safeParse({
    name: "Desk mat", description: "", categoryId: randomUUID(), price: 12.99,
  }).success, false);
});
