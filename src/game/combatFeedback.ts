import { Container, Graphics, Text } from 'pixi.js';
import { box, line, oval, poly } from './cityArt.ts';

/** Presentation-only animated Pixi object used by combat feedback. */
export type FeedbackParticle = {
  g: Container;
  x: number;
  y: number;
  dx: number;
  dy: number;
  life: number;
  max: number;
  spin: number;
  ring?: boolean;
};

export type EnemyHitStyle = {
  flashDuration: number;
  tint: number;
  particleColor: number;
  particleCount: number;
  particleForce: number;
  ringColor: number;
  ringRadius: number;
  ringLife: number;
};

/** Existing main-boss guard artwork, with no guard-state decision. */
export function drawBossGuardVisual(guard: Graphics): void {
  guard.ellipse(0, -91, 104, 106).stroke({ color: 0xffd581, width: 3, alpha: 0.66 });
  oval(guard, 0, -91, 104, 106, 0xffc26e);
  guard.alpha = 0.24;
}

/** Existing Burger shield artwork; visibility and pulsing remain caller-owned. */
export function drawShieldVisual(shield: Graphics): void {
  oval(shield, 0, -43, 49, 50, 0x7de2df);
  shield.alpha = 0.55;
  shield.circle(0, -43, 49).stroke({ color: 0xd5fff2, width: 3 });
}

/** Exact existing scene hit presentation parameters; contains no combat rules. */
export function enemyHitStyle(isBoss: boolean, guarded: boolean): EnemyHitStyle {
  return {
    flashDuration: 0.14,
    tint: guarded ? 0x8cebd5 : isBoss ? 0xff9b75 : 0xffc28a,
    particleColor: guarded ? 0x8cebd5 : isBoss ? 0xff9873 : 0xffdc86,
    particleCount: isBoss ? 8 : 7,
    particleForce: isBoss ? 170 : 130,
    ringColor: guarded ? 0x8cebd5 : 0xffad77,
    ringRadius: guarded ? 27 : 34,
    ringLife: 0.16,
  };
}

/** Shared production health-bar drawing; callers retain health/state decisions. */
export function drawEnemyHealthBar(
  g: Graphics,
  height: number,
  ratio: number,
  isBoss: boolean,
): void {
  g.clear();
  const width = isBoss ? 133 : 58;
  box(g, -width / 2, -height - 18, width, 8, 3, 0x45324d, 2);
  box(g, -width / 2 + 2, -height - 16, (width - 4) * Math.max(0, ratio), 4, 2, isBoss ? 0xff955c : 0xfa7c8d);
}

/** Existing Food Coin pickup drawing without pickup/reward behavior. */
export function createFoodCoinVisual(): Container {
  const root = new Container();
  const g = new Graphics();
  root.addChild(g);
  oval(g, 0, 0, 10, 11, 0xd58a3d, 2);
  oval(g, -1, -1, 8, 9, 0xffcd54, 1.8);
  line(g, [-2, -5, -2, 4], 0xfff4ac, 2);
  return root;
}

export function spawnFeedbackPuff(
  effects: Container,
  particles: FeedbackParticle[],
  x: number,
  y: number,
  color: number,
  count: number,
  force = 130,
  random: () => number = Math.random,
): void {
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const speed = force * (0.35 + random());
    const life = 0.21 + random() * 0.32;
    const g = new Graphics();
    const r = 2 + random() * 5;
    if (i % 4 === 0) poly(g, [-r, 0, 0, -r * 1.5, r, 0, 0, r * 1.5], color, 1);
    else oval(g, 0, 0, r, r * 0.72, color);
    g.position.set(x, y);
    effects.addChild(g);
    particles.push({ g, x, y, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed - 30, life, max: life, spin: random() * 8 - 4 });
  }
}

export function spawnFeedbackRing(
  effects: Container,
  particles: FeedbackParticle[],
  x: number,
  y: number,
  color: number,
  radius: number,
  life: number,
): void {
  const g = new Graphics();
  g.circle(0, 0, radius).stroke({ color, width: radius > 50 ? 3 : 4 });
  g.position.set(x, y);
  effects.addChild(g);
  particles.push({ g, x, y, dx: 0, dy: 0, life, max: life, spin: 0, ring: true });
}

export function spawnFeedbackText(
  effects: Container,
  particles: FeedbackParticle[],
  text: string,
  x: number,
  y: number,
  color = 0xffe1a2,
): void {
  const g = new Text({ text, style: { fontFamily: 'Arial', fontSize: 22, fill: color, fontWeight: '900', stroke: { color: 0x2c2036, width: 5 } } });
  g.anchor.set(0.5);
  g.position.set(x, y);
  effects.addChild(g);
  particles.push({ g, x, y, dx: 0, dy: -55, life: 0.7, max: 0.7, spin: 0 });
}

/** Existing production particle step, kept separate from combat decisions. */
export function updateFeedbackParticles(particles: FeedbackParticle[], dt: number): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      p.g.destroy({ children: true });
      particles.splice(i, 1);
      continue;
    }
    p.x += p.dx * dt;
    p.y += p.dy * dt;
    p.g.position.set(p.x, p.y);
    p.g.alpha = Math.min(1, p.life / p.max * 1.8);
    p.g.rotation += p.spin * dt;
    if (p.ring) p.g.scale.set(0.3 + (1 - p.life / p.max) * 1.15);
  }
}
