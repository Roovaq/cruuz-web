/** Resolve one explicit API origin. Never send business credentials to a guessed host. */
export function resolveBusinessApiOrigin(primary?: string, fallback?: string, development = false): string | null {
  const values = [primary, fallback].map(value => value?.trim()).filter(Boolean) as string[];
  if (!values.length) return null;
  try {
    const origins = values.map(value => {
      const url = new URL(value);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
          (url.protocol !== "https:" && !(development && local && url.protocol === "http:"))) throw new Error("Invalid API origin");
      if (local && !development) throw new Error("Local API origin outside development");
      return url.origin;
    });
    return new Set(origins).size === 1 ? origins[0] : null;
  } catch {
    return null;
  }
}

export const BUSINESS_API_ORIGIN = resolveBusinessApiOrigin(
  process.env.NEXT_PUBLIC_CRUUZ_API_URL,
  process.env.NEXT_PUBLIC_API_BASE_URL,
  process.env.NODE_ENV === "development"
);
