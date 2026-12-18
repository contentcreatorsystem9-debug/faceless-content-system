"use client";

import { FRAME_H, FRAME_W, previewCards, type CardSpot, type SignedPreview } from "@/lib/qa-preview";
import type { CardFix } from "@/lib/card-fix";
import { fixedWord, type WordFix, type WordSpot } from "@/lib/word-fix";

// The QA boxes' live preview (owner, 18 Dec 2026: "preview bhi saath hi show ho, taake pata chale,
// baad mein apply kar lein"). The worker saved, per part, the scene without its big word and cards,
// the big word alone and the speaker alone (lib/qa-preview.ts). Here they are laid on each other:
// scene → a word behind the person → the person → the cards → a word in front. The word moves with
// the same rule as the video (fixedWord), so behind the person it hides exactly as in the video.

export type PreviewPicture = { id: string; thumb: string };

/** Where the part's big word is with this fix (null = no word, or removed). */
export function previewWord(preview: SignedPreview, fix: WordFix | undefined): WordSpot | null {
  if (!preview.word || fix?.hide) return null;
  return fix ? fixedWord(preview.word.spot, fix, preview.word.head) : preview.word.spot;
}

/** The cards drawn with this fix, each with its picture's thumbnail. */
export function previewCardList(preview: SignedPreview, fix: CardFix | undefined, pictures: PreviewPicture[]): { spot: CardSpot; thumb: string | null }[] {
  const ids = pictures.map((p) => p.id);
  const spots = previewCards(preview.cards, fix?.show ?? "auto", fix?.hide ?? [], ids, fix?.place);
  return spots.map((spot) => ({ spot, thumb: pictures.find((p) => p.id === spot.id)?.thumb ?? null }));
}

export function ScenePreview({
  preview,
  word,
  cards,
  label,
  width = 132,
}: {
  preview: SignedPreview;
  word: WordSpot | null;
  cards: { spot: CardSpot; thumb: string | null }[];
  label: string;
  width?: number;
}) {
  const k = width / FRAME_W;
  const height = Math.round(FRAME_H * k);
  const base = preview.word?.spot;
  // The word picture is the whole frame with the word where the system put it: move and scale it.
  const wordLayer =
    word && base && preview.word ? (
      // eslint-disable-next-line @next/next/no-img-element -- a short signed link to our own storage
      <img
        src={preview.word.src}
        alt=""
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full"
        style={{
          transformOrigin: `${base.x * k}px ${base.y * k}px`,
          transform: `translate(${(word.x - base.x) * k}px, ${(word.y - base.y) * k}px) scale(${word.size / base.size})`,
        }}
      />
    ) : null;
  const behind = Boolean(word?.behind && preview.person);
  return (
    <figure className="shrink-0" style={{ width }}>
      <div className="relative overflow-hidden rounded-md border bg-neutral-200" style={{ width, height }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a short signed link to our own storage */}
        <img src={preview.plate} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
        {behind ? wordLayer : null}
        {behind && preview.person ? (
          // eslint-disable-next-line @next/next/no-img-element -- a short signed link to our own storage
          <img src={preview.person} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
        ) : null}
        {cards.map(({ spot, thumb }, i) => (
          <div
            key={`${spot.id ?? "card"}-${i}`}
            className="absolute overflow-hidden rounded-[3px] border-2 border-white bg-neutral-300 shadow"
            style={{ left: (spot.x - spot.w / 2) * k, top: (spot.y - spot.h / 2) * k, width: spot.w * k, height: spot.h * k, transform: `rotate(${spot.tilt}deg)` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- stock thumbnails from Pexels / Pixabay */}
            {thumb ? <img src={thumb} alt="" draggable={false} className="h-full w-full object-cover" /> : null}
          </div>
        ))}
        {behind ? null : wordLayer}
      </div>
      <figcaption className="text-muted-foreground mt-1 text-center text-[11px]">{label}</figcaption>
    </figure>
  );
}

/** "Now" and, once something is changed, "After your change" side by side. */
export function PreviewPair({
  preview,
  now,
  after,
  changed,
}: {
  preview: SignedPreview;
  now: { word: WordSpot | null; cards: { spot: CardSpot; thumb: string | null }[] };
  after: { word: WordSpot | null; cards: { spot: CardSpot; thumb: string | null }[] };
  changed: boolean;
}) {
  return (
    <div className="flex gap-2">
      <ScenePreview preview={preview} word={now.word} cards={now.cards} label={changed ? "Now" : "In the video"} />
      {changed ? <ScenePreview preview={preview} word={after.word} cards={after.cards} label="After your change" /> : null}
    </div>
  );
}
