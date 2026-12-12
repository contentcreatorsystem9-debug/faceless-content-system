import { randomInt } from "node:crypto";

// The 3 consent words are NOT used any more (owner, 12 Dec 2026): the person just records about
// 2 minutes of natural talking, and HeyGen's own consent link (lib/twin.ts) has the real person
// record HeyGen's consent statement before any twin can be used. The words are still picked and
// saved only because consents.words / words_expire_at are NOT NULL columns; nothing shows or
// checks them.

export const WORDS_VALID_MINUTES = 30;

export const CONSENT_WORD_LIST = [
  "apple", "river", "garden", "candle", "pillow", "rocket", "orange", "window",
  "button", "basket", "planet", "pencil", "silver", "tiger", "yellow", "monkey",
  "pocket", "summer", "winter", "camera", "doctor", "forest", "guitar", "island",
  "jacket", "kitten", "ladder", "marble", "number", "office", "parrot", "rabbit",
  "saddle", "tunnel", "violin", "wallet", "zebra", "bottle", "carpet", "dinner",
  "engine", "flower", "honey", "lemon", "mango", "ocean", "puzzle", "spoon",
] as const;

/** Returns a whole number from 0 to max - 1. Tests pass a fixed one. */
export type RandomInt = (max: number) => number;

/** Three different words from the list. */
export function generateConsentWords(random: RandomInt = randomInt): string[] {
  const pool: string[] = [...CONSENT_WORD_LIST];
  const words: string[] = [];
  for (let i = 0; i < 3; i++) {
    const index = random(pool.length);
    words.push(pool.splice(index, 1)[0]);
  }
  return words;
}

export function wordsExpireAt(now: Date = new Date()): Date {
  return new Date(now.getTime() + WORDS_VALID_MINUTES * 60_000);
}

export function wordsExpired(expireAt: Date | string, now: Date = new Date()): boolean {
  return now.getTime() >= new Date(expireAt).getTime();
}

export type UploadGateConsent = {
  admin_status: "pending" | "approved" | "rejected";
};

/** Why an upload is not allowed right now, in plain words, or null when it is. */
export function uploadBlockedReason(consent: UploadGateConsent): string | null {
  if (consent.admin_status === "approved") {
    return "This consent is already approved. Start a new consent to upload another clip.";
  }
  if (consent.admin_status === "rejected") {
    return "This consent was rejected. Start a new consent to upload another clip.";
  }
  return null;
}
