import { describe, expect, it } from 'vitest';
import { defaultGameData, RAW_DATA } from './data/bundle';
import { loadGameData } from './data/load';
import { hasNeed } from './economy';
import { onCivGone } from './mood';
import { createSimulation, runTicks } from './sim';

import { tieOf, updateSocial } from './social';
import type { Civ } from './types';

/** Um vilarejo só: os testes de mecânica não precisam do mundo inteiro (e ficam rápidos). */
const ONE = { oneVillage: true };

/** Deixa a pessoa parada num ponto, esperando (disponível para conversar). */
function park(c: Civ, x: number, y: number): void {
  c.x = x;
  c.y = y;
  c.task = { action: 'ocioso', reason: 'nada', steps: [{ k: 'wait', n: 100000 }], i: 0 };
}

describe('convívio, taverna, capela e conforto', () => {
  it('conversas boas viram amizade, com evento e lembrança', () => {
    const cfg = structuredClone(defaultGameData().config);
    cfg.social.chanceConversa = 1;
    cfg.social.chanceDiscussao = 0;
    const sim = createSimulation('amigos', loadGameData({ ...RAW_DATA, config: cfg }), ONE);
    const [a, b] = sim.state.civs.filter((c) => c.traits.every((t) => t !== 'briguento' && t !== 'sociavel'));
    for (const c of sim.state.civs) park(c, 2 + (c.id % 50) * 6, 2 + Math.floor(c.id / 50) * 6);
    park(a!, 100.5, 100.5);
    park(b!, 101.5, 100.5);
    const interval = cfg.social.intervaloConversa;
    for (let k = 0; k < cfg.social.amizade + 1; k++) {
      sim.state.tick = (Math.floor(sim.state.tick / interval) + 1) * interval;
      updateSocial(sim.state, sim.ctx);
    }
    expect(tieOf(a!, b!.id)).toBeGreaterThanOrEqual(cfg.social.amizade);
    expect(sim.state.events.some((e) => e.type === 'amizade' && e.actors.includes(a!.id) && e.actors.includes(b!.id))).toBe(true);
    expect(a!.memories.some((m) => m.id === 'boa_conversa' || m.id === 'conversa_amigo')).toBe(true);
  });

  it('a morte de um amigo deixa luto, e o laço some', () => {
    const sim = createSimulation('luto', undefined, ONE);
    const [a, b] = sim.state.civs;
    a!.ties.push({ id: b!.id, v: 5 });
    b!.alive = false;
    onCivGone(sim.state, sim.ctx, b!, 'morte');
    expect(a!.memories.some((m) => m.id === 'amigo_morreu')).toBe(true);
    expect(a!.ties.some((t) => t.id === b!.id)).toBe(false);
  });

  it('cético não tem necessidade de fé', () => {
    const sim = createSimulation('cetico', undefined, ONE);
    const c = sim.state.civs.find((x) => x.traits.includes('cetico'));
    expect(c).toBeDefined();
    expect(c!.needs.fe).toBeUndefined();
    expect(hasNeed(sim.ctx, c!, 'fe')).toBe(false);
  });

  it('em dois dias há missa com fiéis, noite na taverna e móveis levados para casa', () => {
    const sim = createSimulation('vida', undefined, ONE);
    const comfort = () => sim.state.buildings.reduce((a, b) => a + (b.comfort ?? 0), 0);
    const before = comfort();
    runTicks(sim, sim.ctx.data.config.tempo.ticksPorDia * 2);
    const missa = sim.state.events.filter((e) => e.type === 'missa');
    expect(missa.length).toBeGreaterThan(0);
    expect(missa.some((e) => Number(e.data.qtd) > 0)).toBe(true);
    expect(sim.state.civs.some((c) => c.memories.some((m) => m.id === 'noite_taverna'))).toBe(true);
    expect(comfort()).toBeGreaterThan(before);
  });
});
