import { describe, expect, it } from 'vitest';
import { livingSettlements, populationOf, professionOpen } from './context';
import { defaultGameData } from './data/bundle';
import { departCiv, emptyHouses, familyOf, membersOf } from './family';
import { consign, lordFamily, totalMoney } from './market';
import { influenceRadius, kingFamily, realmOf, updateDomination } from './realm';
import { abandonSettlement, foundHamlet, migrateCiv, migrateFamily, updateSettlements } from './settle';
import { attach, createSimulation, hashState, runTicks, type Simulation } from './sim';
import { updateTrade } from './trade';
import type { Family, Settlement, SimState } from './types';

const data = defaultGameData();
const T = data.config.tempo;
const conserved = (st: SimState) => totalMoney(st) + st.moneyOut - st.moneyIn;
/** Tick do dia `day` na hora `h` (fração do dia). */
const at = (day: number, h: number) => day * T.ticksPorDia + Math.round(h * T.ticksPorDia);

/** Uma família comum do vilarejo, com `min` pessoas ou mais. */
function someFamily(sim: Simulation, s: Settlement, min = 1): Family {
  return sim.state.families.find((f) => !f.gone && !f.lord && f.settlement === s.id && f.id !== s.church &&
    membersOf(sim.ctx, f).length >= min)!;
}

/** Um vilarejo do mesmo povo de `s`, com uma casa vazia (uma família de lá foi embora). */
function affineWithHouse(sim: Simulation, s: Settlement): Settlement {
  const o = sim.state.settlements.find((x) => x !== s && x.povo === s.povo)!;
  // Uma família que mora sozinha numa casa comum vai embora.
  const fam = sim.state.families.find((f) => !f.gone && !f.lord && f.settlement === o.id && f.id !== o.church &&
    sim.ctx.buildingById.get(f.house)!.kind === 'casa' && sim.ctx.buildingById.get(f.house)!.residents.every((id) => f.members.includes(id)))!;
  for (const c of membersOf(sim.ctx, fam)) departCiv(sim.state, sim.ctx, c);
  expect(emptyHouses(sim.state, o.id).length).toBeGreaterThan(0);
  return o;
}

describe('vilarejos que nascem e morrem', () => {
  it('aldeia pequena só tem os ofícios do essencial (ferreiro pede gente)', () => {
    const { state, ctx } = createSimulation('ofícios', undefined, { oneVillage: true });
    const s = state.settlements[0]!;
    expect(professionOpen(ctx, s, 'ferreiro', 30)).toBe(false);
    expect(professionOpen(ctx, s, 'ferreiro', 60)).toBe(true);
    expect(professionOpen(ctx, s, 'agricultor', 10)).toBe(true);
  });

  it('a família que sai muda para um vilarejo afim com casa vazia; as moedas não somem', () => {
    const sim = createSimulation('migra');
    const { state, ctx } = sim;
    const from = state.settlements[0]!;
    affineWithHouse(sim, from);
    const fam = someFamily(sim, from);
    const members = membersOf(ctx, fam);
    const money0 = conserved(state);
    expect(migrateFamily(state, ctx, fam, 'despejo')).toBe(true);
    expect(fam.settlement).not.toBe(from.id);
    const dest = fam.settlement;
    expect(state.settlements.find((s) => s.id === dest)!.povo).toBe(from.povo);
    for (const c of members) {
      expect(c.alive).toBe(true);
      expect(c.settlement).toBe(dest);
      expect(c.home).toBe(fam.house);
      expect(ctx.buildingById.get(c.home)!.residents).toContain(c.id);
    }
    expect(conserved(state)).toBe(money0);
    expect(state.events.some((e) => (e.type === 'migrou' || e.type === 'familia_migrou') && e.s === from.id)).toBe(true);
  });

  it('quem sai sozinho leva a sua parte do dinheiro e começa uma família no vilarejo novo', () => {
    const sim = createSimulation('sozinho');
    const { state, ctx } = sim;
    const from = state.settlements[0]!;
    affineWithHouse(sim, from);
    const fam = someFamily(sim, from, 2);
    const civ = membersOf(ctx, fam)[0]!;
    const stay = membersOf(ctx, fam).length - 1;
    const money0 = conserved(state);
    expect(migrateCiv(state, ctx, civ, 'crise')).toBe(true);
    expect(civ.alive).toBe(true);
    expect(civ.settlement).not.toBe(from.id);
    expect(familyOf(ctx, civ)).not.toBe(fam);
    expect(familyOf(ctx, civ).settlement).toBe(civ.settlement);
    expect(membersOf(ctx, fam)).toHaveLength(stay);
    expect(conserved(state)).toBe(money0);
  });

  it('sem vilarejo afim por perto, quem sai vai embora do mundo (como antes)', () => {
    const sim = createSimulation('sozinha', undefined, { oneVillage: true });
    const fam = someFamily(sim, sim.state.settlements[0]!);
    expect(migrateFamily(sim.state, sim.ctx, fam, 'despejo')).toBe(false);
  });

  it('com pouca gente, o vilarejo vira ruína: quem resta muda, e o senhor manda o cofre ao rei', () => {
    const sim = createSimulation('ruina');
    const { state, ctx } = sim;
    const v = state.settlements.find((s) => realmOf(state, s).capital !== s.id)!;
    const king = kingFamily(ctx, realmOf(state, v));
    const lord = lordFamily(ctx, v);
    // Quase todos vão embora; ficam 5 (menos que o mínimo).
    const people = state.civs.filter((c) => c.alive && c.settlement === v.id && c.family !== v.lord);
    for (const c of people.slice(5)) departCiv(state, ctx, c);
    const money0 = conserved(state);
    const king0 = king.money;
    const coffer = lord.money;
    state.tick = at(1, T.horaAcordar + 0.15);
    updateSettlements(state, ctx);
    expect(v.ruin).toBe(state.tick);
    expect(livingSettlements(state)).not.toContain(v);
    expect(state.civs.some((c) => c.alive && c.settlement === v.id)).toBe(false);
    expect(king.money - king0).toBeGreaterThanOrEqual(coffer);
    expect(conserved(state)).toBe(money0);
    expect(state.events.some((e) => e.type === 'vilarejo_abandonado' && e.s === v.id)).toBe(true);
    // O mundo segue sem o vilarejo.
    runTicks(sim, 200);
    expect(v.ruin).toBeDefined();
  });

  it('a capital abandonada passa a coroa ao maior vilarejo do reino; sem vilarejo, o reino acaba', () => {
    const sim = createSimulation('coroa');
    const { state, ctx } = sim;
    const r = state.realms.find((x) => state.settlements.some((s) => s.realm === x.id && s.id !== x.capital))!;
    const cap = state.settlements.find((s) => s.id === r.capital)!;
    abandonSettlement(state, ctx, cap);
    expect(r.capital).not.toBe(cap.id);
    expect(r.end).toBeUndefined();
    expect(state.events.some((e) => e.type === 'capital_muda')).toBe(true);
    const heir = state.settlements.find((s) => s.id === r.capital)!;
    abandonSettlement(state, ctx, heir);
    if (!livingSettlements(state).some((s) => s.realm === r.id)) {
      expect(r.end).toBe(state.tick);
      expect(state.events.some((e) => e.type === 'reino_acaba')).toBe(true);
    }
  });

  it('gente sem casa funda uma aldeia por perto; é determinístico e sobrevive a salvar e carregar', () => {
    const make = () => {
      const sim = createSimulation('funda');
      const { state, ctx } = sim;
      const origin = state.settlements[0]!;
      // Uma família que mora de aluguel (sem nada de seu): vai junto fundar.
      const fam = state.families.find((f) => !f.gone && !f.lord && f.settlement === origin.id && f.id !== origin.church &&
        state.buildings.filter((b) => b.owner === f.id).length === 1)!;
      ctx.buildingById.get(fam.house)!.owner = origin.lord;
      fam.rent = { landlord: origin.lord, perDay: 12, unpaid: 0 };
      const money0 = conserved(state);
      const s = foundHamlet(state, ctx, origin);
      return { sim, origin, fam, s, money0 };
    };
    const a = make();
    const { state } = a.sim;
    const s = a.s!;
    expect(s).toBeDefined();
    expect(s.founded?.from).toBe(a.origin.id);
    expect(a.fam.settlement).toBe(s.id);
    const [lo, hi] = data.config.fundacao.populacao;
    const pop = populationOf(s);
    expect(pop).toBeGreaterThanOrEqual(lo);
    expect(pop).toBeLessThanOrEqual(hi + 1);
    expect(state.realms.some((r) => r.id === s.realm)).toBe(true);
    for (const o of state.settlements) {
      if (o !== s) expect(Math.hypot(o.x - s.x, o.y - s.y)).toBeGreaterThanOrEqual(data.mundo.reinos.distanciaAldeia);
    }
    expect(conserved(state)).toBe(a.money0);
    expect(state.events.some((e) => e.type === 'aldeia_fundada' && e.s === s.id)).toBe(true);
    // A aldeia funciona: o mundo anda e as moedas continuam conservadas.
    runTicks(a.sim, 300);
    expect(conserved(state)).toBe(a.money0);
    expect(state.civs.some((c) => c.alive && c.settlement === s.id)).toBe(true);
    // Mesma seed, mesmo mundo; e o estado salvo refaz o mapa da aldeia.
    const b = make();
    runTicks(b.sim, 300);
    expect(hashState(b.sim.state)).toBe(hashState(state));
    const c = attach(JSON.parse(JSON.stringify(state)) as SimState, data);
    runTicks(a.sim, 300);
    runTicks(c, 300);
    expect(hashState(c.state)).toBe(hashState(state));
  });

  it('forasteiros sem casa fazem pressão: na primavera, o vilarejo cheio funda uma aldeia', () => {
    const { state, ctx } = createSimulation('pressao');
    const origin = state.settlements[0]!;
    origin.pressure = data.config.fundacao.pressao;
    const before = state.settlements.length;
    state.tick = at(1, T.horaAcordar + 0.15);
    updateSettlements(state, ctx);
    expect(origin.pressure).toBe(0);
    expect(origin.lastFounding).toBe(state.tick);
    expect(state.settlements.length).toBe(before + 1);
  });

  it('domínio: o vilarejo pequeno dentro do território de um vizinho muito maior passa ao reino dele', () => {
    const { state, ctx } = createSimulation('dominio');
    const w = state.settlements.find((s) => realmOf(state, s).capital === s.id)!;
    const v = state.settlements.find((s) => s.realm !== w.realm && realmOf(state, s).capital !== s.id)!;
    v.folk = { [v.povo]: 20 };
    w.folk = { [w.povo]: 120 };
    expect(influenceRadius(data, w)).toBeGreaterThan(influenceRadius(data, v));
    v.x = w.x + 30;
    v.y = w.y;
    updateDomination(state, ctx);
    expect(v.realm).toBe(w.realm);
    expect(state.events.some((e) => e.type === 'vilarejo_dominado' && e.s === v.id)).toBe(true);
  });

  it('a aldeia sem ferreiro compra fora: paga o dono na vila vizinha e põe à venda na sua feira', () => {
    const { state, ctx } = createSimulation('compra');
    const s = state.settlements[0]!;
    for (const c of state.civs) if (c.settlement === s.id && c.profession === 'ferreiro') c.profession = 'agricultor';
    s.shortage.machado = 1;
    s.stock.machado = 0;
    s.lots.machado = [];
    for (const o of state.settlements) {
      if (o === s) continue;
      consign(state, ctx, o, lordFamily(ctx, o).id, 'machado', 30);
      o.targets.machado = 0;
    }
    lordFamily(ctx, s).money += 5000;
    const money0 = conserved(state);
    state.tick = at(1, T.horaAcordar + 0.1);
    updateTrade(state, ctx);
    expect(s.stock.machado ?? 0).toBeGreaterThan(0);
    expect(state.events.some((e) => e.type === 'compra_fora' && e.s === s.id)).toBe(true);
    expect(conserved(state)).toBe(money0);
  });
});
