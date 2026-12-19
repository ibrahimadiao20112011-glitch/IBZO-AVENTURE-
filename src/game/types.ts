export type GamePhase = 'title' | 'playing' | 'gameover';

export type WeaponType = 'sword' | 'bow' | 'spear';

export type CameraMode = 'third' | 'close' | 'overhead';

export type AnimalSpecies =
  | 'mouton'
  | 'chien'
  | 'rat'
  | 'lion'
  | 'cerf'
  | 'loup'
  | 'ours'
  | 'renard'
  | 'lapin'
  | 'sanglier'
  | 'vache'
  | 'chevre'
  | 'aigle'
  | 'oiseau'
  | 'poisson';

export type HorseCoat = 'bai' | 'alezan' | 'noir' | 'gris';

export interface HousePlacement {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  variant: 'chalet' | 'stone' | 'barn' | 'tower';
  radius: number;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'house' | 'horse_wild' | 'horse_tamed' | 'dog' | 'witch' | 'predator' | 'prey' | 'guard';
}

export interface HudSnapshot {
  phase: GamePhase;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  score: number;
  day: number;
  isNight: boolean;
  timeOfDay: number; // 0..1 (0.0 dawn, 0.25 noon, 0.55 dusk, 0.75 midnight)
  witchesRemaining: number;
  witchesDefeated: number;
  horsesTamed: number;
  totalWildHorses: number;
  isMounted: boolean;
  mountedHorseCoat: string | null;
  activeWeapon: WeaponType;
  cameraMode: CameraMode;
  muted: boolean;
  nearbyPrompt: {
    action: string;
    label: string;
    progress?: number; // 0..1 when catching a horse
  } | null;
  banner: {
    title: string;
    subtitle: string;
    tone: 'night' | 'dawn' | 'tame' | 'danger';
  } | null;
  playerPos: { x: number; z: number; yaw: number };
  minimapEntities: MinimapEntity[];
  animalCount: number;
  dogsAllied: number;
}

export const HORSE_COAT_LABELS: Record<HorseCoat, string> = {
  bai: 'Bai Brun',
  alezan: 'Alezan Doré',
  noir: 'Noir Ébène',
  gris: 'Gris Pommelé',
};

export const SPECIES_LABELS: Record<AnimalSpecies, string> = {
  mouton: 'Mouton',
  chien: 'Chien',
  rat: 'Rat',
  lion: 'Lion',
  cerf: 'Cerf',
  loup: 'Loup',
  ours: 'Ours',
  renard: 'Renard',
  lapin: 'Lapin',
  sanglier: 'Sanglier',
  vache: 'Vache',
  chevre: 'Chèvre',
  aigle: 'Aigle',
  oiseau: 'Oiseau',
  poisson: 'Poisson',
};
