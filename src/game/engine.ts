import { soundEngine } from './audio';
import type {
  BackgroundStar,
  FallingBlock,
  FallingStar,
  FloatingText,
  GameStatus,
  HudSnapshot,
  Particle,
  PlayerShip,
  ShieldPowerUp,
  ShockwaveRing,
} from './types';

const HIGH_SCORE_KEY = 'neon_dash_high_score';
const MAX_LIVES = 3;
const MAX_PARTICLES = 120;

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onStatusChange: (status: GameStatus) => void;
}

export class NeonDashEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;

  private width = 800;
  private height = 600;
  private dpr = 1;

  // Cached offscreen canvases for zero-cost per-frame rendering
  private bgCacheCanvas: HTMLCanvasElement;
  private starSpriteCanvas: HTMLCanvasElement;
  private shieldSpriteCanvas: HTMLCanvasElement;

  private status: GameStatus = 'TITLE_MENU';
  private rafId: number | null = null;
  private lastTimestamp = 0;

  // Game metrics
  private score = 0;
  private highScore = 0;
  private isNewRecord = false;
  private lives = MAX_LIVES;
  private starsCollected = 0;
  private elapsedTime = 0;
  private survivalAccumulator = 0;
  private speedMultiplier = 1;

  // Entities
  private bgStars: BackgroundStar[] = [];
  private blocks: FallingBlock[] = [];
  private stars: FallingStar[] = [];
  private shields: ShieldPowerUp[] = [];
  private particles: Particle[] = [];
  private rings: ShockwaveRing[] = [];
  private floatingTexts: FloatingText[] = [];
  private ship: PlayerShip;

  // Spawners
  private nextEntityId = 1;
  private blockSpawnTimer = 0.6;
  private starSpawnTimer = 1.1;
  private shieldSpawnTimer = 11;

  // Screen effects
  private shakeTimer = 0;
  private shakeMagnitude = 0;
  private hitFlashAlpha = 0;

  // Controls
  private keys = {
    left: false,
    right: false,
  };
  private lastKeyDirection: 'left' | 'right' | null = null;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private pointerDeltaVelocity = 0;

  // HUD diffing to avoid unnecessary React re-renders
  private lastEmittedHud: HudSnapshot | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!context) {
      throw new Error('No se pudo inicializar el contexto 2D del lienzo.');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    this.bgCacheCanvas = document.createElement('canvas');
    this.starSpriteCanvas = this.createStarSprite();
    this.shieldSpriteCanvas = this.createShieldSprite();

    this.highScore = this.loadHighScore();
    this.ship = this.createInitialShip();
    this.resize();
    this.initBackgroundStars();
    this.emitHud(true);
  }

  private createStarSprite(): HTMLCanvasElement {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (!g) return c;

    const cx = size / 2;
    const cy = size / 2;

    // Soft radial halo (zero runtime shadowBlur needed)
    const halo = g.createRadialGradient(cx, cy, 4, cx, cy, 28);
    halo.addColorStop(0, 'rgba(255, 209, 102, 0.55)');
    halo.addColorStop(0.55, 'rgba(255, 209, 102, 0.16)');
    halo.addColorStop(1, 'rgba(255, 209, 102, 0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(cx, cy, 28, 0, Math.PI * 2);
    g.fill();

    // 5-point star shape
    const spikes = 5;
    const outer = 16;
    const inner = 7.4;
    g.fillStyle = '#ffd166';
    g.strokeStyle = '#fff8dc';
    g.lineWidth = 1.6;
    g.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const angle = (i * Math.PI) / spikes - Math.PI / 2;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    g.stroke();

    // Bright white core
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx, cy, 3.2, 0, Math.PI * 2);
    g.fill();

    return c;
  }

  private createShieldSprite(): HTMLCanvasElement {
    const size = 72;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (!g) return c;

    const cx = size / 2;
    const cy = size / 2;
    const radius = 18;

    const halo = g.createRadialGradient(cx, cy, 6, cx, cy, 32);
    halo.addColorStop(0, 'rgba(0, 255, 157, 0.45)');
    halo.addColorStop(0.6, 'rgba(0, 255, 157, 0.14)');
    halo.addColorStop(1, 'rgba(0, 255, 157, 0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(cx, cy, 32, 0, Math.PI * 2);
    g.fill();

    g.fillStyle = 'rgba(0, 255, 157, 0.16)';
    g.strokeStyle = '#00ff9d';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(cx, cy, radius, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    g.fillStyle = '#a7f3d0';
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(cx, cy - radius * 0.54);
    g.lineTo(cx + radius * 0.45, cy - radius * 0.28);
    g.lineTo(cx + radius * 0.36, cy + radius * 0.22);
    g.lineTo(cx, cy + radius * 0.56);
    g.lineTo(cx - radius * 0.36, cy + radius * 0.22);
    g.lineTo(cx - radius * 0.45, cy - radius * 0.28);
    g.closePath();
    g.fill();
    g.stroke();

    return c;
  }

  private rebuildBackgroundCache(): void {
    this.bgCacheCanvas.width = Math.max(1, this.width);
    this.bgCacheCanvas.height = Math.max(1, this.height);
    const g = this.bgCacheCanvas.getContext('2d', { alpha: false });
    if (!g) return;

    const bgGrad = g.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, '#04060d');
    bgGrad.addColorStop(0.65, '#070b18');
    bgGrad.addColorStop(1, '#0b1228');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, this.width, this.height);

    const horizonGrad = g.createRadialGradient(
      this.width / 2,
      this.height + 40,
      20,
      this.width / 2,
      this.height + 40,
      Math.max(this.width * 0.6, 320)
    );
    horizonGrad.addColorStop(0, 'rgba(0, 240, 255, 0.14)');
    horizonGrad.addColorStop(1, 'rgba(0, 240, 255, 0)');
    g.fillStyle = horizonGrad;
    g.fillRect(0, this.height * 0.5, this.width, this.height * 0.5);
  }

  private loadHighScore(): number {
    try {
      const raw = localStorage.getItem(HIGH_SCORE_KEY);
      const parsed = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  private saveHighScore(value: number): void {
    try {
      localStorage.setItem(HIGH_SCORE_KEY, String(value));
    } catch {
      // Ignore storage errors
    }
  }

  private createInitialShip(): PlayerShip {
    return {
      x: this.width / 2,
      y: Math.max(120, this.height - 84),
      width: 44,
      height: 44,
      vx: 0,
      tilt: 0,
      invulnerableTimer: 0,
      hasShield: false,
      shieldPulse: 0,
      thrusterPhase: 0,
    };
  }

  public resize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(400, Math.floor(rect?.height ?? window.innerHeight));
    const prevWidth = this.width || w;

    // Cap DPR to keep rendering fluid at 60+ FPS across retina & high-res displays
    const rawDpr = window.devicePixelRatio || 1;
    this.dpr = w > 1100 ? Math.min(rawDpr, 1.25) : Math.min(rawDpr, 1.5);
    this.width = w;
    this.height = h;

    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    this.rebuildBackgroundCache();

    const ratio = prevWidth > 0 ? this.ship.x / prevWidth : 0.5;
    const shipScale = w < 480 ? 38 : 44;
    this.ship.width = shipScale;
    this.ship.height = shipScale;
    this.ship.x = this.clampShipX(ratio * w);
    this.ship.y = Math.max(140, h - Math.max(76, Math.min(104, h * 0.12)));

    if (this.bgStars.length === 0) {
      this.initBackgroundStars();
    } else {
      for (let i = 0; i < this.bgStars.length; i++) {
        const s = this.bgStars[i];
        if (s.x > w) s.x = Math.random() * w;
        if (s.y > h) s.y = Math.random() * h;
      }
    }
  }

  private clampShipX(x: number): number {
    const halfW = this.ship.width * 0.55 + 8;
    return Math.max(halfW, Math.min(this.width - halfW, x));
  }

  private initBackgroundStars(): void {
    const count = Math.min(95, Math.max(48, Math.floor((this.width * this.height) / 13000)));
    this.bgStars = [];
    for (let i = 0; i < count; i++) {
      const layer = (i % 3) as 0 | 1 | 2;
      this.bgStars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        radius: layer === 0 ? 1.1 : layer === 1 ? 1.6 : 2.2,
        speed: layer === 0 ? 28 : layer === 1 ? 62 : 118,
        alpha: layer === 0 ? 0.38 : layer === 1 ? 0.65 : 0.9,
        layer,
        twinkleOffset: Math.random() * Math.PI * 2,
      });
    }
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(rawDt, 0.05);

      this.update(dt);
      this.render(now);

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public startGame(): void {
    soundEngine.unlock();
    soundEngine.playStart();

    this.score = 0;
    this.isNewRecord = false;
    this.lives = MAX_LIVES;
    this.starsCollected = 0;
    this.elapsedTime = 0;
    this.survivalAccumulator = 0;
    this.speedMultiplier = 1;

    this.blocks = [];
    this.stars = [];
    this.shields = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];

    this.blockSpawnTimer = 0.55;
    this.starSpawnTimer = 0.9;
    this.shieldSpawnTimer = 11 + Math.random() * 5;

    this.shakeTimer = 0;
    this.shakeMagnitude = 0;
    this.hitFlashAlpha = 0;
    this.keys.left = false;
    this.keys.right = false;
    this.lastKeyDirection = null;
    this.activePointerId = null;

    this.ship = this.createInitialShip();
    this.ship.x = this.width / 2;
    this.ship.y = Math.max(140, this.height - Math.max(76, Math.min(104, this.height * 0.12)));

    this.setStatus('PLAYING');
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.status === 'PLAYING') {
      this.keys.left = false;
      this.keys.right = false;
      this.lastKeyDirection = null;
      this.activePointerId = null;
      this.setStatus('PAUSED');
    } else if (this.status === 'PAUSED') {
      this.lastTimestamp = performance.now();
      this.setStatus('PLAYING');
    }
  }

  public setKey(direction: 'left' | 'right', pressed: boolean): void {
    this.keys[direction] = pressed;
    if (pressed) {
      this.lastKeyDirection = direction;
    } else if (this.lastKeyDirection === direction) {
      const other = direction === 'left' ? 'right' : 'left';
      this.lastKeyDirection = this.keys[other] ? other : null;
    }
  }

  public clearKeys(): void {
    this.keys.left = false;
    this.keys.right = false;
    this.lastKeyDirection = null;
  }

  public handlePointerDown(pointerId: number, clientX: number): void {
    if (this.status !== 'PLAYING') return;
    soundEngine.unlock();
    this.activePointerId = pointerId;
    this.lastPointerX = clientX;
    this.pointerDeltaVelocity = 0;
  }

  public handlePointerMove(pointerId: number, clientX: number, isTouch = false): void {
    if (this.status !== 'PLAYING') return;
    if (this.activePointerId !== pointerId) return;
    const rawDx = clientX - this.lastPointerX;
    this.lastPointerX = clientX;
    const sensitivity = isTouch ? 1.18 : 1;
    const dx = rawDx * sensitivity;
    this.ship.x = this.clampShipX(this.ship.x + dx);
    this.pointerDeltaVelocity = dx * 30;
  }

  public handlePointerUp(pointerId: number): void {
    if (this.activePointerId === pointerId) {
      this.activePointerId = null;
      this.pointerDeltaVelocity = 0;
    }
  }

  private setStatus(next: GameStatus): void {
    this.status = next;
    this.callbacks.onStatusChange(next);
  }

  private emitHud(force = false): void {
    const speedLevel = Number(this.speedMultiplier.toFixed(1));
    const prev = this.lastEmittedHud;
    if (
      !force &&
      prev &&
      prev.score === this.score &&
      prev.highScore === this.highScore &&
      prev.lives === this.lives &&
      prev.hasShield === this.ship.hasShield &&
      prev.starsCollected === this.starsCollected &&
      prev.speedLevel === speedLevel &&
      prev.isNewRecord === this.isNewRecord
    ) {
      return;
    }

    const next: HudSnapshot = {
      score: this.score,
      highScore: this.highScore,
      lives: this.lives,
      hasShield: this.ship.hasShield,
      starsCollected: this.starsCollected,
      speedLevel,
      isNewRecord: this.isNewRecord,
    };
    this.lastEmittedHud = next;
    this.callbacks.onHudUpdate(next);
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewRecord = true;
      this.saveHighScore(this.highScore);
    }
    this.emitHud();
  }

  private update(dt: number): void {
    const bgSpeedFactor = this.status === 'PLAYING' ? this.speedMultiplier : 0.45;
    for (let i = 0; i < this.bgStars.length; i++) {
      const s = this.bgStars[i];
      s.y += s.speed * bgSpeedFactor * dt;
      if (s.y > this.height + 4) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
    }

    if (this.status === 'PAUSED') {
      return;
    }

    this.updateEffects(dt);

    if (this.status !== 'PLAYING') {
      this.ship.thrusterPhase += dt * 16;
      return;
    }

    this.elapsedTime += dt;
    const prevSpeed = this.speedMultiplier;
    this.speedMultiplier = 1 + Math.min(2.2, this.elapsedTime * 0.025);
    if (Math.floor(prevSpeed * 10) !== Math.floor(this.speedMultiplier * 10)) {
      this.emitHud();
    }

    this.survivalAccumulator += dt;
    if (this.survivalAccumulator >= 1) {
      const wholeSeconds = Math.floor(this.survivalAccumulator);
      this.survivalAccumulator -= wholeSeconds;
      this.addScore(wholeSeconds);
    }

    // Priority-based keyboard direction (holding A then pressing D moves right immediately)
    let keyboardDir = 0;
    if (this.keys.left && this.keys.right) {
      keyboardDir = this.lastKeyDirection === 'left' ? -1 : 1;
    } else if (this.keys.left) {
      keyboardDir = -1;
    } else if (this.keys.right) {
      keyboardDir = 1;
    }

    const maxKeyboardSpeed = Math.max(540, Math.min(880, this.width * 0.8));

    if (keyboardDir !== 0) {
      this.ship.vx = keyboardDir * maxKeyboardSpeed;
      this.ship.x = this.clampShipX(this.ship.x + this.ship.vx * dt);
    } else if (this.activePointerId !== null) {
      this.ship.vx = this.pointerDeltaVelocity;
      this.pointerDeltaVelocity *= Math.pow(0.05, dt);
    } else {
      this.ship.vx *= Math.pow(0.002, dt);
    }

    const targetTilt = Math.max(-0.28, Math.min(0.28, (this.ship.vx / maxKeyboardSpeed) * 0.28));
    this.ship.tilt += (targetTilt - this.ship.tilt) * Math.min(1, dt * 16);
    this.ship.thrusterPhase += dt * 22;
    this.ship.shieldPulse += dt * 4;

    if (this.ship.invulnerableTimer > 0) {
      this.ship.invulnerableTimer = Math.max(0, this.ship.invulnerableTimer - dt);
    }

    // Subtle thruster trail particles
    if (this.particles.length < MAX_PARTICLES && Math.random() < 0.35) {
      this.pushParticle({
        x: this.ship.x + (Math.random() - 0.5) * 9,
        y: this.ship.y + this.ship.height * 0.48,
        vx: (Math.random() - 0.5) * 24,
        vy: 95 + Math.random() * 75,
        radius: 1.6 + Math.random() * 1.4,
        color: this.ship.hasShield ? '#38bdf8' : '#00f0ff',
        alpha: 0.7,
        decay: 2.8,
        glow: false,
      });
    }

    // Spawners
    this.blockSpawnTimer -= dt;
    if (this.blockSpawnTimer <= 0) {
      this.spawnBlock();
      const baseInterval = Math.max(0.26, 0.82 - (this.speedMultiplier - 1) * 0.24);
      const densityScale = this.width > 900 ? 0.85 : 1;
      this.blockSpawnTimer = baseInterval * densityScale * (0.75 + Math.random() * 0.5);
    }

    this.starSpawnTimer -= dt;
    if (this.starSpawnTimer <= 0) {
      this.spawnStar();
      this.starSpawnTimer =
        (1.15 + Math.random() * 0.9) / Math.min(1.6, 1 + (this.speedMultiplier - 1) * 0.25);
    }

    this.shieldSpawnTimer -= dt;
    if (this.shieldSpawnTimer <= 0) {
      if (!this.ship.hasShield && this.shields.length === 0) {
        this.spawnShield();
        this.shieldSpawnTimer = 16 + Math.random() * 8;
      } else {
        this.shieldSpawnTimer = 5 + Math.random() * 4;
      }
    }

    // Update blocks & check collisions
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i];
      b.y += b.speed * dt;

      if (b.y - b.height / 2 > this.height + 40) {
        this.blocks.splice(i, 1);
        continue;
      }

      if (this.ship.invulnerableTimer <= 0 && this.checkShipBlockCollision(b)) {
        this.blocks.splice(i, 1);
        this.handleBlockImpact(b);
        if (this.status !== 'PLAYING') return;
      }
    }

    // Update stars & check collection
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const star = this.stars[i];
      star.y += star.speed * dt;
      star.rotation += star.rotSpeed * dt;

      if (star.y - star.radius > this.height + 30) {
        this.stars.splice(i, 1);
        continue;
      }

      if (this.checkShipCircleCollision(star.x, star.y, star.radius + 6)) {
        this.stars.splice(i, 1);
        this.collectStar(star);
      }
    }

    // Update shields & check pickup
    for (let i = this.shields.length - 1; i >= 0; i--) {
      const sh = this.shields[i];
      sh.y += sh.speed * dt;
      sh.pulse += dt * 5;

      if (sh.y - sh.radius > this.height + 30) {
        this.shields.splice(i, 1);
        continue;
      }

      if (this.checkShipCircleCollision(sh.x, sh.y, sh.radius + 6)) {
        this.shields.splice(i, 1);
        this.collectShield(sh);
      }
    }
  }

  private pushParticle(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  private updateEffects(dt: number): void {
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.hitFlashAlpha > 0) {
      this.hitFlashAlpha = Math.max(0, this.hitFlashAlpha - dt * 1.8);
    }

    const drag = Math.pow(0.08, dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
      p.alpha -= p.decay * dt;
      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.radius += (r.maxRadius - r.radius) * Math.min(1, dt * 8.5);
      r.alpha -= dt * 2.4;
      if (r.alpha <= 0) {
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.alpha -= dt * 1.45;
      if (ft.alpha <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private spawnBlock(): void {
    const minWidth = Math.max(36, Math.min(54, this.width * 0.08));
    const maxWidth = Math.max(58, Math.min(106, this.width * 0.19));
    const bw = minWidth + Math.random() * (maxWidth - minWidth);
    const bh = Math.max(24, Math.min(42, bw * (0.45 + Math.random() * 0.25)));

    let bx = bw / 2 + 10 + Math.random() * (this.width - bw - 20);
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = bw / 2 + 10 + Math.random() * (this.width - bw - 20);
      const overlapsTop = this.blocks.some(
        (existing) =>
          existing.y < 140 &&
          Math.abs(existing.x - candidate) < (existing.width + bw) * 0.55 + this.ship.width * 0.9
      );
      if (!overlapsTop) {
        bx = candidate;
        break;
      }
    }

    const baseSpeed = Math.max(195, this.height * 0.28);
    const speed = baseSpeed * this.speedMultiplier * (0.9 + Math.random() * 0.28);
    const hues: Array<'crimson' | 'magenta'> = ['crimson', 'magenta', 'crimson'];

    this.blocks.push({
      id: this.nextEntityId++,
      x: bx,
      y: -bh,
      width: bw,
      height: bh,
      speed,
      hue: hues[Math.floor(Math.random() * hues.length)],
      pulseOffset: Math.random() * Math.PI * 2,
    });
  }

  private spawnStar(): void {
    const radius = this.width < 480 ? 13 : 15;
    const x = radius + 16 + Math.random() * (this.width - (radius + 16) * 2);
    const baseSpeed = Math.max(165, this.height * 0.24);
    const speed = baseSpeed * (0.9 + (this.speedMultiplier - 1) * 0.65);

    this.stars.push({
      id: this.nextEntityId++,
      x,
      y: -radius * 2,
      radius,
      speed,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 1.4),
      points: 10,
    });
  }

  private spawnShield(): void {
    const radius = 17;
    const x = radius + 24 + Math.random() * (this.width - (radius + 24) * 2);
    const baseSpeed = Math.max(150, this.height * 0.22);

    this.shields.push({
      id: this.nextEntityId++,
      x,
      y: -radius * 2,
      radius,
      speed: baseSpeed * (0.85 + (this.speedMultiplier - 1) * 0.45),
      pulse: 0,
    });
  }

  private checkShipBlockCollision(block: FallingBlock): boolean {
    const shipHalfW = this.ship.width * 0.34;
    const shipHalfH = this.ship.height * 0.36;

    const closestX = Math.max(block.x - block.width / 2, Math.min(this.ship.x, block.x + block.width / 2));
    const closestY = Math.max(block.y - block.height / 2, Math.min(this.ship.y, block.y + block.height / 2));

    const dx = this.ship.x - closestX;
    const dy = this.ship.y - closestY;
    return (dx * dx) / (shipHalfW * shipHalfW) + (dy * dy) / (shipHalfH * shipHalfH) < 1;
  }

  private checkShipCircleCollision(cx: number, cy: number, cr: number): boolean {
    const dx = this.ship.x - cx;
    const dy = this.ship.y - cy;
    const hitRadius = this.ship.width * 0.46 + cr;
    return dx * dx + dy * dy <= hitRadius * hitRadius;
  }

  private collectStar(star: FallingStar): void {
    soundEngine.playStar();
    this.starsCollected += 1;
    this.addScore(star.points);

    this.spawnBurst(star.x, star.y, '#ffd166', '#fff3b0', 14, 210);
    this.rings.push({
      x: star.x,
      y: star.y,
      radius: 8,
      maxRadius: 48,
      color: '#ffd166',
      alpha: 0.85,
    });
    this.floatingTexts.push({
      x: star.x,
      y: star.y - 10,
      vy: -55,
      text: `+${star.points}`,
      color: '#ffd166',
      alpha: 1,
    });
  }

  private collectShield(sh: ShieldPowerUp): void {
    soundEngine.playShieldPickup();
    this.ship.hasShield = true;
    this.emitHud(true);

    this.spawnBurst(sh.x, sh.y, '#00ff9d', '#38bdf8', 18, 230);
    this.rings.push({
      x: this.ship.x,
      y: this.ship.y,
      radius: 14,
      maxRadius: 68,
      color: '#00ff9d',
      alpha: 0.9,
    });
    this.floatingTexts.push({
      x: sh.x,
      y: sh.y - 12,
      vy: -50,
      text: '¡ESCUDO!',
      color: '#00ff9d',
      alpha: 1,
    });
  }

  private handleBlockImpact(block: FallingBlock): void {
    if (this.ship.hasShield) {
      this.ship.hasShield = false;
      this.ship.invulnerableTimer = 1.0;
      soundEngine.playShieldBreak();

      this.triggerShake(0.24, 7);
      this.spawnBurst(block.x, block.y, '#00ff9d', '#38bdf8', 20, 270);
      this.spawnBurst(block.x, block.y, '#ff2a6d', '#ff758f', 10, 190);
      this.rings.push({
        x: this.ship.x,
        y: this.ship.y,
        radius: 22,
        maxRadius: 92,
        color: '#00ff9d',
        alpha: 0.95,
      });
      this.floatingTexts.push({
        x: this.ship.x,
        y: this.ship.y - 26,
        vy: -48,
        text: 'ESCUDO ABSORBIDO',
        color: '#38bdf8',
        alpha: 1,
      });
      this.emitHud(true);
      return;
    }

    this.lives = Math.max(0, this.lives - 1);
    this.ship.invulnerableTimer = 1.35;
    this.hitFlashAlpha = 0.42;
    this.triggerShake(0.32, 13);

    this.spawnBurst(this.ship.x, this.ship.y, '#ff2a6d', '#ff9f1c', 22, 310);
    this.spawnBurst(block.x, block.y, '#ff4d6d', '#ffffff', 10, 210);
    this.rings.push({
      x: this.ship.x,
      y: this.ship.y,
      radius: 12,
      maxRadius: 85,
      color: '#ff2a6d',
      alpha: 0.95,
    });

    if (this.lives <= 0) {
      soundEngine.playGameOver();
      this.spawnBurst(this.ship.x, this.ship.y, '#00f0ff', '#ff2a6d', 32, 360);
      this.saveHighScore(this.highScore);
      this.emitHud(true);
      this.setStatus('GAME_OVER');
    } else {
      soundEngine.playHit();
      this.floatingTexts.push({
        x: this.ship.x,
        y: this.ship.y - 26,
        vy: -48,
        text: '-1 VIDA',
        color: '#ff4d6d',
        alpha: 1,
      });
      this.emitHud(true);
    }
  }

  private triggerShake(duration: number, magnitude: number): void {
    this.shakeTimer = duration;
    this.shakeMagnitude = magnitude;
  }

  private spawnBurst(
    x: number,
    y: number,
    colorA: string,
    colorB: string,
    count: number,
    maxSpeed: number
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * maxSpeed;
      this.pushParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 1.8 + Math.random() * 2.6,
        color: i % 2 === 0 ? colorA : colorB,
        alpha: 1,
        decay: 1.6 + Math.random() * 1.3,
        glow: true,
      });
    }
  }

  private render(now: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Blit cached background in 1 GPU copy
    ctx.drawImage(this.bgCacheCanvas, 0, 0, this.width, this.height);

    // Apply screen shake offset
    if (this.shakeTimer > 0) {
      const progress = this.shakeTimer / 0.32;
      const mag = this.shakeMagnitude * Math.min(1, progress);
      const sx = (Math.random() * 2 - 1) * mag;
      const sy = (Math.random() * 2 - 1) * mag;
      ctx.translate(sx, sy);
    }

    // Moving background stars (zero save/restore, zero shadowBlur)
    this.renderBackgroundStars(ctx, now);

    // Shockwave rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const a = Math.max(0, r.alpha);
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = a * 0.28;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = a;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Falling stars (pre-rendered sprite)
    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      ctx.save();
      ctx.translate(star.x, star.y);
      ctx.rotate(star.rotation);
      const drawSize = star.radius * 4;
      ctx.drawImage(this.starSpriteCanvas, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      ctx.restore();
    }

    // Shield power-ups (pre-rendered sprite)
    for (let i = 0; i < this.shields.length; i++) {
      const sh = this.shields[i];
      const scale = 1 + Math.sin(sh.pulse) * 0.08;
      const drawSize = sh.radius * 4 * scale;
      ctx.drawImage(
        this.shieldSpriteCanvas,
        sh.x - drawSize / 2,
        sh.y - drawSize / 2,
        drawSize,
        drawSize
      );
    }

    // Falling hazard blocks (fast layered neon strokes, zero shadowBlur)
    for (let i = 0; i < this.blocks.length; i++) {
      this.renderBlock(ctx, this.blocks[i], now);
    }

    // Player ship
    if (this.status !== 'GAME_OVER') {
      this.renderShip(ctx);
    }

    // Particles (ultra-fast batched draw without save/restore or shadowBlur)
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const alpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      if (p.glow) {
        ctx.globalAlpha = alpha * 0.25;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating score popups
    if (this.floatingTexts.length > 0) {
      ctx.font = '700 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < this.floatingTexts.length; i++) {
        const ft = this.floatingTexts[i];
        ctx.globalAlpha = Math.max(0, ft.alpha);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;
    }

    // Damage edge flash
    if (this.hitFlashAlpha > 0) {
      ctx.fillStyle = `rgba(255, 42, 109, ${this.hitFlashAlpha * 0.5})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.restore();
  }

  private renderBackgroundStars(ctx: CanvasRenderingContext2D, now: number): void {
    const t = now * 0.002;
    const showStreaks = this.speedMultiplier > 1.35 && this.status === 'PLAYING';
    const streakLen = showStreaks ? Math.min(12, (this.speedMultiplier - 1.2) * 5) : 0;

    for (let i = 0; i < this.bgStars.length; i++) {
      const s = this.bgStars[i];
      const twinkle = 0.78 + 0.22 * Math.sin(t + s.twinkleOffset);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.layer === 2 ? '#a5f3fc' : '#e2e8f0';

      if (showStreaks && s.layer === 2) {
        ctx.fillRect(s.x - 0.8, s.y - streakLen, 1.6, streakLen + s.radius);
      } else {
        const d = s.radius * 2;
        ctx.fillRect(s.x - s.radius, s.y - s.radius, d, d);
      }
    }
    ctx.globalAlpha = 1;
  }

  private renderShip(ctx: CanvasRenderingContext2D): void {
    const blinkHide =
      this.ship.invulnerableTimer > 0 && Math.floor(this.ship.invulnerableTimer * 18) % 2 === 1;

    ctx.save();
    ctx.translate(this.ship.x, this.ship.y);
    ctx.rotate(this.ship.tilt);

    if (blinkHide) {
      ctx.globalAlpha = 0.32;
    }

    const hw = this.ship.width / 2;
    const hh = this.ship.height / 2;

    // Thruster flame (fast 2-layer triangle, no per-frame gradient allocation)
    const flameLen = 12 + Math.sin(this.ship.thrusterPhase) * 4.5;
    ctx.fillStyle = 'rgba(0, 240, 255, 0.38)';
    ctx.beginPath();
    ctx.moveTo(-7, hh * 0.6);
    ctx.lineTo(0, hh * 0.6 + flameLen + 4);
    ctx.lineTo(7, hh * 0.6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e0faff';
    ctx.beginPath();
    ctx.moveTo(-3.5, hh * 0.62);
    ctx.lineTo(0, hh * 0.62 + flameLen * 0.75);
    ctx.lineTo(3.5, hh * 0.62);
    ctx.closePath();
    ctx.fill();

    // Ship body path
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, hh * 0.72);
    ctx.lineTo(hw * 0.36, hh * 0.42);
    ctx.lineTo(0, hh * 0.72);
    ctx.lineTo(-hw * 0.36, hh * 0.42);
    ctx.lineTo(-hw, hh * 0.72);
    ctx.closePath();

    // Outer neon glow stroke
    ctx.fillStyle = '#071b2e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Crisp inner cyan stroke
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Cockpit core
    ctx.fillStyle = '#e0faff';
    ctx.beginPath();
    ctx.moveTo(0, -hh * 0.45);
    ctx.lineTo(hw * 0.22, hh * 0.16);
    ctx.lineTo(0, hh * 0.04);
    ctx.lineTo(-hw * 0.22, hh * 0.16);
    ctx.closePath();
    ctx.fill();

    // Active Shield Barrier
    if (this.ship.hasShield) {
      const shieldRadius = Math.max(hw, hh) * 1.38 + Math.sin(this.ship.shieldPulse) * 2;
      ctx.rotate(-this.ship.tilt);
      ctx.fillStyle = 'rgba(0, 255, 157, 0.09)';
      ctx.strokeStyle = 'rgba(0, 255, 157, 0.32)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, shieldRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#00ff9d';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, shieldRadius - 4, this.ship.shieldPulse, this.ship.shieldPulse + Math.PI * 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        shieldRadius - 4,
        this.ship.shieldPulse + Math.PI,
        this.ship.shieldPulse + Math.PI * 1.75
      );
      ctx.stroke();
    }

    ctx.restore();
  }

  private renderBlock(ctx: CanvasRenderingContext2D, block: FallingBlock, now: number): void {
    const pulse = 0.85 + 0.15 * Math.sin(now * 0.008 + block.pulseOffset);
    const isMagenta = block.hue === 'magenta';
    const strokeColor = isMagenta ? '#ff2a9d' : '#ff2a55';
    const glowColor = isMagenta
      ? `rgba(255, 42, 157, ${0.26 * pulse})`
      : `rgba(255, 42, 85, ${0.26 * pulse})`;
    const fillColor = isMagenta ? 'rgba(56, 8, 36, 0.9)' : 'rgba(52, 8, 22, 0.9)';

    const left = block.x - block.width / 2;
    const top = block.y - block.height / 2;

    this.roundRectPath(ctx, left, top, block.width, block.height, 6);
    ctx.fillStyle = fillColor;
    ctx.fill();

    // Soft outer glow stroke + crisp neon edge (zero shadowBlur!)
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner hazard bevel
    const inset = 6;
    if (block.width > inset * 2 + 8 && block.height > inset * 2 + 6) {
      ctx.strokeStyle = 'rgba(255, 160, 185, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(left + inset, top + inset, block.width - inset * 2, block.height - inset * 2);
    }
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}
