import { describe, expect, it, vi } from "vitest";
import type { ClaudeBrand } from "@/lib/claude";
import { HEYGEN_SPEECH, SPEECH_LETTERS_FAILED, heygenSpeech } from "@/lib/heygen-speech";
import type { RunTask } from "@/lib/qa/script-pipeline";

// Owner, 5 Dec 2026: HeyGen read Roman Urdu like English. A Roman Urdu brand's words go to
// HeyGen in Urdu letters (same words, English words written by sound) with the ElevenLabs voice.

const brand = (language: string): ClaudeBrand => ({
  id: "b1",
  name: "Zain Abid",
  niche: null,
  audience: null,
  offers: null,
  tone: null,
  sound_answers: {},
  samples: null,
  banned_words: [],
  language,
  profile_md: null,
  pillars: [],
  words_per_second: 2.5,
});

const URDU: Record<string, string> = {
  Assalam: "السلام",
  alaikum: "علیکم",
  main: "میں",
  Zain: "زین",
  hoon: "ہوں",
  business: "بزنس",
  tip: "ٹپ",
  "kya?": "کیا",
  kya: "کیا",
};

function fakeRun(answer?: (items: string[]) => string[]) {
  return vi.fn(async (_task: string, ctx: { input: { script: string; items: string[] } }) => ({
    items: answer ? answer(ctx.input.items) : ctx.input.items.map((w) => URDU[w] ?? w),
  })) as unknown as RunTask & ReturnType<typeof vi.fn>;
}

describe("heygenSpeech: what HeyGen is sent to say", () => {
  it("Roman Urdu: the same words in Urdu letters, sentence marks kept (Urdu style), ElevenLabs v3", async () => {
    const run = fakeRun();
    const out = await heygenSpeech("Assalam alaikum, main Zain hoon. business tip kya?", brand("roman_urdu"), run);
    expect(out.script).toBe("السلام علیکم، میں زین ہوں۔ بزنس ٹپ کیا؟");
    expect(out.voice).toEqual({ engine_type: "elevenlabs", model: "eleven_v3" });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![1].input).toEqual({
      script: "arabic",
      items: ["Assalam", "alaikum", "main", "Zain", "hoon", "business", "tip", "kya"],
    });
  });

  it("English and Hinglish: sent as written, default voice, no AI call", async () => {
    const run = fakeRun();
    for (const language of ["en", "hinglish"]) {
      expect(await heygenSpeech("Hello there.", brand(language), run)).toEqual({ script: "Hello there.", voice: null });
    }
    expect(run).not.toHaveBeenCalled();
    expect(Object.keys(HEYGEN_SPEECH)).toEqual(["roman_urdu"]);
  });

  it("text already in Urdu letters is not converted again", async () => {
    const run = fakeRun();
    const out = await heygenSpeech("میں زین ہوں۔", brand("roman_urdu"), run);
    expect(out).toEqual({ script: "میں زین ہوں۔", voice: HEYGEN_SPEECH.roman_urdu!.voice });
    expect(run).not.toHaveBeenCalled();
  });

  it("a wrong-sized or empty answer throws (never a half-converted script)", async () => {
    await expect(heygenSpeech("main Zain hoon", brand("roman_urdu"), fakeRun((items) => items.slice(1)))).rejects.toThrow(
      SPEECH_LETTERS_FAILED,
    );
    await expect(heygenSpeech("main Zain hoon", brand("roman_urdu"), fakeRun((items) => items.map(() => " ")))).rejects.toThrow(
      SPEECH_LETTERS_FAILED,
    );
  });
});
