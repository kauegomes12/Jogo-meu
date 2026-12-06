/**
 * Contexto de execução: dados, terreno e caches derivados do estado.
 * Nada aqui é estado do jogo; tudo pode ser reconstruído a partir de (seed, dados, estado).
 */
import type { Acao, ReceitaDef } from './data/schema';
import type { GameData } from './data/load';
import { buildLot, restSpot, type BuildingPlan, type LocalMap, type Point } from './local';
import type { Building, Civ, Family, Settlement, SimState } from './types';
import type { World } from './world';

/** Modificadores agregados dos traços de um civil. */
export interface Mods {
  prod: number;
  prodByTag: { tags: string[]; valor: number }[];
  decay: Record<string, number>;
  consume: Record<string, number>;
  extraNeeds: string[];
  weight: Partial<Record<Acao, number>>;
  refuse: string[];
  avoidOut: { need: string; below: number }[];
  requires: { item: string; multSem: number }[];
  health: number;
  speed: number;
  learn: number;
  wear: number;
  waste: number;
  pantryDays: number;
  hoardItems: number;
  durability: number;
  impulses: { acao: Acao; porDia: number }[];
  /** Pontos somados ao humor base, e os traços responsáveis (para a ficha). */
  moodBase: number;
  moodTraits: { trait: string; valor: number }[];
  /** Somado ao limiar de crise (positivo = perde a cabeça mais cedo). */
  crisisThreshold: number;
  crisisWeight: Record<string, number>;
  /** Necessidades que a pessoa não tem (ex.: cético e fé). */
  noNeeds: string[];
  /** Multiplicador da chance de uma conversa virar discussão. */
  quarrel: number;
  /** Multiplica o ganho que a pessoa exige para trocar de ofício (preguiçoso resiste, curioso topa). */
  careerResist: number;
  /** Se for o senhor: níveis a mais nos impostos e no dízimo, e multiplicador da esmola. */
  lord: { imposto: number; dizimo: number; esmola: number };
  /** Se for guarda: chance de fingir que não viu e de aceitar suborno. */
  guard: { ignora: number; suborno: number };
  /** Desconfiança de estrangeiros: humor perdido com o vilarejo todo de fora e quanto briga mais com eles. */
  xeno: { humor: number; discussao: number };
}

/** O que cada vilarejo tem fora do estado: o mapa de perto e um espelho das árvores derrubadas. */
export interface Place {
  local: LocalMap;
  /** Tiles com árvore derrubada (espelho de settlement.felled, para consulta rápida). */
  felled: Set<number>;
}

export interface Ctx {
  data: GameData;
  world: World;
  /** Mapa de perto e caches de cada vilarejo, por id. */
  places: Map<number, Place>;
  settlementById: Map<number, Settlement>;
  civById: Map<number, Civ>;
  buildingById: Map<number, Building>;
  familyById: Map<number, Family>;
  mods: Map<number, Mods>;
  /** Preço base de cada item (horas de trabalho das receitas + insumos), em moedas. */
  basePrice: Map<string, number>;
  /** Caminhos no mundo entre pares de vilarejos (calculados na primeira viagem; derivados do terreno). */
  routes: Map<string, { path: number[]; cost: number }>;
}

/** Casa de morar (casa comum ou o solar do senhor). */
export function isHome(b: Building): boolean {
  return b.kind === 'casa' || b.kind === 'solar';
}

/**
 * Preço base: o custo de fazer uma unidade, contando as horas de trabalho (salário-hora)
 * e o preço base dos insumos. Subprodutos (ex.: cinza) valem pouco.
 */
export function computeBasePrices(data: GameData): Map<string, number> {
  const wage = data.config.dinheiro.salarioHora;
  const base = new Map<string, number>();
  for (let pass = 0; pass < 12; pass++) {
    for (const r of data.receitas) {
      const out = Object.keys(r.saidas)[0]!;
      let cost = r.horas * wage;
      let known = true;
      for (const [inp, q] of Object.entries(r.entradas)) {
        const p = base.get(inp);
        if (p === undefined) known = false;
        else cost += p * q;
      }
      if (!known) continue;
      const unit = cost / r.saidas[out]!;
      const cur = base.get(out);
      if (cur === undefined || unit < cur) base.set(out, unit);
    }
  }
  for (const it of data.itens) base.set(it.id, Math.max(1, Math.round((base.get(it.id) ?? 1) * 100) / 100));
  return base;
}

export function computeMods(traits: string[], data: GameData): Mods {
  const m: Mods = {
    prod: 1, prodByTag: [], decay: {}, consume: {}, extraNeeds: [], weight: {}, refuse: [], avoidOut: [],
    requires: [], health: 1, speed: 1, learn: 1, wear: 1, waste: 0,
    pantryDays: data.config.economia.despensaDias, hoardItems: 0, durability: 1, impulses: [],
    moodBase: 0, moodTraits: [], crisisThreshold: 0, crisisWeight: {},
    noNeeds: [], quarrel: 1, careerResist: 1,
    lord: { imposto: 0, dizimo: 0, esmola: 1 }, guard: { ignora: 0, suborno: 0 }, xeno: { humor: 0, discussao: 1 },
  };
  for (const tid of traits) {
    const t = data.traco.get(tid);
    if (!t) continue;
    for (const e of t.efeitos) {
      switch (e.tipo) {
        case 'multProducao':
          if (e.tags && e.tags.length > 0) m.prodByTag.push({ tags: e.tags, valor: e.valor });
          else m.prod *= e.valor;
          break;
        case 'multDecaimento':
          m.decay[e.necessidade] = (m.decay[e.necessidade] ?? 1) * e.valor;
          break;
        case 'multConsumo':
          m.consume[e.necessidade] = (m.consume[e.necessidade] ?? 1) * e.valor;
          break;
        case 'necessidadeExtra':
          if (!m.extraNeeds.includes(e.necessidade)) m.extraNeeds.push(e.necessidade);
          break;
        case 'pesoAcao':
          m.weight[e.acao] = (m.weight[e.acao] ?? 1) * e.valor;
          break;
        case 'recusaTrabalho':
          for (const tag of e.tags) if (!m.refuse.includes(tag)) m.refuse.push(tag);
          break;
        case 'evitaSair':
          m.avoidOut.push({ need: e.necessidade, below: e.abaixoDe });
          break;
        case 'requerItem':
          m.requires.push({ item: e.item, multSem: e.multSem });
          break;
        case 'multSaude':
          m.health *= e.valor;
          break;
        case 'multVelocidade':
          m.speed *= e.valor;
          break;
        case 'multAprendizado':
          m.learn *= e.valor;
          break;
        case 'multDesgaste':
          m.wear *= e.valor;
          break;
        case 'desperdicio':
          m.waste = 1 - (1 - m.waste) * (1 - e.valor);
          break;
        case 'despensa':
          m.pantryDays = Math.max(m.pantryDays, e.dias);
          break;
        case 'acumulaItens':
          m.hoardItems = Math.max(m.hoardItems, e.quantidade);
          break;
        case 'multDurabilidadeProduto':
          m.durability *= e.valor;
          break;
        case 'impulso':
          m.impulses.push({ acao: e.acao, porDia: e.porDia });
          break;
        case 'humorBase':
          m.moodBase += e.valor;
          m.moodTraits.push({ trait: tid, valor: e.valor });
          break;
        case 'limiarCrise':
          m.crisisThreshold += e.valor;
          break;
        case 'pesoCrise':
          m.crisisWeight[e.crise] = (m.crisisWeight[e.crise] ?? 1) * e.valor;
          break;
        case 'semNecessidade':
          if (!m.noNeeds.includes(e.necessidade)) m.noNeeds.push(e.necessidade);
          break;
        case 'multDiscussao':
          m.quarrel *= e.valor;
          break;
        case 'resistenciaTroca':
          m.careerResist *= e.valor;
          break;
        case 'senhor':
          m.lord.imposto += e.imposto;
          m.lord.dizimo += e.dizimo;
          m.lord.esmola *= e.esmola;
          break;
        case 'desconfiaEstrangeiros':
          m.xeno.humor += e.humor;
          m.xeno.discussao *= e.discussao;
          break;
        case 'guarda':
          m.guard.ignora = 1 - (1 - m.guard.ignora) * (1 - e.ignora);
          m.guard.suborno = 1 - (1 - m.guard.suborno) * (1 - e.suborno);
          break;
      }
    }
  }
  return m;
}

export function createContext(state: SimState, data: GameData, world: World, maps: Map<number, LocalMap>): Ctx {
  const ctx: Ctx = {
    data, world, places: new Map(), settlementById: new Map(),
    civById: new Map(), buildingById: new Map(), familyById: new Map(), mods: new Map(),
    basePrice: computeBasePrices(data), routes: new Map(),
  };
  for (const s of state.settlements) {
    const local = maps.get(s.id);
    if (!local) throw new Error(`Falta o mapa de perto do vilarejo ${s.id}`);
    ctx.settlementById.set(s.id, s);
    ctx.places.set(s.id, { local, felled: new Set(s.felled.map((f) => f.i)) });
  }
  for (const f of state.families) ctx.familyById.set(f.id, f);
  for (const c of state.civs) {
    ctx.civById.set(c.id, c);
    ctx.mods.set(c.id, computeMods(c.traits, data));
  }
  for (const b of state.buildings) ctx.buildingById.set(b.id, b);
  // Casas erguidas em lotes durante o jogo: refaz as paredes no mapa, na mesma ordem (o índice da planta bate).
  const built = state.buildings.filter((b) => b.lot !== undefined).sort((a, b) => a.plan - b.plan);
  for (const b of built) {
    const local = mapOf(ctx, b.settlement);
    if (local.plans.length > b.plan) continue;
    const plan = buildLot(local, b.lot!);
    if (plan !== b.plan) throw new Error(`Planta da casa ${b.id} não bate com o lote ${b.lot}`);
  }
  return ctx;
}

export function placeOf(ctx: Ctx, settlement: number): Place {
  return ctx.places.get(settlement)!;
}

/** Mapa de perto de um vilarejo. */
export function mapOf(ctx: Ctx, settlement: number): LocalMap {
  return ctx.places.get(settlement)!.local;
}

/** Vilarejos vivos (não abandonados), na ordem de fundação. */
export function livingSettlements(state: SimState): Settlement[] {
  return state.settlements.filter((s) => s.ruin === undefined);
}

/** Moradores do vilarejo (contados pelo motor uma vez por dia). */
export function populationOf(s: Settlement): number {
  let n = 0;
  for (const v of Object.values(s.folk)) n += v;
  return n;
}

/**
 * O ofício pode existir neste vilarejo? Precisa de gente bastante (aldeia pequena só tem o
 * essencial) e, se é de coleta, de lugar para coletar no mapa.
 */
export function professionOpen(ctx: Ctx, s: Settlement, prof: string, pop = populationOf(s)): boolean {
  const p = ctx.data.profissao.get(prof);
  if (!p || pop < p.populacaoMinima) return false;
  return !p.local || (s.sites[p.local]?.length ?? 0) > 0;
}

export function getSettlement(ctx: Ctx, id: number): Settlement {
  return ctx.settlementById.get(id)!;
}

export function modsOf(ctx: Ctx, civ: Civ): Mods {
  return ctx.mods.get(civ.id)!;
}

export function weightOf(m: Mods, a: Acao): number {
  return m.weight[a] ?? 1;
}

/** O civil recusa esta profissão? Devolve o traço responsável, ou undefined. */
export function refusingTrait(ctx: Ctx, civ: Civ, profession: string): string | undefined {
  const p = ctx.data.profissao.get(profession);
  if (!p) return undefined;
  for (const tid of civ.traits) {
    const t = ctx.data.traco.get(tid);
    if (!t) continue;
    for (const e of t.efeitos) {
      if (e.tipo === 'recusaTrabalho' && e.tags.some((tag) => p.tags.includes(tag))) return tid;
    }
  }
  return undefined;
}

export function planOf(ctx: Ctx, b: Building): BuildingPlan {
  return mapOf(ctx, b.settlement).plans[b.plan]!;
}

/** Ponto de uso de uma construção (balcão do armazém, estação de trabalho). */
export function spotOf(ctx: Ctx, b: Building): Point {
  return planOf(ctx, b).spot;
}

/** Cama (ou canto do chão) de um civil na própria casa. */
export function bedOf(ctx: Ctx, civ: Civ): Point {
  const home = ctx.buildingById.get(civ.home)!;
  const n = Math.max(0, home.residents.indexOf(civ.id));
  return restSpot(planOf(ctx, home), n);
}

/** O ponto (x, y) está dentro da construção (paredes incluídas)? */
export function isInside(ctx: Ctx, b: Building, x: number, y: number): boolean {
  const p = planOf(ctx, b);
  return x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h;
}

/** Ticks de um lote de receita (a duração nos dados é em horas do jogo). */
export function recipeTicks(ctx: Ctx, r: ReceitaDef): number {
  return (r.horas * ctx.data.config.tempo.ticksPorDia) / 24;
}
