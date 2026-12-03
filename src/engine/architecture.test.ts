/** O motor precisa ser puro e determinístico: este teste falha se ele usar APIs proibidas. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FORBIDDEN: [RegExp, string][] = [
  [/Math\.random/, 'use o RNG com seed (rng.ts)'],
  [/\bDate\b/, 'o motor não conhece relógio'],
  [/\bperformance\./, 'o motor não conhece relógio'],
  [/\bset(Timeout|Interval)\b/, 'o motor não agenda nada'],
  [/\b(window|document|navigator|localStorage)\b/, 'o motor não conhece o navegador'],
  [/\bpostMessage\b/, 'mensagens são do worker'],
  [/\bfetch\(/, 'o motor não faz I/O'],
  [/Math\.(sin|cos|tan|asin|acos|atan2?|exp|log\d*|pow|cbrt|hypot)\b/, 'funções transcendentais variam entre navegadores'],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return p.endsWith('.ts') && !p.endsWith('.test.ts') ? [p] : [];
  });
}

describe('arquitetura do motor', () => {
  for (const file of files(join(__dirname))) {
    it(`${file.split('src/')[1]} é puro`, () => {
      const src = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      for (const [re, why] of FORBIDDEN) {
        expect(re.test(src), `${re} — ${why}`).toBe(false);
      }
    });
  }
});
