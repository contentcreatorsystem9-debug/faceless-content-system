import { additionalFiles, additionalPackages, ffmpeg } from "@trigger.dev/build/extensions/core";
import { puppeteer } from "@trigger.dev/build/extensions/puppeteer";
import { defineConfig } from "@trigger.dev/sdk";
import type { BuildExtension } from "@trigger.dev/build";

/**
 * onnxruntime-node's install script downloads its large CUDA (GPU) files on Linux x64. The worker
 * has no GPU and the CPU files are already in the package, so the download is switched off
 * (ONNXRUNTIME_NODE_INSTALL=skip, read by node_modules/onnxruntime-node/script/install.js). Check on
 * the first deploy that the image log shows no CUDA download.
 */
const onnxruntimeWithoutCuda: BuildExtension = {
  name: "onnxruntimeWithoutCuda",
  onBuildComplete(context) {
    if (context.target === "dev") return;
    context.addLayer({
      id: "onnxruntime-without-cuda",
      image: { instructions: ["ENV ONNXRUNTIME_NODE_INSTALL=skip"] },
      build: { env: { ONNXRUNTIME_NODE_INSTALL: "skip" } },
    });
  },
};

// Background jobs (renders, edits, QA, schedules) run on Trigger.dev.
// Replace the project ref below with yours: Trigger.dev dashboard > your
// project > Project settings. It starts with "proj_" and is not a secret.
export default defineConfig({
  project: "proj_jhdkwttfovsdwgohzkxf",
  dirs: ["./trigger"],
  maxDuration: 300, // seconds; long jobs (edits) set their own limit
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1_000,
      maxTimeoutInMs: 10_000,
      factor: 2,
      randomize: true,
    },
  },
  build: {
    // ffmpeg + ffprobe for the clip checks (and Phase 4 edits). The extension
    // sets FFMPEG_PATH and FFPROBE_PATH, which lib/clip-checks/media.ts reads.
    // (@trigger.dev/build/extensions/core: "Add ffmpeg to the build, and
    // automatically set the FFMPEG_PATH and FFPROBE_PATH environment variables.")
    // Phase 4: additionalFiles copies the caption fonts into the build ("The
    // output paths will match the path of the file, relative to the root of the
    // project"); the edit task reads path.join(process.cwd(), "assets/fonts").
    //
    // Remotion captions layer (owner decision 30 Nov 2026, docs/REMOTION-PLAN.md;
    // UNTESTED until the first deploy, which needs the Trigger.dev card):
    // - puppeteer() installs Google Chrome in the image and sets PUPPETEER_EXECUTABLE_PATH,
    //   which lib/graphics-render.ts passes to Remotion as its browser;
    // - the Remotion entry (remotion/**) and the lib files it imports are copied as source,
    //   because Remotion bundles them with webpack at run time;
    // - the Remotion packages and React stay external (installed in the image, not bundled):
    //   they ship native binaries and their own bundler.
    extensions: [
      ffmpeg(),
      additionalFiles({
        files: [
          "./assets/fonts/**",
          "./assets/models/**",
          "./remotion/**",
          "./lib/graphics-layer.ts",
          "./lib/captions.ts",
          "./lib/plain-error.ts",
          "./lib/style-kits.ts",
          "./lib/templates.ts",
          "./lib/studio-background.ts",
          "./lib/studio-blocks.ts",
          "./lib/qa/script-letters.ts",
          "./tsconfig.json",
        ],
      }),
      // Installed by name: the Remotion bundle runs in its own process from a text script
      // (lib/remotion-bundle.ts), so the build cannot see that these are needed.
      // The face finder (lib/face-find.ts, 11 Dec 2026) is plain JavaScript (TensorFlow.js on the
      // CPU); installed, not bundled, so its own files stay where it looks for them. Its model is in
      // assets/models/face (additionalFiles above).
      additionalPackages({
        packages: [
          "@remotion/bundler@4.0.544",
          "remotion@4.0.544",
          "react@19.3.0",
          "react-dom@19.3.0",
          "zod@4.6.7",
          "@vladmandic/face-api@1.7.15",
          "@tensorflow/tfjs@4.22.0",
          "@tensorflow/tfjs-backend-wasm@4.22.0",
          // Studio Pop speaker cut-out (lib/cutout.ts, 16 Dec 2026): MODNet on the CPU. Native
          // binaries, so installed and kept external; its model is assets/models/modnet.
          "onnxruntime-node@1.31.1",
        ],
      }),
      onnxruntimeWithoutCuda,
      puppeteer(),
    ],
    external: ["remotion", "@remotion/bundler", "@remotion/renderer", "react", "react-dom", "@vladmandic/face-api", "@tensorflow/tfjs", "@tensorflow/tfjs-backend-wasm", "onnxruntime-node"],
    // Our lib/ files start with `import "server-only"`, which throws unless the
    // "react-server" condition is on (server-only/package.json maps it to an
    // empty file). BuildConfig.conditions: "Add custom conditions to the esbuild
    // build" (@trigger.dev/core v3/config.d.ts). Check the first deploy log.
    conditions: ["react-server"],
  },
});
