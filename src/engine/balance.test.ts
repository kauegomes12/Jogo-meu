/**
 * Critério de pronto: deixar rodar um ano inteiro sem tocar em nada (40 min em 1x, ~7 min em 6x)
 * e algo interessante acontecer sozinho, sem o vilarejo morrer. Medido em várias seeds;
 * mais seeds com `npm run sim -- --seeds 1-10 --minutos 40 --resumo`.
 */
import { describe, expect, it } from 'vitest';
import { defaultGameData } from './data/bundle';
import { totalMoney } from './market';
import { createSimulation, runTicks } from './sim';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

const data = defaultGameData();
const ONE_YEAR = 4 * data.config.tempo.diasPorEstacao * data.config.tempo.ticksPorDia;
/** Eventos que contam uma história (não inclui ruído nem eventos do jogador). */
const STORY = ['morte', 'roubo', 'flagrante', 'furto_armazem', 'acumulo', 'doacao', 'trancado', 'bebedeira',
  'abstinencia', 'fome_grave', 'frio_grave', 'falta_critica', 'falta', 'adoeceu', 'contagio', 'tratou', 'forasteiro',
  'crise_greve', 'crise_isolamento', 'crise_bebedeira', 'crise_briga', 'crise_furto', 'crise_comilanca', 'crise_ir_embora',
  'amizade', 'rivalidade', 'discussao', 'missa', 'esmola', 'esmola_lenha', 'sem_salario', 'casa_comprada', 'casa_alugada',
  'despejo'];

describe('vilarejo vivo (um ano sem intervenção)', () => {
  const seeds = ['1', '2', '3', '4', '5'];
  for (const seed of seeds) {
    it(`seed ${seed}: histórias de pelo menos 4 tipos e o vilarejo sobrevive`, () => {
      const sim = createSimulation(seed, data, ONE);
      const money0 = totalMoney(sim.state);
      runTicks(sim, ONE_YEAR);
      // As moedas só entram com forasteiros e só saem com quem vai embora.
      expect(totalMoney(sim.state) + sim.state.moneyOut - sim.state.moneyIn, 'moedas').toBe(money0);
      // O dinheiro circula: o senhor não fica com quase tudo e há famílias com dinheiro.
      const lord = sim.state.families.find((f) => f.lord)!;
      expect(lord.money, 'cofre do senhor').toBeLessThan(totalMoney(sim.state) * 0.7);
      expect(sim.state.families.filter((f) => !f.gone && !f.lord && f.money >= 100).length, 'famílias com dinheiro').toBeGreaterThan(5);
      const types = STORY.filter((t) => (sim.state.eventsByType[t] ?? 0) > 0);
      expect(types.length, `tipos: ${types.join(', ')}`).toBeGreaterThanOrEqual(4);
      // O vilarejo não morre: no máximo 15% de mortes num ano sem ninguém cuidar.
      const dead = sim.state.civs.filter((c) => !c.alive && c.departed === undefined).length;
      expect(dead, 'mortes').toBeLessThanOrEqual(sim.state.civs.length * 0.15);
      // Doenças aparecem e o curandeiro trata alguém; crises acontecem, mas sem virar rotina.
      expect(sim.state.eventsByType.tratou ?? 0, 'tratou').toBeGreaterThan(0);
      const crises = Object.keys(sim.state.eventsByType).filter((t) => t.startsWith('crise_'))
        .reduce((a, t) => a + sim.state.eventsByType[t]!, 0);
      expect(crises, 'crises').toBeLessThan(60);
      // Convívio e fé: amizades nascem e o sacerdote celebra missa.
      expect(sim.state.eventsByType.amizade ?? 0, 'amizade').toBeGreaterThan(0);
      expect(sim.state.eventsByType.missa ?? 0, 'missa').toBeGreaterThan(0);
      // Todas as cadeias funcionaram pelo menos uma vez (incluindo óculos e sabão).
      for (const item of ['pao', 'ferro', 'vidro', 'oculos', 'sabao', 'roupa', 'remedio', 'movel', 'vela']) {
        expect(sim.state.produced[item] ?? 0, item).toBeGreaterThan(0);
      }
    });
  }
});
