export function normalizeAmount(input: string): string | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input);
  if (!match || !/[1-9]/.test(input)) {
    return null;
  }

  const integer = match[1]!.replace(/^0+(?=\d)/, "");

  return `${integer}.${(match[2] ?? "").padEnd(2, "0")}`;
}
