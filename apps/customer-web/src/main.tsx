import { Button } from "../../../packages/web/src/components/ui/button.tsx";
import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, protectedResponse, queryClient, useSession } from "../../../packages/web/src/session.ts";
import {
  type Category, type Item, type Notice, type Order, type Product, type ProductPage, date, money, terminal,
} from "../../../packages/web/src/types.ts";
import { AuthForm, ErrorNotice, Header, Providers, Status } from "../../../packages/web/src/ui.tsx";
import "../../../packages/web/src/styles.css";

function useOrderStream(orderId: string | undefined, userId: string | undefined) {
  useEffect(() => {
    if (!orderId || !userId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let retry: ReturnType<typeof setTimeout>;
    let reader: ReadableStreamDefaultReader<string> | undefined;

    async function connect() {
      try {
        const response = await protectedResponse(`/orders/${orderId}/events`, { signal });
        if ([401, 403, 404].includes(response.status)) return;
        if (!response.ok || !response.body) throw new Error("Order stream unavailable");
        reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        while (!signal.aborted) {
          const result = await reader.read();
          if (result.done) break;
          buffer += result.value;
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const line = frame.split("\n").find((entry) => entry.startsWith("data: "));
            if (!line) continue;
            const update = JSON.parse(line.slice(6)) as Order;
            queryClient.setQueryData(["order", userId, orderId], update);
            if (terminal(update.status)) {
              void queryClient.invalidateQueries({ queryKey: ["orders", userId] });
              void queryClient.invalidateQueries({ queryKey: ["notifications", userId] });
              return;
            }
          }
        }
      } catch {
        // Reconnect when the stream or proxy closes the connection.
      } finally {
        await reader?.cancel().catch(() => undefined);
        reader = undefined;
      }
      if (!signal.aborted) retry = setTimeout(() => { void connect(); }, 1500);
    }
    void connect();
    return () => { controller.abort(); clearTimeout(retry); };
  }, [orderId, userId]);
}

function Storefront() {
  const { current, checked } = useSession();
  const userId = current?.user.id;
  const [view, setView] = useState<"shop" | "orders" | "account">("shop");
  const [categoryId, setCategory] = useState("");
  const [sort, setSort] = useState("name");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, select] = useState<string>();
  const [simulation, setSimulation] = useState("success");
  const query = new URLSearchParams({ sort, search, page: String(page) });
  if (categoryId) query.set("categoryId", categoryId);
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/products/categories") });
  const catalog = useQuery({ queryKey: ["catalog", query.toString()], queryFn: () => api<ProductPage>(`/products?${query}`) });
  const cartKey = ["cart", userId];
  const cart = useQuery({ queryKey: cartKey, queryFn: () => api<Item[]>("/cart"), enabled: !!userId });
  const ids = (cart.data ?? []).map(({ productId }) => productId);
  const quotes = useQuery({
    queryKey: ["quote", userId, ids],
    queryFn: () => api<Pick<Product, "id" | "name" | "price">[]>("/products/quote", { json: { ids } }),
    enabled: !!userId && ids.length > 0,
  });
  const orders = useQuery({
    queryKey: ["orders", userId], queryFn: () => api<Order[]>("/orders"), enabled: !!userId && view === "orders",
    refetchInterval: view === "orders" ? 8000 : false,
  });
  const notices = useQuery({
    queryKey: ["notifications", userId], queryFn: () => api<Notice[]>("/notifications"),
    enabled: !!userId && view === "orders", refetchInterval: view === "orders" ? 8000 : false,
  });
  const detail = useQuery({
    queryKey: ["order", userId, selected], queryFn: () => api<Order>(`/orders/${selected}`),
    enabled: !!userId && !!selected && view === "orders", staleTime: 5000,
    refetchInterval: (query) => query.state.data && terminal(query.state.data.status) ? 8000 : false,
  });
  useOrderStream(view === "orders" && (!detail.data || !terminal(detail.data.status)) ? selected : undefined, userId);

  useEffect(() => { select(undefined); }, [userId]);

  const editCart = useMutation({
    mutationFn: ({ productId, quantity }: Item) => api(`/cart/items/${productId}`, quantity
      ? { method: "PUT", json: { quantity } }
      : { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cartKey }),
  });
  const order = useMutation({
    mutationFn: async () => {
      const storageKey = `orderflow.checkout.${userId}`;
      const key = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
      sessionStorage.setItem(storageKey, key);
      const placed = await api<Order>("/orders", { json: { simulation }, headers: { "Idempotency-Key": key } });
      sessionStorage.removeItem(storageKey);
      return placed;
    },
    onSuccess: (placed) => {
      queryClient.setQueryData(["order", userId, placed.id], placed);
      void queryClient.invalidateQueries({ queryKey: ["orders", userId] });
      select(placed.id);
      setView("orders");
    },
  });
  const productsById = new Map(quotes.data?.map((product) => [product.id, product]));
  const total = (cart.data ?? []).reduce((sum, entry) => sum + (productsById.get(entry.productId)?.price ?? 0) * entry.quantity, 0);

  return <>
    <Header title="Shop">
      <Button variant="outline" onClick={() => setView("shop")}>Catalog</Button>
      {current
        ? <Button variant="outline" onClick={() => setView("orders")}>My orders</Button>
        : <Button variant="outline" onClick={() => setView("account")}>Sign in</Button>}
    </Header>
    <main className="shell stack">
      {view === "account" && !current ? <>
        <h1>Your account</h1>
        {checked ? <AuthForm allowRegister /> : <p>Checking your session…</p>}
      </> : view === "orders" && current ? <>
        <div className="hero"><h1>My orders</h1><p>Track payments and order updates.</p></div>
        <div className="layout">
          <section className="panel stack">
            <h2>Order history</h2>
            <ErrorNotice error={orders.error} />
            {orders.isPending && <p role="status">Loading orders…</p>}
            {orders.data?.length === 0 && <p className="muted">You have no orders yet.</p>}
            <ul className="list">{orders.data?.map((entry) => <li className="row" key={entry.id}>
              <div><Button variant="outline" onClick={() => select(entry.id)} aria-pressed={entry.id === selected}>Order {entry.id.slice(0, 8)}</Button><p className="muted">{date(entry.created_at)}</p></div>
              <div className="actions"><strong>{money(entry.total)}</strong><Status value={entry.id === selected && detail.data ? detail.data.status : entry.status} /></div>
            </li>)}</ul>
            <ErrorNotice error={detail.error} />
            {detail.data && <article className="stack" aria-live="polite">
              <div className="row"><h3>Order {detail.data.id.slice(0, 8)}</h3><Status value={detail.data.status} /></div>
              {detail.data.items.map((line) => <p className="row" key={line.productId}><span>{line.name} × {line.quantity}</span><strong>{money(line.unitPrice * line.quantity)}</strong></p>)}
            </article>}
          </section>
          <aside className="panel stack">
            <h2>Notifications</h2>
            <ErrorNotice error={notices.error} />
            {notices.data?.length === 0 && <p className="muted">Order confirmations and cancellations will appear here.</p>}
            <ul className="list">{notices.data?.map((entry) => <li key={entry.order_id}>
              <Button variant="outline" onClick={() => select(entry.order_id)}>Order {entry.order_id.slice(0, 8)}</Button>{" "}<Status value={entry.status} />
            </li>)}</ul>
          </aside>
        </div>
      </> : <>
        <div className="hero"><h1>Shop the catalog</h1></div>
        <div className="layout">
          <section className="stack">
            <form className="filters" onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              setSearch(String(new FormData(event.currentTarget).get("search")));
              setPage(1);
            }}>
              <label>Search products<input name="search" type="search" maxLength={100} /></label>
              <label>Category<select value={categoryId} onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
                <option value="">All categories</option>
                {categories.data?.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select></label>
              <label>Sort<select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
                <option value="name">Name</option><option value="price-asc">Price, low to high</option><option value="price-desc">Price, high to low</option>
              </select></label>
              <Button variant="outline" className="self-end">Apply search</Button>
            </form>
            <ErrorNotice error={categories.error ?? catalog.error} />
            {catalog.isPending && <p role="status">Loading products…</p>}
            {catalog.data?.products.length === 0 && <p className="panel muted">No products match your search.</p>}
            <div className="grid">{catalog.data?.products.map((product) => {
              const count = cart.data?.find((entry) => entry.productId === product.id)?.quantity ?? 0;
              return <article className="panel product" key={product.id}>
                <div><h2>{product.name}</h2><p className="muted">{product.description}</p></div>
                <div className="row"><strong>{money(product.price)}</strong>
                  <Button disabled={!!current && (cart.isPending || editCart.isPending || count >= 100)} onClick={() =>
                    current ? editCart.mutate({ productId: product.id, quantity: count + 1 }) : setView("account")
                  }>{current ? "Add to cart" : "Sign in to buy"}</Button>
                </div>
              </article>;
            })}</div>
            <div className="actions">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span>Page {page}</span>
              <Button variant="outline" disabled={!catalog.data?.hasMore} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          </section>
          <aside className="panel stack">
            <h2>Shopping cart</h2>
            {!current && <p className="muted">Sign in to add products and check out.</p>}
            {current && cart.data?.length === 0 && <p className="muted">Your cart is empty.</p>}
            <ErrorNotice error={cart.error ?? quotes.error ?? editCart.error ?? order.error} />
            <ul className="list">{cart.data?.map((entry) => <li key={entry.productId} className="stack">
              <div className="row"><strong>{productsById.get(entry.productId)?.name ?? "Unavailable product"}</strong><span>Qty {entry.quantity}</span></div>
              <div className="actions">
                <Button variant="outline" aria-label="Decrease quantity" disabled={editCart.isPending || entry.quantity <= 1}
                  onClick={() => editCart.mutate({ ...entry, quantity: entry.quantity - 1 })}>−</Button>
                <Button variant="outline" aria-label="Increase quantity" disabled={editCart.isPending || entry.quantity >= 100}
                  onClick={() => editCart.mutate({ ...entry, quantity: entry.quantity + 1 })}>+</Button>
                <Button variant="outline" disabled={editCart.isPending} onClick={() => editCart.mutate({ ...entry, quantity: 0 })}>Remove</Button>
              </div>
            </li>)}</ul>
            {ids.length > 0 && <>
              <div className="row"><strong>Total</strong><strong>{money(total)}</strong></div>
              <label>Simulated payment<select value={simulation} onChange={(event) => setSimulation(event.target.value)}>
                <option value="success">Approve payment</option><option value="failure">Decline payment</option>
              </select></label>
              <Button disabled={order.isPending || editCart.isPending || productsById.size !== ids.length} onClick={() => order.mutate()}>
                {order.isPending ? "Placing order…" : "Place order"}
              </Button>
            </>}
          </aside>
        </div>
      </>}
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(<Providers><Storefront /></Providers>);
