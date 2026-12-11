export type User = { id: string; name: string; email: string; role: "ADMIN" | "CUSTOMER" };
export type Category = { id: string; name: string };
export type Product = { id: string; name: string; description: string; price: number; categoryId: string; active: boolean };
export type ProductPage = { products: Product[]; page: number; hasMore: boolean };
export type Item = { productId: string; quantity: number };
export type OrderStatus = "PENDING" | "AWAITING_PAYMENT" | "CANCELLING" | "CONFIRMED" | "CANCELLED";
export type Order = {
  id: string; user_id: string; status: OrderStatus; total: number; created_at: string;
  items: (Item & { name: string; unitPrice: number })[];
};
export type Payment = { order_id: string; status: "COMPLETED" | "FAILED" | "REFUNDED"; total: number; created_at: string };
export type Notice = { order_id: string; status: "CONFIRMED" | "CANCELLED"; created_at: string };
export type Stock = { productId: string; available: number };

export const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
export const date = (timestamp: string) =>
  new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp));
export const statusLabel = (status: string) => status.toLowerCase().replaceAll("_", " ");
export const terminal = (status: OrderStatus) => status === "CONFIRMED" || status === "CANCELLED";
