// `npm run remotion:sample`: renders the Remotion captions layer once on the
// laptop (scripts/remotion-sample.ts) into ../logs/remotion-sample/. Run by hand
// only; never part of `npm test`. No network guard here on purpose: Remotion
// renders through a local (localhost) bundle server and a headless Chrome.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": root,
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["scripts/remotion-sample.ts", "scripts/style-templates.ts", "scripts/templates-media.ts", "scripts/templates-preview.ts", "scripts/studio-preview.ts"],
    testTimeout: 30 * 60_000,
  },
});
