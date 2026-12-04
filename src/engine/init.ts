/** Estado inicial: escolhe o local do vilarejo, monta as construções e gera os civis. */
import { computeMods } from './context';
import type { GameData } from './data/load';
import { LOCAIS, type TracoDef } from './data/schema';
import { createRng, chance, nextFloat, nextInt, pick, pickWeighted, shuffle, type RngState } from './rng';
import { distanceField, matchesLocalTile, restSpot, standTiles, type LocalMap, type Point } from './local';
import type { Building, Civ, Settlement, SimState } from './types';

/** Tiles de cada local de coleta no mapa local, alcançáveis a partir do armazém, do mais perto ao mais longe. */
export function findSites(data: GameData, local: LocalMap, from: Point): Record<string, number[]> {
  const dist = distanceField(local, from);
  const out: Record<string, number[]> = {};
  const N = local.size * local.size;
  for (const l of LOCAIS) {
    const found: { i: number; d: number }[] = [];
    for (let i = 0; i < N; i++) {
      if (!matchesLocalTile(local, i, l)) continue;
      let d = Infinity;
      for (const t of standTiles(local, i)) if (dist[t]! >= 0 && dist[t]! < d) d = dist[t]!;
      if (d < Infinity) found.push({ i, d });
    }
    found.sort((a, b) => a.d - b.d || a.i - b.i);
    out[l] = found.slice(0, data.mundo.local.sitiosPorLocal).map((f) => f.i);
  }
  return out;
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

export function createInitialState(seed: string, data: GameData, local: LocalMap): SimState {
  const rng = createRng('sim:' + seed);
  const cfg = data.config;
  const state: SimState = {
    version: 4, seed, tick: Math.round(data.config.tempo.horaAcordar * data.config.tempo.ticksPorDia), rng, nextId: 1, settlements: [], buildings: [], civs: [], events: [],
    eventCount: 0, eventsByType: {}, produced: {}, felled: [], commandLog: [],
  };
  const newId = () => state.nextId++;
  const sId = newId();

  // Uma construção no estado para cada planta da vila (mesma ordem).
  local.plans.forEach((p, plan) => {
    const b: Building = { id: newId(), kind: p.kind, settlement: sId, plan, residents: [], fuel: 0, ash: 0 };
    if (p.profession) b.profession = p.profession;
    if (p.kind === 'casa') {
      b.fuel = cfg.economia.combustivelInicialCasa;
      b.comfort = Math.floor(nextFloat(rng) * 3);
    }
    state.buildings.push(b);
  });
  const store = state.buildings.find((b) => b.kind === 'armazem')!;
  const housesList = state.buildings.filter((b) => b.kind === 'casa');

  const settlement: Settlement = {
    id: sId,
    name: pick(rng, data.nomes.vilarejos),
    x: local.worldX,
    y: local.worldY,
    storehouse: store.id,
    stock: { ...cfg.economia.estoqueInicial },
    premium: {},
    targets: {},
    shortage: {},
    sites: findSites(data, local, local.plans[store.plan]!.spot),
    workers: {},
    lastShortageEvent: {},
  };
  state.settlements.push(settlement);

  // Pessoas: traços primeiro, depois ofícios que cada uma aceita.
  const n = cfg.populacao.inicial;
  const pool = shuffle(rng, allocate(cfg.populacao.profissoesIniciais, n));
  const usedNames = new Set<string>();
  const people: { traits: string[]; sex: 'm' | 'f'; name: string }[] = [];
  for (let i = 0; i < n; i++) people.push(rollPerson(rng, data, usedNames));

  // Casas: famílias de tamanho sorteado; se as casas acabarem, o resto se espreme nas existentes.
  const order = shuffle(rng, people.map((_, i) => i));
  const [minH, maxH] = cfg.populacao.moradoresPorCasa;
  const homes: number[] = new Array(n);
  let hi = 0;
  for (let i = 0; i < order.length; ) {
    const size = Math.min(order.length - i, nextInt(rng, minH, maxH));
    const house = housesList[hi % housesList.length]!;
    hi++;
    for (let k = 0; k < size; k++) homes[order[i + k]!] = house.id;
    i += size;
  }

  for (let i = 0; i < n; i++) {
    const p = people[i]!;
    let pi = pool.findIndex((prof) => !refuses(data, p.traits, prof));
    if (pi < 0) pi = 0;
    const profession = pool.splice(pi, 1)[0] ?? data.profissoes[0]!.id;
    const house = state.buildings.find((b) => b.id === homes[i])!;
    const civ = createCiv(state, data, rng, { ...p, profession }, house.id);
    house.residents.push(civ.id);
    const spot = restSpot(local.plans[house.plan]!, house.residents.length - 1);
    civ.x = spot.x + 0.5;
    civ.y = spot.y + 0.5;
    state.civs.push(civ);
  }
  return state;
}

/** Sorteia nome, sexo e traços de uma pessoa nova (nome sem repetir os de quem já existe). */
export function rollPerson(rng: RngState, data: GameData, usedNames: Set<string>): { traits: string[]; sex: 'm' | 'f'; name: string } {
  const sex: 'm' | 'f' = chance(rng, 0.5) ? 'm' : 'f';
  let name = '';
  for (let tries = 0; tries < 30; tries++) {
    const first = pick(rng, sex === 'm' ? data.nomes.masculinos : data.nomes.femininos);
    name = `${first} ${pick(rng, data.nomes.sobrenomes)}`;
    if (!usedNames.has(name)) break;
  }
  usedNames.add(name);
  return { traits: pickTraits(rng, data), sex, name };
}

/** Monta um civil (paixão, perícias, necessidades, posses). Não o coloca em casa nem no estado. */
export function createCiv(
  state: SimState, data: GameData, rng: RngState,
  p: { traits: string[]; sex: 'm' | 'f'; name: string; profession: string }, home: number,
): Civ {
  const cfg = data.config;
  const profession = p.profession;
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
    if ((nd.universal || mods.extraNeeds.includes(nd.id)) && !mods.noNeeds.includes(nd.id)) needs[nd.id] = 0.6 + 0.4 * nextFloat(rng);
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
  return {
    id: state.nextId++, name: p.name, sex: p.sex, settlement: state.settlements[0]!.id, home, alive: true,
    x: 0, y: 0, profession, passion, traits: p.traits, skills, needs, health: 1,
    stash: { pao: 2 }, carried: {}, possessions, task: null, lastEvent: {}, flags: {},
    mood: cfg.humor.base + mods.moodBase, memories: [], ties: [],
  };
}
