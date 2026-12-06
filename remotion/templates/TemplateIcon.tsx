import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { IconLook, IconName } from "../../lib/templates";

// Line icons that DRAW themselves (owner: "neon icons like Sir's documentary reel"). Our own simple
// paths on a 24x24 grid (nothing copied), drawn with stroke-dash so each line grows in. The look
// comes from the template: glowing neon, a sticker badge, a plain line badge, thin gold, or ink.

const ring = (cx: number, cy: number, r: number) => `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0`;

export const ICON_PATHS: Record<IconName, string[]> = {
  home: ["M3 11 L12 3.5 L21 11", "M5.5 9.5 V20.5 H18.5 V9.5", "M10 20.5 V14.5 H14 V20.5"],
  users: [ring(9, 8, 3.4), "M2.5 20 C2.5 15.6 5.4 13.4 9 13.4 C12.6 13.4 15.5 15.6 15.5 20", ring(17, 7.2, 2.7), "M16.6 12.4 C19.6 12.4 21.6 14.4 21.6 18.2"],
  bed: ["M2.5 18.5 V6.5", "M2.5 14 H21.5 V18.5", "M21.5 14 V11.5 C21.5 10 20.5 9 19 9 H11 V14", ring(6.8, 11, 2)],
  money: ["M3 6.5 H21 V17.5 H3 Z", ring(12, 12, 3), "M6 9.5 L6.01 9.5", "M18 14.5 L18.01 14.5"],
  pin: ["M12 21.5 C12 21.5 5 15 5 9.6 C5 5.7 8.1 2.6 12 2.6 C15.9 2.6 19 5.7 19 9.6 C19 15 12 21.5 12 21.5 Z", ring(12, 9.6, 2.6)],
  calendar: ["M3.5 5.5 H20.5 V20.5 H3.5 Z", "M3.5 10 H20.5", "M8 3 V7.5", "M16 3 V7.5", "M8 14 H10", "M14 14 H16", "M8 17 H10"],
  briefcase: ["M3 8 H21 V19.5 H3 Z", "M8.5 8 V5.5 H15.5 V8", "M3 13 H21", "M11 12 H13 V14 H11 Z"],
  rocket: ["M12 2.8 C15.5 5.2 17 9 16.4 14 H7.6 C7 9 8.5 5.2 12 2.8 Z", ring(12, 8.6, 1.8), "M7.6 12.2 L4.6 15.6 L7.8 15.8", "M16.4 12.2 L19.4 15.6 L16.2 15.8", "M10 17.4 L12 21.2 L14 17.4"],
};

type Props = { name: IconName; look: IconLook; colour: string; size: number; x: number; y: number; delay: number };

/** The icon, centred on (x, y), `size` px wide; starts drawing `delay` frames into its scene. */
export function TemplateIcon({ name, look, colour, size, x, y, delay }: Props) {
  const frame = useCurrentFrame() - delay;
  const { fps } = useVideoConfig();
  if (frame < 0) return null;
  const draw = interpolate(frame, [0, 20], [0, 1], { extrapolateRight: "clamp" });
  const pop = spring({ frame, fps, config: { damping: 11, stiffness: 160 } });
  const flicker = look === "neon" && frame < 14 ? (frame % 4 < 2 ? 0.55 : 1) : 1;

  const ink = look === "sticker" ? "#111111" : look === "doodle" ? "#1d1d1d" : look === "line" ? "#FFFFFF" : colour;
  const width = look === "gold" ? 1.1 : look === "neon" ? 1.5 : look === "doodle" ? 1.9 : 1.7;
  const glow =
    look === "neon"
      ? `drop-shadow(0 0 4px ${colour}) drop-shadow(0 0 14px ${colour}) drop-shadow(0 0 30px ${colour})`
      : look === "gold"
        ? `drop-shadow(0 0 6px ${colour}88)`
        : "none";

  const badge =
    look === "sticker"
      ? { background: "#FFFFFF", border: "7px solid #111111", boxShadow: "10px 10px 0 #111111", transform: `rotate(-8deg) scale(${pop})` }
      : look === "line"
        ? { background: "rgba(10,14,22,0.55)", border: `4px solid ${colour}`, transform: `scale(${pop})` }
        : look === "doodle"
          ? { background: "rgba(255,253,244,0.92)", border: "3px dashed #1d1d1d", transform: `rotate(${Math.sin(frame / 9) * 3}deg) scale(${pop})` }
          : { transform: `scale(${0.85 + 0.15 * pop})` };

  return (
    <div
      style={{
        position: "absolute",
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        borderRadius: "50%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: flicker,
        ...badge,
      }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.7} height={size * 0.7} style={{ overflow: "visible", filter: glow }}>
        {look === "neon" || look === "gold" ? (
          // A ring around the neon / gold icon, drawn first.
          <path d={ring(12, 12, 15)} pathLength={1} fill="none" stroke={colour} strokeWidth={width * 0.8} strokeDasharray={1} strokeDashoffset={1 - Math.min(1, draw * 1.4)} />
        ) : null}
        {ICON_PATHS[name].map((d, i) => (
          <path
            key={i}
            d={d}
            pathLength={1}
            fill="none"
            stroke={ink}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={1}
            strokeDashoffset={1 - Math.min(1, Math.max(0, draw * 1.6 - i * 0.12))}
          />
        ))}
      </svg>
    </div>
  );
}
