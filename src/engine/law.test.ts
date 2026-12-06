import { describe, expect, it } from 'vitest';
import { computeMods } from './context';
import { RAW_DATA } from './data/bundle';
import { loadGameData } from './data/load';
import { familyOf } from './family';
import { isGuard, tryCatch } from './law';
import { lawValue } from './realm';
import { createSimulation, runTicks } from './sim';
import type { Civ } from './types';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

/** Dados com a guarda sempre pegando (para testar o que acontece depois). */
function sureData() {
  const cfg = structuredClone(RAW_DATA.config) as { lei: { chancePegar: number; raioGuarda: number } };
  cfg.lei.chancePegar = 1;
  cfg.lei.raioGuarda = 1000;
  return loadGameData({ ...RAW_DATA, config: cfg });
}

function makeGuard(sim: ReturnType<typeof createSimulation>, traits: string[] = []): Civ {
  const { state, ctx } = sim;
  const g = state.civs.find((c) => c.alive && !familyOf(ctx, c).lord && ctx.data.profissao.get(c.profession)?.tags.length !== undefined
    && !ctx.data.profissao.get(c.profession)!.tags.includes('fe'))!;
  g.profession = 'guarda';
  g.traits = traits;
  ctx.mods.set(g.id, computeMods(traits, ctx.data));
  g.possessions.push({ item: 'lanca', dur: 60 });
  g.task = null;
  return g;
}

describe('guarda, prisão e expulsão', () => {
  it('o senhor contrata guardas e paga o salário com o cofre', () => {
    const sim = createSimulation('guarda', undefined, ONE);
    runTicks(sim, sim.ctx.data.config.tempo.ticksPorDia * 3);
    const guards = sim.state.civs.filter((c) => c.alive && isGuard(sim.ctx, c));
    expect(guards.length).toBeGreaterThan(0);
    expect(sim.state.events.some((e) => e.type === 'guarda_contratado')).toBe(true);
    expect(sim.state.settlements[0]!.ledger.guarda ?? 0).toBeGreaterThan(0);
    for (const g of guards) expect(g.prevProfession).toBeDefined();
  });

  it('ladrão pego devolve o roubo, fica preso e sai; na terceira vez é expulso', () => {
    const sim = createSimulation('cadeia', sureData(), ONE);
    const { state, ctx } = sim;
    const guard = makeGuard(sim);
    const thief = state.civs.find((c) => c.alive && c !== guard && familyOf(ctx, c) !== familyOf(ctx, guard) && !familyOf(ctx, c).lord)!;
    const victim = state.families.find((f) => !f.lord && f !== familyOf(ctx, thief) && f !== familyOf(ctx, guard))!;
    const tf = familyOf(ctx, thief);
    tf.stock.pao = (tf.stock.pao ?? 0) + 3;
    const v0 = victim.stock.pao ?? 0;
    expect(tryCatch(state, ctx, thief, { item: 'pao', q: 3, victim })).toBe(true);
    expect(victim.stock.pao).toBe(v0 + 3);
    expect(thief.jail).toBeDefined();
    expect(state.events.some((e) => e.type === 'preso')).toBe(true);
    // Cumpre a pena e sai.
    runTicks(sim, Math.ceil(ctx.data.config.lei.diasPrisao * ctx.data.config.tempo.ticksPorDia) + 2);
    expect(thief.jail).toBeUndefined();
    expect(thief.alive).toBe(true);
    // Pego de novo, e de novo: expulso.
    for (let i = 1; i < lawValue(ctx, state, state.settlements[0]!, 'justica'); i++) {
      delete thief.jail;
      guard.task = null;
      tryCatch(state, ctx, thief, { item: 'pao', q: 0 });
    }
    expect(thief.alive).toBe(false);
    expect(thief.departed).toBeDefined();
    expect(state.events.some((e) => e.type === 'expulso')).toBe(true);
  });

  it('guarda ganancioso aceita suborno; o ladrão fica solto e paga', () => {
    const sim = createSimulation('suborno', sureData(), ONE);
    const { state, ctx } = sim;
    const guard = makeGuard(sim, ['ganancioso']);
    ctx.mods.get(guard.id)!.guard.suborno = 1;
    const thief = state.civs.find((c) => c.alive && familyOf(ctx, c) !== familyOf(ctx, guard) && !familyOf(ctx, c).lord)!;
    const tf = familyOf(ctx, thief);
    tf.money = 500;
    const g0 = familyOf(ctx, guard).money;
    expect(tryCatch(state, ctx, thief, { item: 'pao', q: 0 })).toBe(false);
    expect(thief.jail).toBeUndefined();
    expect(familyOf(ctx, guard).money).toBeGreaterThan(g0);
    expect(state.events.some((e) => e.type === 'suborno')).toBe(true);
  });
});
