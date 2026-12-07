import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Container, Graphics } from 'pixi.js';
import { createPixiApp } from '../game/pixiApp.ts';
import { createStage } from '../game/stage.ts';
import { FLOOR, H, makeBurger, miniBurger, monster, oval, W } from '../game/cityArt.ts';
import { chapterBoss, warningLane } from '../game/chapterArt.ts';
import { makeFries, fry } from '../game/friesArt.ts';
import { makePizza, pizzaSlice } from '../game/pizzaArt.ts';
import { createFoodCoinVisual, drawBossGuardVisual, drawEnemyHealthBar, drawShieldVisual, enemyHitStyle, spawnFeedbackPuff, spawnFeedbackRing, spawnFeedbackText, updateFeedbackParticles, type FeedbackParticle } from '../game/combatFeedback.ts';
import { spawnFallingSpecialImpactVisual, spawnMuzzleFlashVisual, updateFallingSpecialVisual, type FallingSpecialVisual } from '../game/combatSpecialVisuals.ts';
import CombatFeedbackHud from '../ui/CombatFeedbackHud.tsx';
import './combatVisualHarness.css';

type Scenario = 'ordinary' | 'boss-hit' | 'boss-defeat' | 'player' | 'warning-hud' | 'burger-meteor' | 'pizza-storm' | 'fry-frenzy';
type Variant = 'hit' | 'defeat' | 'guarded' | 'unguarded' | 'damage' | 'shield' | 'warning' | 'victory';
type Coin = { root: Container; x: number; y: number; dx: number; dy: number; age: number };
type SpecialProjectile = { g: Graphics; x: number; y: number; dx: number; dy: number; age: number };
type Fixture = {
  reset(scenario: Scenario, variant: Variant): number;
  step(frames: number): void;
  render(): void;
  destroy(): void;
};
const scenarios: { id: Scenario; title: string }[] = [
  { id: 'ordinary', title: 'Ordinary enemy' },
  { id: 'boss-hit', title: 'Boss hits' },
  { id: 'boss-defeat', title: 'Boss defeat' },
  { id: 'player', title: 'Player damage / shield' },
  { id: 'warning-hud', title: 'Warning & defeat HUD' },
  { id: 'burger-meteor', title: 'Burger Meteor · visual-only' },
  { id: 'pizza-storm', title: 'Pizza Storm · visual-only' },
  { id: 'fry-frenzy', title: 'Fry Frenzy · visual-only' },
];

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function createFixture(app: Awaited<ReturnType<typeof createPixiApp>>): Fixture {
  const stage = createStage(app);
  app.ticker.stop();
  let world: Container;
  let actors: Container;
  let projectileLayer: Container;
  let coinLayer: Container;
  let effects: Container;
  let particles: FeedbackParticle[] = [];
  let coins: Coin[] = [];
  let clock = 0;
  let shake = 0;
  let hero: { root: Container } | undefined;
  let hitBody: Container | undefined;
  let hitBar: Graphics | undefined;
  let hitHeight = 58;
  let heroAlphaTimer = 0;
  let hitFlashTimer = 0;
  let shield: Graphics | undefined;
  let targetMarker: Graphics | undefined;
  let fallingSpecial: { visual: FallingSpecialVisual; elapsed: number; impacted: boolean } | undefined;
  let frenzyElapsed = 0;
  let nextFrenzyShot = 0;
  let specialProjectiles: SpecialProjectile[] = [];
  let activeScenario: Scenario = 'ordinary';

  const render = () => app.renderer.render(app.stage);
  const clearWorld = () => {
    stage.root.removeChildren().forEach((child) => child.destroy({ children: true }));
    particles = [];
    coins = [];
    hero = undefined;
    hitBody = undefined;
    hitBar = undefined;
    shield = undefined;
    targetMarker = undefined;
    fallingSpecial = undefined;
    frenzyElapsed = 0;
    nextFrenzyShot = 0;
    specialProjectiles = [];
    hitFlashTimer = 0;
  };
  const addBackdrop = () => {
    const bg = new Graphics().rect(0, 0, W, H).fill(0x35253f)
      .rect(0, FLOOR, W, H - FLOOR).fill(0x68465a)
      .rect(0, FLOOR + 18, W, 5).fill(0xffd06d);
    world.addChild(bg);
  };
  const addHero = (kind: 'burger' | 'pizza' | 'fries' = 'burger') => {
    hero = kind === 'pizza' ? makePizza() : kind === 'fries' ? makeFries() : makeBurger();
    hero.root.position.set(360, FLOOR);
    actors.addChild(hero.root);
  };
  const addOrdinaryEnemy = (ratio: number) => {
    const enemy = monster('dumbbell');
    enemy.root.position.set(760, FLOOR);
    const bar = new Graphics();
    enemy.root.addChild(bar);
    hitBody = enemy.body;
    hitBar = bar;
    hitHeight = 58;
    drawEnemyHealthBar(bar, hitHeight, ratio, false);
    actors.addChild(enemy.root);
    return enemy.root;
  };
  const addBoss = (ratio: number) => {
    const boss = chapterBoss(5);
    boss.root.position.set(770, FLOOR);
    const guard = new Graphics();
    drawBossGuardVisual(guard);
    boss.root.addChildAt(guard, 0);
    const bar = new Graphics();
    boss.root.addChild(bar);
    drawEnemyHealthBar(bar, 172, ratio, true);
    hitBody = boss.body;
    hitBar = bar;
    hitHeight = 172;
    actors.addChild(boss.root);
    return boss.root;
  };
  const spawnHit = (boss: boolean, guarded: boolean, ratio: number) => {
    const style = enemyHitStyle(boss, guarded);
    hitFlashTimer = style.flashDuration;
    if (hitBody) hitBody.tint = style.tint;
    if (hitBar) drawEnemyHealthBar(hitBar, hitHeight, ratio, boss);
    const random = seededRandom(0x4a554e4b);
    spawnFeedbackPuff(effects, particles, 700, FLOOR - (boss ? 102 : 42), style.particleColor, style.particleCount, style.particleForce, random);
    if (boss) spawnFeedbackRing(effects, particles, 700, FLOOR - 102, style.ringColor, style.ringRadius, style.ringLife);
  };
  const addCoinBurst = (count: number, x: number, spread: number) => {
    for (let i = 0; i < count; i++) {
      const root = createFoodCoinVisual();
      root.position.set(x, FLOOR - 33);
      coinLayer.addChild(root);
      coins.push({ root, x, y: FLOOR - 33, dx: (i - (count - 1) / 2) * spread, dy: -210, age: 0 });
    }
  };
  const addStaticRangeTargets = (center: number, nominalRange: number) => {
    // Static production enemy art illustrates the nominal boundary; no hitboxes or combat run.
    for (const distance of [nominalRange - 38, nominalRange + 38]) {
      const target = monster('dumbbell');
      target.root.position.set(center + distance, FLOOR);
      actors.addChild(target.root);
      const marker = new Graphics();
      oval(marker, center + distance, FLOOR - 5, 23, 7, distance < nominalRange ? 0x9affea : 0xffc36c);
      actors.addChild(marker);
    }
  };
  const reset = (scenario: Scenario, variant: Variant) => {
    clearWorld();
    activeScenario = scenario;
    world = new Container();
    stage.root.addChild(world);
    addBackdrop();
    actors = new Container();
    projectileLayer = new Container();
    coinLayer = new Container();
    effects = new Container();
    world.addChild(actors, projectileLayer, coinLayer, effects);
    targetMarker = new Graphics();
    world.addChildAt(targetMarker, 1);
    clock = 0;
    shake = 0;
    heroAlphaTimer = 0;
    // Keep the production painter order: scenery, warning lanes, actors, pickups, effects.
    addHero(scenario === 'pizza-storm' ? 'pizza' : scenario === 'fry-frenzy' ? 'fries' : 'burger');

    if (scenario === 'ordinary') {
      // Fixture camera framing only: enlarge the production hit particles and health bar
      // at the audit viewport without changing their source dimensions or parameters.
      if (variant === 'hit') {
        const zoom = 1.25;
        world.scale.set(zoom);
        world.position.set((W / 2) * (1 - zoom), FLOOR * (1 - zoom));
      }
      if (variant === 'defeat') {
        // The production defeat animation moves the defeated enemy root into the effect layer.
        const defeated = addOrdinaryEnemy(0);
        if (hitBody) hitBody.tint = enemyHitStyle(false, false).tint;
        hitFlashTimer = enemyHitStyle(false, false).flashDuration;
        actors.removeChild(defeated);
        effects.addChild(defeated);
        particles.push({ g: defeated, x: 760, y: FLOOR, dx: 65, dy: -105, life: 0.34, max: 0.34, spin: 3 });
        spawnFeedbackRing(effects, particles, 760, FLOOR - 32, 0xc69ae1, 40, 0.36);
        spawnFeedbackPuff(effects, particles, 760, FLOOR - 31, 0xc69ae1, 16, 220, seededRandom(0x4a554e4b));
        spawnFeedbackText(effects, particles, '+100', 760, FLOOR - 58 - 19);
        // Mirrors the production three-coin enemy drop visually; these fixture coins
        // are Pixi-only and are never added to player progression.
        addCoinBurst(3, 760, 112);
        shake = 5;
      } else {
        addOrdinaryEnemy(0.68);
        spawnHit(false, false, 0.42);
      }
    } else if (scenario === 'boss-hit') {
      addBoss(0.72);
      const guarded = variant === 'guarded';
      spawnHit(true, guarded, guarded ? 0.66 : 0.52);
    } else if (scenario === 'boss-defeat') {
      const defeated = addBoss(0);
      actors.removeChild(defeated);
      effects.addChild(defeated);
      particles.push({ g: defeated, x: 770, y: FLOOR, dx: 65, dy: -105, life: 0.34, max: 0.34, spin: 3 });
      // Keep the production count, velocity and timing. The fixture shifts the burst
      // slightly right so its coins read separately from the boss silhouette.
      addCoinBurst(9, 830, 47);
      spawnFeedbackRing(effects, particles, 770, FLOOR - 32, 0xe793b8, 120, 0.36);
      spawnFeedbackPuff(effects, particles, 770, FLOOR - 31, 0xe793b8, 30, 220, seededRandom(0x4a554e4b));
      spawnFeedbackText(effects, particles, '+2000', 770, FLOOR - 172 - 19);
      shake = 15;
    } else if (scenario === 'player') {
      if (variant === 'shield') {
        shield = new Graphics();
        drawShieldVisual(shield);
        hero!.root.addChildAt(shield, 0);
        shield.alpha = 0.31;
        spawnFeedbackPuff(effects, particles, 360, FLOOR - 45, 0x9affea, 7, 130, seededRandom(0x4a554e4b));
        spawnFeedbackRing(effects, particles, 360, FLOOR - 42, 0x91ffda, 52, 0.3);
      } else {
        heroAlphaTimer = 1.05;
        hero!.root.alpha = 0.58;
        spawnFeedbackPuff(effects, particles, 360, FLOOR - 41, 0xff8f74, 14, 130, seededRandom(0x4a554e4b));
        spawnFeedbackText(effects, particles, '−18', 360, FLOOR - 64, 0xff9875);
        shake = 11;
      }
    } else if (scenario === 'warning-hud') {
      const bossRoot = addBoss(0.64);
      if (variant === 'warning') {
        const danger = new Graphics();
        warningLane(danger, 770, 26, 0xfacc6e);
        world.addChildAt(danger, 1);
      }
      if (variant === 'victory') {
        actors.removeChild(bossRoot);
        bossRoot.destroy({ children: true });
      }
    } else if (scenario === 'burger-meteor' || scenario === 'pizza-storm') {
      const storm = scenario === 'pizza-storm';
      const targetX = 790;
      const main = storm ? pizzaSlice() : miniBurger();
      main.scale.set(storm ? 4 : 6);
      main.position.set(targetX - 140, 80);
      effects.addChild(main);
      const side = storm ? [-1, 1].map((direction) => {
        const piece = pizzaSlice();
        piece.scale.set(3);
        piece.position.set(targetX + direction * 125, 82);
        effects.addChild(piece);
        return piece;
      }) : undefined;
      fallingSpecial = { visual: { g: main, x: targetX, storm: side }, elapsed: 0, impacted: false };
      addStaticRangeTargets(targetX, storm ? 355 : 295);
    } else if (scenario === 'fry-frenzy') {
      frenzyElapsed = 0;
      nextFrenzyShot = 0;
      spawnFeedbackRing(effects, particles, 360, FLOOR - 42, 0xffdc72, 65, 0.42);
    }
    render();
    return 0;
  };
  const step = (frames: number) => {
    const dt = 1 / 60;
    for (let i = 0; i < frames; i++) {
      clock += dt;
      updateFeedbackParticles(particles, dt);
      if (fallingSpecial && !fallingSpecial.impacted) {
        fallingSpecial.elapsed += dt;
        const progress = updateFallingSpecialVisual(fallingSpecial.visual, targetMarker!, FLOOR, fallingSpecial.elapsed);
        if (progress >= 1) {
          fallingSpecial.visual.g.destroy();
          fallingSpecial.visual.storm?.forEach((piece) => piece.destroy());
          targetMarker!.clear();
          spawnFallingSpecialImpactVisual(fallingSpecial.visual, FLOOR, effects, particles, seededRandom(0x53504543));
          fallingSpecial.impacted = true;
        }
      }
      if (activeScenario === 'fry-frenzy') {
        frenzyElapsed += dt;
        while (nextFrenzyShot < 5 && nextFrenzyShot <= frenzyElapsed) {
          const muzzleX = 360 + 58;
          const muzzleY = FLOOR - 40;
          const center = fry();
          projectileLayer.addChild(center);
          center.position.set(muzzleX, muzzleY);
          specialProjectiles.push({ g: center, x: muzzleX, y: muzzleY, dx: 750, dy: 0, age: 0 });
          for (const spread of [-145, 145]) {
            const projectile = fry();
            projectileLayer.addChild(projectile);
            projectile.position.set(muzzleX, muzzleY);
            specialProjectiles.push({ g: projectile, x: muzzleX, y: muzzleY, dx: 795, dy: spread, age: 0 });
          }
          spawnMuzzleFlashVisual(effects, particles, muzzleX, muzzleY, 1, 0, false);
          nextFrenzyShot += 0.075;
        }
        for (let index = specialProjectiles.length - 1; index >= 0; index--) {
          const projectile = specialProjectiles[index];
          projectile.age += dt;
          if (projectile.age >= 1.4) {
            projectileLayer.removeChild(projectile.g);
            projectile.g.destroy();
            specialProjectiles.splice(index, 1);
            continue;
          }
          projectile.g.position.set(projectile.x + projectile.dx * projectile.age, projectile.y + projectile.dy * projectile.age);
          projectile.g.rotation = projectile.age * 8;
        }
      }
      hitFlashTimer = Math.max(0, hitFlashTimer - dt);
      if (hitFlashTimer === 0 && hitBody) hitBody.tint = 0xffffff;
      for (const coin of coins) {
        coin.age += dt;
        if (coin.y < FLOOR - 10 || coin.dy < 0) {
          coin.x += coin.dx * dt;
          coin.y += coin.dy * dt;
          coin.dy += 830 * dt;
          if (coin.y >= FLOOR - 10) { coin.y = FLOOR - 10; coin.dy = 0; }
        }
        coin.root.position.set(coin.x, coin.y + Math.sin(coin.age * 7) * 4);
        coin.root.scale.x = 0.64 + 0.36 * Math.abs(Math.sin(coin.age * 8));
      }
      heroAlphaTimer = Math.max(0, heroAlphaTimer - dt);
      if (heroAlphaTimer > 0 && hero) hero.root.alpha = Math.sin(clock * 39) > 0 ? 0.58 : 1;
      if (shield) shield.alpha = 0.31 + Math.sin(clock * 8) * 0.08;
      shake = Math.max(0, shake - dt * 42);
      world.x = shake ? Math.sin(clock * 102) * shake * 0.6 : 0;
    }
    render();
  };
  return { reset, step, render, destroy: () => { stage.destroy(); } };
}

function CombatVisualHarness() {
  const hostRef = useRef<HTMLDivElement>(null);
  const fixtureRef = useRef<Fixture | undefined>(undefined);
  const scenarioRef = useRef<Scenario>('ordinary');
  const variantRef = useRef<Variant>('hit');
  const [scenario, setScenario] = useState<Scenario>('ordinary');
  const [variant, setVariant] = useState<Variant>('hit');
  const [frames, setFrames] = useState(0);
  const [status, setStatus] = useState('Initializing isolated fixture…');

  useEffect(() => {
    let disposed = false;
    let app: Awaited<ReturnType<typeof createPixiApp>> | undefined;
    void (async () => {
      try {
        app = await createPixiApp(hostRef.current!);
        if (disposed) { app.destroy({ removeView: true }, { children: true }); return; }
        fixtureRef.current = createFixture(app);
        setFrames(fixtureRef.current.reset(scenarioRef.current, variantRef.current));
        setStatus('Fixture paused · deterministic controls advance at 60 fps');
      } catch (error) {
        setStatus(`Fixture failed to initialize: ${error instanceof Error ? error.message : String(error)}`);
      }
    })();
    return () => {
      disposed = true;
      fixtureRef.current?.destroy();
      fixtureRef.current = undefined;
      app?.ticker.stop();
      app?.destroy({ removeView: true }, { children: true });
    };
  }, []);

  useEffect(() => {
    scenarioRef.current = scenario;
    variantRef.current = variant;
    setFrames(0);
    setFrames(fixtureRef.current?.reset(scenario, variant) ?? 0);
  }, [scenario, variant]);

  const chooseScenario = (next: Scenario) => {
    setScenario(next);
    setVariant(next === 'boss-hit' ? 'guarded' : next === 'warning-hud' ? 'warning' : next === 'player' ? 'damage' : next === 'ordinary' ? 'hit' : 'defeat');
  };
  const advance = (count: number) => {
    fixtureRef.current?.step(count);
    setFrames((value) => value + count);
  };
  const setSubcase = (next: Variant) => setVariant(next);
  const hudCue = scenario === 'warning-hud' ? variant === 'warning' ? 'FALLING PLATES · LEAVE THE MARKED LANES' : 'THE PROTEIN KING DOWN!' : scenario === 'boss-defeat' ? 'THE PROTEIN KING DOWN!' : scenario === 'burger-meteor' && frames < 36 ? 'BURGER METEOR INCOMING!' : scenario === 'pizza-storm' && frames < 36 ? 'PIZZA STORM INCOMING!' : scenario === 'fry-frenzy' && frames < 81 ? 'FRY FRENZY!' : undefined;
  const bossHud = scenario === 'boss-hit' || (scenario === 'warning-hud' && variant === 'warning') ? {
    name: 'Protein King', health: variant === 'guarded' ? 0.66 : scenario === 'warning-hud' ? 0.64 : 0.52,
    miniboss: false, phase: 2, guarded: variant === 'guarded',
    guardLabel: scenario === 'warning-hud' ? 'WINDUP · WATCH THE WARNING' : variant === 'guarded' ? 'GUARD UP · SHOTS DEAL LESS DAMAGE' : 'OPEN · FULL DAMAGE',
  } : undefined;

  return <main className="visual-lab">
    <header className="visual-lab__header">
      <p className="visual-lab__eyebrow">JUNK FOOD WORLD · DEVELOPMENT FIXTURE</p>
      <h1>Combat Visual Lab</h1>
      <p className="visual-lab__description">Production Pixi feedback and HUD presentation, staged without campaign, saves, RUN SDK, or gameplay updates.</p>
    </header>
    <nav className="visual-lab__scenario-tabs" aria-label="Combat visual scenarios">
      {scenarios.map((item) => <button type="button" key={item.id} aria-pressed={scenario === item.id} onClick={() => chooseScenario(item.id)}>{item.title}</button>)}
    </nav>
    <section className="visual-lab__stage" aria-label="Frozen combat visual fixture">
      <div className="visual-lab__canvas-wrap">
        <div className="visual-lab__canvas" ref={hostRef} />
        <div className="visual-lab__hud"><CombatFeedbackHud cue={hudCue} boss={bossHud} />{scenario === 'fry-frenzy' && frames < 300 && <span className="visual-lab__power-badge">FRENZY · {Math.max(0, Math.ceil(5 - frames / 60))}s</span>}</div>
      </div>
      <p className="visual-lab__status" role="status">{status} · frame {frames} · frozen between steps</p>
    </section>
    <section className="visual-lab__controls" aria-label="Scenario controls">
      {scenario === 'ordinary' && <div className="visual-lab__variants"><button type="button" aria-pressed={variant === 'hit'} onClick={() => setSubcase('hit')}>Enemy hit</button><button type="button" aria-pressed={variant === 'defeat'} onClick={() => setSubcase('defeat')}>Enemy defeat</button></div>}
      {scenario === 'boss-hit' && <div className="visual-lab__variants"><button type="button" aria-pressed={variant === 'guarded'} onClick={() => setSubcase('guarded')}>Guarded hit</button><button type="button" aria-pressed={variant === 'unguarded'} onClick={() => setSubcase('unguarded')}>Unguarded hit</button></div>}
      {scenario === 'player' && <div className="visual-lab__variants"><button type="button" aria-pressed={variant === 'damage'} onClick={() => setSubcase('damage')}>Player damage</button><button type="button" aria-pressed={variant === 'shield'} onClick={() => setSubcase('shield')}>Shield block</button></div>}
      {scenario === 'warning-hud' && <div className="visual-lab__variants"><button type="button" aria-pressed={variant === 'warning'} onClick={() => setSubcase('warning')}>Boss warning</button><button type="button" aria-pressed={variant === 'victory'} onClick={() => setSubcase('victory')}>Defeat cue</button></div>}
      <button type="button" onClick={() => advance(6)}>Advance 6 frames</button><button type="button" onClick={() => advance(30)}>Advance 30 frames</button>
      <button type="button" onClick={() => setFrames(fixtureRef.current?.reset(scenario, variant) ?? 0)}>Reset / freeze</button>
    </section>
    <p className="visual-lab__disclaimer">VISUAL-ONLY fixtures. Every frame is static until stepped. Static targets illustrate area only; there is no damage, collision, spending, reward, claim, or campaign simulation.</p>
  </main>;
}

createRoot(document.getElementById('root')!).render(<CombatVisualHarness />);
