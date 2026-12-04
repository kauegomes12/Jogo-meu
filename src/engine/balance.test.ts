/**
 * Critério de pronto: deixar rodar um ano inteiro sem tocar em nada (40 min em 1x, ~7 min em 6x)
 * e algo interessante acontecer sozinho, sem o vilarejo morrer. Medido em várias seeds;
 * mais seeds com `npm run sim -- --seeds 1-10 --minutos 40 --resumo`.
 */
import { describe, expect, it } from 'vitest';
import { defaultGameData } from './data/bundle';
import { createSimulation, runTicks } from './sim';

const data = defaultGameData();
const ONE_YEAR = 4 * data.config.tempo.diasPorEstacao * data.config.tempo.ticksPorDia;
/** Eventos que contam uma história (não inclui ruído nem eventos do jogador). */
const STORY = ['morte', 'roubo', 'flagrante', 'furto_armazem', 'acumulo', 'doacao', 'trancado', 'bebedeira',
  'abstinencia', 'fome_grave', 'frio_grave', 'falta_critica', 'falta'];

describe('vilarejo vivo (um ano sem intervenção)', () => {
  const seeds = ['1', '2', '3', '4', '5'];
  for (const seed of seeds) {
    it(`seed ${seed}: histórias de pelo menos 4 tipos e o vilarejo sobrevive`, () => {
      const sim = createSimulation(seed, data);
      runTicks(sim, ONE_YEAR);
      const types = STORY.filter((t) => (sim.state.eventsByType[t] ?? 0) > 0);
      expect(types.length, `tipos: ${types.join(', ')}`).toBeGreaterThanOrEqual(4);
      const alive = sim.state.civs.filter((c) => c.alive).length;
      expect(alive).toBeGreaterThan(sim.state.civs.length * 0.5);
      // Todas as cadeias funcionaram pelo menos uma vez (incluindo óculos e sabão).
      for (const item of ['pao', 'ferro', 'vidro', 'oculos', 'sabao', 'roupa']) {
        expect(sim.state.produced[item] ?? 0, item).toBeGreaterThan(0);
      }
    });
  }
});
