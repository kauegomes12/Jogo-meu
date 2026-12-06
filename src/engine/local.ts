/**
 * Mapa local: o vilarejo visto de perto (1 tile ≈ 2 m). É gerado a partir do mundo (o bioma de cada
 * região vira chão e objetos) e de uma planta da vila (ruas, construções, móveis, lavouras).
 * Como o mundo, é derivado só de (seed, dados): não entra no estado nem no hash.
 * O que muda durante o jogo (árvores derrubadas) fica no estado (SimState.felled).
 */
import type { GameData } from './data/load';
import type { Local } from './data/schema';
import { rankVillageSites } from './site';
import { fbm } from './noise';
import { createRng, hashString, nextFloat, type RngState } from './rng';
import { Biome, type World } from './world';

export const Chao = {
  Agua: 0, Areia: 1, Grama: 2, Fertil: 3, Mata: 4, Pedra: 5, Penhasco: 6,
  Rua: 7, Lavoura: 8, Piso: 9, Parede: 10, Porta: 11,
} as const;
export type ChaoId = (typeof Chao)[keyof typeof Chao];

export const Obj = { Nada: 0, Arvore: 1, Rocha: 2, Minerio: 3, Arbusto: 4, Poco: 5 } as const;

export type PlanKind = 'armazem' | 'oficina' | 'casa' | 'taverna' | 'capela' | 'solar' | 'cadeia';

export interface Point {
  x: number;
  y: number;
}

export interface Furniture extends Point {
  /** Tipo do móvel (cama, mesa, lareira, estacao, prateleira, caixote, barril). */
  k: string;
}

/** Planta de uma construção: retângulo com paredes, uma porta e móveis. */
export interface BuildingPlan {
  kind: PlanKind;
  profession?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  door: Point;
  /** Onde se fica para trabalhar ou mexer no estoque. */
  spot: Point;
  /** Lugares de dormir (casas) ou de sentar (taverna, capela). */
  beds: Point[];
  furniture: Furniture[];
}

export interface LocalMap {
  size: number;
  ground: Uint8Array;
  obj: Uint8Array;
  /** Custo de passar pelo tile (0 = bloqueado). */
  cost: Uint8Array;
  plans: BuildingPlan[];
  /** Lotes vazios reservados para casas novas (a planta da casa que pode ser erguida ali). */
  lots: BuildingPlan[];
  /** Poços (tile do poço; bebe-se de pé ao lado). */
  wells: Point[];
  /** Saída do mapa: por onde quem vai embora deixa o vilarejo. */
  exit: Point;
  center: Point;
  /** Posição do vilarejo no mapa do mundo. */
  worldX: number;
  worldY: number;
}

export interface PlanRequest {
  kind: PlanKind;
  profession?: string;
}

const SIZES: Record<PlanKind, [number, number]> = { armazem: [8, 6], oficina: [6, 5], casa: [6, 5], taverna: [8, 6], capela: [7, 7], solar: [8, 6], cadeia: [5, 4] };

export const idx = (m: LocalMap, x: number, y: number) => y * m.size + x;
export const inMap = (m: LocalMap, x: number, y: number) => x >= 0 && y >= 0 && x < m.size && y < m.size;

/** Lista de construções que uma vila nova de `pop` moradores precisa (depende só dos dados). */
export function villageRequests(data: GameData, pop: number): PlanRequest[] {
  // O ofício da fé (sacerdote) trabalha na capela, não numa oficina.
  const priest = data.profissoes.find((p) => p.tags.includes('fe'));
  const out: PlanRequest[] = [{ kind: 'armazem' }, { kind: 'taverna' }, priest ? { kind: 'capela', profession: priest.id } : { kind: 'capela' }];
  // O senhor mora no solar, ao lado da feira; a cadeia é dele.
  out.push({ kind: 'solar' }, { kind: 'cadeia' });
  for (const p of data.profissoes) if (!p.local && p !== priest && !p.tags.includes('cargo')) out.push({ kind: 'oficina', profession: p.id });
  const [minH, maxH] = data.config.populacao.moradoresPorCasa;
  const houses = Math.ceil(pop / ((minH + maxH) / 2)) + data.mundo.local.casasSobrando;
  for (let i = 0; i < houses; i++) out.push({ kind: 'casa' });
  return out;
}

/**
 * Mapa de perto do vilarejo. Quem funda uma vila escolhe terra que dê comida: dos melhores lugares
 * do mapa do mundo, fica o primeiro cujo mapa de perto comporta as lavouras e o pasto.
 */
export function generateLocalMap(world: World, data: GameData, key: string, pop = data.config.populacao.inicial): LocalMap {
  let best: { map: LocalMap; q: number } | undefined;
  for (const site of rankVillageSites(world, data, data.mundo.vilarejo.candidatos)) {
    const map = localMapAt(world, data, key, site, pop);
    const q = mapQuality(map, data);
    if (q.ok) return map;
    if (!best || q.q > best.q) best = { map, q: q.q };
  }
  return best!.map;
}

/** O mapa de perto comporta as lavouras e o pasto de que a vila precisa? (e uma nota para comparar) */
export function mapQuality(map: LocalMap, data: GameData): { ok: boolean; q: number } {
  const cfg = data.mundo.local;
  const plots = cfg.canteiros * 24;
  let fields = 0;
  let pasture = 0;
  for (let i = 0; i < map.ground.length; i++) {
    if (map.ground[i] === Chao.Lavoura) fields++;
    else if (map.ground[i] === Chao.Grama && map.obj[i] === Obj.Nada) pasture++;
  }
  return { ok: fields >= plots * 0.75 && pasture >= cfg.pastoMinimo, q: fields + Math.min(pasture, cfg.pastoMinimo) };
}

/**
 * Mapa de perto num ponto do mundo. `key` muda o sorteio (vilarejos diferentes, mapas diferentes);
 * a mesma chave no mesmo ponto refaz o mesmo mapa (é assim que um estado carregado recupera os mapas).
 */
export function localMapAt(world: World, data: GameData, key: string, site: { x: number; y: number }, pop: number): LocalMap {
  const seed = key;
  const cfg = data.mundo.local;
  const L = cfg.tamanho;
  const s = hashString('local:' + seed);
  const ground = new Uint8Array(L * L);
  const obj = new Uint8Array(L * L);
  const rng = createRng('vila:' + seed);

  // 1) Chão a partir do bioma do mundo, com bordas distorcidas para parecerem naturais.
  for (let y = 0; y < L; y++) {
    for (let x = 0; x < L; x++) {
      const warpX = (fbm(x / 11, y / 11, s[0] | 0, 3) - 0.5) * 2 * cfg.distorcao;
      const warpY = (fbm(x / 11, y / 11, s[1] | 0, 3) - 0.5) * 2 * cfg.distorcao;
      const wx = Math.min(world.width - 1, Math.max(0, Math.floor(site.x + 0.5 + (x - L / 2 + 0.5) * cfg.escala + warpX)));
      const wy = Math.min(world.height - 1, Math.max(0, Math.floor(site.y + 0.5 + (y - L / 2 + 0.5) * cfg.escala + warpY)));
      const wi = wy * world.width + wx;
      const b = world.biome[wi];
      const i = y * L + x;
      let g: ChaoId;
      switch (b) {
        case Biome.Agua: g = Chao.Agua; break;
        case Biome.Areia: g = Chao.Areia; break;
        case Biome.Planicie: g = Chao.Fertil; break;
        case Biome.Floresta: g = Chao.Mata; break;
        case Biome.Colina: g = Chao.Pedra; break;
        case Biome.Montanha: g = Chao.Penhasco; break;
        default: g = Chao.Grama;
      }
      ground[i] = g;
      // 2) Objetos naturais.
      const r = nextFloat(rng);
      const dens = fbm(x / 7, y / 7, s[2] | 0, 2);
      if (g === Chao.Mata) {
        if (r < cfg.densidadeMata * (0.5 + dens)) obj[i] = Obj.Arvore;
        else if (r > 0.94) obj[i] = Obj.Arbusto;
      } else if (g === Chao.Grama || g === Chao.Fertil) {
        if (r < cfg.arvoresSoltas * dens * 2) obj[i] = Obj.Arvore;
        else if (r > 0.975) obj[i] = Obj.Arbusto;
      } else if (g === Chao.Pedra) {
        if (world.ore[wi] === 1 && r < cfg.densidadeMinerio) obj[i] = Obj.Minerio;
        else if (r < cfg.densidadeRochas) obj[i] = Obj.Rocha;
      }
    }
  }

  const map: LocalMap = {
    size: L, ground, obj, cost: new Uint8Array(L * L), plans: [], lots: [], wells: [], exit: { x: L >> 1, y: L >> 1 },
    center: { x: L >> 1, y: L >> 1 }, worldX: site.x, worldY: site.y,
  };
  layoutVillage(map, data, rng, pop);
  computeCost(map);
  map.exit = findExit(map);
  return map;
}

// ---------- Planta da vila ----------

function buildable(m: LocalMap, x: number, y: number): boolean {
  if (!inMap(m, x, y)) return false;
  const g = m.ground[idx(m, x, y)];
  return g === Chao.Grama || g === Chao.Fertil || g === Chao.Mata || g === Chao.Areia || g === Chao.Pedra;
}

function walkableForLayout(m: LocalMap, occupied: Uint8Array, x: number, y: number): boolean {
  if (!inMap(m, x, y)) return false;
  const i = idx(m, x, y);
  const g = m.ground[i];
  if (occupied[i]) return false;
  return g !== Chao.Agua && g !== Chao.Penhasco && m.obj[i] !== Obj.Rocha && m.obj[i] !== Obj.Minerio;
}

/** Distância (em passos) de cada tile até a rua mais próxima. */
function roadDistance(m: LocalMap, occupied: Uint8Array): Int32Array {
  const L = m.size;
  const dist = new Int32Array(L * L).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < L * L; i++) if (m.ground[i] === Chao.Rua) {
    dist[i] = 0;
    queue.push(i);
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const x = i % L;
    const y = (i / L) | 0;
    for (const [dx, dy] of DIRS4) {
      const nx = x + dx;
      const ny = y + dy;
      if (!walkableForLayout(m, occupied, nx, ny)) continue;
      const ni = ny * L + nx;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[i]! + 1;
      queue.push(ni);
    }
  }
  return dist;
}

const DIRS4: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function layoutVillage(m: LocalMap, data: GameData, rng: RngState, pop: number): void {
  const cfg = data.mundo.local;
  const L = m.size;
  const c = m.center;
  const R = cfg.raioVila;
  const occupied = new Uint8Array(L * L); // área das construções (entre elas fica 1 tile livre)

  // Ruas principais em cruz, até encontrar água ou penhasco.
  const lay = (x: number, y: number) => {
    if (inMap(m, x, y) && m.ground[idx(m, x, y)] === Chao.Rua) return true;
    if (!buildable(m, x, y)) return false;
    const i = idx(m, x, y);
    m.ground[i] = Chao.Rua;
    m.obj[i] = Obj.Nada;
    return true;
  };
  for (const [dx, dy] of DIRS4) {
    for (let k = 0; k <= R; k++) if (!lay(c.x + dx * k, c.y + dy * k)) break;
  }
  // Anel de ruas em volta do centro (onde o terreno deixar), para dar frente a mais casas.
  const ring = cfg.anelRuas;
  for (let k = -ring; k <= ring; k++) {
    lay(c.x + k, c.y - ring);
    lay(c.x + k, c.y + ring);
    lay(c.x - ring, c.y + k);
    lay(c.x + ring, c.y + k);
  }

  // Posições candidatas, das mais perto do centro para as mais longe.
  const cands: { x: number; y: number; d: number }[] = [];
  const RMax = (L >> 1) - 6;
  for (let y = c.y - RMax; y <= c.y + RMax; y++) {
    for (let x = c.x - RMax; x <= c.x + RMax; x++) {
      const d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y);
      if (d <= RMax * RMax) cands.push({ x, y, d });
    }
  }
  cands.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);

  let dist = roadDistance(m, occupied);
  for (const req of villageRequests(data, pop)) {
    const [w, h] = SIZES[req.kind];
    let placed = false;
    // 1ª tentativa: perto do centro e de frente para a rua; depois, cada vez mais longe.
    for (let pass = 0; pass < 3 && !placed; pass++) {
      const maxRoad = pass === 0 ? 3 : pass === 1 ? 12 : Infinity;
      const maxD = pass < 2 ? R * R : Infinity;
      for (const cand of cands) {
        if (cand.d > maxD) break;
        const x0 = cand.x - (w >> 1);
        const y0 = cand.y - (h >> 1);
        if (!fits(m, occupied, x0, y0, w, h)) continue;
        const door = bestDoor(m, occupied, dist, x0, y0, w, h);
        if (!door || door.d > maxRoad) continue;
        placeBuilding(m, occupied, req, x0, y0, w, h, door);
        dist = roadDistance(m, occupied);
        placed = true;
        break;
      }
    }
    if (!placed) throw new Error(`Sem espaço para ${req.kind} ${req.profession ?? ''} no vilarejo`);
  }

  // Poços: ao lado de uma rua, espalhados em volta do centro.
  const nWells = cfg.pocos;
  for (let k = 0; k < nWells; k++) {
    const ang = (k / nWells) * 4; // 4 quadrantes sem trigonometria: pontos nas diagonais do anel
    const q = Math.floor(ang) % 4;
    const off = Math.round(ring * 0.55);
    const tx = c.x + (q === 0 || q === 3 ? off : -off);
    const ty = c.y + (q < 2 ? -off : off);
    let best: { x: number; y: number; d: number } | undefined;
    for (let y = ty - 10; y <= ty + 10; y++) {
      for (let x = tx - 10; x <= tx + 10; x++) {
        if (!buildable(m, x, y) || occupied[idx(m, x, y)] || m.obj[idx(m, x, y)] === Obj.Rocha || m.obj[idx(m, x, y)] === Obj.Minerio) continue;
        if (m.wells.some((w) => Math.abs(w.x - x) + Math.abs(w.y - y) < 6)) continue;
        // Precisa de rua ao lado e não pode encostar numa construção (para não fechar portas).
        let road = false;
        let blocked = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!inMap(m, x + dx, y + dy)) { blocked = true; continue; }
          const g = m.ground[idx(m, x + dx, y + dy)];
          if (g === Chao.Parede || g === Chao.Porta || occupied[idx(m, x + dx, y + dy)]) blocked = true;
          if (Math.abs(dx) + Math.abs(dy) === 1 && g === Chao.Rua) road = true;
        }
        if (!road || blocked) continue;
        const d = (x - tx) * (x - tx) + (y - ty) * (y - ty);
        if (!best || d < best.d) best = { x, y, d };
      }
    }
    if (!best) continue;
    const i = idx(m, best.x, best.y);
    m.ground[i] = Chao.Grama;
    m.obj[i] = Obj.Poco;
    occupied[i] = 1;
    m.wells.push({ x: best.x, y: best.y });
  }

  // Lavouras: canteiros 6x4 em terra fértil perto da vila (com trilhas de 1 tile entre eles).
  const plots: { x: number; y: number; d: number }[] = [];
  const RL = cfg.raioLavouras;
  for (let y = c.y - RL; y <= c.y + RL; y += 5) {
    for (let x = c.x - RL; x <= c.x + RL; x += 7) {
      let fertile = 0;
      let ok = true;
      for (let j = 0; j < 4 && ok; j++) for (let i = 0; i < 6; i++) {
        const tx = x + i;
        const ty = y + j;
        if (!buildable(m, tx, ty) || occupied[idx(m, tx, ty)] || m.obj[idx(m, tx, ty)] === Obj.Rocha || m.obj[idx(m, tx, ty)] === Obj.Minerio) {
          ok = false;
          break;
        }
        if (m.ground[idx(m, tx, ty)] === Chao.Fertil) fertile++;
      }
      if (!ok) continue;
      // Terra fértil vem primeiro; campo comum só se faltar.
      const d = (x + 3 - c.x) * (x + 3 - c.x) + (y + 2 - c.y) * (y + 2 - c.y);
      plots.push({ x, y, d: d - fertile * 60 + (fertile < 12 ? 100000 : 0) });
    }
  }
  plots.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  for (const p of plots.slice(0, cfg.canteiros)) {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) {
      const k = idx(m, p.x + i, p.y + j);
      m.ground[k] = Chao.Lavoura;
      m.obj[k] = Obj.Nada;
    }
  }

  // Lotes para casas futuras: o que sobra perto das ruas, depois das lavouras (que não são tocadas).
  for (let i = 0; i < L * L; i++) if (m.ground[i] === Chao.Lavoura || m.obj[i] === Obj.Poco) occupied[i] = 1;
  dist = roadDistance(m, occupied);
  const [w, h] = SIZES.casa;
  for (let n = 0; n < cfg.lotes; n++) {
    let placed = false;
    for (let pass = 0; pass < 3 && !placed; pass++) {
      const maxRoad = pass === 0 ? 3 : pass === 1 ? 10 : 20;
      for (const cand of cands) {
        if (pass < 2 && cand.d > R * R) break;
        const x0 = cand.x - (w >> 1);
        const y0 = cand.y - (h >> 1);
        if (!fits(m, occupied, x0, y0, w, h)) continue;
        const door = bestDoor(m, occupied, dist, x0, y0, w, h);
        if (!door || door.d > maxRoad) continue;
        reserveLot(m, occupied, x0, y0, w, h, door);
        dist = roadDistance(m, occupied);
        placed = true;
        break;
      }
    }
    if (!placed) break;
  }
}

/** Reserva um lote: abre o caminho até a rua e limpa o terreno, sem erguer paredes. */
function reserveLot(m: LocalMap, occupied: Uint8Array, x0: number, y0: number, w: number, h: number, door: Door): void {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) occupied[idx(m, x, y)] = 1;
  roadFromDoor(m, occupied, door);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const i = idx(m, x, y);
    m.obj[i] = Obj.Nada;
    if (m.ground[i] === Chao.Mata) m.ground[i] = Chao.Grama;
  }
  m.lots.push(furnish({ kind: 'casa' }, x0, y0, w, h, { x: door.x, y: door.y }));
}

/** Ergue a casa de um lote: paredes, piso, porta e a planta na lista de construções. Devolve o índice da planta. */
export function buildLot(m: LocalMap, lot: number): number {
  const p = m.lots[lot]!;
  for (let y = p.y; y < p.y + p.h; y++) {
    for (let x = p.x; x < p.x + p.w; x++) {
      const i = idx(m, x, y);
      const wall = x === p.x || y === p.y || x === p.x + p.w - 1 || y === p.y + p.h - 1;
      m.ground[i] = wall ? Chao.Parede : Chao.Piso;
      m.obj[i] = Obj.Nada;
    }
  }
  m.ground[idx(m, p.door.x, p.door.y)] = Chao.Porta;
  for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) m.cost[idx(m, x, y)] = tileCost(m, idx(m, x, y));
  m.plans.push(p);
  return m.plans.length - 1;
}

/** O tile é parede de um lote (para tirar quem estiver ali quando a casa fica pronta)? */
export function lotWalls(m: LocalMap, lot: number): Set<number> {
  const p = m.lots[lot]!;
  const out = new Set<number>();
  for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) {
    const wall = x === p.x || y === p.y || x === p.x + p.w - 1 || y === p.y + p.h - 1;
    if (wall && !(x === p.door.x && y === p.door.y)) out.add(idx(m, x, y));
  }
  return out;
}

function fits(m: LocalMap, occupied: Uint8Array, x0: number, y0: number, w: number, h: number): boolean {
  for (let y = y0 - 1; y <= y0 + h; y++) {
    for (let x = x0 - 1; x <= x0 + w; x++) {
      if (!inMap(m, x, y)) return false;
      const i = idx(m, x, y);
      if (occupied[i]) return false;
      const inside = x >= x0 && y >= y0 && x < x0 + w && y < y0 + h;
      if (inside) {
        if (!buildable(m, x, y)) return false;
        if (m.obj[i] === Obj.Rocha || m.obj[i] === Obj.Minerio) return false;
      } else if (m.ground[i] === Chao.Agua || m.ground[i] === Chao.Penhasco) return false;
    }
  }
  return true;
}

interface Door extends Point {
  /** Tile do lado de fora da porta. */
  ox: number;
  oy: number;
  d: number;
}

function bestDoor(m: LocalMap, occupied: Uint8Array, dist: Int32Array, x0: number, y0: number, w: number, h: number): Door | undefined {
  const mx = x0 + (w >> 1);
  const my = y0 + (h >> 1);
  const options: Door[] = [
    { x: mx, y: y0 + h - 1, ox: mx, oy: y0 + h, d: 0 },
    { x: mx, y: y0, ox: mx, oy: y0 - 1, d: 0 },
    { x: x0, y: my, ox: x0 - 1, oy: my, d: 0 },
    { x: x0 + w - 1, y: my, ox: x0 + w, oy: my, d: 0 },
  ];
  let best: Door | undefined;
  for (const o of options) {
    if (!inMap(m, o.ox, o.oy) || occupied[idx(m, o.ox, o.oy)]) continue;
    const d = dist[idx(m, o.ox, o.oy)]!;
    if (d < 0) continue;
    if (!best || d < best.d) best = { ...o, d };
  }
  return best;
}

/** Caminho da porta até a rua, seguindo para o centro da vila. */
function roadFromDoor(m: LocalMap, occupied: Uint8Array, door: Door): void {
  // Caminho da porta até a rua, seguindo a distância decrescente.
  let px = door.ox;
  let py = door.oy;
  for (let guard = 0; guard < 200; guard++) {
    const i = idx(m, px, py);
    if (m.ground[i] === Chao.Rua) break;
    m.ground[i] = Chao.Rua;
    m.obj[i] = Obj.Nada;
    // Escolhe o vizinho mais perto da rua (desempate fixo pela ordem das direções).
    let next: [number, number] | undefined;
    let nd = Infinity;
    for (const [dx, dy] of DIRS4) {
      const nx = px + dx;
      const ny = py + dy;
      if (!inMap(m, nx, ny) || occupied[idx(m, nx, ny)]) continue;
      const g = m.ground[idx(m, nx, ny)];
      if (g === Chao.Rua) {
        next = [nx, ny];
        nd = -1;
        break;
      }
      if (g === Chao.Agua || g === Chao.Penhasco) continue;
      const ob = m.obj[idx(m, nx, ny)];
      if (ob === Obj.Rocha || ob === Obj.Minerio) continue;
      const d = Math.abs(nx - m.center.x) + Math.abs(ny - m.center.y);
      if (d < nd) {
        nd = d;
        next = [nx, ny];
      }
    }
    if (!next) break;
    [px, py] = next;
  }

}

function placeBuilding(m: LocalMap, occupied: Uint8Array, req: PlanRequest, x0: number, y0: number, w: number, h: number, door: Door): void {
  roadFromDoor(m, occupied, door);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) occupied[idx(m, x, y)] = 1;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const i = idx(m, x, y);
      const wall = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
      m.ground[i] = wall ? Chao.Parede : Chao.Piso;
      m.obj[i] = Obj.Nada;
    }
  }
  m.ground[idx(m, door.x, door.y)] = Chao.Porta;
  m.plans.push(furnish(req, x0, y0, w, h, { x: door.x, y: door.y }));
}

/** Móveis por tipo de construção. Coordenadas absolutas no mapa local. */
function furnish(req: PlanRequest, x0: number, y0: number, w: number, h: number, door: Point): BuildingPlan {
  const ix = x0 + 1;
  const iy = y0 + 1;
  const iw = w - 2;
  const ih = h - 2;
  const furniture: Furniture[] = [];
  const beds: Point[] = [];
  // Lado da parede oposta à porta: os móveis ficam longe da entrada.
  const doorBottom = door.y === y0 + h - 1;
  const backY = doorBottom ? iy : iy + ih - 1;
  const frontY = doorBottom ? iy + ih - 1 : iy;
  let spot: Point = { x: ix + (iw >> 1), y: iy + (ih >> 1) };
  if (req.kind === 'casa' || req.kind === 'solar') {
    for (let i = 0; i < Math.min(req.kind === 'solar' ? 2 : 4, iw - 1); i++) {
      beds.push({ x: ix + i, y: backY });
      furniture.push({ k: 'cama', x: ix + i, y: backY });
    }
    furniture.push({ k: 'lareira', x: ix + iw - 1, y: backY });
    furniture.push({ k: 'mesa', x: ix + iw - 2, y: frontY === backY ? backY : (backY + frontY) >> 1 });
    spot = { x: ix + 1, y: (backY + frontY) >> 1 };
    if (req.kind === 'solar') {
      // Solar: mais espaço, estantes e baús.
      furniture.push({ k: 'prateleira', x: ix + 2, y: backY }, { k: 'prateleira', x: ix + 3, y: backY });
      furniture.push({ k: 'caixote', x: ix, y: frontY }, { k: 'barril', x: ix + iw - 1, y: frontY });
    }
  } else if (req.kind === 'cadeia') {
    // Celas no fundo (catres), um banco para o carcereiro perto da porta.
    for (let i = 0; i < iw; i++) {
      beds.push({ x: ix + i, y: backY });
      furniture.push({ k: 'cama', x: ix + i, y: backY });
    }
    furniture.push({ k: 'banco', x: ix, y: frontY });
    spot = { x: ix + (iw >> 1), y: frontY };
  } else if (req.kind === 'oficina') {
    const sx = ix + (iw >> 1);
    furniture.push({ k: 'estacao', x: sx, y: backY });
    furniture.push({ k: 'bancada', x: ix, y: backY });
    furniture.push({ k: 'caixote', x: ix + iw - 1, y: backY });
    furniture.push({ k: 'barril', x: ix + iw - 1, y: frontY });
    spot = { x: sx, y: backY + (doorBottom ? 1 : -1) };
  } else if (req.kind === 'taverna') {
    // Balcão no fundo, barris nos cantos; mesas com bancos no meio.
    for (let i = 1; i < iw - 1; i++) furniture.push({ k: 'balcao', x: ix + i, y: backY });
    furniture.push({ k: 'barril', x: ix, y: backY }, { k: 'barril', x: ix + iw - 1, y: backY });
    const dir = doorBottom ? 1 : -1;
    for (let r = 1; r < ih - 1; r++) {
      const y = backY + dir * r;
      for (let i = 0; i < iw; i++) {
        if (i % 3 === 1) furniture.push({ k: 'mesa', x: ix + i, y });
        else {
          furniture.push({ k: 'banco', x: ix + i, y });
          beds.push({ x: ix + i, y });
        }
      }
    }
    spot = { x: ix + (iw >> 1), y: backY + dir };
  } else if (req.kind === 'capela') {
    // Altar no fundo, no meio; fileiras de bancos de frente para ele, com corredor central.
    const dir = doorBottom ? 1 : -1;
    const mid = ix + (iw >> 1);
    furniture.push({ k: 'altar', x: mid, y: backY });
    furniture.push({ k: 'castical', x: mid - 1, y: backY }, { k: 'castical', x: mid + 1, y: backY });
    for (let r = 2; r < ih; r++) {
      const y = backY + dir * r;
      for (let x = ix; x < ix + iw; x++) {
        if (x === mid) continue;
        furniture.push({ k: 'banco', x, y });
        beds.push({ x, y });
      }
    }
    spot = { x: mid, y: backY + dir };
  } else {
    for (let i = 0; i < iw; i++) {
      if (i === iw >> 1) continue;
      furniture.push({ k: 'prateleira', x: ix + i, y: backY });
    }
    furniture.push({ k: 'caixote', x: ix, y: frontY }, { k: 'caixote', x: ix + iw - 1, y: frontY }, { k: 'barril', x: ix, y: (backY + frontY) >> 1 });
    spot = { x: ix + (iw >> 1), y: (backY + frontY) >> 1 };
  }
  const plan: BuildingPlan = { kind: req.kind, x: x0, y: y0, w, h, door, spot, beds, furniture };
  if (req.profession) plan.profession = req.profession;
  return plan;
}

// ---------- Passagem ----------

function tileCost(m: LocalMap, i: number): number {
  const g = m.ground[i];
  const o = m.obj[i];
  if (g === Chao.Agua || g === Chao.Penhasco || g === Chao.Parede || o === Obj.Rocha || o === Obj.Minerio || o === Obj.Poco) return 0;
  if (g === Chao.Rua || g === Chao.Piso || g === Chao.Porta) return 7;
  if (o === Obj.Arvore) return 16;
  if (g === Chao.Mata || g === Chao.Lavoura || o === Obj.Arbusto) return 12;
  return 10;
}

function computeCost(m: LocalMap): void {
  for (let i = 0; i < m.size * m.size; i++) m.cost[i] = tileCost(m, i);
}

/** Tile da borda do mapa mais perto do centro (a pé), por onde se sai do vilarejo. */
function findExit(m: LocalMap): Point {
  const dist = distanceField(m, m.center);
  const L = m.size;
  let best: Point = m.center;
  let bd = Infinity;
  for (let k = 0; k < L; k++) {
    for (const [x, y] of [[k, 0], [k, L - 1], [0, k], [L - 1, k]] as const) {
      const d = dist[idx(m, x, y)]!;
      if (d >= 0 && d < bd) {
        bd = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Tiles-alvo de cada local de coleta (árvore, rocha com minério, lavoura...). */
export function matchesLocalTile(m: LocalMap, i: number, local: Local): boolean {
  const g = m.ground[i];
  const o = m.obj[i];
  switch (local) {
    case 'planicie': return g === Chao.Lavoura;
    case 'campo': return g === Chao.Grama && o === Obj.Nada;
    case 'floresta': return o === Obj.Arvore;
    case 'areia': return g === Chao.Areia && o === Obj.Nada;
    case 'minerio': return o === Obj.Minerio;
    case 'pedreira': return o === Obj.Rocha;
  }
}

/** Distância em passos de cada tile até um ponto (-1 = inalcançável). */
export function distanceField(m: LocalMap, from: Point): Int32Array {
  const L = m.size;
  const dist = new Int32Array(L * L).fill(-1);
  const start = idx(m, from.x, from.y);
  dist[start] = 0;
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const x = i % L;
    const y = (i / L) | 0;
    for (const [dx, dy] of DIRS4) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inMap(m, nx, ny)) continue;
      const ni = ny * L + nx;
      if (dist[ni] !== -1 || m.cost[ni] === 0) continue;
      dist[ni] = dist[i]! + 1;
      queue.push(ni);
    }
  }
  return dist;
}

/** Vizinhos ortogonais transitáveis de um tile (para ficar ao lado de árvores e rochas). */
export function standTiles(m: LocalMap, i: number): number[] {
  const x = i % m.size;
  const y = (i / m.size) | 0;
  const out: number[] = [];
  if (m.cost[i]! > 0) out.push(i);
  for (const [dx, dy] of DIRS4) {
    const nx = x + dx;
    const ny = y + dy;
    if (inMap(m, nx, ny) && m.cost[idx(m, nx, ny)]! > 0) out.push(idx(m, nx, ny));
  }
  return out;
}

/** Onde o n-ésimo morador de uma casa dorme e descansa: uma cama, ou o chão quando faltam camas. */
export function restSpot(plan: BuildingPlan, n: number): Point {
  if (n < plan.beds.length) return plan.beds[n]!;
  const ix = plan.x + 1;
  const iy = plan.y + 1;
  const iw = plan.w - 2;
  const ih = plan.h - 2;
  const k = n - plan.beds.length;
  return { x: ix + (k % iw), y: iy + ih - 1 - (Math.floor(k / iw) % ih) };
}
