/**
 * Caminhos entre vilarejos no mapa do mundo. O caminho é derivado do terreno (A* com custo por
 * bioma: rio e montanha não se atravessam) e fica guardado no contexto; o estado só guarda quantas
 * viagens cada caminho já teve. Com bastante uso, a trilha vira estrada e a viagem encurta.
 */
import type { Ctx } from './context';
import { Heap } from './path';
import type { Road, Settlement, SimState } from './types';
import { Biome } from './world';

export interface Route {
  /** Tiles do mundo do caminho (do vilarejo de menor id ao de maior). */
  path: number[];
  /** Custo de terreno da viagem (só ida). */
  cost: number;
  /** Sem caminho por terra: vai de barco, em linha reta. */
  boat: boolean;
}

const DIRS: readonly [number, number, boolean][] = [
  [0, -1, false], [1, 0, false], [0, 1, false], [-1, 0, false],
  [1, -1, true], [1, 1, true], [-1, 1, true], [-1, -1, true],
];

/** Custo (inteiro, x10) de cada bioma, na ordem dos ids. */
function biomeCosts(ctx: Ctx): number[] {
  const c = ctx.data.config.comercio.custoTerreno;
  const out: number[] = [];
  out[Biome.Agua] = c.agua;
  out[Biome.Areia] = c.areia;
  out[Biome.Planicie] = c.planicie;
  out[Biome.Campo] = c.campo;
  out[Biome.Floresta] = c.floresta;
  out[Biome.Colina] = c.colina;
  out[Biome.Montanha] = c.montanha;
  return out.map((v) => Math.round(v * 10));
}

/** A* no mundo, de tile a tile. Devolve os tiles (com o inicial) e o custo (x10), ou null. */
function search(ctx: Ctx, start: number, goal: number): { path: number[]; cost: number } | null {
  const { world } = ctx;
  const W = world.width;
  const N = W * world.height;
  const cost = biomeCosts(ctx);
  const minCost = Math.max(1, Math.min(...cost.filter((c) => c > 0)));
  const g = new Int32Array(N).fill(-1);
  const came = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const gx = goal % W;
  const gy = (goal / W) | 0;
  const h = (i: number) => {
    const dx = Math.abs((i % W) - gx);
    const dy = Math.abs(((i / W) | 0) - gy);
    return Math.floor((minCost * (Math.max(dx, dy) * 10 + Math.min(dx, dy) * 4)) / 10);
  };
  const open = new Heap();
  g[start] = 0;
  open.push(start, h(start));
  while (open.size > 0) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) {
      const path: number[] = [];
      for (let i = cur; i !== -1; i = came[i]!) path.push(i);
      path.reverse();
      return { path, cost: g[cur]! };
    }
    const x = cur % W;
    const y = (cur / W) | 0;
    for (const [dx, dy, diag] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= world.height) continue;
      const ni = ny * W + nx;
      const c = cost[world.biome[ni]!] ?? 0;
      if (c === 0 || closed[ni]) continue;
      const step = diag ? Math.floor((c * 14 + 5) / 10) : c;
      const ng = g[cur]! + step;
      if (g[ni]! >= 0 && ng >= g[ni]!) continue;
      g[ni] = ng;
      came[ni] = cur;
      open.push(ni, ng + h(ni));
    }
  }
  return null;
}

function key(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/** Caminho entre dois vilarejos (calculado uma vez e guardado no contexto). */
export function routeBetween(ctx: Ctx, a: Settlement, b: Settlement): Route {
  const k = key(a.id, b.id);
  const cached = ctx.routes.get(k);
  if (cached) return cached as Route;
  const [p, q] = a.id < b.id ? [a, b] : [b, a];
  const W = ctx.world.width;
  const found = search(ctx, p.y * W + p.x, q.y * W + q.x);
  let route: Route;
  if (found) route = { path: found.path, cost: found.cost / 10, boat: false };
  else {
    // Ilha: de barco, em linha reta.
    const d = Math.sqrt((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y));
    const n = Math.max(1, Math.ceil(d));
    const path: number[] = [];
    for (let i = 0; i <= n; i++) path.push(Math.round(p.y + ((q.y - p.y) * i) / n) * W + Math.round(p.x + ((q.x - p.x) * i) / n));
    route = { path, cost: d * ctx.data.config.comercio.custoSemCaminho, boat: true };
  }
  ctx.routes.set(k, route);
  return route;
}

/** O caminho entre dois vilarejos no estado (viagens feitas), se já foi percorrido. */
export function roadOf(state: SimState, a: number, b: number): Road | undefined {
  const [x, y] = a < b ? [a, b] : [b, a];
  return state.roads.find((r) => r.a === x && r.b === y);
}

/** Já virou estrada (bastante viagens)? */
export function isRoad(ctx: Ctx, r: Road | undefined): boolean {
  return r !== undefined && r.trips >= ctx.data.config.comercio.viagensEstrada;
}

/** Uma viagem (ida e volta) completa pelo caminho. Devolve se a trilha virou estrada agora. */
export function addTrip(state: SimState, ctx: Ctx, a: number, b: number): boolean {
  let r = roadOf(state, a, b);
  if (!r) {
    r = a < b ? { a, b, trips: 0 } : { a: b, b: a, trips: 0 };
    state.roads.push(r);
  }
  r.trips++;
  return r.trips === ctx.data.config.comercio.viagensEstrada;
}

/** Ticks de viagem (só ida) entre dois vilarejos: custo do terreno, mais rápido por estrada. */
export function travelTicks(state: SimState, ctx: Ctx, a: Settlement, b: Settlement): number {
  const c = ctx.data.config;
  const route = routeBetween(ctx, a, b);
  const f = isRoad(ctx, roadOf(state, a.id, b.id)) ? c.comercio.fatorEstrada : 1;
  return Math.max(1, Math.round((route.cost * f / c.comercio.custoPorDia) * c.tempo.ticksPorDia));
}
