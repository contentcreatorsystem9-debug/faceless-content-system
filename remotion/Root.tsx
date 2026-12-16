import { Composition } from "remotion";
import { GRAPHICS_LAYER, layerFrames, type GraphicsLayerProps } from "../lib/graphics-layer";
import { CaptionsLayer } from "./CaptionsLayer";
import { StyleTemplate, TEMPLATE_SIZE, type StyleTemplateProps } from "./StyleTemplate";
import { StudioReel, STUDIO_SIZE, type StudioReelProps } from "./studio/StudioReel";
import { TemplateReel, type TemplateReelProps } from "./templates/TemplateReel";

// Remotion entry: one composition, the transparent captions layer. Real props
// come from lib/graphics-layer.ts buildGraphicsLayerProps (word timings from
// speech-to-text); these defaults only let the Remotion Studio open it.

const SAMPLE: GraphicsLayerProps = {
  width: GRAPHICS_LAYER.width,
  height: GRAPHICS_LAYER.band.height,
  band_top_y: GRAPHICS_LAYER.band.top,
  fps: GRAPHICS_LAYER.fps,
  duration_s: 3,
  highlight_colour: "#FFD400",
  text_colour: "#FFFFFF",
  outline_colour: "#000000",
  font_family: "Anton",
  font_file: "Anton-Regular.ttf",
  font_size: 104,
  line_height: 1.2,
  outline_px: 8,
  shadow_px: 3,
  uppercase: true,
  text_bottom_y: 1500,
  side_margin_px: 140,
  pop_s: GRAPHICS_LAYER.pop_s,
  pop_scale: GRAPHICS_LAYER.pop_scale,
  page_fade_s: GRAPHICS_LAYER.page_fade_s,
  pages: [
    {
      start_s: 0,
      end_s: 3,
      scale: 1,
      lines: [
        [
          { text: "Stop", start_s: 0.1, end_s: 0.5 },
          { text: "scrolling!", start_s: 0.5, end_s: 1.2 },
        ],
        [
          { text: "Watch", start_s: 1.4, end_s: 1.8 },
          { text: "this", start_s: 1.8, end_s: 2.4 },
        ],
      ],
    },
  ],
};

// Style previews (npm run style:templates); real props come from scripts/style-templates.ts.
const TEMPLATE_SAMPLE: StyleTemplateProps = {
  kit: "professional",
  duration_s: 6,
  tag: "LEGAL TIP",
  role_label: "Lawyer",
  headline: "3 things after a car accident",
  headline_key: "accident",
  pages: [
    "Call the police first then take photos".split(" ").map((text, i) => ({ text, start_s: 0.3 + i * 0.4, end_s: 0.7 + i * 0.4 })),
  ],
  caption_style: "small_box",
  scenes: [
    { type: "full_face", start_s: 0, end_s: 2.6, punch_in: false },
    { type: "face_card", start_s: 2.6, end_s: 4, text: "Call the police", punch_in: true },
    { type: "end_card", start_s: 4, end_s: 6, punch_in: false },
  ],
  broll: {},
  face: null,
  name: "Your name",
  handle: "@yourhandle",
  cta: "Follow for more",
};

// The 10 template previews (npm run templates:preview); real props come from scripts/templates-preview.ts.
const REEL_SAMPLE: TemplateReelProps = {
  template: "neon_documentary",
  duration_s: 4,
  face: null,
  media: {},
  words: "Airbnb bhi shuru kiya".split(" ").map((text, i) => ({ text, start_s: 0.3 + i * 0.4, end_s: 0.7 + i * 0.4 })),
  scenes: [
    { kind: "face", start_s: 0, end_s: 2, giant: { text: "AIRBNB", at_s: 0.3 } },
    { kind: "split", start_s: 2, end_s: 4, shape: "diagonal", icon: "users", keyword: { text: "RENT", at_s: 2.5 } },
  ],
  name: "Zain",
  role: "Business coach",
  handle: "@yourhandle",
};

// Studio Pop (remotion/studio/StudioReel.tsx); real props come from lib/studio-layout.ts.
const STUDIO_SAMPLE: StudioReelProps = {
  duration_s: 4,
  person: null,
  face: null,
  media: {},
  beats: [{ start: 0, end: 4, els: [{ kind: "big", text: "STUDIO", y: 700, size: 230, tone: "gloss", at: 0.2 }] }],
  whips: [],
  washes: [],
  shots: [{ start: 0, scale: 1 }],
  zooms: [],
  words: "Studio Pop jaisa andaaz".split(" ").map((text, i) => ({ text, start_s: 0.3 + i * 0.4, end_s: 0.7 + i * 0.4 })),
  quiet: [],
  name: "Zain",
  role: "Business coach",
};

export function RemotionRoot() {
  return (
    <>
    <Composition
      id="StyleTemplate"
      component={StyleTemplate}
      width={TEMPLATE_SIZE.width}
      height={TEMPLATE_SIZE.height}
      fps={TEMPLATE_SIZE.fps}
      durationInFrames={Math.ceil(TEMPLATE_SAMPLE.duration_s * TEMPLATE_SIZE.fps)}
      defaultProps={TEMPLATE_SAMPLE}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.duration_s * TEMPLATE_SIZE.fps) })}
    />
    <Composition
      id="StudioReel"
      component={StudioReel}
      width={STUDIO_SIZE.width}
      height={STUDIO_SIZE.height}
      fps={STUDIO_SIZE.fps}
      durationInFrames={Math.ceil(STUDIO_SAMPLE.duration_s * STUDIO_SIZE.fps)}
      defaultProps={STUDIO_SAMPLE}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.duration_s * STUDIO_SIZE.fps) })}
    />
    <Composition
      id="TemplateReel"
      component={TemplateReel}
      width={TEMPLATE_SIZE.width}
      height={TEMPLATE_SIZE.height}
      fps={TEMPLATE_SIZE.fps}
      durationInFrames={Math.ceil(REEL_SAMPLE.duration_s * TEMPLATE_SIZE.fps)}
      defaultProps={REEL_SAMPLE}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.duration_s * TEMPLATE_SIZE.fps) })}
    />
    <Composition
      id="CaptionsLayer"
      component={CaptionsLayer}
      width={GRAPHICS_LAYER.width}
      height={GRAPHICS_LAYER.band.height}
      fps={GRAPHICS_LAYER.fps}
      durationInFrames={layerFrames(SAMPLE)}
      defaultProps={SAMPLE}
      calculateMetadata={({ props }) => ({ durationInFrames: layerFrames(props), height: props.height })}
    />
    </>
  );
}
