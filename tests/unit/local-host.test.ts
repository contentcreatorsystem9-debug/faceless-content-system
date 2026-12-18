import dns from "node:dns";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pinLocalhost } from "@/lib/local-host";

const lookup = (host: string, options?: dns.LookupOptions) =>
  new Promise<{ error: unknown; address: unknown; family: unknown }>((resolve) => {
    try {
      const done = (error: unknown, address: unknown, family?: unknown) => resolve({ error, address, family });
      if (options) dns.lookup(host, options, done as never);
      else dns.lookup(host, done as never);
    } catch (thrown) {
      resolve({ error: thrown, address: undefined, family: undefined });
    }
  });

describe("localhost needs no lookup (Remotion fetches its media from http://localhost)", () => {
  it("answers localhost with 127.0.0.1 in every lookup shape, and passes other names on", async () => {
    pinLocalhost();
    pinLocalhost(); // safe twice: wraps only once
    expect(await lookup("localhost")).toEqual({ error: null, address: "127.0.0.1", family: 4 });
    expect(await lookup("LOCALHOST", { family: 0 })).toEqual({ error: null, address: "127.0.0.1", family: 4 });
    expect(await lookup("localhost", { all: true })).toMatchObject({ error: null, address: [{ address: "127.0.0.1", family: 4 }] });
    // Any other name still goes to the real lookup (in tests: the network guard refuses it).
    const other = await lookup("example.com");
    expect(String((other.error as Error | null)?.message)).toContain("network disabled in tests: example.com");
  });

  it("every Remotion render pins it first", () => {
    const source = readFileSync("lib/scenes-render.ts", "utf8");
    const render = source.slice(source.indexOf("async function renderComposition"));
    expect(render.indexOf("pinLocalhost()")).toBeGreaterThan(0);
    expect(render.indexOf("pinLocalhost()")).toBeLessThan(render.indexOf("renderMedia({"));
  });
});
