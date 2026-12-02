import "server-only";
import { execFile } from "node:child_process";

// Builds a Remotion bundle in its OWN Node process (2 Dec 2026). Our background worker runs with
// the "react-server" export condition (trigger.config.ts, for `server-only`), and under it
// @remotion/bundler dies on import ("Remotion requires React.createContext"), so every scenes
// video silently fell back to the plain edit. A fresh process without that condition bundles
// fine; selectComposition and renderMedia (@remotion/renderer) work in the worker as they are.

const MARK = "__SERVE_URL__";
const BUNDLE_TIMEOUT_MS = 180_000;

/** The script the child runs: plain CommonJS, no TypeScript, so any Node can run it. */
const CHILD = `
const [entryPoint, publicDir, root] = process.argv.slice(1);
const { bundle } = require("@remotion/bundler");
bundle({
  entryPoint,
  publicDir,
  // The same "@/" alias as remotion/webpack-alias.ts.
  webpackOverride: (config) => {
    const alias = config.resolve && config.resolve.alias;
    return { ...config, resolve: { ...config.resolve, alias: { ...(alias && !Array.isArray(alias) ? alias : {}), "@": root } } };
  },
}).then(
  (url) => process.stdout.write("\\n${MARK}" + url + "\\n"),
  (error) => { process.stderr.write(String((error && error.stack) || error)); process.exit(1); },
);
`;

/** NODE_OPTIONS without any export condition (`--conditions=x`, `--conditions x`, `-C x`). */
export function withoutConditions(nodeOptions: string | undefined): string {
  return (nodeOptions ?? "")
    .replace(/(^|\s)(--conditions(=|\s+)|-C\s+)[^\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The folder of the finished bundle (the "serve URL" Remotion renders from). */
export function bundleRemotion(input: { entryPoint: string; publicDir: string; root?: string; timeoutMs?: number }): Promise<string> {
  const root = input.root ?? process.cwd();
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ["-e", CHILD, input.entryPoint, input.publicDir, root],
      {
        cwd: root,
        env: { ...process.env, NODE_OPTIONS: withoutConditions(process.env.NODE_OPTIONS) },
        timeout: input.timeoutMs ?? BUNDLE_TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const url = stdout.split("\n").find((line) => line.startsWith(MARK))?.slice(MARK.length).trim();
        if (!error && url) return resolve(url);
        reject(new Error(`Remotion bundle failed: ${(stderr || error?.message || "no bundle path").slice(0, 600)}`));
      },
    );
  });
}
