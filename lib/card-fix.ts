// QA box "Cards on screen" (owner, 18 Dec 2026: "agar koi card pasand na aaye to remove ya change"):
// the team fixes a Studio Pop part's picture cards by hand, without AI or HeyGen (applied in
// lib/edit-flow.ts and lib/studio-layout.ts). Small and pure, so the admin page can use it too.

/**
 * How a part shows its pictures: auto = the system's choice; circle = the cards go once round the
 * head and stay (the clock circle); wall = the cards fly in from the camera; two / one = one or two
 * pictures beside the speaker; none = no pictures in this part. Black Studio's own ways: stairs = cards
 * coming down like stairs above the head; column = three cards down one side; behind = one card behind the head.
 * On both studio templates (lib/picture-shows.ts): mobile = the clip plays in a phone; full = the clip fills
 * the screen for 1 to 2 seconds; polaroid = white-edged photos fall in with a word under them.
 */
export const CARD_SHOWS = ["auto", "circle", "wall", "two", "one", "none", "stairs", "column", "behind", "mobile", "full", "polaroid"] as const;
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
  stairs: "Cards like stairs above the head",
  column: "Cards down one side",
  behind: "One card behind the head",
  mobile: "Clip inside a phone",
  full: "Full screen for 1 to 2 seconds",
  polaroid: "Polaroid photos fall in",
};

/** The ways a template can show a part's pictures (what the QA box "Cards on screen" offers). */
export function cardShowsFor(template: string): CardShow[] {
  const both: CardShow[] = ["mobile", "full", "polaroid", "none"];
  return template === "black_studio" ? ["auto", "stairs", "column", "behind", ...both] : ["auto", "circle", "wall", "two", "one", ...both];
}

/**
 * hide: ids of the pictures (stock card ids) left out of this part. renew: fetch NEW pictures for this
 * part on the next edit (the AI checks them like the first pick; owner, 19 Dec 2026). It is used once:
 * the edit that fetches them saves the fix without it.
 */
/**
 * Where one or two pictures sit (owner, 19 Dec 2026: "two pics ki position upar, left, right, jaise
 * neeche ki bhi hai"): auto = beside the speaker, low (the system's place), top = both up high, left /
 * right = stacked on that side.
 */
export const CARD_PLACES = ["auto", "top", "left", "right"] as const;
export type CardPlace = (typeof CARD_PLACES)[number];
export const CARD_PLACE_LABELS: Record<CardPlace, string> = { auto: "Low, beside the speaker", top: "Up high", left: "Left side", right: "Right side" };

/** The middles of the pictures for a place (frame 1080 x 1920); null = the system's own place. */
export function placedSpots(place: CardPlace | undefined, count: number): { x: number; y: number }[] | null {
  const n = Math.min(2, Math.max(1, count));
  if (!place || place === "auto") return null;
  if (place === "top") return n === 1 ? [{ x: 250, y: 330 }] : [{ x: 250, y: 330 }, { x: 830, y: 330 }];
  const x = place === "left" ? 175 : 905;
  return n === 1 ? [{ x, y: 900 }] : [{ x, y: 720 }, { x, y: 1150 }];
}

export type CardFix = { part: number; show: CardShow; hide: string[]; renew?: boolean; search?: string; place?: CardPlace };
export type PlacedCards = { part: number; show: PlacedShow };

export const MAX_HIDDEN_CARDS = 8;

/** What the team is told after "Apply" in the Cards box. */
export function cardsAppliedMessage(fixes: CardFix[]): string {
  const renew = fixes.filter((f) => f.renew).map((f) => f.part);
  if (renew.length === 0) return "Cards on screen applied. The video is being drawn again (a few minutes), with the same clips and music. No AI and no HeyGen.";
  const parts = renew.length === 1 ? `part ${renew[0]}` : `parts ${renew.join(", ")}`;
  return `Cards on screen applied. The AI is picking new pictures for ${parts} (it looks at them first; if none fits, the old ones stay), then the video is drawn again with the same music. A few minutes; a few cents of AI, no HeyGen.`;
}

/** What the team is told after "Pick new B-roll" on an upload. */
export const NEW_BROLL_STARTED =
  "New B-roll is being picked: the AI looks for new clips for every part that shows B-roll (never the ones in this video; where none fits, the old one stays). The words, the look and the music stay. A few minutes; a few cents of AI, no HeyGen.";

/** A fix that changes nothing is not saved. */
export const isPlainCardFix = (f: CardFix) => f.show === "auto" && f.hide.length === 0 && !f.renew && (!f.place || f.place === "auto");

/** What the team is told after "Apply" in the "B-roll per scene" box. */
export function brollAppliedMessage(fixes: { part: number; action: "new" | "none" }[]): string {
  const list = (ns: number[]) => (ns.length === 1 ? `part ${ns[0]}` : `parts ${ns.join(", ")}`);
  const fresh = fixes.filter((f) => f.action === "new").map((f) => f.part);
  const none = fixes.filter((f) => f.action === "none").map((f) => f.part);
  const said = [
    fresh.length ? `the AI is picking a new clip for ${list(fresh)} (it looks at it first; if none fits, the old one stays)` : "",
    none.length ? `${list(none)} will show a design instead of a clip` : "",
  ].filter(Boolean);
  const cost = fresh.length ? "A few minutes; a few cents of AI, no HeyGen." : "A few minutes. No AI and no HeyGen.";
  return `B-roll applied: ${said.join("; ")}. The rest of the video, the words and the music stay. ${cost}`;
}
