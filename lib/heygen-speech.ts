import type { ClaudeBrand } from "@/lib/claude";
import type { RunTask } from "@/lib/qa/script-pipeline";
import { nativeScriptOf } from "@/lib/qa/script-letters";

// What HeyGen is sent to SAY (owner, 5 Dec 2026, after the first real renders).
//
// HeyGen finds the language from the script's letters (POST /v3/videos has no language
// field), and its default voice engine does not speak Urdu at all. A Roman Urdu script was
// read like English, with wrong sounds. Checked with GET /v3/videos/voice-capabilities
// (docs/HEYGEN-NOTES.md (i)): Urdu ("ur") works through ElevenLabs v3/v4, Fish and Cartesia;
// the twin's voice is an instant clone, which may use any engine. A 5.5 s test of Sir's twin
// in Urdu letters with ElevenLabs v3 cost the same per second as before.
//
// So, for a Roman Urdu brand: the SAME words are written in Urdu letters (only the letters
// change; English words stay English and are written by sound, "business" → بزنس) and sent
// with the ElevenLabs engine. Captions still come from display_text (Roman), never from this.
// Other languages are sent exactly as before.

export type HeygenVoice = { engine_type: string; model: string };

type SpeechPlan = { letters: "arabic" | "devanagari"; voice: HeygenVoice };

/** Brand language → how HeyGen says it. A language missing here is sent as written. */
export const HEYGEN_SPEECH: Readonly<Record<string, SpeechPlan>> = {
  roman_urdu: { letters: "arabic", voice: { engine_type: "elevenlabs", model: "eleven_v3" } },
};

/** Sentence marks in Urdu letters, so the voice still pauses where the script does. */
const URDU_MARKS: Record<string, string> = { ".": "۔", "?": "؟", ",": "،", ";": "؛" };

const TRAILING_MARKS = /^(.*?)([.,!?;:…"')\]]*)$/;

function marksFor(marks: string, letters: SpeechPlan["letters"]): string {
  if (letters !== "arabic") return marks.replace(/\./g, "।");
  return [...marks].map((mark) => URDU_MARKS[mark] ?? mark).join("");
}

export const SPEECH_LETTERS_FAILED = "The script could not be written in Urdu letters for the voice. Nothing was sent to HeyGen.";

/**
 * The text and voice engine for POST /v3/videos. Throws (nothing is sent) when the words
 * cannot be converted: a Roman script read by the wrong voice wastes a paid render.
 */
export async function heygenSpeech(
  text: string,
  brand: ClaudeBrand,
  run: RunTask,
): Promise<{ script: string; voice: HeygenVoice | null }> {
  const plan = HEYGEN_SPEECH[brand.language];
  if (!plan) return { script: text, voice: null };
  if (nativeScriptOf(text)) return { script: text, voice: plan.voice };

  const words = text.split(/\s+/).filter(Boolean);
  const parts = words.map((word) => {
    const [, core = "", marks = ""] = TRAILING_MARKS.exec(word) ?? [];
    return { core, marks };
  });
  const items = parts.filter((p) => p.core).map((p) => p.core);
  if (items.length === 0) return { script: text, voice: null };

  const answer = await run("native_script", { brand, input: { script: plan.letters, items } });
  if (answer.items.length !== items.length || answer.items.some((item) => !item.trim())) {
    throw new Error(SPEECH_LETTERS_FAILED);
  }
  let next = 0;
  const script = parts
    .map((p) => `${p.core ? answer.items[next++]!.trim() : ""}${marksFor(p.marks, plan.letters)}`)
    .filter(Boolean)
    .join(" ");
  return { script, voice: plan.voice };
}
