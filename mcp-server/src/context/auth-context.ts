import { AsyncLocalStorage } from "node:async_hooks";

const authStorage = new AsyncLocalStorage<string | undefined>();

export function runWithAuthHeader<T>(authHeader: string | undefined, fn: () => Promise<T>): Promise<T> {
  return authStorage.run(authHeader, fn);
}

export function getRequestAuthHeader(): string | undefined {
  return authStorage.getStore();
}
