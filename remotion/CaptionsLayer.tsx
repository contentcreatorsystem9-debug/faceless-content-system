import { useEffect, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { pageAt, pageOpacity, textBottomInBand, wordScale, type GraphicsLayerProps } from "../lib/graphics-layer";

// The transparent animated-captions layer (docs/REMOTION-PLAN.md step 3).
// Background is fully transparent: FFmpeg lays this layer over the edited video.
// Same words, pages and band as the .ass captions (lib/graphics-layer.ts); the
// difference is the motion: each page fades in/out and the word being said pops
// and turns the brand colour.

function useCaptionFont(family: string, file: string): void {
  const [handle] = useState(() => delayRender(`Loading caption font ${file}`));
  useEffect(() => {
    const face = new FontFace(family, `url(${staticFile(`fonts/${file}`)})`);
    face
      .load()
      .then((loaded) => {
        document.fonts.add(loaded);
        continueRender(handle);
      })
      .catch(() => continueRender(handle)); // a missing font still renders (fallback font); QA sees it
  }, [family, file, handle]);
}

export function CaptionsLayer(props: GraphicsLayerProps) {
  useCaptionFont(props.font_family, props.font_file);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const page = pageAt(props, t);

  return (
    <AbsoluteFill style={{ backgroundColor: "transparent" }}>
      {page ? (
        <div
          style={{
            position: "absolute",
            left: props.side_margin_px,
            right: props.side_margin_px,
            bottom: textBottomInBand(props),
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            opacity: pageOpacity(page, t, props.page_fade_s),
            fontFamily: `"${props.font_family}", Impact, sans-serif`,
            fontSize: props.font_size * page.scale,
            lineHeight: props.line_height,
            textTransform: props.uppercase ? "uppercase" : "none",
            textAlign: "center",
          }}
        >
          {page.lines.map((line, li) => (
            <div key={li} style={{ display: "flex", gap: "0.28em", justifyContent: "center" }}>
              {line.map((word, wi) => {
                const active = t >= word.start_s && t < word.end_s;
                return (
                  <span
                    key={wi}
                    style={{
                      display: "inline-block",
                      color: active ? props.highlight_colour : props.text_colour,
                      transform: `scale(${wordScale(word, t, props)})`,
                      transformOrigin: "50% 80%",
                      WebkitTextStroke: `${props.outline_px}px ${props.outline_colour}`,
                      paintOrder: "stroke fill",
                      textShadow: `0 ${props.shadow_px}px 0 ${props.outline_colour}`,
                    }}
                  >
                    {word.text}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </AbsoluteFill>
  );
}
