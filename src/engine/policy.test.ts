import { describe, expect, it } from 'vitest';
import { computeMods } from './context';
import { buy, consign, lordFamily, totalMoney } from './market';
import { churchFamily, initialPolicy, lordCiv, taxRate } from './policy';
import { applyCommand, createSimulation, runTicks } from './sim';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

describe('o senhor e os impostos', () => {
  it('a personalidade do senhor decide os impostos: ganancioso cobra mais, generoso cobra menos', () => {
    const { state, ctx } = createSimulation('senhorio', undefined, ONE);
    const s = state.settlements[0]!;
    const lord = lordCiv(ctx, state.settlements[0]!)!;
    const setTraits = (t: string[]) => {
      lord.traits = t;
      ctx.mods.set(lord.id, computeMods(t, ctx.data));
      initialPolicy(state, ctx, s);
    };
    setTraits(['ganancioso']);
    expect(s.policy.feira).toBe(2);
    expect(s.policy.talha).toBe(2);
    setTraits(['generoso']);
    expect(s.policy.feira).toBe(0);
    setTraits(['devoto']);
    expect(s.policy.dizimo).toBe(2);
    setTraits([]);
    expect(s.policy).toEqual({ feira: 1, talha: 1, dizimo: 1 });
  });

  it('o jogador fixa um imposto e o senhor não mexe mais nele', () => {
    const sim = createSimulation('ordem', undefined, ONE);
    const s = sim.state.settlements[0]!;
    applyCommand(sim, { type: 'setPolicy', settlement: s.id, key: 'talha', level: 0 });
    expect(s.policy.talha).toBe(0);
    expect(sim.state.events.some((e) => e.type === 'imposto_jogador')).toBe(true);
    // Mesmo com o cofre vazio, a talha fica onde o jogador pôs.
    for (let d = 0; d < 12; d++) {
      lordFamily(sim.ctx, sim.state.settlements[0]!).money = 0;
      runTicks(sim, sim.ctx.data.config.tempo.ticksPorDia);
    }
    expect(s.policy.talha).toBe(0);
    // Com o cofre vazio, o senhor sobe o que é dele decidir.
    expect(s.policy.feira).toBeGreaterThan(1);
    expect(sim.state.events.some((e) => e.type === 'imposto_sobe')).toBe(true);
  });

  it('o dízimo de cada venda vai para a família do sacerdote, sem criar moedas', () => {
    const { state, ctx } = createSimulation('dizimo', undefined, ONE);
    const s = state.settlements[0]!;
    const church = churchFamily(ctx, s)!;
    expect(church).toBeDefined();
    const [seller, buyer] = state.families.filter((f) => !f.lord && f !== church);
    const m0 = totalMoney(state);
    consign(state, ctx, s, seller!.id, 'movel', 2);
    buyer!.money = 5000;
    const c0 = church.money;
    const before = totalMoney(state);
    buy(ctx, s, buyer!, 'movel', 2);
    const cost = Math.round(s.prices.movel! * 2);
    expect(church.money - c0).toBe(Math.floor(cost * taxRate(ctx, s, 'dizimo')));
    expect(totalMoney(state)).toBe(before);
    expect(before).toBeGreaterThan(m0 - 1);
  });
});
