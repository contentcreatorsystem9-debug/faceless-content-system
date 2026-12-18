// QA box "Cards on screen" (owner, 18 Dec 2026: "agar koi card pasand na aaye to remove ya change"):
// the team fixes a Studio Pop part's picture cards by hand, without AI or HeyGen (applied in
// lib/edit-flow.ts and lib/studio-layout.ts). Small and pure, so the admin page can use it too.

/**
 * How a part shows its pictures: auto = the system's choice; circle = the cards go once round the
 * head and stay (the clock circle); wall = the cards fly in from the camera; two / one = one or two
 * pictures beside the speaker; none = no pictures in this part.
 */
export const CARD_SHOWS = ["auto", "circle", "wall", "two", "one", "none"] as const;
export type CardShow = (typeof CARD_SHOWS)[number];
/** What the system itself chose for a part (saved for the QA box): also the phone feed. */
export type PlacedShow = Exclude<CardShow, "auto"> | "phone";

export const CARD_SHOW_LABELS: Record<PlacedShow | "auto", string> = {
  auto: "Keep the system's choice",
  circle: "Cards go round the head",
  wall: "Cards fly in (wall)",
  two: "Two pictures",
  one: "One picture",
  none: "No pictures here",
  phone: "Phone feed",
};

/** hide: ids of the pictures (stock card ids) left out of this part. */
export type CardFix = { part: number; show: CardShow; hide: string[] };
export type PlacedCards = { part: number; show: PlacedShow };

export const MAX_HIDDEN_CARDS = 8;

/** A fix that changes nothing is not saved. */
export const isPlainCardFix = (f: CardFix) => f.show === "auto" && f.hide.length === 0;
