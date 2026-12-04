/** Escolha do lugar do vilarejo no mapa do mundo. */
import type { GameData } from './data/load';
import { LOCAIS } from './data/schema';
import { Biome, isBlocking, matchesLocal, type World } from './world';

export interface Site {
  x: number;
  y: number;
  score: number;
}

/**
 * Nota de um local para fundar um vilarejo: terra fértil e floresta por perto, todos os
 * recursos alcançáveis, água doce ao lado. (A mesma função servirá aos colonos na Fatia 4.)
 */
export function scoreSite(world: World, data: GameData, cx: number, cy: number): number {
  const v = data.mundo.vilarejo;
  const ci = cy * world.width + cx;
  const b = world.biome[ci];
  if (b !== Biome.Planicie && b !== Biome.Campo) return -Infinity;
  const R = v.raioRecursos;
  const nearest: Record<string, number> = {};
  let fertile = 0;
  let forest = 0;
  let water = false;
  let blockedCore = 0;
  for (let dy = -R; dy <= R; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= world.height) continue;
    for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= world.width) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 > R * R) continue;
      const i = y * world.width + x;
      const bi = world.biome[i];
      if (d2 <= v.raioNucleo * v.raioNucleo && isBlocking(world, i)) blockedCore++;
      if (d2 <= v.raioCampos * v.raioCampos) {
        if (bi === Biome.Planicie) fertile++;
        if (bi === Biome.Floresta) forest++;
      }
      if (d2 <= 9 && bi === Biome.Agua) water = true;
      for (const l of LOCAIS) {
        if (matchesLocal(world, i, l) && (nearest[l] === undefined || d2 < nearest[l]!)) nearest[l] = d2;
      }
    }
  }
  let score = 0;
  for (const l of LOCAIS) {
    const d2 = nearest[l];
    if (d2 === undefined) score -= 10;
    else score += 2 - Math.sqrt(d2) / R;
  }
  score += Math.min(fertile, 200) / 50 + Math.min(forest, 120) / 60 + (water ? 1.5 : 0) - blockedCore * 0.2;
  return score;
}

export function chooseVillageSite(world: World, data: GameData): Site {
  const margin = data.mundo.vilarejo.margemBorda;
  let best: Site = { x: world.width >> 1, y: world.height >> 1, score: -Infinity };
  for (let y = margin; y < world.height - margin; y += 6) {
    for (let x = margin; x < world.width - margin; x += 6) {
      const sc = scoreSite(world, data, x, y);
      if (sc > best.score) best = { x, y, score: sc };
    }
  }
  return best;
}

