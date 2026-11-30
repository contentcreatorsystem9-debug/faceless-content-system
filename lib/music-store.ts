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

/** Same seed → same track, as long as the set of tracks does not change. */
export function pickName(names: string[], seed: string): string | null {
  const beds = names.filter((n) => AUDIO.test(n)).sort();
  if (beds.length === 0) return null;
  const n = createHash("sha256").update(seed).digest().readUInt32BE(0);
  return beds[n % beds.length];
}

/** Downloads this video's track from Storage into `dir`. Throws the plain MUSIC_NOT_SET_UP when the folder is empty. */
export async function storageMusicBed(seed: string, dir: string, store: MusicStore): Promise<MusicBedFile> {
  const name = pickName(await store.list(), seed);
  if (!name) throw new PlainError(MUSIC_NOT_SET_UP);
  const safe = name.replace(/[^A-Za-z0-9._-]/g, "_");
  const file = path.join(dir, `music-${safe}`);
  await writeFile(file, await store.download(name));
  // duration_s is informational only: the editor loops the bed (-stream_loop -1).
  return { id: `storage:${name}`, file: file.replaceAll("\\", "/"), duration_s: 0 };
}

/** The bed for this video: test tones (MOCK_MUSIC) or the real Storage set. */
export async function pickMusicBed(seed: string, dir: string, store: () => MusicStore = createMusicStore): Promise<MusicBedFile> {
  if (isMockMusic()) {
    assertMockAllowed("MOCK_MUSIC");
    return fixtureMusicLibrary().pick(seed);
  }
  return storageMusicBed(seed, dir, store());
}
