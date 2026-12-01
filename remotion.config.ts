// Remotion Studio / CLI settings (`npx remotion studio remotion/index.ts`).
// Server renders use the same settings from lib/graphics-render.ts.
import path from "node:path";
import { Config } from "@remotion/cli/config";
import { addAppAlias } from "./remotion/webpack-alias";

// lib/ files import each other as "@/lib/...", like the Next.js app.
Config.overrideWebpackConfig((config) => addAppAlias(config, path.resolve(process.cwd())));

// Fonts are served from assets/ (assets/fonts/*.ttf, the same OFL fonts as the .ass captions).
Config.setPublicDir("./assets");
// Transparent output: PNG frames, VP9 with an alpha channel.
Config.setVideoImageFormat("png");
Config.setPixelFormat("yuva420p");
Config.setCodec("vp9");
