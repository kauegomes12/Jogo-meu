/**
 * Lugares de todos: taverna (lazer, cerveja), capela (missa, fé) e o conforto das casas (móveis).
 */
import { hourOf } from './calendar';
import { isHome, planOf, type Ctx } from './context';
import type { GameData } from './data/load';
import { emit } from './events';
import { restSpot, type Point } from './local';
import { chance } from './rng';
import type { Building, BuildingKind, SimState } from './types';

/** O primeiro item de uma categoria (ex.: 'mobilia' = móvel, 'culto' = vela). */
export function itemOfCategory(data: GameData, categoria: string): string | undefined {
  return data.itens.find((i) => i.categoria === categoria)?.id;
}

export function buildingOfKind(state: SimState, settlement: number, kind: BuildingKind): Building | undefined {
  return state.buildings.find((b) => b.kind === kind && b.settlement === settlement);
}

/** Um lugar para sentar (banco) que ainda não foi tomado por quem já vai para lá. */
export function seatIn(state: SimState, ctx: Ctx, b: Building, civId: number): Point {
  let n = 0;
  for (const o of state.civs) if (o.alive && o.id !== civId && o.task?.target === b.id) n++;
  return restSpot(planOf(ctx, b), n);
}

/**
 * A missa de agora, se estiver na hora de ir: começa em `start`, acaba em `end` (ticks).
 * Os fiéis saem um pouco antes, para chegar a tempo.
 */
export function massWindow(state: SimState, ctx: Ctx): { start: number; end: number } | undefined {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  const h = hourOf(state.tick, cfg);
  const dayStart = state.tick - (state.tick % tpd);
  const dur = cfg.fe.duracaoMissaDias;
  for (const hm of cfg.fe.horasMissa) {
    if (h >= hm - 0.04 && h < hm + dur * 0.5) {
      const start = dayStart + Math.round(hm * tpd);
      return { start, end: start + Math.round(dur * tpd) };
    }
  }
  return undefined;
}

/** Fim das missas (anuncia quantos vieram) e desgaste dos móveis (uma vez por dia). */
export function updateCommunity(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  for (const b of state.buildings) {
    if (b.mass && state.tick > b.mass.until + 10) {
      emit(state, 'missa', [b.mass.priest], { qtd: b.mass.n, velas: b.mass.candles ? ', à luz de velas' : '' });
      delete b.mass;
    }
  }
  if (state.tick % tpd !== 0) return;
  const p = 1 / cfg.conforto.diasQuebraMovel;
  for (const b of state.buildings) {
    if (!isHome(b) || !b.comfort) continue;
    let broken = 0;
    for (let i = 0; i < b.comfort; i++) if (chance(state.rng, p)) broken++;
    b.comfort -= broken;
  }
}
