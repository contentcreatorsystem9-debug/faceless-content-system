import { useEffect, useState, type CSSProperties } from "react";
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Img,
  interpolate,
  Loop,
  OffthreadVideo,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  headTransform,
  type FacePlacement,
  type Box,
  clipBox,
  SPLIT_GEOMETRY,
  TEMPLATE_FPS as FPS,
  TEMPLATE_H as H,
  TEMPLATE_W as W,
  VIDEO_TEMPLATES,
  withColour,
  type FontName,
  type TemplateId,
  type TemplateScene,
  type VideoTemplate,
} from "../../lib/templates";
import { EndCard } from "./EndCard";
import { TemplateIcon } from "./TemplateIcon";

// One reel in one of the 10 templates (lib/templates.ts). Scenes are face scenes or split scenes;
// each split uses its own shape (diagonal, slant, corner window, corner circle, side by side, three
// parts, V, slanted band). On top: the template's frame (film grain, ticker, letterbox...), the
// self-drawing icons, the boxed keyword, a giant word or year, the name tag, the Follow button and
// the captions. Silent: the preview script adds the voice and the sound effects with FFmpeg.

export type TemplateWord = { text: string; start_s: number; end_s: number };

export type TemplateReelProps = {
  template: TemplateId;
  /** The brand's own colour (#RRGGBB) in place of the template's accent; absent = as designed. */
  colour?: string;
  duration_s: number;
  /** The speaker (a HeyGen render); null = a drawn stand-in. */
  face: { src: string; duration_s: number } | null;
  /** Clip label → file in the public folder (still: a photo, shown with a slow zoom). */
  media: Record<string, { src: string; duration_s: number; still?: boolean }>;
  words: TemplateWord[];
  scenes: TemplateScene[];
  name: string;
  role: string;
  handle: string;
  /** When the pointer presses Follow (the word "follow" is said). */
  follow_at_s?: number;
  /** Words on the moving news line (Breaking News). */
  ticker?: string;
  /**
   * The closing brand card (owner, 11 Dec 2026; EndCard.tsx): from start_s (the end of the voice) to
   * duration_s, with the speaker's still picture taken at still_s (a moment between words).
   */
  end_card?: { start_s: number; still_s: number };
  /** Where the face really is + the team's nudge (lib/face-find.ts, re-edit box); absent = as designed. */
  face_place?: FacePlacement;
};

const f = (s: number) => Math.round(s * FPS);
const clamp01 = (frame: number, from: number, to: number) => interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
/** True for a light colour (dark text on it reads better). */
const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
};
// Serif: Georgia on Windows/Mac; on the Linux worker Chrome brings Liberation Serif (fonts-liberation).
const fontOf = (font: FontName): string => (font === "Serif" ? "Georgia, 'Liberation Serif', 'Times New Roman', serif" : font);

function useFonts(files: { family: string; file: string }[]): void {
  const [handle] = useState(() => delayRender("Loading template fonts"));
  useEffect(() => {
    Promise.all(files.map(({ family, file }) => new FontFace(family, `url(${staticFile(`fonts/${file}`)})`).load().then((x) => document.fonts.add(x))))
      .catch(() => undefined)
      .finally(() => continueRender(handle));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle]);
}

// ---------------------------------------------------------------------------
// Pictures
// ---------------------------------------------------------------------------

/** The speaker, its head placed at `head`; the clip runs on the reel's clock whatever scene shows it. */
function FacePic({
  face,
  startFrame,
  head,
  place,
  cover,
}: {
  face: TemplateReelProps["face"];
  startFrame: number;
  head: { x: number; y: number; scale: number };
  place?: FacePlacement;
  /** The region's outline box: the picture always fills it. */
  cover?: Box;
}) {
  const t = headTransform(head, place, cover);
  return (
    <div style={{ position: "absolute", left: t.left, top: t.top, width: W, height: H, transform: `scale(${t.scale})`, transformOrigin: "0 0" }}>
      {face ? (
        <Sequence from={-startFrame}>
          <Loop durationInFrames={Math.max(1, Math.floor(face.duration_s * FPS))}>
            <OffthreadVideo src={staticFile(face.src)} muted style={{ width: W, height: H, objectFit: "cover" }} />
          </Loop>
        </Sequence>
      ) : (
        <AbsoluteFill style={{ background: "linear-gradient(180deg,#3a4150,#1d222b)" }}>
          <div style={{ position: "absolute", left: 375, top: 490, width: 330, height: 440, borderRadius: "50%", background: "#c9a48a" }} />
          <div style={{ position: "absolute", left: 160, top: 930, width: 760, height: 990, borderRadius: "380px 380px 0 0", background: "#2b2f3a" }} />
        </AbsoluteFill>
      )}
    </div>
  );
}

function Broll({ clip, box }: { clip: { src: string; duration_s: number; still?: boolean } | undefined; box: { x: number; y: number; w: number; h: number } }) {
  const frame = useCurrentFrame();
  const zoom = interpolate(frame, [0, 5 * FPS], [1.04, 1.13], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, overflow: "hidden", background: "#222" }}>
      {clip?.still ? (
        <Img src={staticFile(clip.src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom})` }} />
      ) : clip ? (
        <Loop durationInFrames={Math.max(1, Math.floor(clip.duration_s * FPS) - 1)}>
          <OffthreadVideo src={staticFile(clip.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom})` }} />
        </Loop>
      ) : (
        <div style={{ width: "100%", height: "100%", background: "linear-gradient(135deg,#2d3340,#5a6070)" }} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

function Seams({ scene, tpl }: { scene: TemplateScene; tpl: VideoTemplate }) {
  const frame = useCurrentFrame();
  const geometry = SPLIT_GEOMETRY[scene.shape!];
  const draw = clamp01(frame, 2, 14);
  const width = Math.max(tpl.seam, geometry.outline ? 5 : 0);
  if (width === 0) return null;
  const neon = tpl.icons === "neon";
  const glow = neon ? `drop-shadow(0 0 6px ${tpl.colours.accent}) drop-shadow(0 0 18px ${tpl.colours.accent})` : "drop-shadow(0 4px 10px rgba(0,0,0,0.45))";
  const strokes = (d: string) => (
    <>
      {tpl.frame === "pop" ? <path d={d} pathLength={1} fill="none" stroke="#111" strokeWidth={width + 12} strokeDasharray={1} strokeDashoffset={1 - draw} strokeLinejoin="round" /> : null}
      <path d={d} pathLength={1} fill="none" stroke={tpl.colours.accent} strokeWidth={width} strokeDasharray={1} strokeDashoffset={1 - draw} strokeLinejoin="round" strokeLinecap="round" />
    </>
  );
  const o = geometry.outline;
  return (
    <svg width={W} height={H} style={{ position: "absolute", inset: 0, filter: glow }}>
      {geometry.seams.map((line, i) => (
        <g key={i}>{strokes(`M ${line.map(([x, y]) => `${x} ${y}`).join(" L ")}`)}</g>
      ))}
      {o?.kind === "rect"
        ? strokes(`M ${o.x + o.r} ${o.y} H ${o.x + o.w - o.r} A ${o.r} ${o.r} 0 0 1 ${o.x + o.w} ${o.y + o.r} V ${o.y + o.h - o.r} A ${o.r} ${o.r} 0 0 1 ${o.x + o.w - o.r} ${o.y + o.h} H ${o.x + o.r} A ${o.r} ${o.r} 0 0 1 ${o.x} ${o.y + o.h - o.r} V ${o.y + o.r} A ${o.r} ${o.r} 0 0 1 ${o.x + o.r} ${o.y} Z`)
        : null}
      {o?.kind === "circle" ? strokes(`M ${o.cx - o.r} ${o.cy} a ${o.r} ${o.r} 0 1 0 ${2 * o.r} 0 a ${o.r} ${o.r} 0 1 0 ${-2 * o.r} 0`) : null}
    </svg>
  );
}

function SplitScene({ scene, props, tpl, startFrame }: { scene: TemplateScene; props: TemplateReelProps; tpl: VideoTemplate; startFrame: number }) {
  const frame = useCurrentFrame();
  const geometry = SPLIT_GEOMETRY[scene.shape!];
  // The picture slides in for the "slide" templates; the speaker never moves (owner rule).
  const slide = tpl.transition === "slide" ? interpolate(frame, [0, 10], [-220, 0], { extrapolateRight: "clamp", easing: (t) => 1 - (1 - t) ** 3 }) : 0;
  return (
    <AbsoluteFill style={{ background: tpl.colours.bg }}>
      {geometry.regions.map((region, i) => (
        <div key={i} style={{ position: "absolute", inset: 0, clipPath: region.clip === "none" ? undefined : region.clip }}>
          {region.show === "face" ? (
            <FacePic face={props.face} startFrame={startFrame} head={region.head} place={props.face_place} cover={clipBox(region.clip)} />
          ) : (
            <div style={{ position: "absolute", inset: 0, transform: `translateX(${region.show === "broll2" ? -slide : slide}px)` }}>
              <Broll clip={props.media[(region.show === "broll2" ? scene.broll2 : scene.broll) ?? ""]} box={region.box} />
            </div>
          )}
        </div>
      ))}
      <Seams scene={scene} tpl={tpl} />
    </AbsoluteFill>
  );
}

function FaceScene({ props, startFrame }: { props: TemplateReelProps; startFrame: number }) {
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <FacePic face={props.face} startFrame={startFrame} head={{ x: 540, y: 720, scale: 1 }} />
    </AbsoluteFill>
  );
}

/** The change from one scene to the next, drawn over the first frames of a scene. */
function Transition({ tpl, index }: { tpl: VideoTemplate; index: number }) {
  const frame = useCurrentFrame();
  if (index === 0) return null;
  const c = tpl.colours;
  switch (tpl.transition) {
    case "flash":
      return <AbsoluteFill style={{ background: "#FFFFFF", opacity: interpolate(frame, [0, 6], [0.85, 0], { extrapolateRight: "clamp" }) }} />;
    case "fade":
      return <AbsoluteFill style={{ background: tpl.frame === "letterbox" ? "#000" : c.bg, opacity: interpolate(frame, [0, 9], [1, 0], { extrapolateRight: "clamp" }) }} />;
    case "swipe": {
      const x = interpolate(frame, [0, 9], [0, W * 1.3], { extrapolateRight: "clamp" });
      return frame < 10 ? <div style={{ position: "absolute", top: 0, left: x - W * 0.3, width: W * 0.6, height: H, background: c.accent, transform: "skewX(-12deg)", borderLeft: "16px solid #111" }} /> : null;
    }
    case "glitch": {
      if (frame > 6) return null;
      const bars = [0, 1, 2, 3, 4].map((i) => ({ top: ((i * 397 + frame * 211) % 1800) + 40, h: 30 + ((i * 53 + frame * 17) % 90), colour: i % 2 ? c.accent : c.accent2 }));
      return (
        <AbsoluteFill style={{ mixBlendMode: "screen" }}>
          {bars.map((b, i) => (
            <div key={i} style={{ position: "absolute", left: (i % 2 ? -40 : 40) + 0, top: b.top, width: W, height: b.h, background: b.colour, opacity: 0.55 }} />
          ))}
        </AbsoluteFill>
      );
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Words on screen: keyword box, giant word, name tag, follow button
// ---------------------------------------------------------------------------

function Keyword({ text, tpl, x, y }: { text: string; tpl: VideoTemplate; x: number; y: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 170 } });
  const draw = clamp01(frame, 0, 12);
  const c = tpl.colours;
  const room = 2 * Math.min(x, W - x) - 60;
  const size = Math.min(92, room / (text.length * 0.56));
  const base: CSSProperties = { position: "absolute", left: x, top: y, transform: `translate(-50%, -50%) scale(${0.7 + 0.3 * pop})`, whiteSpace: "nowrap", fontSize: size, lineHeight: 1.1 };
  switch (tpl.keyword) {
    case "red_box":
    case "neon_box": {
      const colour = c.accent2;
      const neon = tpl.keyword === "neon_box";
      return (
        <div style={{ ...base, fontFamily: "Anton", color: "#FFFFFF", textTransform: "uppercase", padding: "10px 34px", textShadow: neon ? `0 0 16px ${c.accent}` : "0 4px 12px rgba(0,0,0,0.7)" }}>
          {/* The box draws itself left to right. */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              border: `8px solid ${colour}`,
              clipPath: `inset(0 ${100 - draw * 100}% 0 0)`,
              boxShadow: neon ? `0 0 14px ${colour}, inset 0 0 14px ${colour}` : "0 6px 16px rgba(0,0,0,0.5)",
              transform: neon ? undefined : "rotate(-1.5deg)",
            }}
          />
          {text}
        </div>
      );
    }
    case "sticker":
      return <div style={{ ...base, fontFamily: "Anton", textTransform: "uppercase", color: c.onAccent ?? "#111", background: c.accent, border: "7px solid #111", boxShadow: "10px 10px 0 #111", padding: "6px 30px", transform: `${base.transform} rotate(-4deg)` }}>{text}</div>;
    case "underline":
      return (
        <div style={{ ...base, fontFamily: "Poppins SemiBold", color: "#FFFFFF", textShadow: "0 3px 14px rgba(0,0,0,0.6)", fontSize: size * 0.8 }}>
          {text}
          <div style={{ height: 8, marginTop: 6, width: `${draw * 100}%`, background: c.accent, borderRadius: 4 }} />
        </div>
      );
    case "box":
      return <div style={{ ...base, fontFamily: "Poppins ExtraBold", color: "#FFF", fontSize: size * 0.78, background: c.accent2, borderLeft: `14px solid ${c.accent}`, padding: "12px 30px", boxShadow: "0 10px 30px rgba(0,0,0,0.45)" }}>{text}</div>;
    case "gold":
      return (
        <div style={{ ...base, fontFamily: fontOf("Serif"), color: c.accent, letterSpacing: 6, textTransform: "uppercase", fontSize: size * 0.7, textShadow: "0 2px 14px rgba(0,0,0,0.8)", textAlign: "center", background: "rgba(0,0,0,0.55)", padding: "12px 30px" }}>
          <div style={{ height: 2, background: c.accent, width: `${draw * 100}%`, margin: "0 auto 10px" }} />
          {text}
          <div style={{ height: 2, background: c.accent, width: `${draw * 100}%`, margin: "10px auto 0" }} />
        </div>
      );
    case "news":
      return (
        <div style={{ ...base, display: "flex", fontFamily: "Poppins ExtraBold", fontSize: size * 0.72, textTransform: "uppercase", boxShadow: "0 10px 30px rgba(0,0,0,0.5)" }}>
          <span style={{ background: "#FFF", color: c.accent, padding: "10px 18px" }}>●</span>
          <span style={{ background: c.accent, color: c.onAccent ?? "#FFF", padding: "10px 26px" }}>{text}</span>
        </div>
      );
    case "marker":
      return (
        <div style={{ ...base, fontFamily: "Poppins ExtraBold", color: "#1d1d1d", fontSize: size * 0.8, padding: "4px 22px", background: "rgba(255,253,244,0.95)", transform: `${base.transform} rotate(-2deg)` }}>
          <div style={{ position: "absolute", left: 10, top: "52%", height: "42%", width: `calc(${draw * 100}% - 20px)`, background: c.accent, opacity: 0.85, borderRadius: 6 }} />
          <span style={{ position: "relative" }}>{text}</span>
        </div>
      );
    default:
      return <div style={{ ...base, fontFamily: "Poppins ExtraBold", fontSize: size * 0.75, color: c.onAccent ?? "#111", background: c.accent, padding: "8px 30px", borderRadius: 60 }}>{text}</div>;
  }
}

function Giant({ text, tpl, x, y }: { text: string; tpl: VideoTemplate; x: number; y: number }) {
  const frame = useCurrentFrame();
  const slam = interpolate(frame, [0, 6], [1.35, 1], { extrapolateRight: "clamp" });
  const c = tpl.colours;
  const room = 2 * Math.min(x, W - x) - 40;
  // How wide one letter is (in font sizes): Anton is narrow, the serif with its spacing is wide.
  const letter = tpl.heading === "Anton" ? 0.5 : tpl.heading === "Serif" ? 0.86 : 0.7;
  const size = Math.min(260, (room - 70) / (text.length * letter));
  const base: CSSProperties = { position: "absolute", left: x, top: y, transform: `translate(-50%, -50%) scale(${slam})`, whiteSpace: "nowrap", fontSize: size, lineHeight: 1, opacity: clamp01(frame, 0, 3) };
  switch (tpl.id) {
    case "bold_pop":
      return <div style={{ ...base, fontFamily: "Anton", color: c.accent, WebkitTextStroke: "12px #111", paintOrder: "stroke fill", textShadow: "12px 12px 0 #111", transform: `${base.transform} rotate(-5deg)` }}>{text}</div>;
    case "clean_minimal":
      return <div style={{ ...base, fontFamily: "Poppins SemiBold", color: "#FFF", letterSpacing: 8, fontSize: size * 0.8, textShadow: "0 6px 26px rgba(0,0,0,0.55)" }}>{text}</div>;
    case "luxury_gold":
      return <div style={{ ...base, fontFamily: fontOf("Serif"), fontSize: size, letterSpacing: 14, background: `linear-gradient(180deg,#F7E7A1,${c.accent} 55%,${c.accent2})`, WebkitBackgroundClip: "text", color: "transparent", filter: "drop-shadow(0 4px 16px rgba(0,0,0,0.8))" }}>{text}</div>;
    case "breaking_news":
      return <div style={{ ...base, fontFamily: "Poppins ExtraBold", fontSize: size * 0.72, color: c.onAccent ?? "#FFF", background: c.accent, padding: "6px 30px", boxShadow: "0 12px 30px rgba(0,0,0,0.5)" }}>{text}</div>;
    case "notebook":
      return <div style={{ ...base, fontFamily: "Poppins ExtraBold", fontSize: size * 0.8, color: "#1d1d1d", background: "rgba(255,253,244,0.95)", padding: "4px 26px", transform: `${base.transform} rotate(-3deg)`, boxShadow: `0 0 0 6px ${c.accent}` }}>{text}</div>;
    case "corporate_pro":
      return <div style={{ ...base, fontFamily: "Poppins ExtraBold", fontSize: size * 0.8, color: "#FFF", borderBottom: `14px solid ${c.accent}`, textShadow: "0 6px 20px rgba(0,0,0,0.6)" }}>{text}</div>;
    case "split_story":
      return <div style={{ ...base, fontFamily: "Poppins ExtraBold", fontSize: size * 0.82, color: c.accent, WebkitTextStroke: "8px #101418", paintOrder: "stroke fill", textShadow: "0 8px 24px rgba(0,0,0,0.5)" }}>{text}</div>;
    case "podcast_clip":
      return <div style={{ ...base, fontFamily: "Anton", color: c.accent2, textShadow: "0 8px 26px rgba(0,0,0,0.7)" }}>{text}</div>;
    default:
      // Neon Documentary: the big yellow word of Sir's reel.
      return <div style={{ ...base, fontFamily: "Anton", color: c.accent, textShadow: "0 10px 34px rgba(0,0,0,0.75)" }}>{text}</div>;
  }
}

function NameTag({ props, tpl }: { props: TemplateReelProps; tpl: VideoTemplate }) {
  const frame = useCurrentFrame();
  const inX = interpolate(frame, [0, 10], [-560, 0], { extrapolateRight: "clamp", easing: (t) => 1 - (1 - t) ** 3 });
  const light = tpl.frame === "paper";
  return (
    <div style={{ position: "absolute", left: 60 + inX, top: 1230, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ fontFamily: fontOf(tpl.heading), fontSize: 54, color: light ? "#1d1d1d" : "#FFF", background: light ? "rgba(255,253,244,0.95)" : "rgba(0,0,0,0.6)", padding: "6px 24px", borderLeft: `10px solid ${tpl.colours.accent}` }}>{props.name}</div>
      <div style={{ alignSelf: "flex-start", fontFamily: "Poppins SemiBold", fontSize: 32, color: isLight(tpl.colours.accent) ? "#111" : "#FFF", background: tpl.colours.accent, padding: "4px 20px" }}>{props.role}</div>
    </div>
  );
}

/** The Follow button: it appears, the pointer comes in and presses it as "follow" is said. */
function FollowButton({ tpl, pressFrame }: { tpl: VideoTemplate; pressFrame: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const appear = spring({ frame, fps, config: { damping: 12 } });
  const pressed = frame >= pressFrame;
  const press = pressed ? interpolate(frame - pressFrame, [0, 3, 7], [1, 0.9, 1], { extrapolateRight: "clamp" }) : 1;
  const pointer = interpolate(frame, [pressFrame - 14, pressFrame], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: (t) => 1 - (1 - t) ** 2 });
  const c = tpl.colours;
  const neon = tpl.icons === "neon";
  return (
    <div style={{ position: "absolute", left: W / 2, top: 1250, transform: `translate(-50%, -50%) scale(${appear * press})` }}>
      <div
        style={{
          fontFamily: "Poppins ExtraBold",
          fontSize: 56,
          padding: "18px 56px",
          borderRadius: 80,
          color: pressed ? "#111" : "#FFF",
          background: pressed ? c.accent : "rgba(0,0,0,0.55)",
          border: `5px solid ${c.accent}`,
          boxShadow: neon ? `0 0 18px ${c.accent}, 0 0 40px ${c.accent}` : "0 12px 30px rgba(0,0,0,0.45)",
          whiteSpace: "nowrap",
        }}
      >
        {pressed ? "Following ✓" : "+ Follow"}
      </div>
      {/* The pointer comes from the lower right. */}
      <svg viewBox="0 0 24 24" width={90} height={90} style={{ position: "absolute", left: 230 + (1 - pointer) * 260, top: 40 + (1 - pointer) * 240, opacity: pointer > 0 ? 1 : 0, filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.6))" }}>
        <path d="M5 3 L19 12 L12.5 13.4 L16 20.5 L13.3 21.7 L9.8 14.6 L5 19 Z" fill="#FFF" stroke="#111" strokeWidth={1.4} strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** Icon, giant word and keyword stacked around the scene's free spot. */
function SceneWords({ scene, tpl, spot, room, isHook }: { scene: TemplateScene; tpl: VideoTemplate; spot: { x: number; y: number }; room: number; isHook: boolean }) {
  const giant = scene.giant ? 230 : 0;
  const keyword = scene.keyword ? 120 : 0;
  const rest = giant + keyword + (giant && keyword ? 30 : 0);
  // No room for all three: the icon goes first.
  const icon = scene.icon && rest + 190 + (rest ? 30 : 0) <= room ? 190 : 0;
  const parts = [icon, giant, keyword].filter(Boolean);
  const total = parts.reduce((a, b) => a + b, 0) + 30 * Math.max(0, parts.length - 1);
  let top = spot.y - total / 2;
  const iconY = top + icon / 2;
  if (icon) top += icon + 30;
  const giantY = top + giant / 2;
  if (giant) top += giant + 30;
  const keywordY = top + keyword / 2;
  const at = (s: number) => f(s - scene.start_s);
  return (
    <>
      {icon && scene.icon ? <TemplateIcon name={scene.icon} look={tpl.icons} colour={tpl.colours.accent} size={180} x={spot.x} y={iconY} delay={isHook ? 6 : 4} /> : null}
      {scene.giant ? (
        <Sequence from={Math.max(0, at(scene.giant.at_s))} layout="none">
          <Giant text={scene.giant.text} tpl={tpl} x={spot.x} y={giantY} />
        </Sequence>
      ) : null}
      {scene.keyword ? (
        <Sequence from={Math.max(0, at(scene.keyword.at_s))} layout="none">
          <Keyword text={scene.keyword.text} tpl={tpl} x={spot.x} y={keywordY} />
        </Sequence>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Frames (the template's dress around every scene)
// ---------------------------------------------------------------------------

function Frame({ tpl, props }: { tpl: VideoTemplate; props: TemplateReelProps }) {
  const frame = useCurrentFrame();
  const c = tpl.colours;
  switch (tpl.frame) {
    case "film":
      return (
        <AbsoluteFill>
          <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(255,170,60,0.08), rgba(0,90,120,0.10))", mixBlendMode: "overlay" }} />
          <svg width={W} height={H} style={{ position: "absolute", inset: 0, opacity: 0.09, mixBlendMode: "overlay" }}>
            <filter id="grain">
              <feTurbulence type="fractalNoise" baseFrequency={0.9} numOctaves={2} seed={frame % 9} />
            </filter>
            <rect width={W} height={H} filter="url(#grain)" />
          </svg>
          <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)" }} />
        </AbsoluteFill>
      );
    case "synth":
      return (
        <AbsoluteFill>
          <AbsoluteFill style={{ background: `linear-gradient(180deg, ${c.accent2}22, rgba(18,7,38,0.0) 40%, ${c.accent}1f)`, mixBlendMode: "screen" }} />
          <AbsoluteFill style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.16) 0px, rgba(0,0,0,0.16) 2px, transparent 2px, transparent 5px)" }} />
        </AbsoluteFill>
      );
    case "pop":
      return (
        <AbsoluteFill style={{ boxShadow: `inset 0 0 0 18px #111, inset 0 0 0 26px ${c.accent}` }}>
          <div style={{ position: "absolute", left: 50, top: 70, fontFamily: "Anton", fontSize: 44, color: c.onAccent ?? "#111", background: c.accent, border: "6px solid #111", padding: "2px 22px", transform: "rotate(-4deg)", boxShadow: "8px 8px 0 #111" }}>{props.handle}</div>
        </AbsoluteFill>
      );
    case "corporate":
      return (
        <AbsoluteFill>
          <div style={{ position: "absolute", left: 0, top: 0, width: W, height: 150, background: "linear-gradient(180deg, rgba(10,26,51,0.92), rgba(10,26,51,0))" }} />
          <div style={{ position: "absolute", left: 50, top: 50, display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ width: 66, height: 66, borderRadius: 14, background: c.accent, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Poppins ExtraBold", fontSize: 40, color: c.onAccent ?? "#0A1A33" }}>{props.name.slice(0, 1)}</div>
            <div style={{ fontFamily: "Poppins Bold", fontSize: 34, color: "#FFF", letterSpacing: 3 }}>{props.name.toUpperCase()} · {props.role.toUpperCase()}</div>
          </div>
        </AbsoluteFill>
      );
    case "letterbox":
      return (
        <AbsoluteFill>
          {[0, H - 130].map((top) => (
            <div key={top} style={{ position: "absolute", left: 0, top, width: W, height: 130, background: "#000", borderTop: top ? `2px solid ${c.accent}` : undefined, borderBottom: top ? undefined : `2px solid ${c.accent}` }} />
          ))}
          <div style={{ position: "absolute", left: 0, top: H - 92, width: W, textAlign: "center", fontFamily: fontOf("Serif"), fontSize: 34, letterSpacing: 10, color: c.accent }}>{props.handle.toUpperCase()}</div>
        </AbsoluteFill>
      );
    case "ticker": {
      const text = `${props.ticker ?? ""}   •   `.repeat(4);
      const x = -((frame * 6) % 1400);
      const blink = Math.floor(frame / 15) % 2 === 0;
      return (
        <AbsoluteFill>
          <div style={{ position: "absolute", left: 50, top: 70, display: "flex", alignItems: "center", gap: 12, background: c.accent, padding: "8px 22px", fontFamily: "Poppins ExtraBold", fontSize: 34, color: c.onAccent ?? "#FFF" }}>
            <div style={{ width: 18, height: 18, borderRadius: 9, background: "#FFF", opacity: blink ? 1 : 0.3 }} /> LIVE
          </div>
          <div style={{ position: "absolute", left: 0, top: H - 120, width: W, height: 120, background: "#FFF", overflow: "hidden" }}>
            <div style={{ position: "absolute", left: 300 + x, top: 30, whiteSpace: "nowrap", fontFamily: "Poppins Bold", fontSize: 44, color: "#111" }}>{text}</div>
            <div style={{ position: "absolute", left: 0, top: 0, height: 120, width: 280, background: c.accent, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Poppins ExtraBold", fontSize: 40, color: c.onAccent ?? "#FFF" }}>BREAKING</div>
          </div>
        </AbsoluteFill>
      );
    }
    case "paper":
      return (
        <AbsoluteFill style={{ boxShadow: `inset 0 0 0 30px ${c.bg}, inset 0 0 0 34px #d8cdb2` }}>
          <div style={{ position: "absolute", left: 60, top: 70, fontFamily: "Poppins ExtraBold", fontSize: 38, color: c.onAccent ?? "#1d1d1d", background: c.accent, padding: "6px 24px", transform: "rotate(-3deg)", boxShadow: "0 6px 14px rgba(0,0,0,0.2)" }}>Notes ✎</div>
        </AbsoluteFill>
      );
    case "waveform": {
      const bars = 28;
      return (
        <AbsoluteFill>
          <div style={{ position: "absolute", left: 50, top: 70, display: "flex", alignItems: "center", gap: 14, background: "rgba(0,0,0,0.6)", border: `3px solid ${c.accent}`, borderRadius: 60, padding: "8px 26px", fontFamily: "Poppins Bold", fontSize: 32, color: "#FFF" }}>
            <div style={{ width: 18, height: 18, borderRadius: 9, background: c.accent, opacity: Math.floor(frame / 15) % 2 ? 0.35 : 1 }} /> PODCAST · EP 12
          </div>
          <div style={{ position: "absolute", left: 140, top: H - 170, width: W - 280, height: 100, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            {Array.from({ length: bars }, (_, i) => {
              const h = 18 + Math.abs(Math.sin(frame / 3.2 + i * 1.7) * Math.cos(frame / 7 + i * 0.6)) * 82;
              return <div key={i} style={{ width: 12, height: h, borderRadius: 6, background: i % 3 ? c.accent : c.accent2 }} />;
            })}
          </div>
        </AbsoluteFill>
      );
    }
    case "none":
      return <div style={{ position: "absolute", left: 0, top: H - 90, width: W, textAlign: "center", fontFamily: "Poppins SemiBold", fontSize: 30, color: "rgba(255,255,255,0.85)", textShadow: "0 2px 8px rgba(0,0,0,0.6)" }}>{props.handle}</div>;
    default:
      return null;
  }
}

/** Split Story: a big chapter number as each split scene opens. */
function Chapter({ n, tpl }: { n: number; tpl: VideoTemplate }) {
  const frame = useCurrentFrame();
  const show = interpolate(frame, [0, 6, 40, 50], [0, 1, 1, 0], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 50, top: 60, fontFamily: "Poppins ExtraBold", fontSize: 120, color: "transparent", WebkitTextStroke: `4px ${tpl.colours.accent}`, opacity: show }}>
      {String(n).padStart(2, "0")}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Captions
// ---------------------------------------------------------------------------

/** Pages of up to `max` words; a new page at a scene change or a pause. */
export function captionPages(words: TemplateWord[], scenes: TemplateScene[], max: number): TemplateWord[][] {
  const pages: TemplateWord[][] = [];
  const sceneOf = (t: number) => scenes.findIndex((s) => t >= s.start_s && t < s.end_s);
  for (const word of words) {
    const page = pages.at(-1);
    const last = page?.at(-1);
    if (!page || !last || page.length >= max || word.start_s - last.end_s > 0.3 || sceneOf(word.start_s) !== sceneOf(last.start_s)) pages.push([word]);
    else page.push(word);
  }
  return pages;
}

function Captions({ props, tpl, y }: { props: TemplateReelProps; tpl: VideoTemplate; y: number }) {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const max = tpl.caption === "big_center" ? 2 : tpl.caption === "sticker" || tpl.caption === "neon_glow" ? 3 : 4;
  const pages = captionPages(props.words, props.scenes, max);
  const page = pages.find((p, i) => t >= p[0]!.start_s - 0.05 && t < (pages[i + 1]?.[0]!.start_s ?? p.at(-1)!.end_s + 0.6) - 0.05 && t < p.at(-1)!.end_s + 0.6);
  if (!page) return null;
  const c = tpl.colours;
  const pageFrame = frame - f(page[0]!.start_s);
  const enter = interpolate(pageFrame, [0, 4], [0.85, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const active = (w: TemplateWord) => t >= w.start_s && t < w.end_s + 0.05;

  const wordStyle = (w: TemplateWord): CSSProperties => {
    const on = active(w);
    switch (tpl.caption) {
      case "serif_chip":
        return { color: on ? c.accent : "#FFF" };
      case "neon_glow":
        return { color: on ? c.accent : "#FFF", textShadow: on ? `0 0 6px ${c.accent}88, 0 4px 12px rgba(0,0,0,0.95)` : `0 0 8px ${c.accent2}88, 0 4px 10px rgba(0,0,0,0.9)` };
      case "sticker":
        return on ? { color: c.onAccent ?? "#111", background: c.accent, padding: "0 14px", transform: "rotate(-3deg)", display: "inline-block", WebkitTextStroke: "0px", border: "6px solid #111" } : {};
      case "clean":
        return { borderBottom: `6px solid ${on ? c.accent : "transparent"}` };
      case "box":
        return { color: on ? c.accent : "#FFF" };
      case "gold_serif":
        return { color: on ? c.accent : "#FFF" };
      case "news":
        return on ? { background: c.accent, color: c.onAccent ?? "#FFF", padding: "0 10px" } : {};
      case "marker":
        return on ? { background: `linear-gradient(180deg, transparent 45%, ${c.accent} 45%, ${c.accent} 92%, transparent 92%)` } : {};
      case "bubble":
        return { color: on ? c.accent2 : "#101418" };
      case "big_center":
        return { color: on ? c.accent : "#FFF" };
      default:
        return {};
    }
  };

  const box: Record<string, CSSProperties> = {
    serif_chip: { fontFamily: fontOf("Serif"), fontSize: 66, color: "#FFF", background: "rgba(0,0,0,0.82)", padding: "10px 28px", borderRadius: 16 },
    neon_glow: { fontFamily: "Anton", fontSize: 98, textTransform: "uppercase", color: "#FFF", WebkitTextStroke: "5px #120726", paintOrder: "stroke fill" },
    sticker: { fontFamily: "Anton", fontSize: 100, textTransform: "uppercase", color: "#FFF", WebkitTextStroke: "11px #111", paintOrder: "stroke fill" },
    clean: { fontFamily: "Poppins SemiBold", fontSize: 60, color: "#FFF", textShadow: "0 2px 6px rgba(0,0,0,0.5)", background: "rgba(17,17,17,0.45)", padding: "6px 26px", borderRadius: 14 },
    box: { fontFamily: "Poppins Bold", fontSize: 60, color: "#FFF", background: c.accent2, padding: "8px 26px", borderRadius: 10, boxShadow: "0 10px 26px rgba(0,0,0,0.4)" },
    gold_serif: { fontFamily: fontOf("Serif"), fontStyle: "italic", fontSize: 70, color: "#FFF", textShadow: "0 3px 14px rgba(0,0,0,0.85)" },
    news: { fontFamily: "Poppins Bold", fontSize: 58, color: "#FFF", background: "rgba(13,13,13,0.85)", padding: "8px 24px", borderLeft: `10px solid ${c.accent}` },
    marker: { fontFamily: "Poppins ExtraBold", fontSize: 62, color: "#1d1d1d", background: "rgba(255,253,244,0.95)", padding: "8px 26px", transform: "rotate(-1.5deg)", boxShadow: "0 8px 20px rgba(0,0,0,0.25)" },
    bubble: { fontFamily: "Poppins ExtraBold", fontSize: 64, color: "#101418", background: "#FFF", padding: "10px 32px", borderRadius: 50, boxShadow: `0 0 0 6px ${c.accent}` },
    big_center: { fontFamily: "Anton", fontSize: 150, textTransform: "uppercase", color: "#FFF", textShadow: "0 8px 30px rgba(0,0,0,0.85)" },
  };

  return (
    <div style={{ position: "absolute", left: 80, width: W - 160, top: y, display: "flex", justifyContent: "center", transform: `translateY(-50%) scale(${enter})` }}>
      <div style={{ ...box[tpl.caption], textAlign: "center", lineHeight: 1.25, maxWidth: W - 160 }}>
        {page.map((w, i) => (
          <span key={i}>
            <span style={wordStyle(w)}>{w.text}</span>
            {i < page.length - 1 ? " " : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The reel
// ---------------------------------------------------------------------------

export function TemplateReel(props: TemplateReelProps) {
  useFonts([
    { family: "Anton", file: "Anton-Regular.ttf" },
    { family: "Poppins Bold", file: "Poppins-Bold.ttf" },
    { family: "Poppins ExtraBold", file: "Poppins-ExtraBold.ttf" },
    { family: "Poppins SemiBold", file: "Poppins-SemiBold.ttf" },
  ]);
  const frame = useCurrentFrame();
  const tpl = withColour(VIDEO_TEMPLATES[props.template], props.colour);
  const t = frame / FPS;
  const current = props.scenes.find((s) => t >= s.start_s && t < s.end_s) ?? props.scenes.at(-1)!;
  const captionY = current.kind === "split" ? SPLIT_GEOMETRY[current.shape!].captionY : 1620;
  const ctaScene = props.scenes.find((s) => props.follow_at_s !== undefined && props.follow_at_s >= s.start_s && props.follow_at_s < s.end_s);
  // Captions sit above the ticker / letterbox / waveform.
  const lift = tpl.frame === "ticker" || tpl.frame === "waveform" ? 60 : tpl.frame === "letterbox" ? 40 : 0;
  const card = props.end_card;
  const onCard = card !== undefined && t >= card.start_s;

  return (
    <AbsoluteFill style={{ background: tpl.colours.bg }}>
      {props.scenes.map((scene, i) => {
        const from = f(scene.start_s);
        const length = Math.max(1, f(scene.end_s) - from);
        const spot = scene.kind === "split" ? SPLIT_GEOMETRY[scene.shape!].icon : { x: 540, y: 300 };
        const raise = tpl.frame === "ticker" || tpl.frame === "corporate" || tpl.frame === "waveform" || tpl.frame === "pop" || tpl.frame === "paper" ? 60 : 0;
        return (
          <Sequence key={i} from={from} durationInFrames={length}>
            {scene.kind === "split" ? <SplitScene scene={scene} props={props} tpl={tpl} startFrame={from} /> : <FaceScene props={props} startFrame={from} />}
            <SceneWords scene={scene} tpl={tpl} spot={{ x: spot.x, y: spot.y + (scene.kind === "face" ? raise : 0) }} room={scene.kind === "split" ? SPLIT_GEOMETRY[scene.shape!].room : 560} isHook={i === 0} />
            {i === 0 ? (
              <Sequence from={6} durationInFrames={Math.max(1, length - 6)} layout="none">
                <NameTag props={props} tpl={tpl} />
              </Sequence>
            ) : null}
            {scene === ctaScene ? (
              <Sequence from={Math.max(0, f(props.follow_at_s! - 0.9) - from)} layout="none">
                <FollowButton tpl={tpl} pressFrame={f(props.follow_at_s!) - Math.max(from, f(props.follow_at_s! - 0.9))} />
              </Sequence>
            ) : null}
            {tpl.frame === "chapters" && scene.chapter ? <Chapter n={scene.chapter} tpl={tpl} /> : null}
            <Transition tpl={tpl} index={i} />
          </Sequence>
        );
      })}
      {card ? (
        <Sequence from={f(card.start_s)} layout="none">
          <EndCard tpl={tpl} face={props.face} place={props.face_place} stillS={card.still_s} name={props.name} role={props.role} handle={props.handle} />
        </Sequence>
      ) : null}
      <Frame tpl={tpl} props={props} />
      {onCard ? null : <Captions props={props} tpl={tpl} y={captionY - lift} />}
    </AbsoluteFill>
  );
}
