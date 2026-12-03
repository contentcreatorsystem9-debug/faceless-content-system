import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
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
import { CtaButtons } from "./CtaButtons";
import { SideCard, SplitCard } from "./SideCard";
import type { CtaGroup } from "../lib/cta-buttons";
import { CAPTION_STYLES, type CaptionStyleName } from "../lib/captions";
import { FACE_SCENES, HEADLINE_S, headlineText, popScale, statShown, STYLE_KITS, type Scene, type StyleKit, type StyleKitName } from "../lib/style-kits";

// A full 9:16 PREVIEW of one style kit (npm run style:templates). The video is a list of scenes
// (lib/style-kits.ts planScenes: the script says when, the kit says which): full face, face +
// point card, split screen, b-roll + face circle, big stat, myth/fact, end card. On top: tag,
// AI label, headline (hook), name lower-third, captions, progress bar. Media comes from the
// preview's public folder (media/...); without a face video a plain stand-in is drawn.

export type TemplateWord = { text: string; start_s: number; end_s: number };

export type StyleTemplateProps = {
  kit: StyleKitName;
  duration_s: number;
  /** Small pill at the top, e.g. "LEGAL TIP". */
  tag: string;
  /** Under the name in the lower-third, e.g. "Family lawyer". */
  role_label: string;
  /** The hook, shown big at the start; the word in `headline_key` takes the highlight colour. */
  headline: string;
  headline_key: string;
  /** Caption pages (real edits: lib/captions.ts groupPages, flattened; previews: simplePages). */
  pages: TemplateWord[][];
  /** The kit's caption style, or a lower one after a Gate 5 caption fix. */
  caption_style: CaptionStyleName;
  scenes: Scene[];
  /** b-roll label → photo, for parts with no video. */
  photos?: Record<string, { src: string; width?: number; height?: number }>;
  /** Scene b-roll label → media path (null = stand-in). */
  broll: Record<string, { src: string; duration_s: number; width?: number; height?: number } | null>;
  /** A number from the video's id: transitions and card sides differ between videos. */
  variant?: number;
  /** The script's key words. */
  emphasis?: string[];
  /** Follow / subscribe / comment / share buttons, when the script asks (lib/cta-buttons.ts). */
  buttons?: CtaGroup[];
  /** Previews only: draws helper labels ("B-roll: …", a look-alike AI label). Never in real videos. */
  preview?: boolean;
  /** Trial video: FFmpeg puts the trial tag where the kit tag goes, so the kit tag is left out. */
  trial?: boolean;
  face: { src: string; duration_s: number } | null;
  name: string;
  handle: string;
  cta: string;
};

const FPS = 30;
const W = 1080;
const H = 1920;
export const TEMPLATE_SIZE = { width: W, height: H, fps: FPS } as const;
const SEAM = 960;
/** Cards, headlines and bubbles start here: below the row of the AI label (lib/edit.ts EDIT_OVERLAYS.label, y 262). */
const TOP = 340;
/** The AI label's row: the kit tag sits on the right of it (the trial tag's place on trial videos). */
const LABEL_ROW_Y = 250;
const f = (s: number) => Math.round(s * FPS);
const onPanel = (kit: StyleKit) => (kit.panel === "#FFFFFF" ? "#FFFFFF" : "#111111");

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
// The face "plane": always a full 1080x1920 picture; scenes crop / shrink it.
// ---------------------------------------------------------------------------

function FacePlane({ face, kit, startFrame }: { face: StyleTemplateProps["face"]; kit: StyleKit; startFrame: number }) {
  if (face) {
    const len = Math.max(1, Math.floor(face.duration_s * FPS));
    return (
      // Negative "from": the clip keeps playing on the global clock, whatever scene shows it.
      <Sequence from={-startFrame}>
        <Loop durationInFrames={len}>
          <OffthreadVideo src={staticFile(face.src)} muted style={{ width: W, height: H, objectFit: "cover" }} />
        </Loop>
      </Sequence>
    );
  }
  return (
    <AbsoluteFill style={{ background: "linear-gradient(180deg, #3a4150 0%, #1d222b 100%)", alignItems: "center" }}>
      <div style={{ position: "absolute", top: 500, width: 330, height: 400, borderRadius: "50%", background: "#c9a48a" }} />
      <div
        style={{
          position: "absolute",
          top: 870,
          width: 760,
          height: 1050,
          borderRadius: "380px 380px 0 0",
          background: kit.panel === "#FFFFFF" ? "#2f5d6b" : "#2b2f3a",
        }}
      />
      <div style={{ position: "absolute", top: 1080, fontFamily: "Poppins SemiBold", fontSize: 34, color: "rgba(255,255,255,0.55)" }}>
        Aap ka HeyGen twin yahan
      </div>
    </AbsoluteFill>
  );
}

/** A window onto the face plane: `box` on screen, the plane scaled and shifted inside it. */
function FaceWindow({ box, scale = 1, shiftY = 0, zoom = 1, children }: { box: CSSProperties; scale?: number; shiftY?: number; zoom?: number; children: ReactNode }) {
  return (
    <div style={{ position: "absolute", overflow: "hidden", ...box }}>
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 0,
          width: W,
          height: H,
          transformOrigin: "50% 35%",
          transform: `translateX(-50%) translateY(${shiftY}px) scale(${scale * zoom})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function Broll({ clip, photo, label, kit, box, preview }: { clip: StyleTemplateProps["broll"][string] | undefined; photo?: { src: string; width?: number; height?: number }; label: string; kit: StyleKit; box: CSSProperties; preview?: boolean }) {
  const frame = useCurrentFrame();
  const zoom = interpolate(frame, [0, 4 * FPS], [1.04, 1.14], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", overflow: "hidden", background: "#222", ...box }}>
      {clip ? (
        // A clip shorter than its scene loops (never a frozen last frame).
        <Loop durationInFrames={Math.max(1, Math.floor(clip.duration_s * FPS) - 1)}>
          <OffthreadVideo src={staticFile(clip.src)} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </Loop>
      ) : photo ? (
        // No video was found: the photo moves slowly instead.
        <Img src={staticFile(photo.src)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1 + (zoom - 1) * 2}) translateX(${(zoom - 1.09) * 220}px)` }} />
      ) : (
        <div style={{ width: "100%", height: "100%", background: `linear-gradient(135deg, ${kit.panel} 0%, #5a6070 100%)`, transform: `scale(${zoom})` }} />
      )}
      {preview ? (
        <div style={{ position: "absolute", left: 60, top: 150, fontFamily: "Poppins SemiBold", fontSize: 26, color: "rgba(255,255,255,0.8)" }}>B-roll: {label}</div>
      ) : null}
    </div>
  );
}

function FaceCircle({ props, kit, startFrame, size = 330, top = TOP + 20 }: { props: StyleTemplateProps; kit: StyleKit; startFrame: number; size?: number; top?: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 14 } });
  // Plane at half size; the head (about y 700 on the plane) sits in the middle of the circle.
  const scale = 0.5;
  return (
    <div
      style={{
        position: "absolute",
        right: 70,
        top,
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        border: `10px solid ${kit.highlight}`,
        boxShadow: "0 18px 50px rgba(0,0,0,0.45)",
        transform: `scale(${pop})`,
        background: "#222",
      }}
    >
      <FaceWindow box={{ inset: 0 }} scale={scale} shiftY={size / 2 - 700 * scale - (H * (1 - scale)) * 0.35}>
        <FacePlane face={props.face} kit={kit} startFrame={startFrame} />
      </FaceWindow>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------

function PointCard({ text, number, kit, lengthFrames }: { text: string; number: number; kit: StyleKit; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const inS = spring({ frame, fps, config: { damping: 15 } });
  const out = interpolate(frame, [lengthFrames - 6, lengthFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        top: TOP,
        left: 70,
        right: 70,
        display: "flex",
        alignItems: "center",
        gap: 28,
        padding: "26px 34px",
        background: kit.panel,
        color: kit.panel_text,
        borderRadius: 28,
        borderLeft: `14px solid ${kit.highlight}`,
        boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
        transform: `translateX(${(1 - inS) * -900}px)`,
        opacity: out,
      }}
    >
      <div
        style={{
          minWidth: 92,
          height: 92,
          borderRadius: "50%",
          background: kit.highlight,
          color: onPanel(kit),
          fontFamily: "Anton",
          fontSize: 58,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {number}
      </div>
      <div style={{ fontFamily: "Poppins Bold", fontSize: 50, lineHeight: 1.15 }}>{text}</div>
    </div>
  );
}

function StatScene({ text, kit }: { text: string; kit: StyleKit }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [value, label = ""] = text.split("|");
  const s = spring({ frame, fps, config: { damping: 13 } });
  // Counts up when the value is a count ("70%", "7 days", "2x"); a year is shown as it is.
  const shown = statShown(value, frame / (0.7 * fps));
  const dark = kit.panel !== "#FFFFFF";
  return (
    <AbsoluteFill
      style={{
        background: dark ? `radial-gradient(circle at 50% 40%, ${kit.panel} 0%, #050505 100%)` : "linear-gradient(180deg, #FFFFFF 0%, #DDF1EE 100%)",
        alignItems: "center",
        justifyContent: "center",
        padding: "0 90px",
      }}
    >
      <div style={{ fontFamily: "Anton", fontSize: Math.min(260, Math.floor(1500 / Math.max(1, value.length))), lineHeight: 1, whiteSpace: "nowrap", color: kit.highlight, transform: `scale(${0.6 + 0.4 * s})` }}>{shown}</div>
      <div
        style={{
          marginTop: 30,
          fontFamily: "Poppins Bold",
          fontSize: 56,
          lineHeight: 1.2,
          textAlign: "center",
          color: dark ? "#FFFFFF" : kit.panel_text,
          opacity: interpolate(frame, [6, 16], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
        }}
      >
        {label}
      </div>
      {/^\d{1,3}\s*%/.test(value) ? (
        <div style={{ marginTop: 44, width: 760, height: 34, borderRadius: 17, background: "rgba(128,128,128,0.3)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${Math.min(100, parseInt(value, 10)) * Math.min(1, frame / (1.2 * fps))}%`, background: kit.highlight, borderRadius: 17 }} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
}

function MythFact({ text, kit, lengthFrames }: { text: string; kit: StyleKit; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [myth, fact = ""] = text.split("|");
  const factAt = Math.round(lengthFrames * 0.4);
  const mythIn = spring({ frame, fps, config: { damping: 15 } });
  const strike = interpolate(frame, [factAt - 10, factAt], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const factIn = spring({ frame: frame - factAt, fps, config: { damping: 14 } });
  const row = (label: string, body: string, colour: string, extra: CSSProperties): ReactNode => (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "24px 34px", borderRadius: 26, ...extra }}>
      <div style={{ fontFamily: "Poppins Bold", fontSize: 30, letterSpacing: 3, color: colour }}>{label}</div>
      <div style={{ fontFamily: "Poppins Bold", fontSize: 50, lineHeight: 1.15, position: "relative" }}>{body}</div>
    </div>
  );
  return (
    <div style={{ position: "absolute", top: TOP, left: 70, right: 70, display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ position: "relative", transform: `translateX(${(1 - mythIn) * -900}px)`, opacity: factIn > 0.05 ? 0.75 : 1 }}>
        {row("MYTH", myth, "#FF6B6B", { background: "rgba(20,20,20,0.85)", color: "#FFFFFF" })}
        <div style={{ position: "absolute", left: 34, top: "62%", height: 7, width: `${strike * 0.85}%`, background: "#FF6B6B", borderRadius: 4 }} />
      </div>
      <div style={{ transform: `translateX(${(1 - factIn) * 900}px)` }}>
        {row("FACT", fact, kit.highlight, { background: kit.panel, color: kit.panel_text, borderLeft: `14px solid ${kit.highlight}` })}
      </div>
    </div>
  );
}

const parts = (text: string | undefined) => (text ?? "").split("|").map((p) => p.trim()).filter(Boolean);
const clampIn = (frame: number, from: number, to: number) => interpolate(frame, [from, to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

/** A tick drawn with its stroke (draws itself in over ~8 frames). */
function Tick({ progress, colour, size = 64 }: { progress: number; colour: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="30" fill={colour} opacity={0.18 + 0.82 * Math.min(1, progress * 2)} />
      <path d="M18 33 L28 43 L47 22" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="48" strokeDashoffset={48 * (1 - progress)} />
    </svg>
  );
}

function Checklist({ text, kit, lengthFrames }: { text: string; kit: StyleKit; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const items = parts(text);
  const every = lengthFrames / (items.length + 0.5);
  return (
    <div
      style={{
        position: "absolute",
        top: TOP,
        left: 70,
        right: 70,
        padding: "30px 36px",
        background: kit.panel,
        color: kit.panel_text,
        borderRadius: 28,
        boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
        display: "flex",
        flexDirection: "column",
        gap: 22,
        transform: `scale(${0.9 + 0.1 * clampIn(frame, 0, 8)})`,
        opacity: clampIn(frame, 0, 6),
      }}
    >
      {items.map((item, i) => {
        const at = Math.round(i * every + 6);
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 24, opacity: 0.35 + 0.65 * clampIn(frame, at - 4, at) }}>
            <Tick progress={clampIn(frame, at, at + 8)} colour={kit.highlight} />
            <div style={{ fontFamily: "Poppins Bold", fontSize: 48, lineHeight: 1.15 }}>{item}</div>
          </div>
        );
      })}
    </div>
  );
}

function BeforeAfter({ scene, props, kit, startFrame, lengthFrames }: { scene: Scene; props: StyleTemplateProps; kit: StyleKit; startFrame: number; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const [beforeClip, afterClip] = parts(scene.broll);
  const [beforeLabel = "Before", afterLabel = "After"] = parts(scene.text);
  // The AFTER half wipes in from the left at a third of the scene.
  const wipe = clampIn(frame, lengthFrames * 0.3, lengthFrames * 0.3 + 12);
  const pill = (label: string, word: string, colour: string, textColour: string): ReactNode => (
    <div style={{ position: "absolute", left: 50, top: SEAM - 100, display: "flex", gap: 14, alignItems: "center" }}>
      <div style={{ fontFamily: "Poppins Bold", fontSize: 30, letterSpacing: 3, padding: "8px 20px", borderRadius: 999, background: colour, color: textColour }}>{word}</div>
      <div style={{ fontFamily: "Poppins Bold", fontSize: 40, color: "#FFFFFF", textShadow: "0 3px 10px rgba(0,0,0,0.8)" }}>{label}</div>
    </div>
  );
  return (
    <AbsoluteFill>
      <Broll clip={props.broll[beforeClip]} preview={props.preview} label={beforeClip} kit={kit} box={{ left: 0, top: 0, width: W, height: SEAM }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: SEAM, filter: "grayscale(0.6)" }} />
      {pill(beforeLabel, "BEFORE", "rgba(20,20,20,0.85)", "#FFFFFF")}
      <div style={{ position: "absolute", left: 0, top: SEAM, width: W * wipe, height: H - SEAM, overflow: "hidden" }}>
        <Broll clip={props.broll[afterClip]} preview={props.preview} label={afterClip} kit={kit} box={{ left: 0, top: 0, width: W, height: H - SEAM }} />
        <div style={{ position: "absolute", left: 50, top: 40, display: "flex", gap: 14, alignItems: "center" }}>
          <div style={{ fontFamily: "Poppins Bold", fontSize: 30, letterSpacing: 3, padding: "8px 20px", borderRadius: 999, background: kit.highlight, color: onPanel(kit) }}>AFTER</div>
          <div style={{ fontFamily: "Poppins Bold", fontSize: 40, color: "#FFFFFF", textShadow: "0 3px 10px rgba(0,0,0,0.8)" }}>{afterLabel}</div>
        </div>
      </div>
      <FaceCircle props={props} kit={kit} startFrame={startFrame} size={240} top={SEAM - 120} />
    </AbsoluteFill>
  );
}

function DocumentZoom({ scene, props, kit, startFrame, lengthFrames }: { scene: Scene; props: StyleTemplateProps; kit: StyleKit; startFrame: number; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const [title = "Document", line = ""] = parts(scene.text);
  const zoom = interpolate(frame, [6, lengthFrames * 0.55], [1, 1.14], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const marker = clampIn(frame, lengthFrames * 0.35, lengthFrames * 0.6);
  const bar = (w: number, k: number) => <div key={k} style={{ height: 18, width: `${w}%`, background: "#D9DCE3", borderRadius: 9 }} />;
  return (
    <AbsoluteFill>
      <FaceWindow box={{ inset: 0 }}>
        <FacePlane face={props.face} kit={kit} startFrame={startFrame} />
      </FaceWindow>
      <AbsoluteFill style={{ background: "rgba(10,12,18,0.72)" }} />
      <div
        style={{
          position: "absolute",
          top: 300,
          left: 110,
          width: 860,
          padding: "56px 60px",
          background: "#FFFFFF",
          borderRadius: 10,
          boxShadow: "0 30px 80px rgba(0,0,0,0.5)",
          transformOrigin: "50% 62%",
          transform: `scale(${zoom}) translateY(${(1 - clampIn(frame, 0, 8)) * 120}px)`,
          display: "flex",
          flexDirection: "column",
          gap: 20,
        }}
      >
        <div style={{ fontFamily: "Poppins Bold", fontSize: 40, color: "#1B2130", textTransform: "uppercase", letterSpacing: 2 }}>{title}</div>
        {[92, 85, 96, 70].map(bar)}
        <div style={{ position: "relative", fontFamily: "Poppins SemiBold", fontSize: 36, lineHeight: 1.3, color: "#1B2130", padding: "4px 0" }}>
          <div style={{ position: "absolute", left: -10, top: 0, bottom: 0, width: `calc(${marker * 100}% + 20px)`, background: kit.highlight, opacity: 0.45, borderRadius: 6 }} />
          <span style={{ position: "relative" }}>{line}</span>
        </div>
        {[88, 94, 60].map(bar)}
      </div>
      <FaceCircle props={props} kit={kit} startFrame={startFrame} size={220} top={1190} />
    </AbsoluteFill>
  );
}

function ReviewCard({ text, kit, lengthFrames }: { text: string; kit: StyleKit; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [quote = "", who = ""] = parts(text);
  const inS = spring({ frame, fps, config: { damping: 15 } });
  const out = interpolate(frame, [lengthFrames - 6, lengthFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        top: TOP,
        left: 70,
        right: 70,
        padding: "34px 40px",
        background: "#FFFFFF",
        color: "#1B2130",
        borderRadius: 28,
        boxShadow: "0 20px 60px rgba(0,0,0,0.35)",
        transform: `translateY(${(1 - inS) * -300}px)`,
        opacity: out,
      }}
    >
      <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
        {[0, 1, 2, 3, 4].map((i) => {
          const s = spring({ frame: frame - 6 - i * 3, fps, config: { damping: 10, stiffness: 200 } });
          return (
            <svg key={i} width="56" height="56" viewBox="0 0 24 24" style={{ transform: `scale(${s})` }}>
              <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7L12 17.3 5.8 20.9l1.6-7L2 9.2l7.1-.6z" fill="#F5B301" />
            </svg>
          );
        })}
      </div>
      <div style={{ fontFamily: "Poppins Bold", fontSize: 46, lineHeight: 1.2 }}>&ldquo;{quote}&rdquo;</div>
      {who ? <div style={{ marginTop: 14, fontFamily: "Poppins SemiBold", fontSize: 32, color: "#5B6475" }}>— {who}</div> : null}
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 14, background: kit.highlight, borderRadius: "28px 0 0 28px" }} />
    </div>
  );
}

function MapPin({ scene, props, kit, startFrame, lengthFrames }: { scene: Scene; props: StyleTemplateProps; kit: StyleKit; startFrame: number; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [place = "", detail = ""] = parts(scene.text);
  const dark = kit.panel !== "#FFFFFF" && kit.panel !== "#14213D";
  const land = dark ? "#1E1E22" : "#ECE9E1";
  const road = dark ? "#34343A" : "#FFFFFF";
  const drop = spring({ frame: frame - 6, fps, config: { damping: 9, stiffness: 140 } });
  const ripple = ((frame - 14) % 30) / 30;
  const drift = interpolate(frame, [0, lengthFrames], [1.0, 1.08]);
  return (
    <AbsoluteFill style={{ background: land, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `scale(${drift})` }}>
        <div style={{ position: "absolute", left: 120, top: 260, width: 360, height: 300, borderRadius: 60, background: dark ? "#22352A" : "#CFE3C5" }} />
        <div style={{ position: "absolute", right: 80, top: 1200, width: 420, height: 380, borderRadius: 90, background: dark ? "#1C2A36" : "#BFD9EA" }} />
        {[380, 820, 1340].map((y, i) => <div key={`h${i}`} style={{ position: "absolute", left: -100, top: y, width: W + 200, height: 44, background: road, transform: `rotate(${i === 1 ? -8 : 4}deg)` }} />)}
        {[260, 700].map((x, i) => <div key={`v${i}`} style={{ position: "absolute", left: x, top: -100, width: 40, height: H + 200, background: road, transform: `rotate(${i ? 6 : -3}deg)` }} />)}
      </AbsoluteFill>
      <div style={{ position: "absolute", left: W / 2 - 110, top: 760, width: 220, height: 220, borderRadius: "50%", border: `6px solid ${kit.highlight}`, opacity: frame > 14 ? 1 - ripple : 0, transform: `scale(${0.3 + ripple})` }} />
      <div
        style={{
          position: "absolute",
          left: W / 2 - 60,
          top: 720,
          width: 120,
          height: 120,
          borderRadius: "50% 50% 50% 0",
          background: kit.highlight,
          transform: `translateY(${(1 - drop) * -700}px) rotate(-45deg)`,
          boxShadow: "0 18px 40px rgba(0,0,0,0.35)",
        }}
      >
        <div style={{ position: "absolute", left: 38, top: 38, width: 44, height: 44, borderRadius: "50%", background: "#FFFFFF" }} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 90,
          right: 90,
          top: 930,
          textAlign: "center",
          padding: "24px 30px",
          background: kit.panel,
          color: kit.panel_text,
          borderRadius: 24,
          opacity: clampIn(frame, 14, 22),
          boxShadow: "0 18px 50px rgba(0,0,0,0.3)",
        }}
      >
        <div style={{ fontFamily: "Poppins Bold", fontSize: 54 }}>{place}</div>
        {detail ? <div style={{ fontFamily: "Poppins SemiBold", fontSize: 34, opacity: 0.85 }}>{detail}</div> : null}
      </div>
      <FaceCircle props={props} kit={kit} startFrame={startFrame} size={240} top={TOP + 20} />
    </AbsoluteFill>
  );
}

function QuestionBubble({ text, kit, lengthFrames }: { text: string; kit: StyleKit; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 11, stiffness: 170 } });
  const out = interpolate(frame, [lengthFrames - 6, lengthFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", top: TOP, left: 80, right: 80, transform: `scale(${pop})`, transformOrigin: "20% 100%", opacity: out }}>
      <div style={{ position: "relative", background: "#FFFFFF", color: "#1B2130", borderRadius: 34, padding: "30px 36px 30px 130px", boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
        <div
          style={{
            position: "absolute",
            left: 26,
            top: "50%",
            marginTop: -42,
            width: 84,
            height: 84,
            borderRadius: "50%",
            background: kit.highlight,
            color: onPanel(kit),
            fontFamily: "Anton",
            fontSize: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          ?
        </div>
        <div style={{ fontFamily: "Poppins Bold", fontSize: 50, lineHeight: 1.2 }}>{text}</div>
        <div style={{ position: "absolute", left: 90, bottom: -30, width: 0, height: 0, borderLeft: "26px solid transparent", borderRight: "26px solid transparent", borderTop: "34px solid #FFFFFF" }} />
      </div>
    </div>
  );
}

function EndCard({ props, kit }: { props: StyleTemplateProps; kit: StyleKit }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 16 } });
  const dark = kit.panel !== "#FFFFFF";
  return (
    <AbsoluteFill
      style={{
        background: dark ? `radial-gradient(circle at 50% 35%, ${kit.panel} 0%, #000 100%)` : "linear-gradient(180deg, #FFFFFF 0%, #E6F4F2 100%)",
        opacity: Math.min(1, frame / 8),
        alignItems: "center",
        justifyContent: "center",
        gap: 34,
      }}
    >
      <div style={{ width: 220, height: 220, borderRadius: "50%", overflow: "hidden", border: `10px solid ${kit.highlight}`, background: "#c9a48a", transform: `scale(${s})`, position: "relative" }}>
        {props.face ? (
          <FaceWindow box={{ inset: 0 }} scale={0.36} shiftY={110 - 700 * 0.36 - H * 0.64 * 0.35}>
            <FacePlane face={props.face} kit={kit} startFrame={0} />
          </FaceWindow>
        ) : null}
      </div>
      <div style={{ fontFamily: kit.headline_font.family, fontSize: 76, color: dark ? "#FFFFFF" : kit.panel_text, textTransform: kit.headline_font.uppercase ? "uppercase" : "none" }}>
        {props.name}
      </div>
      <div style={{ fontFamily: "Poppins SemiBold", fontSize: 42, color: dark ? "rgba(255,255,255,0.75)" : "#4b6870" }}>{props.handle}</div>
      {/* Not when the script asks: then the animated buttons show where it is said. */}
      {props.buttons?.length ? null : (
      <div
        style={{
          marginTop: 20,
          fontFamily: "Poppins Bold",
          fontSize: 48,
          color: onPanel(kit),
          background: kit.highlight,
          padding: "20px 54px",
          borderRadius: 999,
          transform: `translateY(${(1 - s) * 80}px)`,
        }}
      >
        {props.cta}
      </div>
      )}
    </AbsoluteFill>
  );
}

/** How a scene arrives: a quick slide or zoom (calm kits only fade), plus a colour swipe for energetic. */
function Enter({ scene, kit, kitName, index, variant, children }: { scene: Scene; kit: StyleKit; kitName: StyleKitName; index: number; variant: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  if (index === 0) return <AbsoluteFill>{children}</AbsoluteFill>;
  const p = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const ease = 1 - (1 - p) * (1 - p);
  if (kitName === "trust") return <AbsoluteFill style={{ opacity: 0.35 + 0.65 * ease }}>{children}</AbsoluteFill>;
  // Scenes that show the speaker large simply cut in: no zoom or slide on a person.
  const face = FACE_SCENES.includes(scene.type) || scene.type === "split";
  if (face) return <AbsoluteFill>{children}</AbsoluteFill>;
  // The zoom is larger than the slide, so no black edge ever shows.
  // Three ways in, one per video: sideways, from below, or a plain zoom.
  const way = variant % 3;
  const shift = way === 2 ? 0 : (index % 2 === 0 ? 1 : -1) * 40 * (1 - ease);
  const slide = way === 0 ? shift : 0;
  const rise = way === 1 ? Math.abs(shift) : 0;
  const swipe = interpolate(frame, [0, 8], [-0.5, 1.5], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: `translate(${slide}px, ${rise}px) scale(${1 + 0.1 * (1 - ease)})` }}>{children}</AbsoluteFill>
      {kitName === "energetic" && way === 0 && frame < 8 ? (
        <div style={{ position: "absolute", top: -100, bottom: -100, left: swipe * W - 90, width: 180, background: kit.highlight, opacity: 0.85, transform: "skewX(-14deg)" }} />
      ) : null}
    </AbsoluteFill>
  );
}

function SceneView({ scene, props, kit, cardNumber }: { scene: Scene; props: StyleTemplateProps; kit: StyleKit; cardNumber: number }) {
  const start = f(scene.start_s);
  const length = f(scene.end_s - scene.start_s);
  const t = (start + useCurrentFrame()) / FPS;
  const buttonsNow = (props.buttons ?? []).some((g) => t >= g.start_s && t < g.end_s);
  // The speaker is never zoomed (owner, 2 Dec 2026): the picture stays still, the cards move.
  const face = (box: CSSProperties = { inset: 0 }, shiftY = 0) => (
    <FaceWindow box={box} shiftY={shiftY}>
      <FacePlane face={props.face} kit={kit} startFrame={start} />
    </FaceWindow>
  );
  const brollClip = scene.broll ? props.broll[scene.broll.split("|")[0].trim()] : undefined;

  switch (scene.type) {
    case "full_face":
      return <AbsoluteFill>{face()}</AbsoluteFill>;
    case "face_card":
      return (
        <AbsoluteFill>
          {face()}
          <PointCard text={scene.text ?? ""} number={cardNumber} kit={kit} lengthFrames={length} />
        </AbsoluteFill>
      );
    case "split":
      return (
        <AbsoluteFill>
          <Broll clip={brollClip} photo={props.photos?.[scene.broll?.split("|")[0]?.trim() ?? ""]} preview={props.preview} label={scene.broll ?? ""} kit={kit} box={{ left: 0, top: 0, width: W, height: SEAM }} />
          {/* The head sits about 20% down the plane: show that part in the bottom half. */}
          {face({ left: 0, top: SEAM, width: W, height: H - SEAM }, -(H - SEAM) * 0.2 - 192)}
          {/* The coloured line between the two halves (owner: keep this one, in the middle only). */}
          <div style={{ position: "absolute", left: 0, right: 0, top: SEAM - 5, height: 10, background: kit.highlight }} />
          {scene.look ? (
            <SplitCard look={scene.look} scene={scene} kit={kit} words={props.pages.flat().filter((w) => w.start_s >= scene.start_s - 0.05 && w.start_s < scene.end_s - 0.05)} length={length} />
          ) : null}
        </AbsoluteFill>
      );
    case "broll_circle":
      return (
        <AbsoluteFill>
          <Broll clip={brollClip} preview={props.preview} label={scene.broll ?? ""} kit={kit} box={{ inset: 0 }} />
          <FaceCircle props={props} kit={kit} startFrame={start} />
        </AbsoluteFill>
      );
    case "stat":
      return (
        <AbsoluteFill>
          <StatScene text={scene.text ?? ""} kit={kit} />
          <FaceCircle props={props} kit={kit} startFrame={start} size={240} top={TOP + 20} />
        </AbsoluteFill>
      );
    case "myth_fact":
      return (
        <AbsoluteFill>
          {face()}
          <AbsoluteFill style={{ background: "rgba(0,0,0,0.25)" }} />
          <MythFact text={scene.text ?? ""} kit={kit} lengthFrames={length} />
        </AbsoluteFill>
      );
    case "checklist":
      return (
        <AbsoluteFill>
          {face()}
          <Checklist text={scene.text ?? ""} kit={kit} lengthFrames={length} />
        </AbsoluteFill>
      );
    case "before_after":
      return <BeforeAfter scene={scene} props={props} kit={kit} startFrame={start} lengthFrames={length} />;
    case "document_zoom":
      return <DocumentZoom scene={scene} props={props} kit={kit} startFrame={start} lengthFrames={length} />;
    case "review_card":
      return (
        <AbsoluteFill>
          {face()}
          <ReviewCard text={scene.text ?? ""} kit={kit} lengthFrames={length} />
        </AbsoluteFill>
      );
    case "map_pin":
      return <MapPin scene={scene} props={props} kit={kit} startFrame={start} lengthFrames={length} />;
    case "question":
      return (
        <AbsoluteFill>
          {face()}
          <QuestionBubble text={scene.text ?? ""} kit={kit} lengthFrames={length} />
        </AbsoluteFill>
      );
    case "side_card":
      // A low card would sit under the follow / share buttons: it waits while they are on screen.
      if (scene.card !== "corner" && buttonsNow) return <AbsoluteFill>{face()}</AbsoluteFill>;
      return (
        <AbsoluteFill>
          {face()}
          <SideCard
            scene={scene}
            style={scene.card ?? "list"}
            kit={kit}
            photo={scene.photo ? (props.photos?.[scene.photo]?.src ?? null) : null}
            percent={scene.percent}
            words={props.pages.flat().filter((w) => w.start_s >= scene.start_s - 0.05 && w.start_s < scene.end_s - 0.05)}
            length={length}
            mirrored={(props.variant ?? 0) % 2 === 1}
          />
        </AbsoluteFill>
      );
    case "end_card":
      return <EndCard props={props} kit={kit} />;
  }
}

// ---------------------------------------------------------------------------
// Overlays
// ---------------------------------------------------------------------------

function Headline({ props, kit, lengthFrames }: { props: StyleTemplateProps; kit: StyleKit; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = headlineText(props.headline).split(" ");
  const out = interpolate(frame, [lengthFrames - 9, lengthFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const boxed = kit.panel !== "#111111";
  return (
    <div style={{ position: "absolute", top: TOP, left: 80, right: 80, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0 22px", opacity: out }}>
      {words.map((w, i) => {
        const s = spring({ frame: frame - i * 3, fps, config: { damping: 12, stiffness: 160 } });
        const key = w.replace(/[^\w]/g, "").toLowerCase() === props.headline_key.toLowerCase();
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              fontFamily: kit.headline_font.family,
              textTransform: kit.headline_font.uppercase ? "uppercase" : "none",
              fontSize: kit.headline_font.family === "Anton" ? 84 : 58,
              lineHeight: 1.15,
              color: key ? onPanel(kit) : boxed ? kit.panel_text : "#FFFFFF",
              background: key ? kit.highlight : boxed ? kit.panel : "transparent",
              padding: boxed || key ? "2px 18px" : 0,
              borderRadius: 14,
              marginBottom: 10,
              WebkitTextStroke: boxed || key ? undefined : "6px #000",
              paintOrder: "stroke fill",
              transform: `translateY(${(1 - s) * 60}px) scale(${0.85 + 0.15 * s})`,
              opacity: s,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
}

/** Name + role, sliding in at the start: who is talking (strong for lawyers and doctors). */
function LowerThird({ props, kit, lengthFrames }: { props: StyleTemplateProps; kit: StyleKit; lengthFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 16 } });
  const out = interpolate(frame, [lengthFrames - 8, lengthFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", left: 60, top: TOP, display: "flex", opacity: out, transform: `translateX(${(1 - s) * -700}px)` }}>
      <div style={{ width: 12, background: kit.highlight, borderRadius: "8px 0 0 8px" }} />
      <div style={{ background: kit.panel, color: kit.panel_text, padding: "14px 30px", borderRadius: "0 12px 12px 0" }}>
        <div style={{ fontFamily: "Poppins Bold", fontSize: 40 }}>{props.name}</div>
        <div style={{ fontFamily: "Poppins SemiBold", fontSize: 28, opacity: 0.8 }}>{props.role_label}</div>
      </div>
    </div>
  );
}

/**
 * Previews only (no speech-to-text): pages of words, big_words 3 a page, the calmer styles up to 6;
 * a pause (a new beat) starts a new page. Real edits pass lib/captions.ts groupPages instead.
 */
export function simplePages(words: TemplateWord[], style: CaptionStyleName): TemplateWord[][] {
  const size = style === "big_words" ? 3 : 6;
  const pages: TemplateWord[][] = [];
  for (const w of words) {
    const page = pages[pages.length - 1];
    if (!page || page.length >= size || w.start_s - page[page.length - 1].end_s > 0.2) pages.push([w]);
    else page.push(w);
  }
  return pages;
}

function Captions({ props, kit, bottom, onLight, compact }: { props: StyleTemplateProps; kit: StyleKit; bottom: number; onLight: boolean; /** Smaller, to make room for the buttons above. */ compact?: boolean }) {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const style = CAPTION_STYLES[props.caption_style];
  const page = props.pages.find((p) => p.length > 0 && t >= p[0].start_s && t < p[p.length - 1].end_s + 0.05);
  if (!page) return null;
  const fadeIn = Math.min(1, (t - page[0].start_s) / kit.motion.fade_s);
  const boxed = props.caption_style === "small_box";
  return (
    <div style={{ position: "absolute", left: 120, right: 120, bottom, display: "flex", justifyContent: "center", opacity: fadeIn, transformOrigin: "50% 100%", transform: compact ? "scale(0.72)" : undefined }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "0 0.34em",
          fontFamily: `"${style.font}"`,
          fontSize: style.size,
          lineHeight: style.line_height,
          textTransform: style.uppercase ? "uppercase" : "none",
          background: boxed ? kit.panel : "transparent",
          padding: boxed ? "10px 26px" : 0,
          borderRadius: boxed ? 16 : 0,
          maxWidth: 840,
          textAlign: "center",
        }}
      >
        {page.map((w, i) => {
          const active = t >= w.start_s && t < w.end_s;
          const since = t - w.start_s;
          const pop = active && since < 0.16 ? 1 + (popScale(kit.motion.pop_scale, w.text.length) - 1) * Math.sin((since / 0.16) * Math.PI) : 1;
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                color: active ? kit.highlight : boxed || onLight ? kit.panel_text : "#FFFFFF",
                transform: `scale(${pop})`,
                WebkitTextStroke: style.outline > 4 ? `${style.outline}px #000` : undefined,
                paintOrder: "stroke fill",
                textShadow: boxed || onLight ? "none" : `0 ${Math.max(2, style.shadow * 2)}px 8px rgba(0,0,0,0.7)`,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function StyleTemplate(props: StyleTemplateProps) {
  const kit = STYLE_KITS[props.kit];
  const caption = CAPTION_STYLES[props.caption_style];
  useFonts([
    { family: caption.font, file: caption.font_file },
    { family: kit.headline_font.family, file: kit.headline_font.file },
    { family: "Anton", file: "Anton-Regular.ttf" },
    { family: "Poppins Bold", file: "Poppins-Bold.ttf" },
    { family: "Poppins SemiBold", file: "Poppins-SemiBold.ttf" },
  ]);
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const current = props.scenes.find((s) => t >= s.start_s && t < s.end_s) ?? props.scenes[props.scenes.length - 1];
  const first = props.scenes[0];
  let cards = 0;
  const cardNumbers = props.scenes.map((s) => (s.type === "face_card" ? ++cards : 0));
  // The big hook shows first (captions wait, so the words are not written twice), then the name.
  const headlineS = first ? Math.min(HEADLINE_S, first.end_s - first.start_s) : 0;
  const nameS = first ? first.end_s - first.start_s - headlineS : 0;
  // Captions: just above the seam in a split screen, else low; none on the end card.
  const captionBottom = current?.type === "split" ? H - SEAM + 24 : 400;
  const lightMap = current?.type === "map_pin" && (kit.panel === "#FFFFFF" || kit.panel === "#14213D");
  const onLight = (current?.type === "stat" && kit.panel === "#FFFFFF") || lightMap;
  const dimEdges = !["stat", "end_card", "map_pin"].includes(current?.type ?? "");
  const buttons = (props.buttons ?? []).find((g) => t >= g.start_s && t < g.end_s);
  // Below the face; over the footage in a split screen; under the name and button of the end card.
  const buttonsTop = current?.type === "split" ? 560 : current?.type === "end_card" ? 1380 : 1165;
  // The lower and list cards sit where the captions are, and say the words themselves.
  const cardCaptions = current?.type === "side_card" && current.card !== "corner" && !buttons;

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {props.scenes.map((scene, i) => (
        <Sequence key={i} from={f(scene.start_s)} durationInFrames={Math.max(1, f(scene.end_s - scene.start_s))}>
          <Enter scene={scene} kit={kit} kitName={props.kit} index={i} variant={props.variant ?? 0}>
            <SceneView scene={scene} props={props} kit={kit} cardNumber={cardNumbers[i]} />
          </Enter>
        </Sequence>
      ))}
      {dimEdges ? (
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.5) 100%)" }} />
      ) : null}
      {current?.type !== "end_card" ? (
        <>
          {/* The kit tag, right of the AI label; on trial videos that place holds the trial tag. */}
          {props.trial || !props.tag ? null : (
            <div
              style={{
                position: "absolute",
                top: LABEL_ROW_Y,
                right: 140,
                fontFamily: "Poppins Bold",
                fontSize: 30,
                letterSpacing: 2,
                color: onPanel(kit),
                background: kit.highlight,
                padding: "8px 22px",
                borderRadius: 999,
              }}
            >
              {props.tag}
            </div>
          )}
          {/* Real videos: FFmpeg draws the AI label here (lib/edit.ts). Previews draw a look-alike. */}
          {props.preview ? (
            <div style={{ position: "absolute", top: LABEL_ROW_Y, left: 140, fontFamily: "Poppins SemiBold", fontSize: 34, color: "#FFFFFF", background: "rgba(0,0,0,0.55)", padding: "4px 12px" }}>
              AI-generated
            </div>
          ) : null}
          {t >= headlineS && !cardCaptions ? <Captions props={props} kit={kit} bottom={captionBottom} onLight={onLight} compact={Boolean(buttons)} /> : null}
        </>
      ) : null}
      {(props.buttons ?? []).map((group, i) => (
        <Sequence key={`cta-${i}`} from={f(group.start_s)} durationInFrames={Math.max(1, f(group.end_s - group.start_s))}>
          <CtaButtons group={group} top={buttonsTop} highlight={kit.highlight} onHighlight={onPanel(kit)} />
        </Sequence>
      ))}
      {first ? (
        <Sequence durationInFrames={Math.max(1, f(headlineS))}>
          <Headline props={props} kit={kit} lengthFrames={Math.max(1, f(headlineS))} />
        </Sequence>
      ) : null}
      {first && nameS >= 0.8 && props.name ? (
        <Sequence from={f(headlineS)} durationInFrames={f(nameS)}>
          <LowerThird props={props} kit={kit} lengthFrames={f(nameS)} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
}
