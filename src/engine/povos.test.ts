import { describe, expect, it } from 'vitest';
import { computeMods } from './context';
import { RAW_DATA, defaultGameData } from './data/bundle';
import { loadGameData } from './data/load';
import { moodParts } from './mood';
import { firstName, foreignShare, languageOf, placeName, surname, understanding } from './names';
import { createRng } from './rng';
import { createSimulation, runTicks } from './sim';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

describe('povos e línguas', () => {
  const data = defaultGameData();

  it('cada povo tem nomes na sua língua (listas ou sílabas), sempre os mesmos para a mesma seed', () => {
    for (const p of data.povos) {
      const l = languageOf(data, p.id);
      const a = createRng('nomes:' + p.id);
      const b = createRng('nomes:' + p.id);
      const names = Array.from({ length: 20 }, () => `${firstName(a, l, 'f')} ${surname(a, l)} de ${placeName(a, l)}`);
      expect(Array.from({ length: 20 }, () => `${firstName(b, l, 'f')} ${surname(b, l)} de ${placeName(b, l)}`)).toEqual(names);
      for (const n of names) expect(n).toMatch(/^[A-ZÁÉÍÓÚÂÊÔ]/);
      expect(new Set(names).size).toBeGreaterThan(10);
    }
  });

  it('entendimento: mesmo povo, língua da mesma família, língua estrangeira', () => {
    const e = data.config.povos.entendimento;
    expect(understanding(data, 'valenses', 'valenses')).toBe(e.mesmaLingua);
    expect(understanding(data, 'valenses', 'sarenos')).toBe(e.mesmaFamilia);
    expect(understanding(data, 'valenses', 'brumanos')).toBe(e.estrangeira);
    expect(foreignShare(data, 'valenses', { valenses: 10 })).toBe(0);
    expect(foreignShare(data, 'valenses', { valenses: 5, brumanos: 5 })).toBeCloseTo((5 * (1 - e.estrangeira)) / 10);
  });

  it('a cultura só pode mexer em traços de personalidade, nunca em defeitos', () => {
    const povos = structuredClone(RAW_DATA.povos) as { cultura: Record<string, number> }[];
    povos[0]!.cultura = { preguicoso: 3 };
    expect(() => loadGameData({ ...RAW_DATA, povos })).toThrow(/só pode mudar traços de personalidade/);
  });

  it('quem desconfia de estrangeiros perde humor com o vilarejo cheio de gente de fora', () => {
    const sim = createSimulation('desconfia', undefined, ONE);
    const c = sim.state.civs.find((x) => x.alive && !x.traits.includes('desconfiado'))!;
    const plain = computeMods(c.traits, data);
    const xeno = computeMods([...c.traits, 'desconfiado'], data);
    const folk = { [c.povo]: 4, brumanos: 6 };
    const label = 'Estrangeiros no vilarejo';
    expect(moodParts(data, plain, c, undefined, undefined, folk).some((p) => p.label === label)).toBe(false);
    const part = moodParts(data, xeno, c, undefined, undefined, folk).find((p) => p.label === label);
    expect(part!.value).toBeLessThan(-5);
    expect(moodParts(data, xeno, c, undefined, undefined, { [c.povo]: 10 }).some((p) => p.label === label)).toBe(false);
  });

  it('chegam forasteiros de outros povos, com nome na própria língua', () => {
    const cfg = structuredClone(RAW_DATA.config) as { imigracao: Record<string, number> };
    Object.assign(cfg.imigracao, { chancePorDia: 1, humorMedioMin: 0, diasComidaMin: 0, chanceOutroPovo: 1 });
    const sim = createSimulation('mistura', loadGameData({ ...RAW_DATA, config: cfg }), ONE);
    const s = sim.state.settlements[0]!;
    runTicks(sim, sim.ctx.data.config.tempo.ticksPorDia * 3);
    const strangers = sim.state.civs.filter((c) => c.povo !== s.povo);
    expect(strangers.length).toBeGreaterThan(0);
    expect(sim.state.events.some((e) => e.type === 'forasteiro_estrangeiro')).toBe(true);
    expect(Object.keys(s.folk).length).toBeGreaterThan(1);
  });
});
