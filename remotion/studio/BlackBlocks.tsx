import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from "remotion";
import { mix } from "../../lib/studio-background";
import { captionPage } from "../../lib/studio-blocks";
import type { StudioEl } from "./StudioReel";

// Black Studio's own pieces (owner, 22 Dec 2026), drawn by StudioReel for `variant: "black"`: letters
// that come and leave one by one, framed picture cards that jump in, tags, a wave of dots, little
// blocks, a burst, the line that brings the side cards, and three cuts (ribbon, falling line, two streaks that meet).
// Everything is drawn here in code in the video's colour; places and times come from
// lib/black-layout.ts. `accent` is the light lime or the client's own colour.

type El<K extends StudioEl["kind"]> = Extract<StudioEl, { kind: K }>;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
const smooth = (v: number) => { const x = clamp01(v); return x * x * (3 - 2 * x); };
function useT(): number {
  const frame = useCurrentFrame();
  return frame / useVideoConfig().fps;
}
const at = (x: number, y: number, extra: CSSProperties = {}): CSSProperties => ({ position: "absolute", left: x, top: y, transform: "translate(-50%, -50%)", ...extra });
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/** The word's colour from its first letter (deep) to its last (bright), like brushed light. */
const along = (accent: string, u: number) => (u < 0.6 ? mix(mix(accent, "#000000", 0.4), accent, u / 0.6) : mix(accent, mix(accent, "#ffffff", 0.45), (u - 0.6) / 0.4));
const letterFill = (accent: string, i: number, n: number): CSSProperties => ({
  backgroundImage: `linear-gradient(100deg, ${along(accent, i / n)}, ${along(accent, (i + 1) / n)})`,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
});

/** A big word: the letters come one after another from the right and leave the same way at `out`. */
export function BlackWord({ el, accent, tempo }: { el: El<"big">; accent: string; tempo: number }) {
  const t = useT();
  const life = t - el.at;
  const letters = [...el.text];
  const n = letters.length;
  const oblique = el.tone === "deep";
  const step = Math.min(0.045, 0.3 / Math.max(1, n)) * tempo;
  const leaveStep = Math.min(0.03, 0.16 / Math.max(1, n));
  const body: CSSProperties = {
    position: "absolute",
    left: (el.x ?? 540) - 700,
    width: 1400,
    top: el.y - el.size * 0.6,
    textAlign: "center",
    fontFamily: oblique ? "HeavyItalic" : "Wide",
    fontStyle: oblique ? "italic" : "normal",
    fontSize: el.size,
    lineHeight: `${el.size * 1.2}px`,
    letterSpacing: oblique ? -el.size * 0.01 : -el.size * 0.045,
    whiteSpace: "nowrap",
    transform: `rotate(${el.tilt ?? 0}deg)${life < 0.3 && el.glow && !oblique ? ` translateY(${((1 - easeOut(life / 0.3)) * el.size * 0.45).toFixed(1)}px)` : ""}`,
  };
  // The glowing word behind the head comes whole: pale and low, it rises into place and lights up.
  const whole = el.glow === true && !oblique;
  const rise = whole ? easeOut(life / 0.3) : 1;
  const flicker = whole && life < 0.5 ? 0.78 + 0.22 * Math.sin(life * 46) : 1;
  const shine = flicker * easeOut(life / 0.35) * (el.out === undefined ? 1 : 1 - clamp01((t - el.out) / 0.2));
  return (
    <>
      {el.glow ? <div style={{ ...body, color: accent, filter: "blur(30px)", opacity: 0.6 * shine }}>{el.text}</div> : null}
      <div style={{ ...body, opacity: Math.max(0, rise), filter: `drop-shadow(0 3px 0 ${mix(accent, "#000000", 0.62)}) drop-shadow(0 16px 24px rgba(0,0,0,0.55))` }}>
        {letters.map((ch, i) => {
          const p = whole ? 1 : easeOut((life - i * step) / (0.26 * tempo));
          const q = el.out === undefined ? 0 : clamp01((t - el.out - i * leaveStep) / 0.12);
          const blur = (1 - p) * 10 + q * 12;
          return (
            <span
              key={i}
              style={{
                ...letterFill(accent, i, n),
                display: "inline-block",
                // Room for the slanted letters, which lean out of their own box (the paint is cut to it).
                ...(oblique ? { padding: "0 0.07em", margin: "0 -0.07em" } : {}),
                opacity: Math.min(1, p * 1.6) * (1 - q),
                transform: `translate(${(1 - p) * el.size * 0.5 + q * el.size * 0.45}px, ${(1 - p) * el.size * 0.32 - q * el.size * 0.1}px) rotate(${(1 - p) * 14}deg) scale(${1 + (1 - p) * 0.25})`,
                filter: blur > 0.5 ? `blur(${blur.toFixed(1)}px)` : undefined,
              }}
            >
              {ch === " " ? "\u00a0" : ch}
            </span>
          );
        })}
      </div>
    </>
  );
}

/** The two-line words across the body: a softer small line, then the strong word sliding in. */
export function ChestWords({ el, accent }: { el: El<"chest">; accent: string }) {
  const t = useT();
  const a = easeOut((t - el.at) / 0.28);
  const b = easeOut((t - el.mainAt) / 0.3);
  const n = el.main.length;
  const topSize = Math.min(el.size * 0.5, 760 / Math.max(1, el.top.length * 0.58));
  // A tight dark edge first: the words must read on a white shirt too.
  const shadow = "drop-shadow(0 0 2px rgba(0,0,0,0.9)) drop-shadow(0 4px 4px rgba(0,0,0,0.75)) drop-shadow(0 0 22px rgba(0,0,0,0.6))";
  return (
    <>
      {el.top ? (
        <div style={at(el.x - 10, el.y - el.size * 0.44 - topSize * 0.45, { fontFamily: "PoppinsXB", fontSize: topSize, letterSpacing: -topSize * 0.03, whiteSpace: "nowrap", color: mix(accent, "#ffffff", 0.45), opacity: a, transform: `translate(-50%, -50%) translateX(${(1 - a) * -160}px)`, filter: `${shadow}${a < 0.97 ? ` blur(${((1 - a) * 14).toFixed(1)}px)` : ""}` })}>
          {el.top}
        </div>
      ) : null}
      <div style={at(el.x, el.y, { fontFamily: "Wide", fontSize: el.size, letterSpacing: -el.size * 0.045, lineHeight: 1.1, whiteSpace: "nowrap", opacity: b, transform: `translate(-50%, -50%) translateX(${(1 - b) * -260}px) scale(${1.12 - 0.12 * b})`, filter: `${shadow}${b < 0.97 ? ` blur(${((1 - b) * 18).toFixed(1)}px)` : ""}` })}>
        {[...el.main].map((ch, i) => <span key={i} style={{ ...letterFill(accent, i, n), display: "inline-block" }}>{ch}</span>)}
      </div>
    </>
  );
}

/** How a framed card stands `life` seconds after it comes: tiny and soft, too big at 0.15 s, home at 0.4 s. */
export function cardJump(life: number): { scale: number; blur: number; turn: number; opacity: number } {
  if (life < 0.15) {
    const p = easeOut(life / 0.15);
    return { scale: 0.4 + 0.8 * p, blur: 14 * (1 - p), turn: -14 + 10 * p, opacity: Math.min(1, life / 0.05) };
  }
  const p = smooth((life - 0.15) / 0.25);
  return { scale: 1.2 - 0.2 * p, blur: 0, turn: -4 + 4 * p, opacity: 1 };
}

/** Picture cards with round corners and a thin frame in the video's colour. */
export function Framed({ el, accent, media }: { el: El<"framed">; accent: string; media: (src: string, style: CSSProperties, from: number) => ReactNode }) {
  const t = useT();
  // The card behind the head leaves in a soft smear with the part.
  const q = el.out === undefined ? 0 : clamp01((t - (el.out - 0.16)) / 0.16);
  return (
    <>
      {el.items.map((it, i) => {
        const life = t - it.at;
        if (life < 0) return null;
        const j = cardJump(life);
        const sway = life > 0.4 ? Math.sin((life - 0.4) * 1.5 + i * 1.4) : 0;
        const blur = j.blur + q * 20;
        return (
          <div
            key={i}
            style={at(it.x + q * 60, it.y + sway * 4, {
              width: it.w,
              height: it.h,
              borderRadius: Math.min(it.w, it.h) * 0.075,
              overflow: "hidden",
              background: "#17171b",
              border: `5px solid ${accent}`,
              boxShadow: `0 24px 50px rgba(0,0,0,0.6), 0 0 26px ${rgba(accent, 0.22)}`,
              opacity: j.opacity * (1 - q),
              transform: `translate(-50%, -50%) rotate(${it.tilt + j.turn + sway * 0.6}deg) scale(${j.scale * (1 + q * 0.15)})`,
              filter: blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : undefined,
            })}
          >
            {media(it.src, { width: "100%", height: "100%", objectFit: "cover", ...(el.mono ? { filter: "grayscale(1) contrast(1.08)" } : {}) }, it.at)}
          </div>
        );
      })}
    </>
  );
}

/** A small tag that shoots in from its side as a streak and stops. */
export function Tag({ el, accent, ink }: { el: El<"tag">; accent: string; ink: string }) {
  const t = useT();
  const p = easeOut((t - el.at) / 0.2);
  const size = el.text.length > 8 ? 28 : 34;
  return (
    <div style={at(el.x, el.y, { background: accent, color: ink, fontFamily: "PoppinsB", fontSize: size, lineHeight: 1, padding: "10px 16px 9px", borderRadius: 11, whiteSpace: "nowrap", opacity: Math.min(1, p * 2), transform: `translate(-50%, -50%) translateX(${(1 - p) * el.side * 380}px) scaleX(${1 + (1 - p) * 2.4})`, filter: p < 0.96 ? `blur(${((1 - p) * 9).toFixed(1)}px)` : undefined, boxShadow: `0 0 22px ${rgba(accent, 0.35)}` })}>
      {el.text}
    </div>
  );
}

/** Rows of dots that open like a wave from behind the speaker and fade as it passes. */
export function DotWave({ el, accent }: { el: El<"dotWave">; accent: string }) {
  const life = useT() - el.at;
  if (life < 0 || life > 0.85) return null;
  const outer = 120 + easeOut(life / 0.45) * 1250;
  const inner = Math.max(0, smooth((life - 0.22) / 0.55) * 1250);
  const mask = `radial-gradient(circle at ${el.x}px ${el.y}px, transparent ${inner}px, black ${inner + 160}px, black ${Math.max(inner + 160, outer - 90)}px, transparent ${Math.max(inner + 170, outer)}px)`;
  return (
    <AbsoluteFill
      style={{
        backgroundImage: `radial-gradient(${rgba(accent, 0.85)} 4px, transparent 4.8px), radial-gradient(${rgba(accent, 0.45)} 3px, transparent 3.8px)`,
        backgroundSize: "44px 44px",
        backgroundPosition: "0 0, 22px 22px",
        WebkitMaskImage: mask,
        maskImage: mask,
        opacity: 0.8 * (1 - clamp01((life - 0.5) / 0.35)),
      }}
    />
  );
}

/** The reference's faint floor: a grid in perspective that slides slowly towards the viewer. */
export function Floor({ el, accent }: { el: El<"floor">; accent: string }) {
  const t = useT();
  const life = t - el.at;
  if (life < 0) return null;
  const show = easeOut(life / 0.5) * clamp01((el.out - t) / 0.25);
  const line = rgba(accent, 0.55);
  const fade = "linear-gradient(180deg, transparent 0%, black 45%, black 80%, transparent 100%)";
  return (
    <div style={{ position: "absolute", left: 0, top: el.y, width: 1080, height: 1920 - el.y, overflow: "hidden", perspective: 520, perspectiveOrigin: "50% 0%", opacity: 0.42 * show, WebkitMaskImage: fade, maskImage: fade }}>
      <div
        style={{
          position: "absolute",
          left: -1500,
          top: 0,
          width: 4080,
          height: 1500,
          transformOrigin: "50% 0%",
          transform: "rotateX(68deg)",
          backgroundImage: `linear-gradient(${line} 3px, transparent 3px), linear-gradient(90deg, ${line} 3px, transparent 3px)`,
          backgroundSize: "120px 120px",
          backgroundPosition: `0 ${(life * 46).toFixed(1)}px`,
        }}
      />
    </div>
  );
}

/**
 * Loose pixels that light up where they are, one here and one there, and go out again. They never
 * travel and never touch each other (owner, 25 Dec 2026: the old chains that ran and turned "look
 * like snakes moving").
 */
const CELL = 46;
/** Columns (0 = nearest the middle of the frame, counted outwards) and rows; none are neighbours. */
const PIXEL_SPOTS: [number, number][] = [[0, 0], [2, -1], [1, 2], [3, 1], [0, -3], [2, -4], [3, 4], [0, 4], [1, 6], [3, -2]];
export function Blocks({ el, accent }: { el: El<"blocks">; accent: string }) {
  const life = useT() - el.at;
  if (life < 0 || life > 0.95) return null;
  const out = el.x < 540 ? -1 : 1;
  const shades = [accent, mix(accent, "#000000", 0.4), mix(accent, "#ffffff", 0.4), mix(accent, "#000000", 0.2)];
  return (
    <>
      {PIXEL_SPOTS.map(([col, row], i) => {
        const r = (n: string) => random(`${el.seed}${n}${i}`);
        // Some spots stay empty, so no two groups look the same.
        if (i > 0 && r("skip") < 0.3) return null;
        // Each lights at its own random moment: an order along the group would read as movement.
        const on = life - (i === 0 ? 0 : r("when") * 0.45);
        if (on < 0 || on > 0.5) return null;
        const grow = easeOut(on / 0.12) * (1 - clamp01((on - 0.3) / 0.2));
        const size = CELL * (0.35 + r("size") * 0.5);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: el.x + out * (col - 1) * CELL - size / 2,
              top: el.y + (row - 1) * CELL - size / 2,
              width: size,
              height: size,
              borderRadius: 3,
              background: shades[Math.floor(r("shade") * shades.length)],
              opacity: 0.9 * grow,
              transform: `scale(${0.4 + 0.6 * grow})`,
            }}
          />
        );
      })}
    </>
  );
}

/** A small eight-ray burst that pops in and keeps turning a little. */
export function Burst({ el, accent }: { el: El<"burst">; accent: string }) {
  const life = useT() - el.at;
  if (life < 0) return null;
  const p = easeOut(life / 0.3);
  const beat = 1 + 0.07 * Math.sin(life * 5);
  return (
    <svg width={el.r * 2} height={el.r * 2} viewBox="-50 -50 100 100" style={at(el.x, el.y, { transform: `translate(-50%, -50%) scale(${p * beat}) rotate(${life * 24}deg)`, overflow: "visible", opacity: 0.85 })}>
      {Array.from({ length: 8 }, (_, i) => <path key={i} d="M0 -7 L3.4 0 L0 48 L-3.4 0 Z" transform={`rotate(${i * 45})`} fill={mix(accent, "#ffffff", 0.2)} />)}
      <circle r={9} fill={mix(accent, "#ffffff", 0.2)} />
    </svg>
  );
}

/** A closed shape along a line, thick in the middle and sharp at both ends. */
function blade(points: { x: number; y: number }[], width: number): string {
  if (points.length < 3) return "";
  const left: string[] = [];
  const right: string[] = [];
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(points.length - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const half = (width / 2) * Math.sin((i / (points.length - 1)) * Math.PI);
    const nx = (-(b.y - a.y) / len) * half;
    const ny = ((b.x - a.x) / len) * half;
    left.push(`${(p.x + nx).toFixed(1)},${(p.y + ny).toFixed(1)}`);
    right.unshift(`${(p.x - nx).toFixed(1)},${(p.y - ny).toFixed(1)}`);
  });
  return [...left, ...right].join(" ");
}

/** The line that swings down one side just ahead of the cards. */
export function Swing({ el, accent }: { el: El<"swing">; accent: string }) {
  const life = useT() - el.at;
  const headP = easeOut(life / 0.3);
  const tailP = easeOut((life - 0.14) / 0.34);
  if (life < 0 || tailP >= 1) return null;
  const point = (u: number) => {
    const x = 70 + 40 * Math.sin(u * Math.PI * 0.5) + 330 * Math.pow(u, 2.6);
    return { x: el.side === -1 ? x : 1080 - x, y: el.y0 + (el.y1 - el.y0) * u };
  };
  const points = Array.from({ length: 26 }, (_, i) => point(tailP + (headP - tailP) * (i / 25)));
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, filter: `drop-shadow(0 0 14px ${rgba(accent, 0.7)})` }}>
      <polygon points={blade(points, 30)} fill={accent} />
    </svg>
  );
}

export type BlackCut = "ribbon" | "beam" | "streaks";
export const BLACK_CUTS: readonly string[] = ["ribbon", "beam", "streaks"];

/** The three cuts, drawn over the picture round the moment a part changes. */
export function BlackCuts({ cuts, accent }: { cuts: { at: number; kind: string }[]; accent: string }) {
  const t = useT();
  const cut = cuts.find((c) => BLACK_CUTS.includes(c.kind) && t - c.at > -0.34 && t - c.at < 0.24);
  if (!cut) return null;
  const d = t - cut.at;
  if (cut.kind === "ribbon") {
    // Two ribbons, one in the colour and one white, wind up the body and out at the top.
    const k = (d + 0.24) / 0.44;
    if (k <= 0 || k >= 1) return null;
    const strand = (phase: number, width: number, fill: string, blur: number, late: number) => {
      const top = 1980 - smooth(clamp01(k - late) / (1 - late)) * 2500;
      const points = Array.from({ length: 44 }, (_, i) => {
        const y = top + (i / 43) * 1150;
        return { x: 540 + Math.sin(y / 185 + phase + d * 5) * (70 + 45 * Math.sin((i / 43) * Math.PI)), y };
      });
      return <polygon points={blade(points, width)} fill={fill} style={{ filter: `blur(${blur}px) drop-shadow(0 0 20px ${rgba(accent, 0.6)})` }} />;
    };
    return (
      <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
        {strand(Math.PI, 40, "rgba(255,255,255,0.92)", 5, 0.08)}
        {strand(0, 58, accent, 2, 0)}
      </svg>
    );
  }
  if (cut.kind === "beam") {
    // A thin blade of light falls from the top through the scene.
    const k = (d + 0.32) / 0.5;
    if (k <= 0 || k >= 1) return null;
    const tip = easeOut(k / 0.7) * 1250;
    const tail = smooth((k - 0.4) / 0.6) * 1250;
    const points = Array.from({ length: 14 }, (_, i) => ({ x: 540, y: tail + (tip - tail) * (i / 13) }));
    return (
      <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, filter: `drop-shadow(0 0 16px ${rgba(accent, 0.9)})` }}>
        <polygon points={blade(points, 34)} fill={accent} />
      </svg>
    );
  }
  // Two thin blades of light shoot in from both sides up to the speaker (never over the face); the dots open from there.
  const k = (d + 0.12) / 0.34;
  if (k <= 0 || k >= 1) return null;
  const tip = easeOut(k / 0.65) * 330;
  const tail = smooth((k - 0.4) / 0.6) * 370;
  const y = 800;
  const side = (dir: 1 | -1) => {
    const x0 = dir === 1 ? -20 : 1100;
    const a = x0 + dir * tail;
    const b = x0 + dir * (tip + 40);
    return `${a},${y} ${a + (b - a) * 0.45},${y - 13} ${b},${y} ${a + (b - a) * 0.45},${y + 13}`;
  };
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, filter: `blur(1px) drop-shadow(0 0 16px ${rgba(accent, 0.9)})` }}>
      <polygon points={side(1)} fill={accent} />
      <polygon points={side(-1)} fill={accent} />
    </svg>
  );
}

/** The words as said, without a box: white, the one being said in the colour. */
export function BlackCaptions({ words, quiet, until, accent }: { words: { text: string; start_s: number; end_s: number }[]; quiet: [number, number][]; until: number; accent: string }) {
  const t = useT();
  if (t >= until || quiet.some(([a, b]) => t >= a && t < b)) return null;
  const page = captionPage(words, quiet, t);
  if (!page) return null;
  return (
    <div style={at(540, 1640, { display: "flex", gap: 18, whiteSpace: "nowrap", fontFamily: "PoppinsXB", fontSize: 62, WebkitTextStroke: "9px rgba(8,8,11,0.92)", paintOrder: "stroke fill", textShadow: "0 5px 12px rgba(0,0,0,0.7)" })}>
      {page.words.map((w, j) => (
        <span key={j} style={{ color: j === page.now ? accent : "#ffffff" }}>{w.text}</span>
      ))}
    </div>
  );
}

/** The light behind the speaker on the black studio: a soft pool of the colour and a dim floor. */
export function BlackLight({ accent, t }: { accent: string; t: number }) {
  const breathe = 1 + 0.05 * Math.sin(t * 0.9);
  return (
    <AbsoluteFill
      style={{ background: `radial-gradient(ellipse ${52 * breathe}% ${34 * breathe}% at 50% 42%, ${rgba(accent, 0.17)} 0%, ${rgba(accent, 0.06)} 48%, ${rgba(accent, 0)} 100%), radial-gradient(ellipse 70% 14% at 50% 97%, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0) 100%)` }}
    />
  );
}

/** The small line over or under the big word: the words come one by one as they are said. */
export function BlackLine({ el, colour }: { el: El<"label">; colour: string }) {
  const t = useT();
  const size = el.size ?? 56;
  const words = el.text.split(/\s+/).filter(Boolean);
  const arc = el.style === "arc";
  const leaving = el.until === undefined ? 1 : clamp01((el.until - t) / 0.18);
  return (
    <div style={at(el.x, el.y, { opacity: leaving, display: "flex", gap: size * 0.26, alignItems: "baseline", fontFamily: arc ? "ThinItalic" : "PoppinsB", fontSize: size, letterSpacing: -size * 0.02, color: colour, whiteSpace: "nowrap", textShadow: "0 3px 12px rgba(0,0,0,0.45)" })}>
      {words.map((word, i) => {
        const life = t - Math.max(el.at, el.times?.[i] ?? el.at + i * 0.1);
        const p = easeOut(life / 0.28);
        const lift = (1 - p) * size * 0.6 * (arc ? (i % 2 ? 1 : -1) : 1);
        return (
          <span key={i} style={{ display: "inline-block", opacity: life < 0 ? 0 : Math.min(1, p * 1.5), transform: `translateY(${lift}px) rotate(${arc ? (1 - p) * -8 : 0}deg)`, filter: p < 0.96 && life >= 0 ? `blur(${((1 - p) * 8).toFixed(1)}px)` : undefined }}>
            {word}
          </span>
        );
      })}
    </div>
  );
}

/** Three tiny four-point sparkles low on the right, blinking in turn. */
export function Sparkles({ t, colour }: { t: number; colour: string }) {
  return (
    <>
      {([[830, 1770, 40], [918, 1846, 28], [1004, 1846, 34]] as const).map(([x, y, r], i) => (
        <svg key={i} width={r} height={r} viewBox="0 0 24 24" style={at(x, y, { opacity: 0.18 + 0.45 * Math.max(0, Math.sin(t * 2.4 + i * 2.1)) })}>
          <path d="M12 0c.8 7 5 11.200 12 12-7 .8-11.200 5-12 12-.8-7-5-11.200-12-12 7-.8 11.200-5 12-12z" fill={colour} />
        </svg>
      ))}
    </>
  );
}
