import { describe, expect, it } from 'vitest';
import { defaultGameData } from './data/bundle';
import { Biome, generateWorld } from './world';

const data = defaultGameData();

function hash(a: Uint8Array): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i]!, 0x01000193);
  return h >>> 0;
}

describe('mundo', () => {
  it('é determinístico pela seed', () => {
    expect(hash(generateWorld('7', data.mundo).biome)).toBe(hash(generateWorld('7', data.mundo).biome));
    expect(hash(generateWorld('7', data.mundo).biome)).not.toBe(hash(generateWorld('8', data.mundo).biome));
  });

  it('tem o tamanho configurado e todos os biomas', () => {
    const w = generateWorld('42', data.mundo);
    expect(w.biome.length).toBe(data.mundo.largura * data.mundo.altura);
    const seen = new Set(w.biome);
    for (const b of Object.values(Biome)) expect(seen.has(b)).toBe(true);
  });
});
