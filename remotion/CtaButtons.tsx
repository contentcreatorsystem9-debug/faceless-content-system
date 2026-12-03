import type { ReactNode } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CtaAction, CtaGroup } from "../lib/cta-buttons";

// The row of Follow / Subscribe / Comment / Share buttons with a mouse pointer that clicks each
// one as its word is said (lib/cta-buttons.ts). Own drawn icons; no platform logos.

const BUTTON = { width: 185, height: 130, gap: 20 };
const FRAME_W = 1080;

const LABELS: Record<CtaAction, [before: string, after: string]> = {
  follow: ["Follow", "Following"],
  subscribe: ["Subscribe", "Subscribed"],
  comment: ["Comment", "Comment"],
  share: ["Share", "Shared"],
};

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ICONS: Record<CtaAction, ReactNode> = {
  follow: (
    <>
      <circle cx="10" cy="8" r="4" {...stroke} />
      <path d="M3 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5M19 7v6M16 10h6" {...stroke} />
    </>
  ),
  subscribe: <path d="M6 16V10a6 6 0 0 1 12 0v6l2 2H4zM10 21h4" {...stroke} />,
  comment: <path d="M4 5h16v11H11l-5 4v-4H4zM8 10h8" {...stroke} />,
  share: <path d="M14 5l7 6-7 6v-4c-5 0-8 2-11 6 0-7 4-10 11-10z" {...stroke} />,
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export function CtaButtons({ group, top, highlight, onHighlight }: { group: CtaGroup; top: number; highlight: string; onHighlight: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const length = Math.round((group.end_s - group.start_s) * fps);
  const clickFrames = group.clicks.map((c) => Math.round((c.at_s - group.start_s) * fps));
  const count = group.clicks.length;
  const rowWidth = count * BUTTON.width + (count - 1) * BUTTON.gap;
  const left = (FRAME_W - rowWidth) / 2;
  // Where the pointer's tip presses each button: low, so the hand does not cover the button's name.
  const target = (i: number) => ({ x: left + i * (BUTTON.width + BUTTON.gap) + BUTTON.width * 0.66, y: top + BUTTON.height * 0.88 });

  // Pointer path: in from the lower right, then button to button, arriving just before each click.
  const times = [0];
  const xs = [Math.min(FRAME_W - 160, left + rowWidth + 40)];
  const ys = [top + BUTTON.height + 110];
  clickFrames.forEach((click, i) => {
    const arrive = Math.max(times.at(-1)! + 1, click - 3);
    const { x, y } = target(i);
    times.push(arrive, Math.max(arrive + 1, click + 5));
    xs.push(x, x);
    ys.push(y, y);
  });
  const ease = (t: number) => 1 - (1 - t) * (1 - t);
  const at = (values: number[]) => interpolate(frame, times, values, { ...clamp, easing: ease });
  const pressing = clickFrames.some((click) => frame >= click - 1 && frame <= click + 3);
  const out = interpolate(frame, [length - 7, length], [1, 0], clamp);

  return (
    <div style={{ position: "absolute", inset: 0, opacity: out }}>
      {group.clicks.map((click, i) => {
        const clicked = frame >= clickFrames[i]!;
        const appear = spring({ frame: frame - i * 3, fps, config: { damping: 13, stiffness: 170 } });
        const dip = interpolate(frame, [clickFrames[i]! - 1, clickFrames[i]! + 2, clickFrames[i]! + 9], [1, 0.86, 1], clamp);
        const background = clicked ? (click.action === "subscribe" ? "#E0261B" : highlight) : "#FFFFFF";
        const colour = clicked ? (click.action === "subscribe" ? "#FFFFFF" : onHighlight) : "#16181D";
        return (
          <div
            key={click.action}
            style={{
              position: "absolute",
              left: left + i * (BUTTON.width + BUTTON.gap),
              top,
              width: BUTTON.width,
              height: BUTTON.height,
              borderRadius: 30,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              background,
              color: colour,
              boxShadow: "0 14px 36px rgba(0,0,0,0.4)",
              transform: `scale(${appear * dip})`,
            }}
          >
            <svg width="58" height="58" viewBox="0 0 24 24">
              {clicked && click.action !== "comment" ? <path d="M4 12.5l5.5 5.5L20 7" {...stroke} strokeWidth={3.2} /> : ICONS[click.action]}
            </svg>
            <div style={{ fontFamily: "Poppins Bold", fontSize: 27, lineHeight: 1.1 }}>{LABELS[click.action][clicked ? 1 : 0]}</div>
          </div>
        );
      })}
      {/* A ring spreading from the pointer's tip on each click. */}
      {clickFrames.map((click, i) => {
        if (frame < click || frame > click + 12) return null;
        const p = (frame - click) / 12;
        const { x, y } = target(i);
        const size = 40 + p * 190;
        return <div key={i} style={{ position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: "50%", border: "6px solid #FFFFFF", boxShadow: `0 0 0 3px ${highlight}`, opacity: 1 - p }} />;
      })}
      <svg
        width="86"
        height="86"
        viewBox="0 0 24 24"
        style={{ position: "absolute", left: at(xs) - 18, top: at(ys) - 8, transformOrigin: "18px 8px", transform: `scale(${pressing ? 0.84 : 1})`, filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.5))" }}
      >
        <path d="M5 2.2v17.2l4.5-4.2 2.9 6.6 3.2-1.4-2.9-6.5 6.2-.3z" fill="#FFFFFF" stroke="#111111" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
