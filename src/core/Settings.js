// Paramètres graphiques, audio et jeu, avec préréglages.

export const QUALITY_PRESETS = {
  bas: { textures: 'low', shadows: 'low', drawDistance: 6000, vegetation: 'low', lighting: 'low', resolution: 0.75, weather: 'low', terrain: 'low', antialias: false },
  moyen: { textures: 'medium', shadows: 'medium', drawDistance: 12000, vegetation: 'medium', lighting: 'medium', resolution: 1, weather: 'medium', terrain: 'medium', antialias: true },
  'élevé': { textures: 'high', shadows: 'high', drawDistance: 20000, vegetation: 'high', lighting: 'high', resolution: 1, weather: 'high', terrain: 'high', antialias: true },
};

export const DEFAULT_SETTINGS = {
  preset: 'moyen',
  graphics: { ...QUALITY_PRESETS.moyen },
  audio: { volume: 0.7, announcements: true },
  game: { autosaveMinutes: 2, units: 'km/h' },
};

export function mergeSettings(saved) {
  return {
    ...DEFAULT_SETTINGS,
    ...(saved ?? {}),
    graphics: { ...DEFAULT_SETTINGS.graphics, ...(saved?.graphics ?? {}) },
    audio: { ...DEFAULT_SETTINGS.audio, ...(saved?.audio ?? {}) },
    game: { ...DEFAULT_SETTINGS.game, ...(saved?.game ?? {}) },
  };
}
