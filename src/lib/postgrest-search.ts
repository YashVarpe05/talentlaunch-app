export function safePostgrestSearchTerm(value: unknown, maxLength = 120): string | null {
  const text = String(value ?? "")
    .normalize("NFKC")
    .replace(/[^A-Za-z0-9@_+:|\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
  return text || null;
}
