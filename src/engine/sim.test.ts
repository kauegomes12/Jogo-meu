import { describe, expect, it } from 'vitest';
import { refusingTrait } from './context';
import { createSimulation, hashState, runTicks, step } from './sim';

import type { Command } from './types';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

describe('simulação', () => {
  it('é determinística: mesma seed => mesmo estado (mundo inteiro, todos os vilarejos)', () => {
    const a = createSimulation('det');
    const b = createSimulation('det');
    expect(a.state.settlements.length).toBeGreaterThan(1);
    runTicks(a, 1500);
    runTicks(b, 1500);
    expect(hashState(a.state)).toBe(hashState(b.state));
  });

  it('é determinística com comandos: mesma seed + mesmos comandos => mesmo estado', () => {
    const run = () => {
      const sim = createSimulation('cmd', undefined, ONE);
      const civ = sim.state.civs.find((c) => !refusingTrait(sim.ctx, c, 'lenhador') && c.profession !== 'lenhador')!;
      const cmds = new Map<number, Command[]>([[300, [{ type: 'setProfession', civ: civ.id, profession: 'lenhador' }]]]);
      for (let t = 0; t < 800; t++) step(sim, cmds.get(t) ?? []);
      return { sim, civ };
    };
    const a = run();
    const b = run();
    expect(hashState(a.sim.state)).toBe(hashState(b.sim.state));
    expect(a.civ.profession).toBe('lenhador');
    expect(a.sim.state.commandLog).toHaveLength(1);
  });

  it('seeds diferentes geram mundos diferentes', () => {
    expect(hashState(createSimulation('a', undefined, ONE).state)).not.toBe(hashState(createSimulation('b', undefined, ONE).state));
  });

  it('cria ~100 civis (mais o senhor) com profissão, traços e casa', () => {
    const { state, ctx } = createSimulation('pop', undefined, ONE);
    expect(state.civs).toHaveLength(ctx.data.config.populacao.inicial + 1);
    for (const c of state.civs) {
      expect(ctx.data.profissao.has(c.profession)).toBe(true);
      expect(c.traits.filter((t) => ctx.data.traco.get(t)?.categoria === 'defeito')).toHaveLength(1);
      expect(c.traits.filter((t) => ctx.data.traco.get(t)?.categoria === 'personalidade')).toHaveLength(2);
      expect(refusingTrait(ctx, c, c.profession)).toBeUndefined();
      expect(ctx.buildingById.get(c.home)?.residents).toContain(c.id);
    }
  });

  it('um maníaco por limpeza recusa o ofício de açougueiro', () => {
    const sim = createSimulation('recusa', undefined, ONE);
    const civ = sim.state.civs.find((c) => c.traits.includes('maniaco_limpeza') && c.profession !== 'acougueiro');
    expect(civ).toBeDefined();
    const before = civ!.profession;
    step(sim, [{ type: 'setProfession', civ: civ!.id, profession: 'acougueiro' }]);
    expect(civ!.profession).toBe(before);
    expect(sim.state.events.some((e) => e.type === 'recusa' && e.actors[0] === civ!.id)).toBe(true);
  });

  it('o estado é serializável (JSON ida e volta)', () => {
    const sim = createSimulation('json');
    runTicks(sim, 200);
    expect(JSON.parse(JSON.stringify(sim.state))).toEqual(sim.state);
  });
});
