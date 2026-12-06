import { describe, expect, it } from 'vitest';
import { defaultGameData } from './data/bundle';
import { consign, lordFamily, totalMoney } from './market';
import { isRoad, roadOf, routeBetween, travelTicks } from './road';
import { createSimulation, step } from './sim';
import { updateCarts, updateTrade } from './trade';
import type { SimState } from './types';
import { Biome } from './world';

const data = defaultGameData();
const T = data.config.tempo;
const conserved = (st: SimState) => totalMoney(st) + st.moneyOut - st.moneyIn;

describe('carroças e estradas', () => {
  it('o caminho entre vilarejos segue o terreno (sem atravessar rio nem montanha) e é sempre o mesmo', () => {
    const { state, ctx } = createSimulation('caminho');
    const [a, b] = state.settlements;
    const r = routeBetween(ctx, a!, b!);
    expect(r.cost).toBeGreaterThan(0);
    if (!r.boat) {
      for (const i of r.path) expect([Biome.Agua, Biome.Montanha]).not.toContain(ctx.world.biome[i]);
    }
    const again = createSimulation('caminho');
    const r2 = routeBetween(again.ctx, again.state.settlements[1]!, again.state.settlements[0]!);
    expect(r2.path).toEqual(r.path);
    expect(r2.cost).toBe(r.cost);
  });

  it('a aldeia sem ferreiro manda a carroça: leva o dinheiro, compra lá, volta com a carga; as moedas não somem', () => {
    const { state, ctx } = createSimulation('compra');
    const s = state.settlements[0]!;
    for (const c of state.civs) if (c.settlement === s.id && c.profession === 'ferreiro') c.profession = 'agricultor';
    s.shortage.machado = 1;
    s.stock.machado = 0;
    s.lots.machado = [];
    s.targets.machado = 10;
    for (const o of state.settlements) {
      if (o === s) continue;
      consign(state, ctx, o, lordFamily(ctx, o).id, 'machado', 30);
      o.targets.machado = 0;
    }
    lordFamily(ctx, s).money += 5000;
    const money0 = conserved(state);
    state.tick = 3 * T.ticksPorDia + Math.round((T.horaAcordar + 0.1) * T.ticksPorDia);
    updateTrade(state, ctx);
    const cart = state.carts.find((c) => c.home === s.id && c.kind === 'compra')!;
    expect(cart).toBeDefined();
    expect(cart.want).toContain('machado');
    expect(cart.money).toBeGreaterThan(0);
    const carter = ctx.civById.get(cart.civ)!;
    expect(carter.away).toBe(cart.id);
    expect(conserved(state)).toBe(money0);
    expect(state.events.some((e) => e.type === 'carroca_parte' && e.s === s.id)).toBe(true);
    // Lá: compra o machado de quem tem sobra.
    state.tick = cart.arrive;
    updateCarts(state, ctx);
    expect(cart.cargo.machado ?? 0).toBeGreaterThan(0);
    expect(cart.leg).toBe('volta');
    expect(conserved(state)).toBe(money0);
    // De volta: a carga vai à feira, o troco ao senhor, e o caminho conta uma viagem.
    const got = cart.cargo.machado!;
    state.tick = cart.arrive;
    updateCarts(state, ctx);
    expect(state.carts).not.toContain(cart);
    expect(s.stock.machado).toBe(got);
    expect(carter.away).toBeUndefined();
    expect(roadOf(state, s.id, cart.dest)?.trips).toBe(1);
    expect(conserved(state)).toBe(money0);
    expect(state.events.some((e) => e.type === 'carroca_volta')).toBe(true);
  });

  it('com a comida acabando, a carroça busca comida antes de tudo; não compra matéria-prima que ninguém aqui usa', () => {
    const { state, ctx } = createSimulation('fome-carroca');
    const s = state.settlements[0]!;
    // Vilarejo sem comida na feira; ninguém aqui é vidreiro, mas falta areia.
    for (const k of ['pao', 'carne']) {
      s.stock[k] = 0;
      s.lots[k] = [];
    }
    for (const c of state.civs) if (c.settlement === s.id && c.profession === 'vidreiro') c.profession = 'agricultor';
    s.shortage.areia = 1;
    s.targets.areia = 20;
    s.stock.areia = 0;
    s.lots.areia = [];
    s.shortage['cat:comida'] = 1;
    for (const o of state.settlements) {
      if (o === s) continue;
      consign(state, ctx, o, lordFamily(ctx, o).id, 'carne', 2000);
      consign(state, ctx, o, lordFamily(ctx, o).id, 'areia', 100);
      o.targets.areia = 0;
    }
    lordFamily(ctx, s).money += 5000;
    state.tick = 3 * T.ticksPorDia + Math.round((T.horaAcordar + 0.1) * T.ticksPorDia);
    updateTrade(state, ctx);
    const cart = state.carts.find((c) => c.home === s.id && c.kind === 'compra')!;
    expect(cart).toBeDefined();
    expect(cart.want[0]).toMatch(/^(pao|carne)$/);
    expect(cart.want).not.toContain('areia');
  });

  it('na estrada, o carroceiro não age nem passa fome; com bastante uso, a trilha vira estrada e a viagem encurta', () => {
    const sim = createSimulation('estrada');
    const { state, ctx } = sim;
    const [a, b] = state.settlements;
    const before = travelTicks(state, ctx, a!, b!);
    const civ = state.civs.find((c) => c.alive && c.settlement === a!.id && c.family !== a!.lord)!;
    civ.away = 999;
    civ.task = null;
    const needs = { ...civ.needs };
    for (let i = 0; i < 300; i++) step(sim);
    expect(civ.needs).toEqual(needs);
    expect(civ.task).toBeNull();
    state.roads.push({ a: Math.min(a!.id, b!.id), b: Math.max(a!.id, b!.id), trips: data.config.comercio.viagensEstrada });
    expect(isRoad(ctx, roadOf(state, a!.id, b!.id))).toBe(true);
    expect(travelTicks(state, ctx, a!, b!)).toBeLessThan(before);
  });
});
