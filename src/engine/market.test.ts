import { describe, expect, it } from 'vitest';
import { familyOf } from './family';
import { buy, consign, lordBuysStale, lordFamily, totalMoney } from './market';
import { taxRate } from './policy';
import { createSimulation, runTicks } from './sim';

import type { Family, Settlement, SimState } from './types';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

function lotsMatchStock(s: Settlement): boolean {
  const keys = new Set([...Object.keys(s.stock), ...Object.keys(s.lots)]);
  for (const k of keys) {
    const sum = (s.lots[k] ?? []).reduce((a, l) => a + l.q, 0);
    if (sum !== (s.stock[k] ?? 0)) return false;
  }
  return true;
}

const conserved = (st: SimState) => totalMoney(st) + st.moneyOut - st.moneyIn;

describe('famílias, dinheiro e feira', () => {
  it('cada pessoa tem família e casa; o senhor mora no solar e é dono da feira', () => {
    const { state, ctx } = createSimulation('familias', undefined, ONE);
    const lord = lordFamily(ctx, state.settlements[0]!);
    expect(state.buildings.find((b) => b.kind === 'solar')!.id).toBe(lord.house);
    expect(state.buildings.find((b) => b.kind === 'armazem')!.owner).toBe(lord.id);
    for (const c of state.civs) {
      const f = familyOf(ctx, c);
      expect(f.members).toContain(c.id);
      expect(c.home).toBe(f.house);
      if (!f.lord) expect(c.name.endsWith(' ' + f.name)).toBe(true);
    }
    // Toda a mercadoria inicial da feira é do senhor; as famílias começam com comida em casa.
    const s = state.settlements[0]!;
    for (const k of Object.keys(s.lots)) for (const l of s.lots[k]!) expect(l.f).toBe(lord.id);
    expect(state.families.filter((f) => !f.lord).every((f) => (f.stock.pao ?? 0) > 0 && f.money > 0)).toBe(true);
    expect(lotsMatchStock(s)).toBe(true);
  });

  it('quem compra paga ao dono; o senhor fica com a taxa', () => {
    const { state, ctx } = createSimulation('compra', undefined, ONE);
    const s = state.settlements[0]!;
    const [seller, buyer] = state.families.filter((f) => !f.lord && f.id !== s.church) as [Family, Family];
    const lord = lordFamily(ctx, state.settlements[0]!);
    consign(state, ctx, s, seller.id, 'movel', 3);
    const price = s.prices.movel!;
    const m0 = { s: seller.money, b: buyer.money, l: lord.money };
    buyer.money = Math.max(buyer.money, 1000);
    m0.b = buyer.money;
    // O lote do produtor sai antes do lote do senhor.
    expect(buy(ctx, s, buyer, 'movel', 2)).toBe(2);
    const cost = Math.round(price * 2);
    const tax = Math.floor(cost * taxRate(ctx, s, 'feira'));
    const tithe = s.church !== undefined ? Math.floor(cost * taxRate(ctx, s, 'dizimo')) : 0;
    expect(buyer.money).toBe(m0.b - cost);
    expect(seller.money).toBe(m0.s + cost - tax - tithe);
    expect(lord.money).toBe(m0.l + tax);
    expect(s.ledger.feira).toBe(tax);
    expect(lotsMatchStock(s)).toBe(true);
    // Sem dinheiro, não leva.
    buyer.money = 0;
    expect(buy(ctx, s, buyer, 'movel', 1)).toBe(0);
  });

  it('o senhor compra o encalhe com desconto', () => {
    const { state, ctx } = createSimulation('encalhe', undefined, ONE);
    const s = state.settlements[0]!;
    const seller = state.families.find((f) => !f.lord)!;
    consign(state, ctx, s, seller.id, 'tabua', 5);
    const before = seller.money;
    state.tick += ctx.data.config.tempo.ticksPorDia * (ctx.data.config.dinheiro.diasEncalhe + 1);
    lordBuysStale(state, ctx, s);
    expect(seller.money).toBeGreaterThan(before);
    expect((s.lots.tabua ?? []).some((l) => l.f === seller.id)).toBe(false);
    expect(lotsMatchStock(s)).toBe(true);
  });

  it('as moedas não se criam nem somem em três dias de vida', () => {
    const sim = createSimulation('moedas', undefined, ONE);
    const before = conserved(sim.state);
    runTicks(sim, sim.ctx.data.config.tempo.ticksPorDia * 3);
    expect(conserved(sim.state)).toBe(before);
    expect(lotsMatchStock(sim.state.settlements[0]!)).toBe(true);
    // O dinheiro circulou: houve vendas, salários ou serviços, e famílias compraram comida.
    expect(sim.state.families.some((f) => !f.lord && f.money !== 0)).toBe(true);
    expect(sim.state.civs.some((c) => c.task?.action === 'comprar' || c.memories.some((m) => m.id === 'refeicao_boa'))).toBe(true);
  });

  it('inquilino que não paga o aluguel é despejado', () => {
    const sim = createSimulation('despejo', undefined, ONE);
    const { state, ctx } = sim;
    const fam = state.families.find((f) => !f.lord && f.members.length >= 2)!;
    const lord = lordFamily(ctx, state.settlements[0]!);
    state.buildings.find((b) => b.id === fam.house)!.owner = lord.id;
    fam.rent = { landlord: lord.id, perDay: 50, unpaid: 0 };
    const tpd = ctx.data.config.tempo.ticksPorDia;
    for (let d = 0; d < ctx.data.config.dinheiro.diasDespejo + 2; d++) {
      fam.money = 0;
      runTicks(sim, tpd);
    }
    expect(state.events.some((e) => e.type === 'despejo')).toBe(true);
    expect(fam.members.length).toBe(0);
    expect(fam.gone).toBe(true);
  });
});
