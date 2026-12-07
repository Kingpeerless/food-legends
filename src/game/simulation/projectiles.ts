export interface ProjectileState {
  x:number;
  y:number;
  dx:number;
  dy:number;
  ttl:number;
}

export interface ProjectileMotion extends ProjectileState {
  canCollide:boolean;
}

/** Advance projectile position and lifetime using the simulation tick delta. */
export function advanceProjectile(projectile:ProjectileState,deltaSeconds:number):ProjectileMotion {
  const ttl=projectile.ttl-deltaSeconds;
  return {
    x:projectile.x+projectile.dx*deltaSeconds,
    y:projectile.y+projectile.dy*deltaSeconds,
    dx:projectile.dx,
    dy:projectile.dy,
    ttl,
    canCollide:ttl>0,
  };
}

export interface ProjectileCircle {
  x:number;
  y:number;
  radius:number;
}

export interface PlayerProjectileTarget {
  x:number;
  y:number;
}

export interface EnemyProjectileTarget {
  x:number;
  y:number;
  width:number;
  height:number;
}

/** Preserve the game's current player hitbox and retreat-area collision gate. */
export function projectileHitsPlayer(
  projectile:ProjectileCircle,
  player:PlayerProjectileTarget,
  collisionEnabled=true,
):boolean {
  return collisionEnabled
    && Math.abs(projectile.x-player.x)<projectile.radius+24
    && projectile.y+projectile.radius>player.y-70
    && projectile.y-projectile.radius<player.y-9;
}

/** Preserve the game's rectangular enemy hitbox, excluding targets already pierced. */
export function projectileHitsEnemy(
  projectile:ProjectileCircle,
  enemy:EnemyProjectileTarget,
  alreadyHit=false,
):boolean {
  return !alreadyHit
    && Math.abs(projectile.x-enemy.x)<enemy.width+projectile.radius
    && projectile.y+projectile.radius>enemy.y-enemy.height
    && projectile.y-projectile.radius<enemy.y;
}

/** Vertical world bounds used to remove projectiles after their collision pass. */
export function isProjectileOutOfBounds(y:number,floor:number):boolean {
  return y>floor+25||y<75;
}
