import { describe, expect, it } from 'vitest';
import { applyTreatment, infect } from './health';
import { moodTarget, remember } from './mood';
import { createSimulation, runTicks, step } from './sim';

import { modsOf } from './context';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

describe('humor, crises e doenças', () => {
  it('lembranças se somam até o limite e somem no prazo', () => {
    const sim = createSimulation('lembra', undefined, ONE);
    const c = sim.state.civs[0]!;
    const base = moodTarget(sim.ctx.data, modsOf(sim.ctx, c), c);
    for (let i = 0; i < 5; i++) remember(sim.state, sim.ctx, c, 'foi_roubado');
    const mem = c.memories.find((m) => m.id === 'foi_roubado')!;
    expect(mem.n).toBe(sim.ctx.data.lembranca.get('foi_roubado')!.pilha);
    expect(moodTarget(sim.ctx.data, modsOf(sim.ctx, c), c)).toBeLessThan(base);
    runTicks(sim, Math.ceil(sim.ctx.data.lembranca.get('foi_roubado')!.dias * sim.ctx.data.config.tempo.ticksPorDia) + 2);
    expect(c.memories.some((m) => m.id === 'foi_roubado')).toBe(false);
  });

  it('humor muito baixo leva a uma crise, que vira evento com o motivo', () => {
    const sim = createSimulation('crise', undefined, ONE);
    const c = sim.state.civs.find((x) => x.traits.includes('preguicoso')) ?? sim.state.civs[0]!;
    const tpd = sim.ctx.data.config.tempo.ticksPorDia;
    for (let d = 0; d < 6 && !c.crisis; d++) {
      for (let t = 0; t < tpd; t++) {
        remember(sim.state, sim.ctx, c, 'morte_casa');
        c.mood = 0;
        step(sim);
        if (c.crisis) break;
      }
    }
    expect(c.crisis).toBeDefined();
    step(sim);
    const ev = sim.state.events.find((e) => e.type.startsWith('crise_') && e.actors[0] === c.id);
    expect(ev?.data.motivo).toBe('alguém da casa morreu (×2)');
  });

  it('remédio para o dano da doença e encurta o tempo', () => {
    const sim = createSimulation('doenca', undefined, ONE);
    const c = sim.state.civs[0]!;
    infect(sim.state, sim.ctx, c, sim.ctx.data.doenca.get('disenteria')!);
    const left = c.disease!.until - sim.state.tick;
    expect(applyTreatment(sim.state, sim.ctx, c)).toBe(true);
    expect(c.disease!.until - sim.state.tick).toBeLessThan(left);
    expect(applyTreatment(sim.state, sim.ctx, c)).toBe(false);
  });

  it('quem vai embora libera a cama e deixa saudade em casa', () => {
    const sim = createSimulation('embora', undefined, ONE);
    const c = sim.state.civs.find((x) => sim.ctx.buildingById.get(x.home)!.residents.length > 1)!;
    const home = sim.ctx.buildingById.get(c.home)!;
    c.crisis = { id: 'ir_embora', until: sim.state.tick + 10000, started: false, reason: 'teste' };
    c.task = null;
    for (let t = 0; t < 3000 && c.alive; t++) step(sim);
    expect(c.alive).toBe(false);
    expect(c.departed).toBeDefined();
    expect(home.residents).not.toContain(c.id);
    const mate = sim.ctx.civById.get(home.residents[0]!)!;
    expect(mate.memories.some((m) => m.id === 'foi_embora_casa')).toBe(true);
  });

  it('forasteiros chegam quando o vilarejo vai bem', () => {
    const sim = createSimulation('forasteiro', undefined, ONE);
    const n = sim.state.civs.length;
    const tpd = sim.ctx.data.config.tempo.ticksPorDia;
    for (let d = 0; d < 20 && sim.state.civs.length === n; d++) {
      // Condições boas garantidas: todos contentes e comida sobrando.
      for (const c of sim.state.civs) c.mood = 90;
      sim.state.settlements[0]!.stock.pao = 3000;
      runTicks(sim, tpd);
    }
    expect(sim.state.civs.length).toBeGreaterThan(n);
    const newcomer = sim.state.civs[sim.state.civs.length - 1]!;
    expect(sim.ctx.buildingById.get(newcomer.home)!.residents).toContain(newcomer.id);
    // Chega com dinheiro, numa casa que estava vazia, comprada ou alugada.
    const fam = sim.ctx.familyById.get(newcomer.family)!;
    expect(fam.members).toEqual([newcomer.id]);
    expect(sim.state.moneyIn).toBeGreaterThan(0);
    expect(sim.state.events.some((e) => (e.type === 'casa_comprada' || e.type === 'casa_alugada') && e.actors[0] === newcomer.id)).toBe(true);
  });
});
