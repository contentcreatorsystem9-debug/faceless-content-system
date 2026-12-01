// Remotion graphics layer, step 1: the layer's data and its animation maths (pure).
import { describe, expect, it } from "vitest";
import script from "@/tests/fixtures/stt/sample-script.json";
import fixture from "@/tests/fixtures/stt/sample-transcript.json";
import { alignWords, CAPTION_LAYOUT, CAPTION_STYLES, captionBoxTop, DEFAULT_HIGHLIGHT_COLOUR, groupPages, NO_WORDS_HEARD } from "@/lib/captions";
import {
  buildGraphicsLayerProps,
  GRAPHICS_LAYER,
  graphicsLayerPropsSchema,
  layerFrames,
  pageAt,
  textBottomInBand,
  pageOpacity,
  wordScale,
} from "@/lib/graphics-layer";
import { transcriptSchema } from "@/lib/stt";

const transcript = transcriptSchema.parse(fixture);
const input = { displayText: script.display_text, transcript, durationS: 6, highlightColour: "#ff5a1f" };

describe("buildGraphicsLayerProps", () => {
  it("uses exactly the .ass captions' pages and word timings (big_words)", () => {
    const props = buildGraphicsLayerProps(input);
    const expected = groupPages(alignWords(script.display_text, transcript), "big_words");
    expect(props.pages.map((p) => [p.start_s, p.end_s, p.scale])).toEqual(expected.map((p) => [p.start_s, p.end_s, p.scale]));
    expect(props.pages.flatMap((p) => p.lines.flat().map((w) => w.text)).join(" ")).toBe(script.display_text);
    expect(graphicsLayerPropsSchema.safeParse(props).success).toBe(true);
  });

  it("sits in the same caption band: below the face zone, above the bottom safe margin, inside the side margins", () => {
    const props = buildGraphicsLayerProps(input);
    const style = CAPTION_STYLES.big_words;
    expect(props.text_bottom_y).toBe(captionBoxTop("big_words", 0) + style.outline + style.shadow);
    expect(props.text_bottom_y).toBeLessThanOrEqual(CAPTION_LAYOUT.height - CAPTION_LAYOUT.safe.bottom);
    const twoLineTop = props.text_bottom_y - 2 * props.font_size * props.line_height;
    expect(twoLineTop).toBeGreaterThan(CAPTION_LAYOUT.face_zone.bottom);
    expect(props.side_margin_px).toBe(CAPTION_LAYOUT.safe.left);
  });

  it("speed: the layer is only the caption band (starts at the face zone's bottom, holds the 2-line page with its pop)", () => {
    const props = buildGraphicsLayerProps(input);
    expect(props.band_top_y).toBe(CAPTION_LAYOUT.face_zone.bottom);
    expect(props.height % 2).toBe(0);
    expect(props.height).toBeLessThan(CAPTION_LAYOUT.height / 4);
    // The band reaches below the text's outline and shadow…
    expect(props.band_top_y + props.height).toBeGreaterThanOrEqual(props.text_bottom_y + props.outline_px + props.shadow_px);
    // …and above the top of a 2-line page grown by the pop.
    const poppedTop = props.text_bottom_y - 2 * props.font_size * props.line_height * props.pop_scale;
    expect(poppedTop).toBeGreaterThanOrEqual(props.band_top_y);
    expect(textBottomInBand(props)).toBe(props.band_top_y + props.height - props.text_bottom_y);
    expect(textBottomInBand(props)).toBeGreaterThan(0);
  });

  it("brand colour for the active word; a bad colour falls back to the default", () => {
    expect(buildGraphicsLayerProps(input).highlight_colour).toBe("#FF5A1F");
    expect(buildGraphicsLayerProps({ ...input, highlightColour: "red" }).highlight_colour).toBe(DEFAULT_HIGHLIGHT_COLOUR);
    expect(buildGraphicsLayerProps({ ...input, highlightColour: null }).highlight_colour).toBe(DEFAULT_HIGHLIGHT_COLOUR);
  });

  it("no words heard → the same plain message as the .ass captions", () => {
    expect(() => buildGraphicsLayerProps({ ...input, transcript: { ...transcript, words: [] } })).toThrow(NO_WORDS_HEARD);
  });

  it("frame size, fps and length (frames) match the edited video", () => {
    const props = buildGraphicsLayerProps(input);
    expect([props.width, props.height, props.fps]).toEqual([1080, GRAPHICS_LAYER.band.height, GRAPHICS_LAYER.fps]);
    expect(layerFrames(props)).toBe(180);
    expect(layerFrames({ duration_s: 6.01, fps: 30 })).toBe(181);
    expect(layerFrames({ duration_s: 0.001, fps: 30 })).toBe(1);
  });
});

describe("animation maths", () => {
  const props = { pop_s: 0.16, pop_scale: 1.12 };

  it("a word pops only while it starts being said, then settles back to normal size", () => {
    const word = { start_s: 1 };
    expect(wordScale(word, 0.99, props)).toBe(1);
    expect(wordScale(word, 1, props)).toBe(1);
    expect(wordScale(word, 1.08, props)).toBeCloseTo(1.12, 5);
    expect(wordScale(word, 1.04, props)).toBeCloseTo(1.06, 5);
    expect(wordScale(word, 1.16, props)).toBeCloseTo(1, 9);
    expect(wordScale(word, 1.2, props)).toBe(1);
    expect(wordScale(word, 3, props)).toBe(1);
  });

  it("pages fade in and out and are hidden outside their time", () => {
    const page = { start_s: 2, end_s: 4 };
    expect(pageOpacity(page, 1.9, 0.12)).toBe(0);
    expect(pageOpacity(page, 2, 0.12)).toBe(0);
    expect(pageOpacity(page, 2.06, 0.12)).toBeCloseTo(0.5, 5);
    expect(pageOpacity(page, 3, 0.12)).toBe(1);
    expect(pageOpacity(page, 3.94, 0.12)).toBeCloseTo(0.5, 5);
    expect(pageOpacity(page, 4, 0.12)).toBe(0);
    expect(pageOpacity(page, 3, 0)).toBe(1);
  });

  it("pageAt finds the page on screen, or none between pages", () => {
    const p = { pages: [{ start_s: 0, end_s: 1, scale: 1, lines: [[{ text: "a", start_s: 0, end_s: 1 }]] }, { start_s: 2, end_s: 3, scale: 1, lines: [[{ text: "b", start_s: 2, end_s: 3 }]] }] };
    expect(pageAt(p, 0.5)?.lines[0][0].text).toBe("a");
    expect(pageAt(p, 1.5)).toBeNull();
    expect(pageAt(p, 2)?.lines[0][0].text).toBe("b");
    expect(pageAt(p, 3)).toBeNull();
  });
});
