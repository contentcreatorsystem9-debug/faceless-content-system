import dns from "node:dns";

/**
 * "localhost" answered as 127.0.0.1 without asking the system's resolver.
 *
 * Remotion serves the video's media (stock clips, the cut-out) from its own small server on
 * 127.0.0.1 and fetches them back as http://localhost:<port>/…. On the Trigger worker that name
 * once could not be looked up for long enough that all of Remotion's own retries failed
 * ("getaddrinfo ENOTFOUND localhost", 18 Dec 2026), and the whole Studio Pop drawing fell back to
 * the plain edit. "localhost" never needs a lookup: it is always this machine. Every other name is
 * passed on unchanged. Safe to call more than once.
 */
const PINNED = Symbol.for("faceless.localhost-pinned");
type Lookup = typeof dns.lookup;

export function pinLocalhost(): void {
  const current = dns.lookup as Lookup & { [PINNED]?: true };
  if (current[PINNED]) return;
  const original = current;
  const pinned = function lookup(hostname: string, ...rest: unknown[]) {
    const callback = rest[rest.length - 1];
    if (typeof callback !== "function" || String(hostname).toLowerCase() !== "localhost") {
      return (original as (...args: unknown[]) => unknown).call(dns, hostname, ...rest);
    }
    const options = rest.length > 1 ? rest[0] : undefined;
    const all = typeof options === "object" && options !== null && (options as { all?: boolean }).all === true;
    const done = callback as (error: NodeJS.ErrnoException | null, address: unknown, family?: number) => void;
    // Like the real lookup, the answer comes after the call returns.
    process.nextTick(() => (all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4)));
    return undefined;
  } as unknown as Lookup & { [PINNED]?: true };
  pinned[PINNED] = true;
  dns.lookup = pinned;
}
