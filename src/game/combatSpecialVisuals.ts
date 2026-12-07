import { Container, Graphics } from 'pixi.js';
import { oval, poly } from './cityArt.ts';
import {
  spawnFeedbackPuff,
  spawnFeedbackRing,
  spawnFeedbackText,
  type FeedbackParticle,
} from './combatFeedback.ts';

export type FallingSpecialVisual = {
  g: Graphics;
  x: number;
  storm?: Graphics[];
};

/** Updates only the falling sprites and ground marker; the caller owns time and impact rules. */
export function updateFallingSpecialVisual(
  attack: FallingSpecialVisual,
  target: Graphics,
  floor: number,
  elapsed: number,
): number {
  const progress = Math.max(0, Math.min(1, elapsed / 0.5));
  const eased = progress * progress;
  attack.g.position.set(attack.x - (1 - eased) * 145, 80 + (floor - 134) * eased);
  attack.g.rotation = attack.storm ? progress * 12 : -0.45 + 0.65 * eased;
  attack.storm?.forEach((piece, index) => {
    piece.position.set(attack.x + (index ? 1 : -1) * 145, 80 + (floor - 125) * eased);
    piece.rotation = (index ? 1 : -1) * progress * 15;
  });
  target.clear();
  oval(target, attack.x, floor - 6, 104, 13, 0xffcb5c);
  target.alpha = 0.23 + progress * 0.36;
  return progress;
}

/** Reuses the exact production impact rings, puffs, and floating text. */
export function spawnFallingSpecialImpactVisual(
  attack: FallingSpecialVisual,
  floor: number,
  effects: Container,
  particles: FeedbackParticle[],
  random: () => number = Math.random,
): void {
  spawnFeedbackRing(effects, particles, attack.x, floor - 35, 0xffd351, 205, 0.52);
  spawnFeedbackRing(effects, particles, attack.x, floor - 35, 0xffa36b, 145, 0.43);
  spawnFeedbackPuff(effects, particles, attack.x, floor - 35, 0xffc953, 26, 395, random);
  spawnFeedbackText(effects, particles, attack.storm ? 'PIZZA STORM!' : 'BURGER METEOR!', attack.x, floor - 120);
  if (attack.storm) {
    for (const offset of [-145, 145]) {
      spawnFeedbackRing(effects, particles, attack.x + offset, floor - 32, 0xff9581, 94, 0.42);
      spawnFeedbackPuff(effects, particles, attack.x + offset, floor - 34, 0xffab65, 12, 235, random);
    }
  }
}

/** Shared production muzzle-flash drawing; firing decisions remain caller-owned. */
export function spawnMuzzleFlashVisual(
  effects: Container,
  particles: FeedbackParticle[],
  x: number,
  y: number,
  heading: number,
  dy: number,
  powered: boolean,
): void {
  const g = new Graphics();
  const color = powered ? 0xff9773 : 0xffd265;
  poly(g, [-12, 0, -3, -7, 4, -5, 14, -13, 12, -5, 25, 0, 12, 5, 14, 13, 4, 5, -3, 7], color, 2);
  poly(g, [-8, 0, 1, -3, 12, 0, 1, 3], 0xfff4c5);
  g.rotation = Math.atan2(dy, heading);
  g.position.set(x, y);
  effects.addChild(g);
  particles.push({ g, x, y, dx: heading * 28, dy: 0, life: 0.085, max: 0.085, spin: 0 });
}
