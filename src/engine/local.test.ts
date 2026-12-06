import { describe, expect, it } from 'vitest';
import { defaultGameData } from './data/bundle';
import { LOCAIS } from './data/schema';
import { Chao, distanceField, generateLocalMap, idx, standTiles, villageRequests } from './local';
import { findPath } from './path';
import { generateWorld } from './world';

const data = defaultGameData();

function hash(a: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i]!, 0x01000193);
  return h >>> 0;
}

describe('mapa local do vilarejo', () => {
  for (const seed of ['1', '2', '3', '42']) {
    it(`seed ${seed}: todas as construções cabem e se alcançam a partir do armazém`, () => {
      const m = generateLocalMap(generateWorld(seed, data.mundo), data, seed);
      expect(m.plans).toHaveLength(villageRequests(data, data.config.populacao.inicial).length);
      const store = m.plans.find((p) => p.kind === 'armazem')!;
      const dist = distanceField(m, store.spot);
      for (const p of m.plans) {
        expect(m.ground[idx(m, p.door.x, p.door.y)]).toBe(Chao.Porta);
        expect(dist[idx(m, p.spot.x, p.spot.y)], `${p.kind} ${p.profession ?? ''}`).toBeGreaterThanOrEqual(0);
        for (const b of p.beds) expect(dist[idx(m, b.x, b.y)]).toBeGreaterThanOrEqual(0);
      }
      // Poços: todos com um lado alcançável; saída na borda do mapa, também alcançável.
      expect(m.wells.length).toBe(data.mundo.local.pocos);
      for (const w of m.wells) expect(standTiles(m, idx(m, w.x, w.y)).some((t) => dist[t]! >= 0)).toBe(true);
      const e = m.exit;
      expect(e.x === 0 || e.y === 0 || e.x === m.size - 1 || e.y === m.size - 1).toBe(true);
      expect(dist[idx(m, e.x, e.y)]).toBeGreaterThanOrEqual(0);
    });
  }

  it('é determinístico pela seed', () => {
    const w = generateWorld('9', data.mundo);
    const a = generateLocalMap(w, data, '9');
    const b = generateLocalMap(w, data, '9');
    expect(hash(a.ground)).toBe(hash(b.ground));
    expect(hash(a.obj)).toBe(hash(b.obj));
  });

  it('o A* contorna paredes e devolve caminhos contíguos', () => {
    const m = generateLocalMap(generateWorld('3', data.mundo), data, '3');
    const [a, b] = [m.plans[0]!, m.plans[m.plans.length - 1]!];
    const path = findPath(m, idx(m, a.spot.x, a.spot.y), [idx(m, b.spot.x, b.spot.y)])!;
    expect(path.length).toBeGreaterThan(0);
    let prev = idx(m, a.spot.x, a.spot.y);
    for (const i of path) {
      expect(m.cost[i]).toBeGreaterThan(0);
      const dx = Math.abs((i % m.size) - (prev % m.size));
      const dy = Math.abs(Math.floor(i / m.size) - Math.floor(prev / m.size));
      expect(Math.max(dx, dy)).toBe(1);
      prev = i;
    }
  });

  it('a vila tem lugar para todo tipo de coleta', async () => {
    const { createSimulation } = await import('./sim');
    for (const seed of ['1', '2', '5']) {
      const sim = createSimulation(seed, data, { oneVillage: true });
      for (const l of LOCAIS) expect(sim.state.settlements[0]!.sites[l]!.length, `${seed} ${l}`).toBeGreaterThan(0);
    }
  });
});
