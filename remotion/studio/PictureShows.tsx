import type { CSSProperties, ReactNode } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { mix } from "../../lib/studio-background";
import type { StudioEl } from "./StudioReel";

// The three picture styles both studio templates share (owner, 23 Dec 2026): the clip in a phone, the
// clip full screen for a moment, white-edged photos that fall in. Places and times come from
// lib/picture-shows.ts; `media` draws the clip or photo from the moment its card comes.

type El<K extends StudioEl["kind"]> = Extract<StudioEl, { kind: K }>;
type DrawMedia = (src: string, style: CSSProperties, from: number) => ReactNode;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (v: number) => 1 - Math.pow(1 - clamp01(v), 3);
const smooth = (v: number) => { const x = clamp01(v); return x * x * (3 - 2 * x); };
/** Past the mark and back. */
const settle = (v: number) => { const x = clamp01(v) - 1; return 1 + 2.4 * x * x * x + 1.4 * x * x; };
const cover: CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };
function useT(): number {
  return useCurrentFrame() / useVideoConfig().fps;
}

/** A phone that swings in from its side, turning towards the camera, with the clip playing on it. */
export function Mobile({ el, accent, media }: { el: El<"mobile">; accent: string; media: DrawMedia }) {
  const life = useT() - el.at;
  if (life < 0) return null;
  const p = settle(life / 0.55);
  const away = 1 - p;
  const blur = life < 0.3 ? 12 * (1 - life / 0.3) : 0;
  const r = el.w * 0.15;
  const bezel = el.w * 0.035;
  // Light runs over the glass once, after it has landed.
  const shine = clamp01((life - 0.5) / 0.7);
  const button = (top: number, height: number, side: "left" | "right"): CSSProperties => ({ position: "absolute", [side]: -5, top: `${top}%`, width: 6, height: `${height}%`, borderRadius: 3, background: "#3a3a42" });
  return (
    <div
      style={{
        position: "absolute",
        left: el.x,
        top: el.y,
        width: el.w,
        height: el.h,
        transform: `translate(-50%, -50%) translate(${el.side * away * 520}px, ${away * 160 + Math.sin(life * 1.5) * 6}px) perspective(1500px) rotateY(${-el.side * (10 + away * 60 + Math.sin(life * 1.1) * 3)}deg) rotate(${el.side * (2 + away * 14)}deg)`,
        filter: blur > 0.4 ? `blur(${blur.toFixed(1)}px)` : undefined,
      }}
    >
      <div style={button(20, 5, "left")} />
      <div style={button(29, 9, "left")} />
      <div style={button(27, 13, "right")} />
      <div style={{ position: "absolute", inset: 0, borderRadius: r, background: "linear-gradient(135deg, #4a4a54, #131318 35%, #09090c 70%, #3a3a42)", boxShadow: `0 40px 70px rgba(0,0,0,0.5), 0 0 34px ${accent}33, inset 0 0 0 2px rgba(255,255,255,0.22)` }} />
      <div style={{ position: "absolute", inset: bezel, borderRadius: r - bezel, overflow: "hidden", background: "#0c0c10" }}>
        {media(el.src, cover, el.at)}
        {/* The clip's own progress, as on a phone. */}
        <div style={{ position: "absolute", left: "8%", right: "8%", bottom: "4.5%", height: 7, borderRadius: 4, background: "rgba(255,255,255,0.4)" }}>
          <div style={{ width: `${Math.min(92, 8 + life * 16)}%`, height: "100%", borderRadius: 4, background: accent }} />
        </div>
        {shine > 0 && shine < 1 ? <div style={{ position: "absolute", top: "-20%", bottom: "-20%", width: "38%", left: `${-60 + shine * 190}%`, transform: "rotate(16deg)", background: "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.28), rgba(255,255,255,0))" }} /> : null}
      </div>
      <div style={{ position: "absolute", top: bezel * 2.1, left: "50%", width: el.w * 0.27, height: el.w * 0.075, borderRadius: 99, transform: "translateX(-50%)", background: "#050507" }} />
    </div>
  );
}

const FULL_IN_S = 0.34;
const FULL_OUT_S = 0.24;

/** The clip opens from a card to the whole frame, pushes in slowly, and closes the same way. */
export function FullScreen({ el, accent, media }: { el: El<"full">; accent: string; media: DrawMedia }) {
  const t = useT();
  const life = t - el.at;
  if (life < 0) return null;
  const open = easeOut(life / FULL_IN_S);
  const close = smooth((t - (el.out - FULL_OUT_S)) / FULL_OUT_S);
  const p = open * (1 - close);
  // Larger than the frame when open: the camera's float never shows an edge.
  const w = 420 + (1200 - 420) * p;
  const h = 620 + (2080 - 620) * p;
  const edge = 1 - smooth((p - 0.75) / 0.25);
  const push = 1.02 + 0.08 * clamp01(life / Math.max(0.5, el.out - el.at));
  return (
    <div
      style={{
        position: "absolute",
        left: 540,
        top: 960 + (1 - open) * 420 - close * 260,
        width: w,
        height: h,
        transform: `translate(-50%, -50%) rotate(${((1 - open) * -7 + close * 5).toFixed(2)}deg)`,
        borderRadius: 46 * edge,
        border: edge > 0.02 ? `${(6 * edge).toFixed(1)}px solid ${accent}` : undefined,
        overflow: "hidden",
        background: "#0c0c10",
        opacity: Math.min(1, life / 0.06) * (1 - smooth((close - 0.55) / 0.45)),
        boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
      }}
    >
      {/* The picture keeps its size while the window opens over it. */}
      <div style={{ position: "absolute", left: "50%", top: "50%", width: 1200, height: 2080, transform: `translate(-50%, -50%) scale(${push * (0.62 + 0.38 * p)})` }}>{media(el.src, cover, el.at)}</div>
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 62%, rgba(0,0,0,0.5) 100%)" }} />
    </div>
  );
}

/** Photos with a white edge that drop from above, land tilted with a small bounce, and hang there. */
export function Polaroids({ el, media }: { el: El<"polaroid">; media: DrawMedia }) {
  const t = useT();
  return (
    <>
      {el.items.map((it, i) => {
        const life = t - it.at;
        if (life < 0) return null;
        const fall = clamp01(life / 0.36);
        // Down like a falling photo, then a small bounce.
        const bounce = life > 0.36 ? Math.exp(-(life - 0.36) * 9) * Math.sin((life - 0.36) * 24) : 0;
        const sway = life > 0.8 ? Math.sin((life - 0.8) * 1.4 + i) : 0;
        const side = Math.sign(it.tilt) || 1;
        const pad = it.w * 0.055;
        const foot = it.h * 0.17;
        // The word is written from left to right just after the photo lands.
        const write = clamp01((life - 0.42) / 0.4);
        const size = Math.min(foot * 0.62, (it.w * 0.86) / Math.max(1, it.text.length * 0.5));
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: it.x,
              top: it.y - (1 - fall * fall) * (it.y + it.h) + bounce * -16,
              width: it.w,
              height: it.h,
              transform: `translate(-50%, -50%) rotate(${(it.tilt + (1 - fall) * side * 26 + bounce * 4 + sway * 0.8).toFixed(2)}deg)`,
              background: "linear-gradient(160deg, #ffffff, #f3f1ec)",
              borderRadius: 8,
              boxShadow: "0 26px 44px rgba(0,0,0,0.45), 0 4px 10px rgba(0,0,0,0.25)",
              filter: fall < 0.98 ? `blur(${((1 - fall) * 7).toFixed(1)}px)` : undefined,
            }}
          >
            <div style={{ position: "absolute", left: pad, right: pad, top: pad, bottom: it.text ? foot : pad * 1.6, overflow: "hidden", borderRadius: 3, background: mix("#ffffff", "#000000", 0.85) }}>{media(it.src, cover, it.at)}</div>
            {it.text ? (
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: foot, display: "grid", placeItems: "center", fontFamily: "HeavyItalic", fontStyle: "italic", fontSize: size, lineHeight: 1, color: "#1b1b1f", whiteSpace: "nowrap", clipPath: `inset(-10% ${((1 - write) * 100).toFixed(1)}% -10% 0)` }}>{it.text}</div>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
