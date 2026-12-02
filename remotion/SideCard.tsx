import type { ReactNode } from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { CardStyle, Scene, SplitLook, StyleKit } from "../lib/style-kits";

// The small animated card over the face (2 Dec 2026), used when a part has no related video.
// Three looks, so videos do not all look alike:
//  corner: a tilted photo (or icon) card beside the head, with a few words under it;
//  lower:  a wide card under the chin, the photo moving behind big words (replaces the captions);
//  list:   up to three ticked lines with an icon each, under the chin (replaces the captions).
// Words are always the script's own. Positions are for the 1080x1920 frame: the head sits about
// x 340 to 740, y 340 to 900.

type Word = { text: string; start_s: number; end_s: number };

const ICONS: { match: RegExp; path: string }[] = [
  { match: /bed|mattress|sleep|neend|bistar/i, path: "M3 18v-8m0 4h18v4m0-4v-1a3 3 0 0 0-3-3h-6v4M7 11h1" },
  { match: /rent|money|cash|price|paise|paisa|kiraya|rupay|deposit|payment/i, path: "M3 7h18v10H3zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4M6 10v4m12-4v4" },
  { match: /house|home|flat|apartment|plot|ghar|room|hotel/i, path: "M4 11l8-7 8 7v9h-5v-6H9v6H4z" },
  { match: /city|map|place|road|area|street|shehar|sarak|francisco|lahore|karachi/i, path: "M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zm0-8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5" },
  { match: /guest|people|team|log|dost|client|conference|friend/i, path: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm-6 9c0-3 3-5 6-5s6 2 6 5m1-15a3 3 0 0 1 0 6m2 9c0-2-1-4-3-5" },
  { match: /code|laptop|computer|software|technical|phone|mobile|screen/i, path: "M5 5h14v10H5zM2 19h20" },
  { match: /time|day|week|month|year|din|hafte|mahine|saal|ghante|subah|raat/i, path: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-14v5l3 3" },
  { match: /doctor|health|pain|dard|water|pani|clinic/i, path: "M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z" },
  { match: /agreement|document|paper|contract|law|kaghaz|notice|sign|dastakhat/i, path: "M6 3h8l4 4v14H6zm8 0v4h4M9 12h6m-6 4h6" },
];
/** A light bulb: an idea, for anything else. */
const IDEA = "M9 18h6m-5 3h4M12 3a6 6 0 0 0-4 10.5c1 .9 1.5 1.5 1.5 2.5h5c0-1 .5-1.6 1.5-2.5A6 6 0 0 0 12 3z";

export const iconFor = (words: string): string => ICONS.find((i) => i.match.test(words))?.path ?? IDEA;

function Icon({ words, size, colour, draw }: { words: string; size: number; colour: string; draw: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={colour} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={iconFor(words)} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
    </svg>
  );
}

const clamp = (frame: number, from: number, to: number) => interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

/** The photo zooms in, then back out, while its part is said. */
function MovingPhoto({ src, length }: { src: string; length: number }) {
  const frame = useCurrentFrame();
  const zoom = interpolate(frame, [0, length * 0.55, length], [1.05, 1.22, 1.1], { extrapolateRight: "clamp" });
  const drift = interpolate(frame, [0, length], [-14, 14], { extrapolateRight: "clamp" });
  return <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${zoom}) translateX(${drift}px)` }} />;
}

/** The card's own words, else the first words spoken in the part. Parts of "a|b" stay apart. */
export function cardLines(scene: Scene, words: Word[]): string[] {
  const own = (scene.text ?? "").split("|").map((p) => p.trim()).filter(Boolean);
  const all = own.length > 0 ? own.join(" ") : words.slice(0, 6).map((w) => w.text).join(" ");
  if (own.length > 1) return own.slice(0, 3);
  const list = all.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  for (let i = 0; i < list.length && lines.length < 3; i += 3) lines.push(list.slice(i, i + 3).join(" "));
  return lines;
}

/** Words arriving one after another. */
export function Rising({ text, size, colour }: { text: string; size: number; colour: string }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0 14px", fontFamily: "Anton", textTransform: "uppercase", fontSize: size, lineHeight: 1.14, color: colour }}>
      {text.split(/\s+/).map((word, i) => {
        const s = spring({ frame: frame - 6 - i * 4, fps, config: { damping: 12, stiffness: 180 } });
        return (
          <span key={i} style={{ display: "inline-block", opacity: s, transform: `translateY(${(1 - s) * 34}px)` }}>
            {word}
          </span>
        );
      })}
    </div>
  );
}

/** The optional words over the picture of a split screen, in one of four looks. */
export function SplitCard({ look, scene, kit, words, length }: { look: SplitLook; scene: Scene; kit: StyleKit; words: Word[]; length: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: frame - 3, fps, config: { damping: 14, stiffness: 140 } });
  const out = interpolate(frame, [length - 6, length], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const text = cardLines(scene, words).join(" ");
  const onHighlight = kit.panel === "#FFFFFF" ? "#FFFFFF" : "#111111";

  if (look === "banner") {
    // A solid strip sliding in from the side.
    return (
      <div style={{ position: "absolute", left: 0, right: 0, top: 360, padding: "30px 80px", background: kit.panel, boxShadow: "0 20px 50px rgba(0,0,0,0.4)", opacity: out, transform: `translateX(${(1 - pop) * -1100}px)` }}>
        <Rising text={text} size={62} colour={kit.panel_text} />
      </div>
    );
  }
  if (look === "marker") {
    // Each line on its own highlight bar, like a marker pen.
    return (
      <div style={{ position: "absolute", left: 70, right: 70, top: 350, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, opacity: out }}>
        {cardLines(scene, words).map((line, i) => {
          const s = spring({ frame: frame - 4 - i * 8, fps, config: { damping: 13, stiffness: 170 } });
          return (
            <div key={i} style={{ padding: "6px 26px", background: kit.highlight, color: onHighlight, fontFamily: "Anton", textTransform: "uppercase", fontSize: 70, lineHeight: 1.18, transform: `rotate(${i % 2 === 0 ? -2 : 1.5}deg) scaleX(${s})`, boxShadow: "0 14px 36px rgba(0,0,0,0.4)" }}>
              {line}
            </div>
          );
        })}
      </div>
    );
  }
  if (look === "sticker") {
    // A tilted label that drops onto the picture and settles.
    const drop = spring({ frame: frame - 3, fps, config: { damping: 8, stiffness: 180 } });
    return (
      <div style={{ position: "absolute", left: 170, right: 170, top: 360, padding: "26px 30px", borderRadius: 24, background: "#FFFFFF", border: `8px dashed ${kit.highlight}`, boxShadow: "0 24px 60px rgba(0,0,0,0.45)", opacity: out * Math.min(1, drop * 2), transform: `rotate(${-5 + (1 - drop) * 18}deg) scale(${1.5 - 0.5 * drop})` }}>
        <Rising text={text} size={58} colour="#1B2130" />
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", left: 90, right: 90, top: 350, padding: "28px 34px", borderRadius: 32, background: "rgba(10,12,18,0.42)", backdropFilter: "blur(16px)", border: "2px solid rgba(255,255,255,0.35)", boxShadow: "0 24px 60px rgba(0,0,0,0.35)", opacity: out * Math.min(1, pop), transform: `scale(${0.88 + 0.12 * pop})` }}>
      <Rising text={text} size={62} colour="#FFFFFF" />
    </div>
  );
}

export function SideCard({ scene, style, kit, photo, words, length, mirrored = false, percent }: { scene: Scene; style: CardStyle; kit: StyleKit; photo: string | null; words: Word[]; length: number; mirrored?: boolean; percent?: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 13, stiffness: 150 } });
  const out = interpolate(frame, [length - 6, length], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const lines = cardLines(scene, words);
  const about = `${scene.broll ?? ""} ${scene.text ?? ""} ${lines.join(" ")}`;
  const light = kit.panel === "#FFFFFF";
  const onHighlight = light ? "#FFFFFF" : "#111111";
  const shine = `linear-gradient(135deg, ${kit.highlight} 0%, ${kit.panel} 85%)`;

  const items = scene.items ?? [];
  if (style === "names") {
    // Who is being talked about: initials in a circle, never a picture of the real person.
    const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
    return (
      <div style={{ position: "absolute", left: 70, right: 70, top: 1120, display: "flex", flexDirection: "column", gap: 20, opacity: out }}>
        {items.map((name, i) => {
          const s = spring({ frame: frame - i * 9, fps, config: { damping: 13, stiffness: 150 } });
          return (
            <div key={name} style={{ display: "flex", alignItems: "center", gap: 28, padding: "18px 30px", borderRadius: 999, background: kit.panel, boxShadow: "0 18px 46px rgba(0,0,0,0.4)", opacity: s, transform: `translateX(${(1 - s) * (i % 2 === 0 ? -800 : 800)}px)` }}>
              <div style={{ width: 104, height: 104, flexShrink: 0, borderRadius: "50%", background: kit.highlight, color: onHighlight, fontFamily: "Anton", fontSize: 48, display: "flex", alignItems: "center", justifyContent: "center" }}>{initials(name)}</div>
              <div style={{ fontFamily: "Poppins Bold", fontSize: 52, color: kit.panel_text }}>{name}</div>
            </div>
          );
        })}
      </div>
    );
  }
  if (style === "timeline") {
    // The story so far as dots on a line that draws itself downwards; the newest is highlighted.
    const step = Math.max(8, Math.round((length * 0.7) / Math.max(1, items.length)));
    const rowH = 96;
    const grown = clamp(frame, 4, 4 + step * items.length);
    return (
      <div style={{ position: "absolute", left: 90, right: 90, top: 1100, padding: "30px 40px", borderRadius: 32, background: kit.panel, boxShadow: "0 22px 60px rgba(0,0,0,0.45)", opacity: out, transform: `translateY(${(1 - pop) * 500}px)` }}>
        <div style={{ position: "relative" }}>
          <div style={{ position: "absolute", left: 17, top: rowH / 2, width: 8, height: Math.max(0, (items.length - 1) * rowH) * grown, background: kit.highlight, borderRadius: 4 }} />
          {items.map((label, i) => {
            const s = spring({ frame: frame - 6 - i * step, fps, config: { damping: 12, stiffness: 170 } });
            const last = i === items.length - 1;
            return (
              <div key={label} style={{ display: "flex", alignItems: "center", gap: 34, height: rowH, opacity: s }}>
                <div style={{ width: 42, height: 42, flexShrink: 0, borderRadius: "50%", background: last ? kit.highlight : kit.panel, border: `8px solid ${kit.highlight}`, boxSizing: "border-box", transform: `scale(${s})` }} />
                <div style={{ fontFamily: last ? "Anton" : "Poppins Bold", fontSize: last ? 58 : 46, color: kit.panel_text, transform: `translateX(${(1 - s) * 60}px)` }}>{label}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (style === "progress") {
    // The line speaks of progress: a bar that fills. A number is shown only when the script said one.
    const filled = clamp(frame, 8, Math.max(9, Math.round(length * 0.75)));
    return (
      <div style={{ position: "absolute", left: 70, right: 70, top: 1130, padding: "34px 40px", borderRadius: 30, background: kit.panel, boxShadow: "0 22px 60px rgba(0,0,0,0.45)", opacity: out, transform: `translateY(${(1 - pop) * 420}px)` }}>
        <Rising text={lines.join(" ")} size={52} colour={kit.panel_text} />
        <div style={{ display: "flex", alignItems: "center", gap: 24, marginTop: 28 }}>
          <div style={{ flex: 1, height: 40, borderRadius: 20, background: "rgba(128,128,128,0.35)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${filled * (percent ?? 100)}%`, background: kit.highlight, borderRadius: 20 }} />
          </div>
          {percent !== undefined ? (
            <div style={{ fontFamily: "Anton", fontSize: 58, color: kit.panel_text, minWidth: 150, textAlign: "right" }}>{Math.round(filled * percent)}%</div>
          ) : null}
        </div>
      </div>
    );
  }

  if (style === "corner") {
    const picture: ReactNode = photo ? (
      <MovingPhoto src={photo} length={length} />
    ) : (
      <div style={{ width: "100%", height: "100%", background: shine, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${1 + 0.08 * clamp(frame, 0, length)})` }}>
        <Icon words={about} size={190} colour="#FFFFFF" draw={clamp(frame, 4, 24)} />
      </div>
    );
    return (
      <div style={{ position: "absolute", ...(mirrored ? { left: 26 } : { right: 26 }), top: 350, width: 310, opacity: out, transform: `translateX(${(mirrored ? -1 : 1) * (1 - pop) * 420}px) rotate(${(mirrored ? -1 : 1) * (3 + (1 - pop) * 14)}deg)` }}>
        <div style={{ height: 370, borderRadius: 26, overflow: "hidden", border: `8px solid ${kit.highlight}`, boxShadow: "0 22px 60px rgba(0,0,0,0.5)" }}>{picture}</div>
        {lines.length > 0 ? (
          <div style={{ margin: "-26px 14px 0", position: "relative", padding: "12px 14px", borderRadius: 18, background: kit.panel, boxShadow: "0 12px 30px rgba(0,0,0,0.4)" }}>
            <Rising text={lines[0]!} size={40} colour={kit.panel_text} />
          </div>
        ) : null}
      </div>
    );
  }

  if (style === "lower") {
    return (
      <div style={{ position: "absolute", left: 70, right: 70, top: 1100, height: 440, borderRadius: 34, overflow: "hidden", boxShadow: "0 26px 70px rgba(0,0,0,0.55)", border: `6px solid ${kit.highlight}`, opacity: out, transform: `translateY(${(1 - pop) * 500}px)` }}>
        {photo ? <MovingPhoto src={photo} length={length} /> : <div style={{ width: "100%", height: "100%", background: shine }} />}
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0.1) 25%, rgba(0,0,0,0.82) 100%)" }} />
        {photo ? null : (
          <div style={{ position: "absolute", left: 0, right: 0, top: 46, display: "flex", justifyContent: "center" }}>
            <Icon words={about} size={150} colour="#FFFFFF" draw={clamp(frame, 4, 24)} />
          </div>
        )}
        <div style={{ position: "absolute", left: 36, right: 36, bottom: 34 }}>
          <Rising text={lines.join(" ")} size={64} colour="#FFFFFF" />
        </div>
      </div>
    );
  }

  const every = Math.max(8, Math.round(length / (lines.length + 1)));
  return (
    <div style={{ position: "absolute", left: 70, right: 70, top: 1110, display: "flex", flexDirection: "column", gap: 20, opacity: out }}>
      {lines.map((line, i) => {
        const at = i * every;
        const s = spring({ frame: frame - at, fps, config: { damping: 14, stiffness: 160 } });
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 24, padding: "20px 28px", borderRadius: 24, background: kit.panel, color: kit.panel_text, borderLeft: `14px solid ${kit.highlight}`, boxShadow: "0 18px 46px rgba(0,0,0,0.4)", opacity: s, transform: `translateX(${(1 - s) * ((i + (mirrored ? 1 : 0)) % 2 === 0 ? -700 : 700)}px)` }}>
            <div style={{ width: 80, height: 80, flexShrink: 0, borderRadius: "50%", background: kit.highlight, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon words={i === 0 ? about : line} size={50} colour={onHighlight} draw={clamp(frame, at + 4, at + 20)} />
            </div>
            <div style={{ fontFamily: "Poppins Bold", fontSize: 46, lineHeight: 1.15, flex: 1 }}>{line}</div>
            <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke={kit.highlight} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 13l5 5 11-12" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - clamp(frame, at + 10, at + 20)} />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
