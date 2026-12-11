import { Button } from "./components/ui/button.tsx";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Provider } from "react-redux";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient, restoreSession, signIn, signOut, store, useSession } from "./session.ts";
import { statusLabel } from "./types.ts";

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => { void restoreSession(); }, []);
  return <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>;
}

export function Header({ title, children }: { title: string; children?: ReactNode }) {
  const { current } = useSession();
  const [error, setError] = useState<unknown>();
  return <header className="site-header">
    <div className="header-inner">
      <span className="brand"><span className="brand-mark" aria-hidden="true">↗</span> OrderFlow <span className="brand-section">{title}</span></span>
      <div className="header-actions">
        {children}
        {current && <Button variant="outline" onClick={() => void signOut().catch(setError)}>Sign out</Button>}
      </div>
    </div>
    <ErrorNotice error={error} />
  </header>;
}

export function ErrorNotice({ error }: { error: unknown }) {
  return error ? <p className="error" role="alert">{error instanceof Error ? error.message : "Request failed"}</p> : null;
}

export function Status({ value }: { value: string }) {
  return <span className={`status status-${value.toLowerCase()}`}>{statusLabel(value)}</span>;
}

export function AuthForm({ allowRegister = false }: { allowRegister?: boolean }) {
  const [register, setRegister] = useState(false);
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    try {
      await signIn(String(form.get("email")), String(form.get("password")), register ? String(form.get("name")) : undefined);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  return <form className="panel form-stack auth" onSubmit={submit}>
    <h2>{register ? "Create an account" : "Sign in"}</h2>
    {register && <label>Name<input name="name" autoComplete="name" required minLength={2} maxLength={100} /></label>}
    <label>Email<input name="email" type="email" autoComplete="email" required /></label>
    <label>Password<input name="password" type="password" autoComplete={register ? "new-password" : "current-password"} required /></label>
    {register && <p className="muted">Use at least eight characters with uppercase, lowercase, a number and a symbol.</p>}
    <ErrorNotice error={error} />
    <Button disabled={busy}>{busy ? "Please wait…" : register ? "Create account" : "Sign in"}</Button>
    {allowRegister && <Button variant="outline" type="button" onClick={() => { setRegister(!register); setError(undefined); }}>
      {register ? "Use an existing account" : "Create an account"}
    </Button>}
  </form>;
}
