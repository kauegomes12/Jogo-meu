/** Estado inicial: escolhe o local do vilarejo, monta as construções e gera os civis. */
import { computeMods } from './context';
import type { GameData } from './data/load';
import { LOCAIS, type TracoDef } from './data/schema';
import { createRng, chance, nextFloat, nextInt, pick, pickWeighted, shuffle, type RngState } from './rng';
import type { Building, Civ, Settlement, SimState } from './types';
import { Biome, clearLine, isBlocking, matchesLocal, type World } from './world';

interface Site {
  x: number;
  y: number;
  score: number;
}

/**
 * Nota de um local para fundar um vilarejo: terra fértil e floresta por perto, todos os
 * recursos alcançáveis, água doce ao lado. (A mesma função servirá aos colonos na Fatia 4.)
 */
export function scoreSite(world: World, data: GameData, cx: number, cy: number): number {
  const v = data.mundo.vilarejo;
  const ci = cy * world.width + cx;
  const b = world.biome[ci];
  if (b !== Biome.Planicie && b !== Biome.Campo) return -Infinity;
  const R = v.raioRecursos;
  const nearest: Record<string, number> = {};
  let fertile = 0;
  let forest = 0;
  let water = false;
  let blockedCore = 0;
  for (let dy = -R; dy <= R; dy++) {
    const y = cy + dy;
    if (y < 0 || y >= world.height) continue;
    for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx;
      if (x < 0 || x >= world.width) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 > R * R) continue;
      const i = y * world.width + x;
      const bi = world.biome[i];
      if (d2 <= v.raioNucleo * v.raioNucleo && isBlocking(world, i)) blockedCore++;
      if (d2 <= v.raioCampos * v.raioCampos) {
        if (bi === Biome.Planicie) fertile++;
        if (bi === Biome.Floresta) forest++;
      }
      if (d2 <= 9 && bi === Biome.Agua) water = true;
      for (const l of LOCAIS) {
        if (matchesLocal(world, i, l) && (nearest[l] === undefined || d2 < nearest[l]!)) nearest[l] = d2;
      }
    }
  }
  let score = 0;
  for (const l of LOCAIS) {
    const d2 = nearest[l];
    if (d2 === undefined) score -= 10;
    else score += 2 - Math.sqrt(d2) / R;
  }
  score += Math.min(fertile, 200) / 50 + Math.min(forest, 120) / 60 + (water ? 1.5 : 0) - blockedCore * 0.2;
  return score;
}

export function chooseVillageSite(world: World, data: GameData): Site {
  const margin = data.mundo.vilarejo.margemBorda;
  let best: Site = { x: world.width >> 1, y: world.height >> 1, score: -Infinity };
  for (let y = margin; y < world.height - margin; y += 6) {
    for (let x = margin; x < world.width - margin; x += 6) {
      const sc = scoreSite(world, data, x, y);
      if (sc > best.score) best = { x, y, score: sc };
    }
  }
  return best;
}

/** Tiles de cada local de coleta, alcançáveis em linha reta, do mais perto ao mais longe. */
export function findSites(world: World, data: GameData, cx: number, cy: number): Record<string, number[]> {
  const v = data.mundo.vilarejo;
  const out: Record<string, number[]> = {};
  for (const l of LOCAIS) {
    const R = l === 'planicie' ? v.raioCampos : v.raioRecursos;
    const minD2 = v.raioNucleo * v.raioNucleo;
    const found: { i: number; d2: number }[] = [];
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 > R * R || d2 <= minD2) continue;
        const i = y * world.width + x;
        if (!matchesLocal(world, i, l)) continue;
        found.push({ i, d2 });
      }
    }
    found.sort((a, b) => a.d2 - b.d2 || a.i - b.i);
    const list: number[] = [];
    for (const f of found) {
      if (list.length >= v.sitiosPorLocal) break;
      if (clearLine(world, cx, cy, f.i % world.width, Math.floor(f.i / world.width))) list.push(f.i);
    }
    out[l] = list;
  }
  return out;
}

function coreTiles(world: World, cx: number, cy: number, radius: number): { x: number; y: number }[] {
  const tiles: { x: number; y: number; d2: number }[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const d2 = dx * dx + dy * dy;
      if (d2 > radius * radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (isBlocking(world, y * world.width + x)) continue;
      // Deixa ruas: só tiles de paridade par (exceto o centro).
      if (d2 > 0 && ((dx + dy) & 1) !== 0) continue;
      tiles.push({ x, y, d2 });
    }
  }
  tiles.sort((a, b) => a.d2 - b.d2 || a.y - b.y || a.x - b.x);
  return tiles;
}

function pickTraits(rng: RngState, data: GameData): string[] {
  const chosen: TracoDef[] = [];
  const ok = (t: TracoDef) =>
    !chosen.some((c) => c.id === t.id || c.incompativel.includes(t.id) || t.incompativel.includes(c.id));
  const draw = (cat: TracoDef['categoria']) => {
    const pool = data.tracos.filter((t) => t.categoria === cat && ok(t));
    const t = pickWeighted(rng, pool, (x) => x.peso);
    if (t) chosen.push(t);
  };
  draw('defeito');
  for (let i = 0; i < data.config.populacao.tracosPersonalidade; i++) draw('personalidade');
  if (chance(rng, data.config.populacao.chanceCondicao)) draw('condicao');
  return chosen.map((t) => t.id);
}

function refuses(data: GameData, traits: string[], profession: string): boolean {
  const p = data.profissao.get(profession);
  if (!p) return true;
  return computeMods(traits, data).refuse.some((tag) => p.tags.includes(tag));
}

/** Distribui `n` vagas pelos pesos (maiores restos). */
function allocate(weights: Record<string, number>, n: number): string[] {
  const keys = Object.keys(weights);
  const sum = keys.reduce((a, k) => a + weights[k]!, 0) || 1;
  const exact = keys.map((k) => ({ k, v: (weights[k]! / sum) * n }));
  const out: string[] = [];
  for (const e of exact) for (let i = 0; i < Math.floor(e.v); i++) out.push(e.k);
  const rest = exact.slice().sort((a, b) => b.v - Math.floor(b.v) - (a.v - Math.floor(a.v)) || (a.k < b.k ? -1 : 1));
  for (let i = 0; out.length < n; i++) out.push(rest[i % rest.length]!.k);
  return out;
}

export function createInitialState(seed: string, data: GameData, world: World): SimState {
  const rng = createRng('sim:' + seed);
  const cfg = data.config;
  const state: SimState = {
    version: 1, seed, tick: 0, rng, nextId: 1, settlements: [], buildings: [], civs: [], events: [],
    eventCount: 0, eventsByType: {}, produced: {}, commandLog: [],
  };
  const newId = () => state.nextId++;

  const site = chooseVillageSite(world, data);
  const sId = newId();
  const tiles = coreTiles(world, site.x, site.y, data.mundo.vilarejo.raioNucleo + 2);
  let ti = 0;
  const nextTile = () => {
    const t = tiles[ti++];
    if (!t) throw new Error('Sem espaço para construções no vilarejo');
    return t;
  };
  const building = (kind: Building['kind'], profession?: string): Building => {
    const t = nextTile();
    const b: Building = { id: newId(), kind, settlement: sId, x: t.x, y: t.y, residents: [], fuel: 0, ash: 0 };
    if (profession) b.profession = profession;
    state.buildings.push(b);
    return b;
  };

  const store = building('armazem');
  for (const p of data.profissoes) if (!p.local) building('oficina', p.id);

  const settlement: Settlement = {
    id: sId,
    name: pick(rng, data.nomes.vilarejos),
    x: site.x,
    y: site.y,
    storehouse: store.id,
    stock: { ...cfg.economia.estoqueInicial },
    premium: {},
    targets: {},
    shortage: {},
    sites: findSites(world, data, site.x, site.y),
    workers: {},
    lastShortageEvent: {},
  };
  state.settlements.push(settlement);

  // Pessoas: traços primeiro, depois ofícios que cada uma aceita.
  const n = cfg.populacao.inicial;
  const pool = shuffle(rng, allocate(cfg.populacao.profissoesIniciais, n));
  const usedNames = new Set<string>();
  const people: { traits: string[]; sex: 'm' | 'f'; name: string }[] = [];
  for (let i = 0; i < n; i++) {
    const sex: 'm' | 'f' = chance(rng, 0.5) ? 'm' : 'f';
    let name = '';
    for (let tries = 0; tries < 30; tries++) {
      const first = pick(rng, sex === 'm' ? data.nomes.masculinos : data.nomes.femininos);
      name = `${first} ${pick(rng, data.nomes.sobrenomes)}`;
      if (!usedNames.has(name)) break;
    }
    usedNames.add(name);
    people.push({ traits: pickTraits(rng, data), sex, name });
  }

  // Casas.
  const order = shuffle(rng, people.map((_, i) => i));
  const [minH, maxH] = cfg.populacao.moradoresPorCasa;
  const homes: number[] = new Array(n);
  for (let i = 0; i < order.length; ) {
    const size = Math.min(order.length - i, nextInt(rng, minH, maxH));
    const house = building('casa');
    house.fuel = cfg.economia.combustivelInicialCasa;
    for (let k = 0; k < size; k++) homes[order[i + k]!] = house.id;
    i += size;
  }

  for (let i = 0; i < n; i++) {
    const p = people[i]!;
    let pi = pool.findIndex((prof) => !refuses(data, p.traits, prof));
    if (pi < 0) pi = 0;
    const profession = pool.splice(pi, 1)[0] ?? data.profissoes[0]!.id;
    const accepted = data.profissoes.filter((x) => !refuses(data, p.traits, x.id));
    const passion = chance(rng, cfg.populacao.chancePaixaoIgualProfissao) ? profession : pick(rng, accepted.length ? accepted : data.profissoes).id;
    const skills: Record<string, number> = {};
    for (const prof of data.profissoes) {
      const r = nextFloat(rng);
      skills[prof.id] = prof.id === profession ? 0.35 + 0.45 * r : prof.id === passion ? 0.1 + 0.15 * r : 0.08 * r;
    }
    const mods = computeMods(p.traits, data);
    const needs: Record<string, number> = {};
    for (const nd of data.necessidades) {
      if (nd.universal || mods.extraNeeds.includes(nd.id)) needs[nd.id] = 0.6 + 0.4 * nextFloat(rng);
    }
    needs.calor = 1;
    const possessions: Civ['possessions'] = [];
    const chancePosse = cfg.populacao.chancePosseInicial;
    for (const it of data.itens) {
      if (it.categoria === 'vestuario' && chance(rng, chancePosse[it.id] ?? 0)) {
        possessions.push({ item: it.id, dur: (it.durabilidade ?? 1) * (0.3 + 0.7 * nextFloat(rng)) });
      }
    }
    for (const req of mods.requires) {
      const it = data.item.get(req.item)!;
      if (chance(rng, chancePosse[req.item] ?? 0)) {
        possessions.push({ item: req.item, dur: (it.durabilidade ?? 1) * (0.3 + 0.7 * nextFloat(rng)) });
      }
    }
    const tool = data.profissao.get(profession)?.ferramenta;
    if (tool && chance(rng, chancePosse.ferramenta ?? 0)) {
      possessions.push({ item: tool, dur: (data.item.get(tool)!.durabilidade ?? 1) * (0.3 + 0.7 * nextFloat(rng)) });
    }
    const house = state.buildings.find((b) => b.id === homes[i])!;
    const civ: Civ = {
      id: newId(), name: p.name, sex: p.sex, settlement: sId, home: house.id, alive: true,
      x: house.x + 0.5, y: house.y + 0.5, profession, passion, traits: p.traits, skills, needs, health: 1,
      stash: { pao: 2 }, carried: {}, possessions, task: null, lastEvent: {}, flags: {},
    };
    house.residents.push(civ.id);
    state.civs.push(civ);
  }
  return state;
}
