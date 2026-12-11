import { Button } from "../../../packages/web/src/components/ui/button.tsx";
import { useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  api,
  queryClient,
  useSession,
} from "../../../packages/web/src/session.ts";
import {
  type Category,
  type Order,
  type Payment,
  type Product,
  type ProductPage,
  type Stock,
  date,
  money,
} from "../../../packages/web/src/types.ts";
import {
  AuthForm,
  ErrorNotice,
  Header,
  Providers,
  Status,
} from "../../../packages/web/src/ui.tsx";
import "../../../packages/web/src/styles.css";

type View = "Products" | "Inventory" | "Orders" | "Payments";
const views: View[] = ["Products", "Inventory", "Orders", "Payments"];

function ProductEditor({
  selected,
  categories,
  onSave,
}: {
  selected?: Product;
  categories: Category[];
  onSave: () => void;
}) {
  const save = useMutation({
    mutationFn: (fields: FormData) =>
      api(selected ? `/products/${selected.id}` : "/products", {
        method: selected ? "PUT" : "POST",
        json: {
          name: fields.get("name"),
          categoryId: fields.get("category"),
          description: fields.get("description"),
          price: Number(fields.get("price")),
          active: fields.get("active") === "on",
        },
      }),
    onSuccess: onSave,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }
  return (
    <form className="panel form-stack" onSubmit={submit}>
      <h2>{selected ? "Edit product" : "New product"}</h2>
      <label>
        Name
        <input
          name="name"
          minLength={2}
          maxLength={120}
          defaultValue={selected?.name}
          required
        />
      </label>
      <label>
        Category
        <select
          name="category"
          defaultValue={selected?.categoryId ?? ""}
          required
        >
          <option value="" disabled>
            Select a category
          </option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Description
        <textarea
          name="description"
          maxLength={2000}
          defaultValue={selected?.description}
        />
      </label>
      <label>
        Price in cents
        <input
          name="price"
          type="number"
          min={1}
          max={200000}
          step={1}
          defaultValue={selected?.price}
          required
        />
      </label>
      <label className="actions">
        <input
          name="active"
          type="checkbox"
          defaultChecked={selected?.active ?? true}
        />{" "}
        Listed in the catalog
      </label>
      <ErrorNotice error={save.error} />
      <Button
        disabled={save.isPending || !categories.length}
      >
        Save product
      </Button>
    </form>
  );
}

function Categories({ categories }: { categories: Category[] }) {
  const create = useMutation({
    mutationFn: (name: string) =>
      api("/products/categories", { json: { name } }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["admin-categories"] }),
  });
  return (
    <form
      className="panel form-stack"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        create.mutate(String(new FormData(form).get("name")), {
          onSuccess: () => form.reset(),
        });
      }}
    >
      <h2>Categories</h2>
      {categories.length > 0 && (
        <p className="muted">{categories.map(({ name }) => name).join(", ")}</p>
      )}
      <label>
        Category name
        <input name="name" minLength={2} maxLength={100} required />
      </label>
      <ErrorNotice error={create.error} />
      <Button variant="outline" disabled={create.isPending}>
        Add category
      </Button>
    </form>
  );
}

function Pager({
  page,
  setPage,
  hasMore,
}: {
  page: number;
  setPage: (page: number) => void;
  hasMore: boolean;
}) {
  return (
    <div className="actions">
      <Button
        variant="outline"
        disabled={page <= 1}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </Button>
      <span>Page {page}</span>
      <Button
        variant="outline"
        disabled={!hasMore}
        onClick={() => setPage(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}

function ManageProducts() {
  const [page, setPage] = useState(1);
  const [selected, select] = useState<Product>();
  const [editorVersion, setEditorVersion] = useState(0);
  const products = useQuery({
    queryKey: ["admin-products", page],
    queryFn: () => api<ProductPage>(`/products/admin?page=${page}`),
  });
  const categories = useQuery({
    queryKey: ["admin-categories"],
    queryFn: () => api<Category[]>("/products/categories"),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["admin-products"] });
  const archive = useMutation({
    mutationFn: (product: Product) =>
      api(`/products/${product.id}`, { method: "DELETE" }),
    onSuccess: (_result, product) => {
      if (selected?.id === product.id) select(undefined);
      void refresh();
    },
  });
  return (
    <div className="layout">
      <section className="panel stack">
        <div className="row">
          <h2>Catalog</h2>
          <Button
            variant="outline"
            onClick={() => {
              select(undefined);
              setEditorVersion(editorVersion + 1);
            }}
          >
            New product
          </Button>
        </div>
        <ErrorNotice
          error={products.error ?? categories.error ?? archive.error}
        />
        {products.isPending && <p role="status">Loading products…</p>}
        {products.data?.products.length === 0 && (
          <p className="muted">Add a category and create your first product.</p>
        )}
        <ul className="list">
          {products.data?.products.map((product) => (
            <li key={product.id} className="row">
              <div>
                <strong>{product.name}</strong>
                <p className="muted">
                  {money(product.price)} ·{" "}
                  {product.active ? "Listed" : "Archived"}
                </p>
              </div>
              <div className="actions">
                <Button variant="outline" onClick={() => select(product)}>
                  Edit
                </Button>
                {product.active && (
                  <Button
                    variant="outline"
                    disabled={archive.isPending}
                    onClick={() => archive.mutate(product)}
                  >
                    Archive
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <Pager
          page={page}
          setPage={setPage}
          hasMore={!!products.data?.hasMore}
        />
      </section>
      <aside className="stack">
        <ProductEditor
          key={`${selected?.id ?? "new"}-${editorVersion}`}
          selected={selected}
          categories={categories.data ?? []}
          onSave={() => {
            select(undefined);
            setEditorVersion((version) => version + 1);
            void refresh();
          }}
        />
        <Categories categories={categories.data ?? []} />
      </aside>
    </div>
  );
}

function ManageInventory() {
  const [page, setPage] = useState(1);
  const products = useQuery({
    queryKey: ["admin-products", page],
    queryFn: () => api<ProductPage>(`/products/admin?page=${page}`),
  });
  const stock = useQuery({
    queryKey: ["inventory"],
    queryFn: () => api<Stock[]>("/inventory"),
  });
  const save = useMutation({
    mutationFn: (entry: Stock) =>
      api(`/inventory/${entry.productId}`, {
        method: "PUT",
        json: { available: entry.available },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["inventory"] }),
  });
  return (
    <section className="panel stack">
      <h2>Available stock</h2>
      <ErrorNotice error={stock.error ?? products.error ?? save.error} />
      {(stock.isPending || products.isPending) && (
        <p role="status">Loading inventory…</p>
      )}
      {products.data?.products.length === 0 && (
        <p className="muted">Create a product to set its available stock.</p>
      )}
      <ul className="list">
        {products.data?.products.map((product) => {
          const available =
            stock.data?.find((entry) => entry.productId === product.id)
              ?.available ?? 0;
          return (
            <li key={product.id}>
              <form
                className="row"
                onSubmit={(event) => {
                  event.preventDefault();
                  save.mutate({
                    productId: product.id,
                    available: Number(
                      new FormData(event.currentTarget).get("available"),
                    ),
                  });
                }}
              >
                <strong>{product.name}</strong>
                <div className="actions">
                  <input
                    key={available}
                    aria-label={`Available stock for ${product.name}`}
                    name="available"
                    type="number"
                    defaultValue={available}
                    min={0}
                    max={1000000}
                    required
                    className="w-36"
                    disabled={!stock.data}
                  />
                  <Button
                    disabled={save.isPending || !stock.data}
                  >
                    Update stock
                  </Button>
                </div>
              </form>
            </li>
          );
        })}
      </ul>
      <Pager page={page} setPage={setPage} hasMore={!!products.data?.hasMore} />
    </section>
  );
}

function Activity({ view }: { view: "Orders" | "Payments" }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Order>();
  const results = useQuery({
    queryKey: ["activity", view, page],
    queryFn: () =>
      api<(Order | Payment)[]>(`/${view.toLowerCase()}?page=${page}`),
    refetchInterval: 8000,
  });
  const refund = useMutation({
    mutationFn: (id: string) => api(`/payments/${id}/refund`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["activity"] }),
  });
  return (
    <section className="panel stack">
      <h2>
        {view === "Orders" ? "Order history" : "Simulated payment history"}
      </h2>
      <ErrorNotice error={results.error ?? refund.error} />
      {results.isPending && <p role="status">Loading {view.toLowerCase()}…</p>}
      {results.data?.length === 0 && (
        <p className="muted">No records on this page.</p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Created</th>
              <th scope="col">Total</th>
              <th scope="col">Status</th>
              {view === "Payments" && <th scope="col">Action</th>}
            </tr>
          </thead>
          <tbody>
            {results.data?.map((entry) => {
              const id = "id" in entry ? entry.id : entry.order_id;
              return (
                <tr key={id}>
                  <td>
                    {"id" in entry ? (
                      <Button
                        variant="outline"
                        onClick={() => setSelected(entry)}
                      >
                        {id.slice(0, 8)}
                      </Button>
                    ) : (
                      id.slice(0, 8)
                    )}
                  </td>
                  <td>{date(entry.created_at)}</td>
                  <td>{money(entry.total)}</td>
                  <td>
                    <Status value={entry.status} />
                  </td>
                  {view === "Payments" && <td>{entry.status === "COMPLETED" &&
                    <Button variant="outline" disabled={refund.isPending} onClick={() => refund.mutate(id)}>Refund</Button>}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {selected && (
        <div className="stack">
          <h3>Order {selected.id.slice(0, 8)}</h3>
          {selected.items.map((item) => (
            <p className="row" key={item.productId}>
              <span>
                {item.name} × {item.quantity}
              </span>
              <strong>{money(item.unitPrice * item.quantity)}</strong>
            </p>
          ))}
          <div>
            <Button variant="outline" onClick={() => setSelected(undefined)}>
              Close details
            </Button>
          </div>
        </div>
      )}
      <Pager
        page={page}
        setPage={setPage}
        hasMore={results.data?.length === 50}
      />
    </section>
  );
}

function Admin() {
  const { current, checked } = useSession();
  const [view, setView] = useState<View>("Products");
  const admin = current?.user.role === "ADMIN";
  return (
    <>
      <Header title="Admin">
        {admin &&
          views.map((item) => (
            <Button
              variant="outline"
              key={item}
              aria-pressed={view === item}
              onClick={() => setView(item)}
            >
              {item}
            </Button>
          ))}
      </Header>
      <main className="shell stack">
        <div className="hero">
          <h1>{admin ? view : "Store administration"}</h1>
        </div>
        {!checked ? (
          <p role="status">Checking your session…</p>
        ) : !current ? (
          <AuthForm />
        ) : !admin ? (
          <p className="panel" role="alert">
            Administrator access is required.
          </p>
        ) : view === "Products" ? (
          <ManageProducts />
        ) : view === "Inventory" ? (
          <ManageInventory />
        ) : (
          <Activity key={view} view={view} />
        )}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <Providers>
    <Admin />
  </Providers>,
);
