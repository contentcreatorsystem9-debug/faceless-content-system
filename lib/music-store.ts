import "server-only";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { assertMockAllowed, isMockMusic } from "@/lib/config";
import { fixtureMusicLibrary, MUSIC_NOT_SET_UP, type MusicBedFile } from "@/lib/music";
import { PlainError } from "@/lib/plain-error";
import { createAdminClient } from "@/lib/supabase/admin";

// The real royalty-free music set (audit item 17).
//
// Where it lives: Supabase Storage, private bucket "assets", folder "music/".
// The owner uploads 5-10 tracks there (mp3, m4a, aac, wav or ogg) through the
// Supabase website, then sets MOCK_MUSIC=false. Each video always gets the
// same track (picked from its id), so the edit and the Gate 4 stem check use
// the same bed. The chosen file is downloaded into the job's own temp folder
// (deleted with it). Tracks should be calm, instrumental, about -14 LUFS and
// loop cleanly (the editor loops and ducks them under the voice).

export const MUSIC_BUCKET = "assets";
export const MUSIC_FOLDER = "music";
const AUDIO = /\.(mp3|m4a|aac|wav|ogg)$/i;

export type MusicStore = {
  /** File names inside assets/music/ (no folder prefix). */
  list(): Promise<string[]>;
  download(name: string): Promise<Uint8Array>;
};

export function createMusicStore(): MusicStore {
  const bucket = createAdminClient().storage.from(MUSIC_BUCKET);
  return {
    async list() {
      const { data, error } = await bucket.list(MUSIC_FOLDER, { limit: 200, sortBy: { column: "name", order: "asc" } });
      if (error) throw new Error(`[music] list beds: ${error.message}`);
      return (data ?? []).map((item) => item.name);
    },
    async download(name) {
      const { data, error } = await bucket.download(`${MUSIC_FOLDER}/${name}`);
      if (error || !data) throw new Error(`[music] download bed: ${error?.message ?? "no data"}`);
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}

/** "atlasaudio-calm-background-594869.mp3" → "Atlasaudio calm background 594869", for the team's list. */
export function trackLabel(name: string): string {
  const plain = name.replace(AUDIO, "").replace(/[-_]+/g, " ").trim();
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

export const isTrackName = (name: string) => AUDIO.test(name) && !name.includes("/");

/** Every track with a short signed link, so the team can listen before choosing (call after requireAdmin). */
export async function listTracks(seconds = 900): Promise<{ name: string; label: string; url: string }[]> {
  const bucket = createAdminClient().storage.from(MUSIC_BUCKET);
  const names = (await createMusicStore().list()).filter(isTrackName);
  if (names.length === 0) return [];
  const { data, error } = await bucket.createSignedUrls(names.map((n) => `${MUSIC_FOLDER}/${n}`), seconds);
  if (error) throw new Error(`[music] sign links: ${error.message}`);
  return names.map((name, i) => ({ name, label: trackLabel(name), url: data?.[i]?.signedUrl ?? "" }));
}

/** Same seed → same track, as long as the set of tracks does not change. */
export function pickName(names: string[], seed: string): string | null {
  const beds = names.filter((n) => AUDIO.test(n)).sort();
  if (beds.length === 0) return null;
  const n = createHash("sha256").update(seed).digest().readUInt32BE(0);
  return beds[n % beds.length];
}

/** Downloads this video's track from Storage into `dir`. Throws the plain MUSIC_NOT_SET_UP when the folder is empty. */
export async function storageMusicBed(seed: string, dir: string, store: MusicStore, wanted?: string | null): Promise<MusicBedFile> {
  const names = await store.list();
  // The team's choice (or the track used last time) when it is still there; else one by the seed.
  const name = wanted && names.includes(wanted) ? wanted : pickName(names, seed);
  if (!name) throw new PlainError(MUSIC_NOT_SET_UP);
  const safe = name.replace(/[^A-Za-z0-9._-]/g, "_");
  const file = path.join(dir, `music-${safe}`);
  await writeFile(file, await store.download(name));
  // duration_s is informational only: the editor loops the bed (-stream_loop -1).
  return { id: `storage:${name}`, file: file.replaceAll("\\", "/"), duration_s: 0 };
}

/** The bed for this video: test tones (MOCK_MUSIC) or the real Storage set. */
export async function pickMusicBed(seed: string, dir: string, store: () => MusicStore = createMusicStore, wanted?: string | null): Promise<MusicBedFile> {
  if (isMockMusic()) {
    assertMockAllowed("MOCK_MUSIC");
    return fixtureMusicLibrary().pick(seed);
  }
  return storageMusicBed(seed, dir, store(), wanted);
}
