import { describe, expect, it } from 'vitest';
import { defaultGameData } from './data/bundle';
import { holdFair, isFairTime, updateFair } from './fair';
import { consign, lordFamily, totalMoney } from './market';
import { createSimulation } from './sim';
import type { SimState } from './types';

const data = defaultGameData();
const T = data.config.tempo;
const F = data.config.feiraGrande;
const conserved = (st: SimState) => totalMoney(st) + st.moneyOut - st.moneyIn;

describe('feira grande', () => {
  it('uma vez por estação, no dia e hora marcados', () => {
    const { state, ctx } = createSimulation('feira-dia', undefined, { oneVillage: true });
    const day = F.diaDaEstacao - 1;
    state.tick = day * T.ticksPorDia + Math.round((T.horaAcordar + 0.2) * T.ticksPorDia);
    expect(isFairTime(state, ctx)).toBe(true);
    state.tick += T.ticksPorDia;
    expect(isFairTime(state, ctx)).toBe(false);
    state.tick += (T.diasPorEstacao - 1) * T.ticksPorDia;
    expect(isFairTime(state, ctx)).toBe(true);
  });

  it('mercadores compram o encalhe de quem é dono e vendem ao senhor o que falta; as moedas entram e saem pela fronteira', () => {
    const { state, ctx } = createSimulation('feira', undefined, { oneVillage: true });
    const s = state.settlements[0]!;
    const fam = state.families.find((f) => !f.gone && !f.lord && f.settlement === s.id && f.id !== s.church)!;
    // Uma família com muita roupa encalhada; o vilarejo sem machado.
    s.targets.roupa = 2;
    s.stock.roupa = 0;
    s.lots.roupa = [];
    consign(state, ctx, s, fam.id, 'roupa', 40);
    s.targets.machado = 6;
    s.stock.machado = 0;
    s.lots.machado = [];
    s.shortage.machado = 1;
    lordFamily(ctx, s).money += 50000;
    const money0 = conserved(state);
    const famMoney = fam.money;
    const roupa0 = s.stock.roupa!;
    const in0 = state.moneyIn;
    holdFair(state, ctx, s);
    expect(s.stock.roupa).toBeLessThan(roupa0);
    expect(s.stock.roupa).toBeGreaterThanOrEqual(Math.ceil(F.sobraMinima * 2));
    expect(fam.money).toBeGreaterThan(famMoney);
    expect(state.moneyIn).toBeGreaterThan(in0);
    expect(s.stock.machado).toBe(Math.min(F.maxPorItem, 6));
    expect(s.lots.machado!.every((l) => l.f === s.lord)).toBe(true);
    expect(s.ledger.mercadores).toBeGreaterThan(0);
    expect(conserved(state)).toBe(money0);
    const ev = state.events.find((e) => e.type === 'feira_grande' && e.s === s.id)!;
    expect(String(ev.data.comprou)).toContain('roupa');
    expect(String(ev.data.vendeu)).toContain('machado');
  });

  it('não vem a vilarejo pequeno', () => {
    const { state, ctx } = createSimulation('feira-pequena', undefined, { oneVillage: true });
    const s = state.settlements[0]!;
    s.folk = { [s.povo]: F.populacaoMinima - 1 };
    state.tick = (F.diaDaEstacao - 1) * T.ticksPorDia + Math.round((T.horaAcordar + 0.2) * T.ticksPorDia);
    updateFair(state, ctx);
    expect(state.events.some((e) => e.type === 'feira_grande')).toBe(false);
  });
});
