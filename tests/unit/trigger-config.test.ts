import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import config from "@/trigger.config";

// Rowan's decision 1: trigger.config.ts gains ONLY the ffmpeg build extension
// and the "react-server" condition (so `import "server-only"` resolves to
// server-only's empty.js inside tasks instead of throwing).
// Owner decision 30 Nov 2026 (docs/REMOTION-PLAN.md): plus Chrome (puppeteer) and
// the Remotion sources/externals for the animated captions layer. Tell Rowan.

describe("trigger.config.ts", () => {
  it("keeps the project ref, task folder and limits", () => {
    expect(config.project).toBe("proj_jhdkwttfovsdwgohzkxf");
    expect(config.dirs).toEqual(["./trigger"]);
    expect(config.maxDuration).toBe(300);
    expect(config.retries?.default?.maxAttempts).toBe(3);
  });

  it("adds the ffmpeg build extension (sets FFMPEG_PATH and FFPROBE_PATH) and copies the caption fonts", () => {
    // Phase 4 part A: additionalFiles copies assets/fonts into the build so the
    // edit task finds them at path.join(process.cwd(), "assets/fonts").
    expect(config.build?.extensions?.map((e) => e.name)).toEqual(["ffmpeg", "additionalFiles", "additionalPackages", "onnxruntimeWithoutCuda", "PuppeteerExtension"]);
  });

  it("Remotion: every lib file the Remotion bundle loads at run time is copied into the build", () => {
    // Remotion bundles remotion/ with webpack INSIDE the task, so the lib files it imports (and
    // theirs, except type-only imports) must be in additionalFiles.
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
    // Any depth of "../" (remotion/templates/ imports "../../lib/templates") or "@/".
    const runtimeImports = (source: string) =>
      [...source.matchAll(/^import (?!type )[^;]*?from "(?:(?:\.\.\/)+|@\/)lib\/([\w/-]+)"/gm)].map((m) => `lib/${m[1]}.ts`);
    const needed = new Set<string>();
    // Every .ts/.tsx under remotion/, sub-folders included (7 Dec 2026: remotion/templates/ was missed).
    const remotionFiles = (readdirSync(path.join(process.cwd(), "remotion"), { recursive: true }) as string[])
      .map((f) => f.replaceAll("\\", "/"))
      .filter((f) => /\.tsx?$/.test(f));
    const queue = remotionFiles.flatMap((f) => runtimeImports(read(`remotion/${f}`)));
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (needed.has(file)) continue;
      needed.add(file);
      queue.push(...runtimeImports(read(file)));
    }
    const configSource = read("trigger.config.ts");
    expect([...needed].sort()).toEqual(["lib/captions.ts", "lib/graphics-layer.ts", "lib/plain-error.ts", "lib/qa/script-letters.ts", "lib/studio-background.ts", "lib/studio-blocks.ts", "lib/style-kits.ts", "lib/templates.ts"]);
    for (const file of needed) expect(configSource).toContain(`"./${file}"`);
  });

  it("Remotion: its packages and React stay external (native binaries, own bundler)", () => {
    expect(config.build?.external).toEqual(expect.arrayContaining(["remotion", "@remotion/bundler", "@remotion/renderer", "react", "react-dom"]));
  });

  it("the face finder (11 Dec 2026): installed by name at the same versions, kept external, its model shipped", () => {
    const source = readFileSync(path.join(process.cwd(), "trigger.config.ts"), "utf8");
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
    for (const name of ["@vladmandic/face-api", "@tensorflow/tfjs", "@tensorflow/tfjs-backend-wasm"]) {
      expect(source).toContain(`"${name}@${String(pkg.dependencies[name]).replace(/^\^/, "")}"`);
      expect(config.build?.external).toContain(name);
    }
    expect(source).toContain(`"./assets/models/**"`);
    expect(existsSync(path.join(process.cwd(), "assets/models/face/tiny_face_detector_model.bin"))).toBe(true);
  });

  it("the Studio Pop cut-out (16 Dec 2026): onnxruntime installed at the same version, external, no CUDA download, MODNet shipped", () => {
    const source = readFileSync(path.join(process.cwd(), "trigger.config.ts"), "utf8");
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
    expect(source).toContain(`"onnxruntime-node@${pkg.dependencies["onnxruntime-node"]}"`);
    expect(config.build?.external).toContain("onnxruntime-node");
    expect(source).toContain("ENV ONNXRUNTIME_NODE_INSTALL=skip");
    expect(existsSync(path.join(process.cwd(), "assets/models/modnet/model.onnx"))).toBe(true);
  });

  it("Remotion: the packages only its own process loads are installed by name", () => {
    // First live edit (3 Dec 2026): "Cannot find module '@remotion/bundler'" on the server.
    const source = readFileSync(path.join(process.cwd(), "trigger.config.ts"), "utf8");
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
    for (const name of ["@remotion/bundler", "remotion", "react", "react-dom"]) expect(source).toContain(`"${name}@${pkg.dependencies[name]}"`);
    expect(source).toContain(`"zod@`);
    // Remotion reads tsconfig.json to compile the templates; without it: "React is not defined".
    expect(source).toContain(`"./tsconfig.json"`);
  });

  it("adds the react-server condition so server-only does not throw in tasks", () => {
    expect(config.build?.conditions).toEqual(["react-server"]);
  });
});
