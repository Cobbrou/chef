export function readSecret(key: string): Promise<string | null> {
  return Promise.resolve(globalThis.localStorage?.getItem(key) ?? null);
}

export function writeSecret(key: string, value: string): Promise<void> {
  globalThis.localStorage?.setItem(key, value);

  return Promise.resolve();
}

export function deleteSecret(key: string): Promise<void> {
  globalThis.localStorage?.removeItem(key);

  return Promise.resolve();
}
