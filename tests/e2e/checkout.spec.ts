import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

test("an admin stocks a product and a customer checks out with live status", async ({ browser, request }) => {
  const suffix = randomUUID().slice(0, 8);
  const adminEmail = `browser-admin-${suffix}@example.test`;
  const password = "OrderFlow-Browser42!";
  const product = `Browser notebook ${suffix}`;
  const registered = await request.post("http://localhost:4000/api/auth/register", {
    data: { name: "Browser admin", email: adminEmail, password },
  });
  expect(registered.status()).toBe(201);
  execFileSync(process.execPath, ["--import", "tsx", "scripts/promote-admin.ts", adminEmail], { stdio: "pipe" });

  const admin = await browser.newPage();
  const customer = await browser.newPage();
  try {
    await admin.goto("http://localhost:5174");
    await admin.getByLabel("Email").fill(adminEmail);
    await admin.getByLabel("Password").fill(password);
    await admin.getByRole("button", { name: "Sign in", exact: true }).click();
    const category = `Browser category ${suffix}`;
    await admin.getByLabel("Category name").fill(category);
    await admin.getByRole("button", { name: "Add category" }).click();
    await admin.getByLabel("Name", { exact: true }).fill(product);
    await admin.getByRole("combobox", { name: "Category", exact: true }).selectOption({ label: category });
    await admin.getByLabel("Description").fill("Browser checkout fixture");
    await admin.getByLabel("Price in cents").fill("1599");
    await admin.getByRole("button", { name: "Save product" }).click();
    await expect(admin.getByText(product, { exact: true })).toBeVisible();
    await admin.getByRole("button", { name: "Inventory" }).click();
    await admin.getByLabel(`Available stock for ${product}`).fill("2");
    await admin.getByRole("listitem").filter({ hasText: product }).getByRole("button", { name: "Update stock" }).click();
    await expect.poll(async () => {
      const inventory = await admin.evaluate(async (productName) => {
        const input = document.querySelector<HTMLInputElement>(`input[aria-label="Available stock for ${productName}"]`);
        return input?.defaultValue;
      }, product);
      return inventory;
    }).toBe("2");

    await customer.goto("http://localhost:5173");
    await customer.getByRole("button", { name: "Sign in", exact: true }).click();
    await customer.getByRole("button", { name: "Create an account" }).click();
    await customer.getByLabel("Name", { exact: true }).fill("Browser customer");
    await customer.getByLabel("Email").fill(`browser-shopper-${suffix}@example.test`);
    await customer.getByLabel("Password").fill(password);
    await customer.getByRole("button", { name: "Create account" }).click();
    await customer.getByLabel("Search products").fill(product);
    await customer.getByRole("button", { name: "Apply search" }).click();
    const card = customer.getByRole("article").filter({ has: customer.getByRole("heading", { name: product }) });
    await card.getByRole("button", { name: "Add to cart" }).click();
    await expect(customer.getByRole("complementary").getByText(product)).toBeVisible();
    const stream = customer.waitForResponse((response) => response.url().endsWith("/events") && response.ok());
    await customer.getByRole("button", { name: "Place order" }).click();
    await stream;
    const orderDetail = customer.getByRole("article").filter({ hasText: product });
    await expect(orderDetail.getByText("confirmed", { exact: true })).toBeVisible({ timeout: 20_000 });
    const orderLabel = await orderDetail.getByRole("heading").innerText();
    await admin.getByRole("button", { name: "Orders", exact: true }).click();
    await expect(admin.getByRole("row").filter({ hasText: orderLabel.replace("Order ", "") }).getByText("confirmed")).toBeVisible();
    await admin.getByRole("button", { name: "Payments", exact: true }).click();
    const paymentRow = admin.getByRole("row").filter({ hasText: orderLabel.replace("Order ", "") });
    await expect(paymentRow.getByText("completed")).toBeVisible();
    await paymentRow.getByRole("button", { name: "Refund" }).click();
    await expect(paymentRow.getByText("refunded")).toBeVisible();
    await expect(orderDetail.getByText("cancelled", { exact: true })).toBeVisible({ timeout: 20_000 });
  } finally {
    await Promise.all([admin.close(), customer.close()]);
  }
});
