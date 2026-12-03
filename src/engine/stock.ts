import type { GameData } from './data/load';
import type { Stock } from './types';

export function get(s: Stock, item: string): number {
  return s[item] ?? 0;
}

export function add(s: Stock, item: string, qty: number): void {
  if (qty === 0) return;
  const v = (s[item] ?? 0) + qty;
  if (v <= 0) delete s[item];
  else s[item] = v;
}

/** Remove até `qty`; devolve quanto removeu de fato. */
export function take(s: Stock, item: string, qty: number): number {
  const have = s[item] ?? 0;
  const n = Math.min(have, qty);
  add(s, item, -n);
  return n;
}

export function moveAll(from: Stock, to: Stock): void {
  for (const k of Object.keys(from)) {
    add(to, k, from[k]!);
    delete from[k];
  }
}

export function total(s: Stock): number {
  let t = 0;
  for (const k of Object.keys(s)) t += s[k]!;
  return t;
}

/** Soma de nutrição da comida num estoque. */
export function foodValue(s: Stock, data: GameData): number {
  let t = 0;
  for (const k of Object.keys(s)) {
    const it = data.item.get(k);
    if (it?.nutricao) t += s[k]! * it.nutricao;
  }
  return t;
}

export function fuelValue(s: Stock, data: GameData): number {
  let t = 0;
  for (const k of Object.keys(s)) {
    const it = data.item.get(k);
    if (it?.combustivel) t += s[k]! * it.combustivel;
  }
  return t;
}

export function countCategory(s: Stock, data: GameData, categoria: string): number {
  let t = 0;
  for (const k of Object.keys(s)) if (data.item.get(k)?.categoria === categoria) t += s[k]!;
  return t;
}

export function nonFoodCount(s: Stock, data: GameData): number {
  let n = 0;
  for (const k of Object.keys(s)) if (data.item.get(k)?.categoria !== 'comida') n += s[k]!;
  return n;
}

/** Nutrição de emergência disponível (comida crua que só se come em desespero). */
export function emergencyFoodValue(s: Stock, data: GameData): number {
  let t = 0;
  for (const k of Object.keys(s)) {
    const it = data.item.get(k);
    if (it?.emergencia) t += s[k]! * it.emergencia;
  }
  return t;
}
