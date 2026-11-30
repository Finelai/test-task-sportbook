export type Operation<T> = { key: string; body: T };

export function saveOperation<T>(name: string, operation: Operation<T>): void {
  sessionStorage.setItem(name, JSON.stringify(operation));
}

export function loadOperation<T>(name: string): Operation<T> | null {
  const stored = sessionStorage.getItem(name);
  if (stored === null) {
    return null;
  }

  try {
    const value: unknown = JSON.parse(stored);
    if (
      typeof value !== "object" ||
      value === null ||
      Array.isArray(value) ||
      !("key" in value) ||
      typeof value.key !== "string" ||
      !value.key ||
      !("body" in value) ||
      typeof value.body !== "object" ||
      value.body === null ||
      Array.isArray(value.body)
    ) {
      return null;
    }

    return value as Operation<T>;
  } catch {
    return null;
  }
}

export function clearOperation(name: string): void {
  sessionStorage.removeItem(name);
}
