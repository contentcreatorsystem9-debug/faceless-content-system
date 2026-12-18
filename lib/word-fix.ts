// QA box "Words on screen" (owner, 18 Dec 2026): the team fixes a Studio Pop part's big word by hand,
// without AI or HeyGen (applied by applyWordFix in lib/studio-layout.ts). Small and pure, so the
// admin page can use it too.

/** auto = where the system put it; behind / in front of the speaker; above the head; on the chest. */
export const WORD_PLACES = ["auto", "behind", "front", "above", "chest"] as const;
export type WordPlace = (typeof WORD_PLACES)[number];
/** size: times bigger or smaller; dx / dy: pixels moved (1080 x 1920 frame); hide: not drawn. */
export type WordFix = { part: number; place: WordPlace; size: number; dx: number; dy: number; hide: boolean };
export const WORD_FIX_LIMITS = { size_min: 0.5, size_max: 1.8, size_step: 0.1, move_max: 900, move_step: 40 } as const;
export const WORD_PLACE_LABELS: Record<WordPlace, string> = {
  auto: "As the system placed it",
  behind: "Behind the person",
  front: "In front of the person",
  above: "Above the head",
  chest: "On the chest",
};
