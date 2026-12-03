// "Follow / subscribe / comment / share" (owner, 3 Dec 2026): when the script ASKS for one of
// these, the scenes video shows that button and a mouse pointer clicks it as the word is said
// (remotion/CtaButtons.tsx). Code only, no AI: the words and their times come from the captions.
// Pure.

export type CtaAction = "follow" | "subscribe" | "comment" | "share";
export type CtaClick = { action: CtaAction; at_s: number };
/** One appearance of the button row: on screen from start_s to end_s, clicked in order. */
export type CtaGroup = { start_s: number; end_s: number; clicks: CtaClick[] };

type Word = { text: string; start_s: number };

const ACTIONS: [CtaAction, RegExp][] = [
  ["follow", /^(follow|folow|following|فالو|फॉलो|फ़ॉलो)$/],
  ["subscribe", /^(subscribe|subscribed|subscrib|سبسکرائب|सब्सक्राइब)$/],
  ["comment", /^(comment|comments|coment|coments|کمنٹ|کمینٹ|کمنٹس|कमेंट|कॉमेंट)$/],
  ["share", /^(share|شیئر|شئیر|شیر|शेयर)$/],
];
/** A word shortly after that makes it a request: "share karein", "comment mein batayein". */
const REQUEST = /^(button|dabayein|dabao|dein|dijiye|lein|lo|kar|karein|karen|karain|kare|karo|karke|krein|kren|kro|kijiye|kijiyay|kijie|karna|karlein|zaroor|zarur|batayein|batayen|bataein|batain|batao|likhein|likhen|likho|کریں|کرو|کر|کیجیے|بتائیں|लिखें|करें|करो|कीजिए|बताएं)$/;
/** English requests: "follow me", "comment below", "share this", "subscribe to". */
const NEXT_WORD = /^(me|us|for|below|this|to|now)$/;

/** Mentions this close together share one row of buttons. */
const JOIN_S = 4;
const MIN_BETWEEN_CLICKS_S = 0.55;
const SHOW_BEFORE_S = 0.5;
const STAY_AFTER_S = 1.8;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const round = (s: number) => Math.round(s * 1000) / 1000;

/** `cta` is scripts.cta: inside the closing ask every such word counts; earlier ones only when asked. */
export function ctaButtons(words: Word[], cta: string, durationS: number): CtaGroup[] {
  const said = words.map((w) => plain(w.text));
  const closingFrom = words.length - (cta.trim().split(/\s+/).filter(Boolean).length + 3);
  const mentions: CtaClick[] = [];
  said.forEach((word, i) => {
    const action = ACTIONS.find(([, pattern]) => pattern.test(word))?.[0];
    if (!action) return;
    const asked = i >= closingFrom || said.slice(i + 1, i + 4).some((w) => REQUEST.test(w)) || NEXT_WORD.test(said[i + 1] ?? "");
    if (asked) mentions.push({ action, at_s: words[i]!.start_s });
  });

  const groups: CtaClick[][] = [];
  for (const mention of mentions) {
    const group = groups.at(-1);
    if (!group || mention.at_s - group.at(-1)!.at_s > JOIN_S) groups.push([{ ...mention }]);
    else if (!group.some((c) => c.action === mention.action)) group.push({ ...mention });
  }

  const out: CtaGroup[] = [];
  for (const clicks of groups) {
    const start = Math.max(0, clicks[0]!.at_s - SHOW_BEFORE_S);
    let previous = start;
    const timed = clicks.map((click, i) => {
      // The pointer needs a moment to arrive, and to move on to the next button.
      const at = round(Math.max(click.at_s + 0.15, previous + (i === 0 ? 0.4 : MIN_BETWEEN_CLICKS_S)));
      previous = at;
      return { action: click.action, at_s: at };
    });
    const end = Math.min(durationS, timed.at(-1)!.at_s + STAY_AFTER_S);
    const fitting = timed.filter((c) => c.at_s < end - 0.2);
    if (fitting.length > 0 && start >= (out.at(-1)?.end_s ?? 0)) out.push({ start_s: round(start), end_s: round(end), clicks: fitting });
  }
  return out;
}
