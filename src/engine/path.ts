/**
 * Caminhos no mapa local (A*). Só aritmética inteira e desempate fixo: o mesmo pedido
 * sempre devolve o mesmo caminho, em qualquer navegador.
 */
import type { LocalMap } from './local';

const DIRS: readonly [number, number, boolean][] = [
  [0, -1, false], [1, 0, false], [0, 1, false], [-1, 0, false],
  [1, -1, true], [1, 1, true], [-1, 1, true], [-1, -1, true],
];

/** Fila de prioridade mínima (heap binário) com desempate pela ordem de entrada. */
export class Heap {
  private items: number[] = [];
  private keys: number[] = [];
  private order: number[] = [];
  private n = 0;
  get size(): number {
    return this.items.length;
  }
  push(item: number, key: number): void {
    this.items.push(item);
    this.keys.push(key);
    this.order.push(this.n++);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.items[0]!;
    const last = this.items.length - 1;
    this.swap(0, last);
    this.items.pop();
    this.keys.pop();
    this.order.pop();
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < this.items.length && this.less(l, m)) m = l;
      if (r < this.items.length && this.less(r, m)) m = r;
      if (m === i) break;
      this.swap(i, m);
      i = m;
    }
    return top;
  }
  private less(a: number, b: number): boolean {
    return this.keys[a]! < this.keys[b]! || (this.keys[a] === this.keys[b] && this.order[a]! < this.order[b]!);
  }
  private swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b]!, this.items[a]!];
    [this.keys[a], this.keys[b]] = [this.keys[b]!, this.keys[a]!];
    [this.order[a], this.order[b]] = [this.order[b]!, this.order[a]!];
  }
}

let gScore = new Int32Array(0);
let came = new Int32Array(0);
let stamp = new Int32Array(0);
let run = 0;

/**
 * Caminho do tile `start` até qualquer tile de `goals`. Devolve os índices dos tiles a percorrer
 * (sem o inicial), [] se já está num objetivo, ou null se não há caminho.
 */
export function findPath(m: LocalMap, start: number, goals: readonly number[]): number[] | null {
  if (goals.length === 0) return null;
  if (goals.includes(start)) return [];
  const N = m.size * m.size;
  if (gScore.length !== N) {
    gScore = new Int32Array(N);
    came = new Int32Array(N);
    stamp = new Int32Array(N);
    run = 0;
  }
  run++;
  const L = m.size;
  const goalSet = new Set(goals);
  // Heurística: distância octil até o objetivo mais próximo, no custo mínimo (rua = 7).
  const gx = goals.map((g) => g % L);
  const gy = goals.map((g) => (g / L) | 0);
  const h = (i: number) => {
    const x = i % L;
    const y = (i / L) | 0;
    let best = Infinity;
    for (let k = 0; k < gx.length; k++) {
      const dx = Math.abs(x - gx[k]!);
      const dy = Math.abs(y - gy[k]!);
      const d = 7 * Math.max(dx, dy) + 3 * Math.min(dx, dy);
      if (d < best) best = d;
    }
    return best;
  };
  const open = new Heap();
  stamp[start] = run;
  gScore[start] = 0;
  came[start] = -1;
  open.push(start, h(start));
  let expanded = 0;
  while (open.size > 0) {
    const cur = open.pop();
    if (goalSet.has(cur)) {
      const path: number[] = [];
      for (let i = cur; i !== start; i = came[i]!) path.push(i);
      path.reverse();
      return path;
    }
    if (++expanded > N) break;
    const x = cur % L;
    const y = (cur / L) | 0;
    const g0 = gScore[cur]!;
    for (const [dx, dy, diag] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= L || ny >= L) continue;
      const ni = ny * L + nx;
      const c = m.cost[ni]!;
      if (c === 0) continue;
      // Sem cortar quina: a diagonal exige os dois lados livres.
      if (diag && (m.cost[y * L + nx] === 0 || m.cost[ny * L + x] === 0)) continue;
      const g = g0 + (diag ? Math.floor((c * 14 + 5) / 10) : c);
      if (stamp[ni] === run && g >= gScore[ni]!) continue;
      stamp[ni] = run;
      gScore[ni] = g;
      came[ni] = cur;
      open.push(ni, g + h(ni));
    }
  }
  return null;
}
