import { describe, expect, it } from 'vitest';
import { freeLots, startObra } from './build';
import { RAW_DATA } from './data/bundle';
import { loadGameData } from './data/load';
import { mapOf } from './context';
import { Chao, idx } from './local';
import { consign, lordFamily, totalMoney } from './market';
import { attach, createSimulation, hashState, runTicks, step, type Simulation } from './sim';

import type { Building } from './types';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

/** Põe material de sobra na feira (do senhor) e garante pedreiros. */
function supply(sim: Simulation): void {
  const { state, ctx } = sim;
  const s = state.settlements[0]!;
  for (const [it, q] of Object.entries(ctx.data.config.construcao.materiais)) consign(state, ctx, s, s.lord, it, q * 2);
  const masons = state.civs.filter((c) => c.alive && c.profession === 'pedreiro');
  for (const c of state.civs.filter((x) => x.alive && x.profession === 'agricultor').slice(0, Math.max(0, 3 - masons.length))) {
    c.profession = 'pedreiro';
    c.task = null;
  }
}

function runUntil(sim: Simulation, type: string, maxDays: number): boolean {
  const tpd = sim.ctx.data.config.tempo.ticksPorDia;
  for (let d = 0; d < maxDays; d++) {
    runTicks(sim, tpd);
    if (sim.state.events.some((e) => e.type === type)) return true;
  }
  return false;
}

const money = (sim: Simulation) => totalMoney(sim.state) + sim.state.moneyOut - sim.state.moneyIn;

describe('obras: casas novas em lotes vazios', () => {
  it('o mapa reserva lotes livres, fora das construções e das lavouras', () => {
    const { ctx, state } = createSimulation('lotes', undefined, ONE);
    expect(mapOf(ctx, state.settlements[0]!.id).lots.length).toBe(ctx.data.mundo.local.lotes);
    expect(freeLots(state, ctx, state.settlements[0]!).length).toBe(mapOf(ctx, state.settlements[0]!.id).lots.length);
    for (const lot of mapOf(ctx, state.settlements[0]!.id).lots) {
      for (let y = lot.y; y < lot.y + lot.h; y++) for (let x = lot.x; x < lot.x + lot.w; x++) {
        const g = mapOf(ctx, state.settlements[0]!.id).ground[idx(mapOf(ctx, state.settlements[0]!.id), x, y)];
        expect(g === Chao.Parede || g === Chao.Piso || g === Chao.Lavoura || g === Chao.Rua, `${x},${y}`).toBe(false);
        expect(mapOf(ctx, state.settlements[0]!.id).plans.some((p) => x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h)).toBe(false);
      }
    }
  });

  it('o senhor encomenda, os pedreiros erguem, e a casa entra no mapa sem criar moedas', () => {
    const sim = createSimulation('obra', undefined, ONE);
    const { state, ctx } = sim;
    supply(sim);
    const m0 = money(sim);
    const plans0 = mapOf(ctx, state.settlements[0]!.id).plans.length;
    const o = startObra(state, ctx, state.settlements[0]!, lordFamily(ctx, state.settlements[0]!), 'vender')!;
    expect(o).toBeDefined();
    expect(runUntil(sim, 'casa_pronta', 20)).toBe(true);
    expect(state.obras).toHaveLength(0);
    const house = state.buildings.find((b) => b.lot === o.lot)!;
    expect(house.kind).toBe('casa');
    expect(house.owner).toBe(lordFamily(ctx, state.settlements[0]!).id);
    expect(house.plan).toBe(plans0);
    expect(mapOf(ctx, state.settlements[0]!.id).plans[house.plan]).toBe(mapOf(ctx, state.settlements[0]!.id).lots[o.lot]);
    const p = mapOf(ctx, state.settlements[0]!.id).plans[house.plan]!;
    expect(mapOf(ctx, state.settlements[0]!.id).ground[idx(mapOf(ctx, state.settlements[0]!.id), p.x, p.y)]).toBe(Chao.Parede);
    expect(mapOf(ctx, state.settlements[0]!.id).ground[idx(mapOf(ctx, state.settlements[0]!.id), p.door.x, p.door.y)]).toBe(Chao.Porta);
    expect(mapOf(ctx, state.settlements[0]!.id).cost[idx(mapOf(ctx, state.settlements[0]!.id), p.x, p.y)]).toBe(0);
    // Quem trabalhou recebeu: o dinheiro só trocou de bolso.
    expect(money(sim)).toBe(m0);
    expect(freeLots(state, ctx, state.settlements[0]!)).not.toContain(o.lot);
  });

  it('um estado com casas novas recarrega igual (mesmas plantas, mesmo futuro)', () => {
    const sim = createSimulation('recarrega', undefined, ONE);
    supply(sim);
    startObra(sim.state, sim.ctx, sim.state.settlements[0]!, lordFamily(sim.ctx, sim.state.settlements[0]!), 'vender');
    expect(runUntil(sim, 'casa_pronta', 20)).toBe(true);
    const copy = attach(structuredClone(sim.state));
    expect(mapOf(copy.ctx, copy.state.settlements[0]!.id).plans.length).toBe(mapOf(sim.ctx, sim.state.settlements[0]!.id).plans.length);
    expect(Array.from(mapOf(copy.ctx, copy.state.settlements[0]!.id).ground)).toEqual(Array.from(mapOf(sim.ctx, sim.state.settlements[0]!.id).ground));
    for (let i = 0; i < 300; i++) {
      step(sim);
      step(copy);
    }
    expect(hashState(copy.state)).toBe(hashState(sim.state));
  });

  it('forasteiro com posses se hospeda na taverna, encomenda a casa e se muda quando fica pronta', () => {
    const cfg = structuredClone(RAW_DATA.config) as {
      imigracao: { chancePorDia: number; humorMedioMin: number; diasComidaMin: number };
      construcao: { chanceForasteiroRico: number };
    };
    cfg.imigracao.chancePorDia = 1;
    cfg.imigracao.humorMedioMin = 0;
    cfg.imigracao.diasComidaMin = 0;
    cfg.construcao.chanceForasteiroRico = 1;
    const sim = createSimulation('hospede', loadGameData({ ...RAW_DATA, config: cfg }), ONE);
    const { state, ctx } = sim;
    // Nenhuma casa vazia: quem chegar precisa construir.
    const empty = state.buildings.filter((b) => b.kind === 'casa' && b.residents.length === 0);
    state.buildings = state.buildings.filter((b) => !empty.includes(b));
    for (const b of empty) ctx.buildingById.delete(b.id);
    expect(runUntil(sim, 'forasteiro_hospedado', 3)).toBe(true);
    const fam = state.families.find((f) => f.lodging)!;
    const tavern = state.buildings.find((b) => b.kind === 'taverna')!;
    expect(fam.house).toBe(tavern.id);
    expect(tavern.residents).toContain(fam.members[0]);
    const obra = state.obras.find((o) => o.owner === fam.id)!;
    expect(obra.purpose).toBe('morar');
    supply(sim);
    expect(runUntil(sim, 'casa_pronta', 25)).toBe(true);
    const house: Building = state.buildings.find((b) => b.lot === obra.lot)!;
    expect(fam.lodging).toBeUndefined();
    expect(fam.house).toBe(house.id);
    expect(house.owner).toBe(fam.id);
    expect(house.residents).toContain(fam.members[0]);
    expect(tavern.residents).not.toContain(fam.members[0]);
  });
});
