/**
 * Critério de pronto da Fatia 1: deixar rodar 10 minutos (em 1x) sem tocar em nada e
 * algo interessante acontecer sozinho. Medido em várias seeds.
 */
import { describe, expect, it } from 'vitest';
import { defaultGameData } from './data/bundle';
import { createSimulation, runTicks } from './sim';

const data = defaultGameData();
const TEN_MINUTES = 10 * 60 * data.config.tempo.ticksPorSegundo;
/** Eventos que contam uma história (não inclui ruído nem eventos do jogador). */
const STORY = ['morte', 'roubo', 'flagrante', 'furto_armazem', 'acumulo', 'doacao', 'trancado', 'bebedeira',
  'abstinencia', 'fome_grave', 'frio_grave', 'falta_critica', 'falta'];

describe('vilarejo vivo (10 minutos sem intervenção)', () => {
  const seeds = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
  for (const seed of seeds) {
    it(`seed ${seed}: histórias de pelo menos 4 tipos e o vilarejo sobrevive`, () => {
      const sim = createSimulation(seed, data);
      runTicks(sim, TEN_MINUTES);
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
