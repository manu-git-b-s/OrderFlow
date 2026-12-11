import { configureStore, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { useSelector } from "react-redux";
import { QueryClient } from "@tanstack/react-query";
import type { User } from "./types.ts";

type Session = { user: User; accessToken: string };
const session = createSlice({
  name: "session",
  initialState: { current: null as Session | null, checked: false },
  reducers: {
    setSession(state, action: PayloadAction<Session | null>) {
      state.current = action.payload;
      state.checked = true;
    },
  },
});
export const store = configureStore({ reducer: { session: session.reducer } });
export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15_000 } } });
export const useSession = () => useSelector((state: ReturnType<typeof store.getState>) => state.session);

type Options = RequestInit & { json?: unknown };
class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function request(path: string, options: Options = {}, token?: string) {
  const { json, ...init } = options;
  const headers = new Headers(init.headers);
  if (json !== undefined) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return fetch(`/api${path}`, {
    ...init,
    headers,
    credentials: "include",
    body: json === undefined ? init.body : JSON.stringify(json),
    method: init.method ?? (json === undefined ? "GET" : "POST"),
  });
}

async function unwrap<T>(response: Response): Promise<T> {
  const payload = await response.json() as { data: T; message?: string };
  if (!response.ok) throw new ApiError(response.status, payload.message ?? "Request failed");
  return payload.data;
}

let refresh: Promise<string | undefined> | undefined;
let sessionRevision = 0;
let signingOut = false;

export function restoreSession() {
  if (signingOut) return Promise.resolve(undefined);
  const revision = sessionRevision;
  refresh ??= (async () => {
    try {
      const response = await request("/auth/refresh", { method: "POST" });
      const { accessToken } = await unwrap<{ accessToken: string }>(response);
      const previous = store.getState().session.current;
      const user = previous?.user ?? await unwrap<User>(await request("/auth/me", {}, accessToken));
      if (revision !== sessionRevision) return undefined;
      store.dispatch(session.actions.setSession({ user, accessToken }));
      return accessToken;
    } catch {
      if (revision === sessionRevision) {
        store.dispatch(session.actions.setSession(null));
        queryClient.clear();
      }
      return undefined;
    }
  })().finally(() => { refresh = undefined; });
  return refresh;
}

export async function protectedResponse(path: string, options?: Options) {
  const current = store.getState().session.current?.accessToken;
  let response = await request(path, options, current);
  if (response.status === 401 && current && !options?.signal?.aborted) {
    const latest = store.getState().session.current?.accessToken;
    const updated = latest !== current ? latest : await restoreSession();
    if (updated) response = await request(path, options, updated);
  }
  return response;
}

export async function api<T>(path: string, options?: Options) {
  return unwrap<T>(await protectedResponse(path, options));
}

export async function signIn(email: string, password: string, name?: string) {
  if (name !== undefined) await unwrap(await request("/auth/register", { json: { name, email, password } }));
  const sessionData = await unwrap<Session>(await request("/auth/login", { json: { email, password } }));
  sessionRevision++;
  queryClient.clear();
  store.dispatch(session.actions.setSession(sessionData));
}

export async function signOut() {
  signingOut = true;
  sessionRevision++;
  try {
    await refresh;
    await unwrap(await request("/auth/logout", { method: "POST" }));
  } finally {
    store.dispatch(session.actions.setSession(null));
    queryClient.clear();
    signingOut = false;
  }
}
