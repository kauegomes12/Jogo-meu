/** Estado inicial: escolhe o local do vilarejo, monta as construções e gera os civis. */
import { computeMods } from './context';
import type { GameData } from './data/load';
import { LOCAIS, type LinguaDef, type TracoDef } from './data/schema';
import { createRng, chance, nextFloat, nextInt, pick, pickWeighted, shuffle, type RngState } from './rng';
import { distanceField, generateLocalMap, localMapAt, mapQuality, matchesLocalTile, restSpot, standTiles, type LocalMap, type Point } from './local';
import { rankVillageSites } from './site';
import type { World } from './world';
import { countFolk, newFamily } from './family';
import { firstName, languageOf, placeName, surname as surnameIn } from './names';
import type { Building, Civ, Settlement, SimState, Stock } from './types';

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

function pickTraits(rng: RngState, data: GameData, povo: string): string[] {
  const culture = data.povo.get(povo)?.cultura ?? {};
  const chosen: TracoDef[] = [];
  const ok = (t: TracoDef) =>
    !chosen.some((c) => c.id === t.id || c.incompativel.includes(t.id) || t.incompativel.includes(c.id));
  const draw = (cat: TracoDef['categoria']) => {
    const pool = data.tracos.filter((t) => t.categoria === cat && ok(t));
    const t = pickWeighted(rng, pool, (x) => x.peso * (cat === 'personalidade' ? culture[x.id] ?? 1 : 1));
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

/** Um vilarejo planejado na fundação do mundo: mapa de perto, povo, moradores e se é capital. */
export interface PlannedVillage {
  map: LocalMap;
  key: string;
  povo: string;
  pop: number;
  capital: boolean;
}

/**
 * Como o mundo começa: cada povo funda a capital no melhor lugar livre, longe dos outros povos;
 * depois, se a terra der, mais vilarejos perto da capital. Quantos vilarejos há depende do terreno.
 * O primeiro vilarejo é sempre o do primeiro povo, no lugar de sempre (mesma chave do mapa = seed).
 */
export function planWorld(world: World, data: GameData, seed: string): PlannedVillage[] {
  const cfg = data.mundo.reinos;
  const rng = createRng('reinos:' + seed);
  const ranked = rankVillageSites(world, data, 60);
  const top = ranked[0]?.score ?? 0;
  const cands = ranked.filter((c) => c.score >= top - cfg.margemNota);
  const out: PlannedVillage[] = [];
  const far = (x: number, y: number, d: number, pred: (p: PlannedVillage) => boolean = () => true) =>
    out.every((p) => !pred(p) || (p.map.worldX - x) ** 2 + (p.map.worldY - y) ** 2 >= d * d);
  const tryAt = (site: { x: number; y: number }, povo: string, pop: number, capital: boolean): boolean => {
    if (!far(site.x, site.y, cfg.distanciaMinima)) return false;
    const key = `${seed}#${out.length}`;
    const map = localMapAt(world, data, key, site, pop);
    if (!mapQuality(map, data).ok) return false;
    out.push({ map, key, povo, pop, capital });
    return true;
  };
  const capitals = new Map<string, PlannedVillage>();
  data.povos.forEach((p, i) => {
    if (i === 0) {
      const map = generateLocalMap(world, data, seed);
      out.push({ map, key: seed, povo: p.id, pop: data.config.populacao.inicial, capital: true });
      capitals.set(p.id, out[0]!);
      return;
    }
    for (const c of cands) {
      if (!far(c.x, c.y, cfg.distanciaPovos, (o) => o.povo !== p.id)) continue;
      if (tryAt(c, p.id, data.config.populacao.inicial, true)) {
        capitals.set(p.id, out[out.length - 1]!);
        break;
      }
    }
  });
  for (let k = 0; k < cfg.vilasExtras; k++) {
    for (const p of data.povos) {
      const cap = capitals.get(p.id);
      if (!cap) continue;
      for (const c of cands) {
        if ((c.x - cap.map.worldX) ** 2 + (c.y - cap.map.worldY) ** 2 > cfg.raioReino ** 2) continue;
        if (!far(c.x, c.y, cfg.distanciaPovos, (o) => o.povo !== p.id)) continue;
        if (tryAt(c, p.id, nextInt(rng, cfg.populacaoVila[0], cfg.populacaoVila[1]), false)) break;
      }
    }
  }
  return out;
}

/** Estado vazio do mundo (sem vilarejos). */
export function createEmptyState(seed: string, data: GameData): SimState {
  return {
    version: 10, seed, tick: Math.round(data.config.tempo.horaAcordar * data.config.tempo.ticksPorDia), rng: createRng('sim:' + seed), nextId: 1,
    settlements: [], realms: [], buildings: [], civs: [], families: [], moneyIn: 0, moneyOut: 0, events: [],
    eventCount: 0, eventsByType: {}, produced: {}, obras: [], carts: [], roads: [], commandLog: [],
  };
}

/**
 * Funda um vilarejo no mapa de perto `local` (gerado com a chave `mapKey`): construções, senhor,
 * famílias, ofícios e o estoque inicial da feira. Devolve o vilarejo novo.
 */
/** Nome de lugar na língua do povo, sem repetir o de outro vilarejo do mundo. */
function uniquePlaceName(state: SimState, rng: RngState, lang: LinguaDef): string {
  const used = new Set(state.settlements.map((s) => s.name));
  let name = placeName(rng, lang);
  for (let i = 0; i < 30 && used.has(name); i++) name = placeName(rng, lang);
  for (let n = 2; used.has(name); n++) name = `${name.replace(/ \d+$/, '')} ${n}`;
  return name;
}

export interface FoundOptions {
  /** Multiplica o estoque inicial da feira e o cofre do senhor (aldeia pequena começa com menos). */
  scale?: number;
  /** Para quantos moradores a vila foi planejada (casas e ofícios); padrão: `pop`. Os que faltam chegam depois. */
  planPop?: number;
}

export function foundVillage(state: SimState, data: GameData, local: LocalMap, mapKey: string, povo: string, pop: number, opts: FoundOptions = {}): Settlement {
  const scale = opts.scale ?? 1;
  const planPop = opts.planPop ?? pop;
  const rng = state.rng;
  const lang = languageOf(data, povo);
  const cfg = data.config;
  const d = cfg.dinheiro;
  const newId = () => state.nextId++;
  const first = state.buildings.length;
  const sId = newId();

  // Uma construção no estado para cada planta da vila (mesma ordem).
  local.plans.forEach((p, plan) => {
    const b: Building = { id: newId(), kind: p.kind, settlement: sId, plan, residents: [], fuel: 0, ash: 0 };
    if (p.profession) b.profession = p.profession;
    if (p.kind === 'casa') {
      b.fuel = cfg.economia.combustivelInicialCasa;
      b.comfort = Math.floor(nextFloat(rng) * 3);
    } else if (p.kind === 'solar') {
      b.fuel = cfg.economia.combustivelInicialCasa * 2;
      b.comfort = cfg.conforto.moveisPorCasa;
    }
    state.buildings.push(b);
  });
  const mine = state.buildings.slice(first);
  const store = mine.find((b) => b.kind === 'armazem')!;
  const solar = mine.find((b) => b.kind === 'solar')!;
  const housesList = mine.filter((b) => b.kind === 'casa');

  const settlement: Settlement = {
    id: sId,
    name: uniquePlaceName(state, rng, lang),
    x: local.worldX,
    y: local.worldY,
    povo,
    folk: {},
    mapKey,
    lord: 0,
    realm: 0,
    planPop,
    taxMark: 0,
    pressure: 0,
    felled: [],
    storehouse: store.id,
    stock: {},
    premium: {},
    lots: {},
    prices: {},
    medianWealth: 0,
    targets: {},
    shortage: {},
    sites: findSites(data, local, local.plans[store.plan]!.spot),
    workers: {},
    lastShortageEvent: {},
    earnings: {},
    policy: { feira: 1, talha: 1, dizimo: 1 },
    policyByPlayer: {},
    policyChanged: 0,
    ledger: {},
    occupation: {},
    occ: { busy: {}, staff: {} },
  };
  state.settlements.push(settlement);

  // O senhor da vila e a sua família (por enquanto, só ele) moram no solar.
  const lordProf = data.profissoes.find((p) => p.tags.includes('nobre'));
  const usedNames = new Set<string>(state.civs.map((c) => c.name));
  const lordFam = newFamily(state, undefined, sId, `de ${settlement.name}`, solar.id, Math.round(d.dinheiroSenhor * scale));
  lordFam.lord = true;
  settlement.lord = lordFam.id;
  solar.owner = lordFam.id;
  store.owner = lordFam.id;
  for (const b of mine) if (b.kind === 'cadeia') b.owner = lordFam.id;

  // Pessoas: traços primeiro, depois ofícios que cada uma aceita.
  // Ofícios: os da tabela, menos os de coleta sem lugar para coletar neste mapa e os que pedem
  // mais gente do que a vila tem (aldeia pequena: só o essencial).
  const n = pop;
  const weights: Record<string, number> = {};
  for (const [prof, w] of Object.entries(cfg.populacao.profissoesIniciais)) {
    const def = data.profissao.get(prof);
    const local = def?.local;
    if ((!local || (settlement.sites[local]?.length ?? 0) > 0) && (def?.populacaoMinima ?? 0) <= planPop) weights[prof] = w;
  }
  const alloc = allocate(weights, n);
  // Vilarejo pequeno: a proporção pode zerar o padre ou o curandeiro; tira um do ofício mais cheio.
  for (const prof of cfg.populacao.profissoesGarantidas) {
    if (alloc.includes(prof) || !(prof in weights)) continue;
    const count = (k: string) => alloc.filter((x) => x === k).length;
    const most = Object.keys(weights).reduce((a, b) => (count(b) > count(a) ? b : a));
    alloc[alloc.indexOf(most)] = prof;
  }
  const pool = shuffle(rng, alloc);
  const people: Person[] = [];
  for (let i = 0; i < n; i++) people.push(rollPerson(rng, data, usedNames, povo));

  // Famílias de tamanho sorteado, cada uma na sua casa; se as casas acabarem, o resto se espreme nas existentes.
  const order = shuffle(rng, people.map((_, i) => i));
  const [minH, maxH] = cfg.populacao.moradoresPorCasa;
  const famOf: number[] = new Array(n);
  const surnames = new Set<string>();
  let hi = 0;
  for (let i = 0; i < order.length; ) {
    const size = Math.min(order.length - i, nextInt(rng, minH, maxH));
    const house = housesList[hi % housesList.length]!;
    hi++;
    let surname = surnameIn(rng, lang);
    for (let t = 0; t < 20 && surnames.has(surname); t++) surname = surnameIn(rng, lang);
    surnames.add(surname);
    const fam = newFamily(state, undefined, sId, surname, house.id, nextInt(rng, d.dinheiroFamilia[0], d.dinheiroFamilia[1]) + d.dinheiroPorPessoa * size);
    house.owner = fam.id;
    for (let k = 0; k < size; k++) {
      const pi = order[i + k]!;
      famOf[pi] = fam.id;
      people[pi] = { ...people[pi]!, name: nameWithSurname(rng, data, people[pi]!, surname, usedNames) };
    }
    i += size;
  }
  for (const h of housesList) h.owner ??= lordFam.id;

  const place = (civ: Civ, house: Building) => {
    house.residents.push(civ.id);
    const spot = restSpot(local.plans[house.plan]!, house.residents.length - 1);
    civ.x = spot.x + 0.5;
    civ.y = spot.y + 0.5;
    state.civs.push(civ);
  };
  if (lordProf) {
    const lp = rollPerson(rng, data, usedNames, povo);
    lp.name = `${lp.first} ${lordFam.name}`;
    const lord = createCiv(state, data, rng, { ...lp, profession: lordProf.id }, sId, solar.id, lordFam.id);
    lordFam.members.push(lord.id);
    place(lord, solar);
  }
  for (let i = 0; i < n; i++) {
    const p = people[i]!;
    let pi = pool.findIndex((prof) => !refuses(data, p.traits, prof));
    if (pi < 0) pi = 0;
    const profession = pool.splice(pi, 1)[0] ?? data.profissoes[0]!.id;
    const fam = state.families.find((f) => f.id === famOf[i])!;
    const civ = createCiv(state, data, rng, { ...p, profession }, sId, fam.house, fam.id);
    fam.members.push(civ.id);
    place(civ, state.buildings.find((b) => b.id === fam.house)!);
  }

  // Donos: cada oficina é de uma família do ofício (o mestre); a taverna, de um cervejeiro.
  const famOfProfession = (prof: string) =>
    state.civs.find((c) => c.settlement === sId && c.profession === prof && !famIsLord(state, c.family))?.family;
  const families = state.families.filter((f) => f.settlement === sId);
  for (const b of mine) {
    if (b.kind === 'oficina' && b.profession) {
      b.owner = famOfProfession(b.profession) ?? lordFam.id;
      const master = state.families.find((f) => f.id === b.owner)!;
      if (!master.lord) master.money += d.dinheiroMestre;
    } else if (b.kind === 'taverna') {
      const brewer = data.receitas.find((r) => r.saidas.cerveja)?.profissao;
      b.owner = (brewer ? famOfProfession(brewer) : undefined) ?? pick(rng, families.filter((f) => !f.lord)).id;
    }
  }

  // Despensas: alguns dias de comida e um pouco de sabão em casa; o resto é do senhor, à venda na feira.
  const stock: Stock = {};
  for (const [k, q] of Object.entries(cfg.economia.estoqueInicial)) stock[k] = Math.floor(q * scale);
  const foodItem = data.itens.filter((it) => it.categoria === 'comida' && (stock[it.id] ?? 0) > 0)
    .sort((a, b) => (stock[b.id] ?? 0) - (stock[a.id] ?? 0))[0];
  const fome = data.necessidade.get('fome');
  for (const fam of families) {
    let nut = 0;
    for (const id of fam.members) {
      const m = computeMods(state.civs.find((c) => c.id === id)!.traits, data);
      nut += (fome?.decaimentoPorDia ?? 1) * (m.decay.fome ?? 1) * (m.consume.fome ?? 1) * d.diasComidaInicial;
    }
    if (foodItem) {
      const q = Math.min(stock[foodItem.id] ?? 0, Math.ceil(nut / (foodItem.nutricao ?? 1)));
      fam.stock[foodItem.id] = q;
      stock[foodItem.id] = (stock[foodItem.id] ?? 0) - q;
    }
    const soap = Math.min(stock.sabao ?? 0, fam.members.length);
    if (soap > 0) {
      fam.stock.sabao = soap;
      stock.sabao! -= soap;
    }
  }
  for (const k of Object.keys(stock)) {
    if (stock[k]! <= 0) continue;
    settlement.lots[k] = [{ f: lordFam.id, q: stock[k]!, t: state.tick }];
    settlement.stock[k] = stock[k]!;
  }
  settlement.folk = countFolk(state, sId);
  return settlement;
}

function famIsLord(state: SimState, id: number): boolean {
  return state.families.find((f) => f.id === id)?.lord === true;
}

/** Nome da pessoa com o sobrenome da família (troca o primeiro nome se já houver alguém igual). */
function nameWithSurname(rng: RngState, data: GameData, p: Person, surname: string, used: Set<string>): string {
  used.delete(p.name);
  let first = p.first;
  let name = `${first} ${surname}`;
  for (let t = 0; t < 20 && used.has(name); t++) {
    first = firstName(rng, languageOf(data, p.povo), p.sex);
    name = `${first} ${surname}`;
  }
  used.add(name);
  return name;
}

export interface Person {
  traits: string[];
  povo: string;
  sex: 'm' | 'f';
  first: string;
  name: string;
}

/** Sorteia nome, sexo e traços de uma pessoa nova (nome sem repetir os de quem já existe). */
export function rollPerson(rng: RngState, data: GameData, usedNames: Set<string>, povo: string): Person {
  const lang = languageOf(data, povo);
  const sex: 'm' | 'f' = chance(rng, 0.5) ? 'm' : 'f';
  let name = '';
  let first = '';
  for (let tries = 0; tries < 30; tries++) {
    first = firstName(rng, lang, sex);
    name = `${first} ${surnameIn(rng, lang)}`;
    if (!usedNames.has(name)) break;
  }
  usedNames.add(name);
  return { traits: pickTraits(rng, data, povo), povo, sex, first, name };
}

/** Monta um civil (paixão, perícias, necessidades, posses). Não o coloca em casa nem no estado. */
export function createCiv(
  state: SimState, data: GameData, rng: RngState,
  p: { traits: string[]; povo: string; sex: 'm' | 'f'; name: string; profession: string }, settlement: number, home: number, family: number,
): Civ {
  const cfg = data.config;
  const profession = p.profession;
  const accepted = data.profissoes.filter((x) => !refuses(data, p.traits, x.id) && !x.tags.includes('cargo'));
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
    id: state.nextId++, name: p.name, sex: p.sex, povo: p.povo, settlement, home, alive: true,
    x: 0, y: 0, profession, passion, traits: p.traits, skills, needs, health: 1,
    family, carried: {}, possessions, task: null, lastEvent: {}, flags: {},
    mood: cfg.humor.base + mods.moodBase, memories: [], ties: [],
  };
}
