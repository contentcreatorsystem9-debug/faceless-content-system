import type { CSSProperties } from "react";
import { AbsoluteFill, Freeze, interpolate, OffthreadVideo, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { headTransform, type FacePlacement, TEMPLATE_FPS as FPS, TEMPLATE_H as H, TEMPLATE_W as W, type FontName, type TemplateId, type VideoTemplate } from "../../lib/templates";

// The closing brand card of a template video (owner, 11 Dec 2026): after the last word the speaker's
// STILL picture (a moment where they are not talking, lib/templates.ts stillMomentS) fills the screen,
// blurs and darkens, and the card comes in on top: the same still picture in a circle with a ring in
// the template's colours, the name, the role and a "Follow for more" pill. Each template has its own
// look. Something always moves (slow zoom, the turning ring, the pill's pulse), so Gate 4's frozen-
// frames check passes. Drawn by TemplateReel in the last EDIT.end_card_s seconds.

export type EndCardProps = {
  tpl: VideoTemplate;
  face: { src: string; duration_s: number } | null;
  /** The moment of the face video to show (seconds). */
  stillS: number;
  /** Where the face really is (lib/face-find.ts) + the team's nudge. */
  place?: FacePlacement;
  name: string;
  role: string;
  handle: string;
};

type Ring = "glow" | "sticker" | "thin" | "solid" | "gold" | "marker" | "double";
type Pill = "solid" | "sticker" | "outline" | "marker" | "bubble";
type Look = { light: boolean; ring: Ring; pill: Pill; font: FontName; upper: boolean; nameColour?: string; badge?: boolean };

const LOOKS: Record<TemplateId, Look> = {
  neon_documentary: { light: false, ring: "glow", pill: "solid", font: "Anton", upper: true },
  bold_pop: { light: false, ring: "sticker", pill: "sticker", font: "Anton", upper: true },
  clean_minimal: { light: true, ring: "thin", pill: "solid", font: "Poppins SemiBold", upper: false, nameColour: "#111111" },
  corporate_pro: { light: false, ring: "solid", pill: "solid", font: "Poppins ExtraBold", upper: false, badge: true },
  luxury_gold: { light: false, ring: "gold", pill: "outline", font: "Serif", upper: true },
  breaking_news: { light: false, ring: "solid", pill: "solid", font: "Poppins ExtraBold", upper: true },
  notebook: { light: true, ring: "marker", pill: "marker", font: "Poppins ExtraBold", upper: false, nameColour: "#1D1D1D" },
  split_story: { light: false, ring: "double", pill: "bubble", font: "Poppins ExtraBold", upper: false },
  podcast_clip: { light: false, ring: "glow", pill: "solid", font: "Anton", upper: true },
  studio_pop: { light: true, ring: "thin", pill: "solid", font: "Poppins ExtraBold", upper: false, nameColour: "#111114" },
  black_studio: { light: false, ring: "glow", pill: "solid", font: "Poppins ExtraBold", upper: false },
};

/** The circle: centre and radius (px on the 1080x1920 frame). */
const CX = 540;
const CY = 790;
const R = 225;
/** How the face sits in the circle: zoom and where the head point lands (below the centre: shoulders show). */
const FACE_SCALE = 0.7;
const FACE_DROP = 45;

const clamp01 = (frame: number, from: number, to: number) => interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const fontOf = (font: FontName): string => (font === "Serif" ? "Georgia, 'Liberation Serif', 'Times New Roman', serif" : font);
/** True for a light colour (dark text on it reads better). */
const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
};
const onColour = (hex: string) => (isLight(hex) ? "#111111" : "#FFFFFF");

/** The face video stopped at one moment (no lips moving). */
export function StillFace({ face, stillS, style }: { face: EndCardProps["face"]; stillS: number; style?: CSSProperties }) {
  if (!face) return <div style={{ width: W, height: H, background: "linear-gradient(180deg,#3a4150,#1d222b)", ...style }} />;
  return (
    <Freeze frame={Math.max(0, Math.round(stillS * FPS))}>
      <OffthreadVideo src={staticFile(face.src)} muted style={{ width: W, height: H, objectFit: "cover", ...style }} />
    </Freeze>
  );
}

function RingArt({ look, tpl, frame }: { look: Look; tpl: VideoTemplate; frame: number }) {
  const c = tpl.colours;
  const draw = easeOut(clamp01(frame, 8, 26));
  const turn = frame * 1.6;
  const size = 2 * R + 80;
  const mid = size / 2;
  const r = R + 16;
  const length = 2 * Math.PI * r;
  const stroke = (colour: string, width: number, extra: CSSProperties = {}) => (
    <circle cx={mid} cy={mid} r={r} fill="none" stroke={colour} strokeWidth={width} strokeLinecap="round" strokeDasharray={length} strokeDashoffset={length * (1 - draw)} transform={`rotate(-90 ${mid} ${mid})`} style={extra} />
  );
  const box: CSSProperties = { position: "absolute", left: CX - mid, top: CY - mid, width: size, height: size, overflow: "visible" };
  switch (look.ring) {
    case "glow":
      return (
        <svg width={size} height={size} style={box}>
          {stroke(c.accent, 10, { filter: `drop-shadow(0 0 14px ${c.accent}) drop-shadow(0 0 30px ${c.accent})` })}
          <circle cx={mid} cy={mid} r={r + 26} fill="none" stroke={c.accent2} strokeWidth={4} strokeDasharray="6 22" opacity={draw * 0.9} transform={`rotate(${turn} ${mid} ${mid})`} />
        </svg>
      );
    case "sticker":
      return (
        <svg width={size} height={size} style={box}>
          <circle cx={mid + 14} cy={mid + 14} r={r} fill="none" stroke="#111" strokeWidth={30} opacity={draw} />
          <circle cx={mid} cy={mid} r={r} fill="none" stroke="#111" strokeWidth={30} opacity={draw} />
          {stroke(c.accent, 16)}
          <circle cx={mid} cy={mid} r={r + 34} fill="none" stroke={c.accent2} strokeWidth={8} strokeDasharray="2 26" strokeLinecap="round" opacity={draw} transform={`rotate(${-turn} ${mid} ${mid})`} />
        </svg>
      );
    case "thin":
      return (
        <svg width={size} height={size} style={box}>
          <circle cx={mid} cy={mid} r={r - 6} fill="none" stroke="#FFFFFF" strokeWidth={10} opacity={draw} />
          {stroke(c.accent, 5)}
          <circle cx={mid + r * Math.cos(((turn - 90) * Math.PI) / 180)} cy={mid + r * Math.sin(((turn - 90) * Math.PI) / 180)} r={9} fill={c.accent} opacity={draw} />
        </svg>
      );
    case "gold":
      return (
        <svg width={size} height={size} style={box}>
          <defs>
            <linearGradient id="endGold" gradientTransform={`rotate(${turn})`} gradientUnits="objectBoundingBox">
              <stop offset="0" stopColor="#F7E7A1" />
              <stop offset="0.5" stopColor={c.accent} />
              <stop offset="1" stopColor={c.accent2} />
            </linearGradient>
          </defs>
          {stroke("url(#endGold)", 8, { filter: "drop-shadow(0 4px 14px rgba(0,0,0,0.7))" })}
          <circle cx={mid} cy={mid} r={r + 20} fill="none" stroke={c.accent} strokeWidth={1.5} opacity={draw * 0.8} />
        </svg>
      );
    case "marker": {
      // A hand-drawn loop in marker yellow (a little off-round), drawn on like a pen.
      const points = Array.from({ length: 49 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2.08 - Math.PI / 2;
        const wobble = r + 8 * Math.sin(i * 1.7) + 6;
        return `${mid + wobble * Math.cos(a)},${mid + wobble * Math.sin(a)}`;
      });
      const pathLength = 2.1 * Math.PI * (r + 10);
      return (
        <svg width={size} height={size} style={{ ...box, transform: `rotate(${-3 + Math.sin(frame / 12)}deg)` }}>
          <polyline points={points.join(" ")} fill="none" stroke={c.accent} strokeWidth={22} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={pathLength} strokeDashoffset={pathLength * (1 - draw)} opacity={0.95} />
        </svg>
      );
    }
    case "double":
      return (
        <svg width={size} height={size} style={box}>
          {stroke(c.accent, 10)}
          <circle cx={mid} cy={mid} r={r + 24} fill="none" stroke={c.accent2} strokeWidth={6} strokeDasharray="40 24" opacity={draw} transform={`rotate(${turn} ${mid} ${mid})`} />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} style={box}>
          {stroke(c.accent, 12)}
          <circle cx={mid} cy={mid} r={r + 24} fill="none" stroke={c.accent} strokeWidth={3} strokeDasharray="4 18" opacity={draw * 0.8} transform={`rotate(${turn} ${mid} ${mid})`} />
        </svg>
      );
  }
}

function FollowPill({ look, tpl, frame }: { look: Look; tpl: VideoTemplate; frame: number }) {
  const { fps } = useVideoConfig();
  const c = tpl.colours;
  const pop = spring({ frame: frame - 22, fps, config: { damping: 11, stiffness: 160 } });
  const pulse = 1 + 0.035 * Math.sin(Math.max(0, frame - 32) / 4.5);
  const base: CSSProperties = { fontFamily: "Poppins ExtraBold", fontSize: 50, padding: "18px 56px", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 18 };
  const plus = (colour: string) => (
    <svg width={40} height={40} viewBox="0 0 24 24">
      <path d="M12 4v16M4 12h16" stroke={colour} strokeWidth={3.6} strokeLinecap="round" />
    </svg>
  );
  let style: CSSProperties;
  let text = onColour(c.accent);
  switch (look.pill) {
    case "sticker":
      style = { ...base, fontFamily: "Anton", fontSize: 58, textTransform: "uppercase", background: c.accent, color: "#111", border: "7px solid #111", boxShadow: "10px 10px 0 #111", transform: "rotate(-3deg)" };
      text = "#111";
      break;
    case "outline":
      style = { ...base, fontFamily: fontOf("Serif"), fontSize: 44, letterSpacing: 6, textTransform: "uppercase", color: c.accent, border: `2px solid ${c.accent}`, background: "rgba(0,0,0,0.55)" };
      text = c.accent;
      break;
    case "marker":
      style = { ...base, color: "#1D1D1D", background: c.accent, transform: "rotate(-2deg)", boxShadow: "0 8px 18px rgba(0,0,0,0.18)", borderRadius: 8 };
      text = "#1D1D1D";
      break;
    case "bubble":
      style = { ...base, color: "#101418", background: "#FFFFFF", borderRadius: 60, boxShadow: `0 0 0 7px ${c.accent}` };
      text = "#101418";
      break;
    default:
      style = { ...base, color: text, background: c.accent, borderRadius: 80, boxShadow: look.ring === "glow" ? `0 0 22px ${c.accent}, 0 12px 30px rgba(0,0,0,0.45)` : "0 12px 30px rgba(0,0,0,0.35)" };
  }
  return (
    <div style={{ position: "absolute", left: W / 2, top: 1395, transform: `translate(-50%, -50%) scale(${Math.max(0, pop) * pulse})` }}>
      <div style={style}>
        {plus(text)}
        Follow for more
      </div>
    </div>
  );
}

export function EndCard({ tpl, face, place, stillS, name, role, handle }: EndCardProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const look = LOOKS[tpl.id];
  const c = tpl.colours;
  const settle = easeOut(clamp01(frame, 0, 14));
  // Background: the still picture, sharp at first (the speaker simply stops), then blurred and tinted.
  const zoom = 1 + 0.06 * settle + 0.0012 * frame;
  const tint = look.light ? `rgba(${hexRgb(c.bg)},${0.8 * settle})` : `rgba(0,0,0,${0.55 * settle})`;
  const glow = look.light ? null : `radial-gradient(circle at ${CX}px ${CY}px, ${c.accent}${alpha(0.28 * settle)} 0px, transparent 520px)`;
  const pop = spring({ frame: frame - 5, fps, config: { damping: 13, stiffness: 150 } });
  // The measured face (and the team's nudge) fills the circle like the designed one.
  const head = headTransform({ x: R, y: R + FACE_DROP, scale: FACE_SCALE }, place, { x0: 0, y0: 0, x1: 2 * R, y1: 2 * R });
  const rise = (start: number) => {
    const t = easeOut(clamp01(frame, start, start + 10));
    return { opacity: t, transform: `translateY(${(1 - t) * 40}px)` };
  };
  const nameColour = look.nameColour ?? "#FFFFFF";
  const letter = look.font === "Anton" ? 0.5 : look.font === "Serif" ? 0.78 : 0.62;
  const nameSize = Math.min(look.font === "Anton" ? 104 : 84, 900 / Math.max(1, name.length * letter));
  const nameStyle: CSSProperties = {
    fontFamily: fontOf(look.font),
    fontSize: nameSize,
    lineHeight: 1.1,
    color: nameColour,
    textTransform: look.upper ? "uppercase" : "none",
    letterSpacing: look.font === "Serif" ? 8 : look.font === "Anton" ? 2 : 0,
    textAlign: "center",
    whiteSpace: "nowrap",
    ...(look.ring === "sticker" ? { WebkitTextStroke: "10px #111", paintOrder: "stroke fill", textShadow: "8px 8px 0 #111" } : {}),
    ...(look.ring === "gold" ? { background: `linear-gradient(180deg,#F7E7A1,${c.accent} 55%,${c.accent2})`, WebkitBackgroundClip: "text", color: "transparent" } : {}),
    ...(!look.light && look.ring !== "sticker" && look.ring !== "gold" ? { textShadow: "0 6px 24px rgba(0,0,0,0.6)" } : {}),
  };
  const roleText = [role, handle].filter(Boolean).join("  ·  ");
  const roleStyle: CSSProperties =
    look.ring === "gold"
      ? { fontFamily: fontOf("Serif"), fontSize: 34, letterSpacing: 10, textTransform: "uppercase", color: c.accent }
      : look.light
        ? { fontFamily: "Poppins SemiBold", fontSize: 36, color: look.nameColour, padding: "6px 26px", border: `3px solid ${c.accent}`, borderRadius: 40 }
        : { fontFamily: "Poppins SemiBold", fontSize: 36, color: onColour(look.ring === "double" || look.badge ? c.accent2 : c.accent), background: look.ring === "double" || look.badge ? c.accent2 : c.accent, padding: "6px 26px", borderRadius: look.ring === "sticker" ? 0 : 40 };

  return (
    <AbsoluteFill style={{ background: c.bg, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, filter: `blur(${26 * settle}px)` }}>
        <StillFace face={face} stillS={stillS} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: tint }} />
      {glow ? <AbsoluteFill style={{ background: glow }} /> : null}

      {/* The circle with the still face. */}
      <div style={{ position: "absolute", left: CX - R, top: CY - R, width: 2 * R, height: 2 * R, transform: `scale(${Math.max(0, pop)})` }}>
        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", overflow: "hidden", background: "#2b2f3a", boxShadow: "0 24px 60px rgba(0,0,0,0.45)" }}>
          <div style={{ position: "absolute", left: head.left, top: head.top, width: W, height: H, transform: `scale(${head.scale})`, transformOrigin: "0 0" }}>
            <StillFace face={face} stillS={stillS} />
          </div>
        </div>
        {look.badge ? (
          <div style={{ position: "absolute", right: 18, bottom: 18, width: 86, height: 86, borderRadius: 43, background: c.accent, border: `7px solid ${c.bg}`, display: "flex", alignItems: "center", justifyContent: "center", opacity: clamp01(frame, 18, 24) }}>
            <svg width={46} height={46} viewBox="0 0 24 24">
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke={c.bg} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        ) : null}
      </div>
      <RingArt look={look} tpl={tpl} frame={frame} />
      {look.ring === "marker" ? (
        // A strip of tape holding the photo, like the notebook's notes.
        <div style={{ position: "absolute", left: CX - 90, top: CY - R - 40, width: 180, height: 54, background: "rgba(255,255,255,0.75)", boxShadow: "0 2px 6px rgba(0,0,0,0.15)", transform: `rotate(-6deg) scale(${Math.max(0, pop)})` }} />
      ) : null}

      {/* Name and role. */}
      <div style={{ position: "absolute", left: 0, width: W, top: CY + R + 62, display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
        <div style={{ ...nameStyle, ...rise(12) }}>{name}</div>
        {roleText ? <div style={{ ...roleStyle, ...rise(17) }}>{roleText}</div> : null}
      </div>

      <FollowPill look={look} tpl={tpl} frame={frame} />

    </AbsoluteFill>
  );
}

function hexRgb(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16);
  return `${n >> 16},${(n >> 8) & 255},${n & 255}`;
}

/** A 0..1 opacity as two hex digits (for "#rrggbb" + alpha). */
function alpha(a: number): string {
  return Math.round(Math.max(0, Math.min(1, a)) * 255)
    .toString(16)
    .padStart(2, "0");
}
