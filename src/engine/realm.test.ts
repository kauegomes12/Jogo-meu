import { describe, expect, it } from 'vitest';
import { computeMods } from './context';
import { defaultGameData } from './data/bundle';
import { familyOf } from './family';
import { planWorld } from './init';
import { tryCatch } from './law';
import { lordFamily, totalMoney } from './market';
import { initialPolicy, lordCiv, setPolicy, updateLordPolicy } from './policy';
import { kingFamily, lawValue, moveToRealm, realmOf, setLaw, territoryGrid, updateRealms } from './realm';
import { applyCommand, attach, createSimulation, hashState, runTicks } from './sim';
import { updateCarts } from './trade';
import type { SimState } from './types';
import { generateWorld } from './world';

const data = defaultGameData();
const T = data.config.tempo;

/** Tick em que o rei decide e o tributo é pago (primeiro dia da estação `n`). */
function tributeTick(n: number): number {
  return n * T.diasPorEstacao * T.ticksPorDia + Math.round((T.horaAcordar + 0.08) * T.ticksPorDia);
}

describe('mundo de povos e reinos', () => {
  // Um mundo inteiro para os testes que só olham (os que mexem criam o seu).
  const world = createSimulation('reinos');

  it('o plano do mundo é determinístico: ao menos um vilarejo por povo, longe uns dos outros', () => {
    const w = generateWorld('plano', data.mundo);
    const a = planWorld(w, data, 'plano');
    const b = planWorld(w, data, 'plano');
    expect(b.map((p) => `${p.key} ${p.povo} ${p.pop} ${p.map.worldX},${p.map.worldY}`))
      .toEqual(a.map((p) => `${p.key} ${p.povo} ${p.pop} ${p.map.worldX},${p.map.worldY}`));
    for (const povo of data.povos) {
      expect(a.filter((p) => p.povo === povo.id && p.capital)).toHaveLength(1);
    }
    const min = data.mundo.reinos.distanciaMinima;
    for (const p of a) {
      for (const q of a) {
        if (p === q) continue;
        const d = Math.hypot(p.map.worldX - q.map.worldX, p.map.worldY - q.map.worldY);
        expect(d).toBeGreaterThanOrEqual(min);
      }
    }
  });

  it('cada povo começa com um reino; todo vilarejo tem senhor, reino e nome único', () => {
    const { state, ctx } = world;
    expect(state.realms).toHaveLength(data.povos.length);
    expect(new Set(state.settlements.map((s) => s.name)).size).toBe(state.settlements.length);
    for (const s of state.settlements) {
      const r = realmOf(state, s);
      expect(r.povo).toBe(s.povo);
      expect(lordCiv(ctx, s)).toBeDefined();
      const people = state.civs.filter((c) => c.settlement === s.id);
      expect(people.length).toBeGreaterThan(20);
      expect(people.every((c) => c.povo === s.povo)).toBe(true);
    }
  });

  it('o território de cada vilarejo é do seu reino; longe de todos, é terra de ninguém', () => {
    const { state, ctx } = world;
    const grid = territoryGrid(state, ctx.world, data);
    for (const s of state.settlements) expect(grid[s.y * ctx.world.width + s.x]).toBe(s.realm);
    expect(Array.from(grid).some((r) => r === 0)).toBe(true);
  });

  it('a cada estação, o senhor manda ao rei a parte dos impostos; as moedas não somem', () => {
    const { state, ctx } = createSimulation('tributo');
    const vassal = state.settlements.find((s) => realmOf(state, s).capital !== s.id)!;
    const r = realmOf(state, vassal);
    const lord = lordFamily(ctx, vassal);
    const king = kingFamily(ctx, r);
    lord.money += 1000;
    vassal.ledger.feira = 300;
    vassal.ledger.talha = 100;
    const money0 = totalMoney(state);
    const king0 = king.money;
    state.tick = tributeTick(1);
    updateRealms(state, ctx);
    const due = Math.floor(400 * lawValue(ctx, state, vassal, 'tributo'));
    expect(due).toBeGreaterThan(0);
    expect(vassal.ledger.tributo).toBe(due);
    expect(state.events.some((e) => e.type === 'tributo' && e.s === vassal.id)).toBe(true);
    // As moedas vão de carroça: na estrada ainda contam, e chegam ao rei no fim da ida.
    const cart = state.carts.find((c) => c.kind === 'tributo' && c.home === vassal.id)!;
    expect(cart.money).toBe(due);
    expect(totalMoney(state)).toBe(money0);
    expect(king.money).toBe(king0);
    state.tick = cart.arrive;
    updateCarts(state, ctx);
    expect(king.money - king0).toBe(due);
    expect(r.ledger.tributo).toBe(due);
    expect(totalMoney(state)).toBe(money0);
    state.tick = cart.arrive;
    updateCarts(state, ctx);
    expect(state.carts).not.toContain(cart);
    expect(ctx.civById.get(cart.civ)!.away).toBeUndefined();
    // Na estação seguinte, sem imposto novo, não há tributo novo.
    state.tick = tributeTick(2);
    updateRealms(state, ctx);
    expect(king.money - king0).toBe(due);
  });

  it('o teto do reino segura o senhor ganancioso, e vale também para o jogador', () => {
    const { state, ctx } = createSimulation('teto', undefined, { oneVillage: true });
    const s = state.settlements[0]!;
    const r = realmOf(state, s);
    const lord = lordCiv(ctx, s)!;
    lord.traits = ['ganancioso'];
    ctx.mods.set(lord.id, computeMods(lord.traits, data));
    setLaw(state, ctx, r, 'teto', 2);
    initialPolicy(state, ctx, s);
    expect(s.policy.feira).toBe(2);
    // O rei baixa o teto: na mesma hora o imposto desce, mesmo o que o jogador fixou.
    setPolicy(state, ctx, s, 'talha', 2);
    setLaw(state, ctx, r, 'teto', 0);
    updateLordPolicy(state, ctx, s);
    expect(s.policy.feira).toBe(0);
    expect(s.policy.talha).toBe(0);
    setPolicy(state, ctx, s, 'feira', 2);
    expect(s.policy.feira).toBe(0);
    expect(state.events.some((e) => e.type === 'imposto_desce' && e.data.motivo === 'lei_reino')).toBe(true);
  });

  it('o jogador fixa uma lei e o rei não mexe mais nela', () => {
    const sim = createSimulation('lei', undefined, { oneVillage: true });
    const r = sim.state.realms[0]!;
    applyCommand(sim, { type: 'setLaw', realm: r.id, key: 'tributo', level: 2 });
    expect(r.laws.tributo).toBe(2);
    expect(sim.state.events.some((e) => e.type === 'lei_jogador')).toBe(true);
    runTicks(sim, T.ticksPorDia * (data.politicas.reino.diasEntreMudancas + 2));
    expect(r.laws.tributo).toBe(2);
    applyCommand(sim, { type: 'setLaw', realm: r.id, key: 'tributo', level: null });
    expect(r.lawsByPlayer.tributo).toBeUndefined();
  });

  it('um vilarejo que passa a outro reino segue a justiça do reino novo (dura: expulso na 2ª vez)', () => {
    const cfg = structuredClone(data);
    cfg.config.lei.chancePegar = 1;
    cfg.config.lei.raioGuarda = 1000;
    const { state, ctx } = createSimulation('troca', cfg);
    const s = state.settlements[0]!;
    const other = state.realms.find((r) => r.id !== s.realm)!;
    setLaw(state, ctx, realmOf(state, s), 'justica', 0);
    setLaw(state, ctx, other, 'justica', 2);
    expect(lawValue(ctx, state, s, 'justica')).toBe(4);
    moveToRealm(state, ctx, s, other);
    expect(realmOf(state, s)).toBe(other);
    expect(lawValue(ctx, state, s, 'justica')).toBe(2);
    expect(state.events.some((e) => e.type === 'vilarejo_muda_reino' && e.s === s.id)).toBe(true);
    // Um guarda e um ladrão do vilarejo: pego duas vezes, é expulso.
    const here = state.civs.filter((c) => c.alive && c.settlement === s.id && !familyOf(ctx, c).lord);
    const guard = here.find((c) => !data.profissao.get(c.profession)!.tags.includes('fe'))!;
    guard.profession = 'guarda';
    guard.traits = [];
    ctx.mods.set(guard.id, computeMods([], data));
    guard.possessions.push({ item: 'lanca', dur: 60 });
    guard.task = null;
    const thief = here.find((c) => c !== guard && familyOf(ctx, c) !== familyOf(ctx, guard))!;
    tryCatch(state, ctx, thief, { item: 'pao', q: 0 });
    expect(thief.alive).toBe(true);
    delete thief.jail;
    guard.task = null;
    tryCatch(state, ctx, thief, { item: 'pao', q: 0 });
    expect(thief.alive).toBe(false);
    expect(thief.departed).toBeDefined();
  });

  it('salvar e carregar (ida e volta em JSON) continua o mesmo mundo, bit a bit', () => {
    const a = createSimulation('salvar');
    runTicks(a, 300);
    const b = attach(JSON.parse(JSON.stringify(a.state)) as SimState, data);
    runTicks(a, 300);
    runTicks(b, 300);
    expect(hashState(b.state)).toBe(hashState(a.state));
  });
});
