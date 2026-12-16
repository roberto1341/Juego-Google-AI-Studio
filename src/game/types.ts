export type GameStatus = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface HudSnapshot {
  score: number;
  highScore: number;
  lives: number;
  hasShield: boolean;
  starsCollected: number;
  speedLevel: number;
  isNewRecord: boolean;
}

export interface BackgroundStar {
  x: number;
  y: number;
  radius: number;
  speed: number;
  alpha: number;
  layer: 0 | 1 | 2;
  twinkleOffset: number;
}

export interface FallingBlock {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  speed: number;
  hue: 'crimson' | 'magenta' | 'amber';
  pulseOffset: number;
}

export interface FallingStar {
  id: number;
  x: number;
  y: number;
  radius: number;
  speed: number;
  rotation: number;
  rotSpeed: number;
  points: number;
}

export interface ShieldPowerUp {
  id: number;
  x: number;
  y: number;
  radius: number;
  speed: number;
  pulse: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  decay: number;
  glow: boolean;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  alpha: number;
}

export interface PlayerShip {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  tilt: number;
  invulnerableTimer: number;
  hasShield: boolean;
  shieldPulse: number;
  thrusterPhase: number;
}
