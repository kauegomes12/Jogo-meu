import { describe, expect, it } from 'vitest';
import { createSimulation, runTicks } from './sim';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

describe('troca de ofício pelo ganho', () => {
  it('gente parada muda para ofícios com falta, sem largar a paixão nem trocar de novo antes de uma estação', () => {
    const sim = createSimulation('oficios', undefined, ONE);
    const { state, ctx } = sim;
    const tpd = ctx.data.config.tempo.ticksPorDia;
    const before = new Map(state.civs.map((c) => [c.id, { prof: c.profession, passion: c.passion }]));
    runTicks(sim, tpd * 20);
    const moves = state.events.filter((e) => e.type === 'troca_oficio');
    expect(moves.length).toBeGreaterThan(0);
    const last = new Map<number, number>();
    for (const e of moves) {
      const id = e.actors[0]!;
      // Ninguém larga por dinheiro o ofício que ama.
      expect(e.data.de).not.toBe(ctx.civById.get(id)!.passion);
      // Ganha mais no ofício novo do que no antigo.
      expect(Number(e.data.depois)).toBeGreaterThan(Number(e.data.antes));
      const prev = last.get(id);
      if (prev !== undefined) expect(e.tick - prev).toBeGreaterThanOrEqual(ctx.data.config.oficio.diasMinimos * tpd);
      last.set(id, e.tick);
    }
    // Nenhum ofício que existia sumiu por causa das trocas (o último fica).
    const had = new Set([...before.values()].map((v) => v.prof));
    const has = new Set(state.civs.filter((c) => c.alive).map((c) => c.profession));
    for (const p of had) {
      const someoneAlive = state.civs.some((c) => c.alive && before.get(c.id)?.prof === p);
      if (someoneAlive) expect(has.has(p), p).toBe(true);
    }
  });
});
