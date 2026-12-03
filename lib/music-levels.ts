// How loud the background music is, as the percent on the team's slider (owner, 3 Dec 2026):
// 50% is the usual level (-16 dB, about 20 dB under the voice), 100% is very loud (about as loud
// as the voice) and the team adjusts. `gain_db` turns the track down before ducking; the louder it
// is, the less the voice ducks it (musicDuckRatio). Pure (used by the browser and the server).

export const MUSIC_VOLUME = { min: 5, max: 100, step: 5, normal: 50, normal_db: -16, loud_db: 0, db_per_percent: 0.32, duck_ratio: 8, loud_duck_ratio: 1.5 } as const;

const within = (percent: number) => Math.min(MUSIC_VOLUME.max, Math.max(MUSIC_VOLUME.min, Math.round(percent)));
const tenth = (n: number) => Math.round(n * 10) / 10;

export const gainForPercent = (percent: number) =>
  tenth(MUSIC_VOLUME.normal_db + (within(percent) - MUSIC_VOLUME.normal) * MUSIC_VOLUME.db_per_percent);

export const percentForGain = (gainDb: number) => within((gainDb - MUSIC_VOLUME.normal_db) / MUSIC_VOLUME.db_per_percent + MUSIC_VOLUME.normal);

/** How hard the voice pushes the music down: as usual up to -16 dB, then less and less. */
export function musicDuckRatio(gainDb: number): number {
  const share = Math.min(1, Math.max(0, (gainDb - MUSIC_VOLUME.normal_db) / (MUSIC_VOLUME.loud_db - MUSIC_VOLUME.normal_db)));
  return Math.round((MUSIC_VOLUME.duck_ratio - share * (MUSIC_VOLUME.duck_ratio - MUSIC_VOLUME.loud_duck_ratio)) * 100) / 100;
}

/**
 * The music's volume (0 to 1) in the browser preview, played next to the raw voice, so it sounds
 * about as loud against the voice as in the finished video (measured 3 Dec 2026: voice -18.6 LUFS,
 * tracks -13.8; 20 dB under at -16, level with the voice at 0).
 */
export function previewVolume(percent: number): number {
  const gain = gainForPercent(percent);
  const underVoiceDb = gain >= MUSIC_VOLUME.normal_db ? 20 - (gain - MUSIC_VOLUME.normal_db) * 1.25 : 20 + (MUSIC_VOLUME.normal_db - gain);
  return Math.min(1, 10 ** ((-4.8 - underVoiceDb) / 20));
}

/** A form's `music_volume` field: a whole percent in range, else nothing. */
export function parsePercent(value: string): number | undefined {
  if (!/^\d{1,3}$/.test(value)) return undefined;
  const n = Number(value);
  return n >= MUSIC_VOLUME.min && n <= MUSIC_VOLUME.max ? n : undefined;
}
