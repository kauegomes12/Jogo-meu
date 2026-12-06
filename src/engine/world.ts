/**
 * Geração do mundo. O terreno é estático e derivado só da seed + config,
 * por isso NÃO faz parte do estado da simulação (não entra em snapshot nem hash).
 */
import { fbm } from './noise';
import { hashString } from './rng';
import type { Local, MundoConfig } from './data/schema';

export const Biome = {
  Agua: 0,
  Areia: 1,
  Planicie: 2,
  Campo: 3,
  Floresta: 4,
  Colina: 5,
  Montanha: 6,
} as const;
export type BiomeId = (typeof Biome)[keyof typeof Biome];

export const BIOME_NAMES: Record<BiomeId, string> = {
  0: 'Água',
  1: 'Areia',
  2: 'Planície fértil',
  3: 'Campo',
  4: 'Floresta',
  5: 'Colina',
  6: 'Montanha',
};

export interface World {
  width: number;
  height: number;
  biome: Uint8Array;
  /** 1 onde há jazida de minério. */
  ore: Uint8Array;
}

function normalize(a: Float32Array): void {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min || 1;
  for (let i = 0; i < a.length; i++) a[i] = (a[i]! - min) / span;
}

export function generateWorld(seed: string, cfg: MundoConfig): World {
  const { largura: w, altura: h } = cfg;
  const seeds = hashString('mundo:' + seed);
  const sElev = seeds[0] | 0;
  const sUmid = seeds[1] | 0;
  const sMin = seeds[2] | 0;

  const elev = new Float32Array(w * h);
  const umid = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      elev[i] = fbm(x / cfg.escalaElevacao, y / cfg.escalaElevacao, sElev, cfg.oitavasElevacao);
      umid[i] = fbm(x / cfg.escalaUmidade, y / cfg.escalaUmidade, sUmid, cfg.oitavasUmidade);
    }
  }
  normalize(elev);
  normalize(umid);

  const biome = new Uint8Array(w * h);
  const ore = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const e = elev[i]!;
    const m = umid[i]!;
    let b: BiomeId;
    if (e < cfg.nivelMar) b = Biome.Agua;
    else if (e < cfg.nivelMar + cfg.larguraPraia) b = Biome.Areia;
    else if (e >= cfg.montanha) b = Biome.Montanha;
    else if (e >= cfg.colina) b = Biome.Colina;
    else if (m >= cfg.umidadeFloresta) b = Biome.Floresta;
    else if (m >= cfg.umidadePlanicie) b = Biome.Planicie;
    else b = Biome.Campo;
    biome[i] = b;
    if (b === Biome.Colina || b === Biome.Montanha) {
      const x = i % w;
      const y = (i / w) | 0;
      if (fbm(x / cfg.escalaMinerio, y / cfg.escalaMinerio, sMin, 3) >= cfg.limiarMinerio) ore[i] = 1;
    }
  }
  return { width: w, height: h, biome, ore };
}

export function tileIndex(world: World, x: number, y: number): number {
  return Math.floor(y) * world.width + Math.floor(x);
}

export function inBounds(world: World, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < world.width && y < world.height;
}

export function isBlocking(world: World, i: number): boolean {
  const b = world.biome[i];
  return b === Biome.Agua || b === Biome.Montanha;
}

export function matchesLocal(world: World, i: number, local: Local): boolean {
  const b = world.biome[i];
  switch (local) {
    case 'planicie':
      return b === Biome.Planicie;
    case 'campo':
      return b === Biome.Campo;
    case 'floresta':
      return b === Biome.Floresta;
    case 'areia':
      return b === Biome.Areia;
    case 'minerio':
      return world.ore[i] === 1 && b === Biome.Colina;
    case 'pedreira':
      return b === Biome.Colina;
  }
}

/** Linha reta entre dois tiles sem cruzar água nem montanha (Bresenham). */
export function clearLine(world: World, x0: number, y0: number, x1: number, y1: number): boolean {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    if (isBlocking(world, y * world.width + x)) return false;
    if (x === x1 && y === y1) return true;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
