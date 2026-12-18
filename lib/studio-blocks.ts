// Studio Pop (owner, 16 Dec 2026): the blocks the studio director may choose, one per part of the
// video. Pure constants, shared by the Claude schema (lib/ai-schemas.ts), the rules
// (lib/studio-director.ts) and the layout (lib/studio-layout.ts).

/**
 * The main block of a part. What each one puts on screen (prompts/studio-director.md says the same):
 * - big_word: one huge glossy word behind the head, a thin line above it, a sticker and a small card.
 * - kinetic: the words fly in one by one, then a retro word (Bungee) with a mouse.
 * - reels: 2 to 4 reel cards spin in around the speaker, a search bar types the line. Needs 2+ clips.
 * - wall: 3 or 4 cards hang on the wall around the head (one of them a typing text card). Needs 2+ clips.
 * - phone: two tilted phones on a grid, one with a scrolling feed, words stacked under them. Needs 2+ clips.
 * - photos: one or two photos fly in beside the speaker, a big word behind the head. Needs 1+ clip.
 * - number: a big number behind the head in a pixel ring. Only when a number is said.
 * - cards: two app-like cards (an icon, a chart, a document) beside the speaker, a big word.
 * - search_bar: a big word on top, a search bar types the line, a pointer clicks.
 * - follow: the follow bar is typed and clicked (the closing ask). Only in the last part.
 */
export const STUDIO_BLOCKS = ["big_word", "kinetic", "reels", "wall", "phone", "photos", "number", "cards", "search_bar", "follow"] as const;
export type StudioBlock = (typeof STUDIO_BLOCKS)[number];

/** How many clips (or photos) a block needs at least. */
export const STUDIO_MEDIA_NEEDED: Record<StudioBlock, number> = {
  big_word: 0,
  kinetic: 0,
  reels: 2,
  wall: 2,
  phone: 2,
  photos: 1,
  number: 0,
  cards: 0,
  search_bar: 0,
  follow: 0,
};

/** The small app card a part may show (icons drawn in remotion/studio/StudioReel.tsx). */
export const STUDIO_CARDS = ["none", "chart", "doc", "menu", "house", "bed", "wallet", "hotel", "pin", "user", "calendar", "heart"] as const;
export type StudioCard = (typeof STUDIO_CARDS)[number];

/** At most this many clips per part (the main pick + the other pictures that fitted). */
export const STUDIO_MAX_MEDIA = 4;

/** After the mouse clicks an app card, its word is typed under it one letter every this many seconds. */
export const CARD_TYPE_STEP_S = 0.07;
