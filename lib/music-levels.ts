// How loud the background music sits under the voice (owner, 3 Dec 2026). `gain_db` turns the track
// down before ducking; `preview` is the volume of the sample in the admin list. Gate 4 still needs
// the voice at least MUSIC.min_voice_over_music_db above the music, so "loud" stops at -13. Pure.

export const MUSIC_LEVELS = {
  very_soft: { gain_db: -26, preview: 0.15 },
  soft: { gain_db: -21, preview: 0.3 },
  normal: { gain_db: -16, preview: 0.55 },
  loud: { gain_db: -13, preview: 0.85 },
} as const;

export type MusicLevel = keyof typeof MUSIC_LEVELS;

export const MUSIC_LEVEL_LABELS: Record<MusicLevel, string> = {
  very_soft: "Very soft",
  soft: "Soft",
  normal: "Normal",
  loud: "Louder",
};

export const isMusicLevel = (value: string): value is MusicLevel => Object.hasOwn(MUSIC_LEVELS, value);
