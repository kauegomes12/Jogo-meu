/**
 * Ponto de entrada do motor. Uma simulação = (seed, dados, estado). `step` avança um tick fixo.
 * Mesma seed + mesmos comandos nos mesmos ticks => mesmo estado (ver hashState).
 */
import { decide } from './ai';
import { changeProfession, updateCareers } from './career';
import { initialPolicy, setPolicy, updateChurch } from './policy';
import { updateGuards, updatePrisoners } from './law';
import { updateObras } from './build';
import { coldNow, dayOf, isNight, seasonOf } from './calendar';
import { createContext, mapOf, placeOf, refusingTrait, type Ctx, livingSettlements } from './context';
import { defaultGameData } from './data/bundle';
import type { GameData } from './data/load';
import { CAT_FOOD, CAT_FUEL, recomputeTargets } from './economy';
import { emit } from './events';
import { executeTask } from './exec';
import { createEmptyState, foundVillage, planWorld } from './init';
import { foundRealm, setLaw, updateRealms } from './realm';
import { updateCarts, updateTrade } from './trade';
import { updateFair } from './fair';
import { updateSettlements } from './settle';
import { afraidToGoOut, burnHouseFuel, rollImpulses, updateNeeds } from './needs';
import { checkImmigration } from './population';
import { familyOf, updateFamilies } from './family';
import { canBuyFood, canGet, lordBuysStale } from './market';
import { updateSocial } from './social';
import { updateCommunity } from './community';
import { foodValue, fuelValue, get } from './stock';
import type { Civ, Command, Realm, SimState } from './types';
import { generateLocalMap, localMapAt, type LocalMap } from './local';
import { generateWorld } from './world';

export interface Simulation {
  state: SimState;
  ctx: Ctx;
}

export interface SimOptions {
  /** Só a capital do primeiro povo (mundo de um vilarejo só; usado em testes). */
  oneVillage?: boolean;
}

export function createSimulation(seed: string, data: GameData = defaultGameData(), opts: SimOptions = {}): Simulation {
  const world = generateWorld(seed, data.mundo);
  const state = createEmptyState(seed, data);
  const plan = opts.oneVillage
    ? [{ map: generateLocalMap(world, data, seed), key: seed, povo: data.povos[0]!.id, pop: data.config.populacao.inicial, capital: true }]
    : planWorld(world, data, seed);
  const maps = new Map<number, LocalMap>();
  const placed = plan.map((p) => {
    const s = foundVillage(state, data, p.map, p.key, p.povo, p.pop);
    maps.set(s.id, p.map);
    return s;
  });
  const ctx = createContext(state, data, world, maps);
  // Cada povo começa com um reino: a capital e os vilarejos que fundou por perto.
  const realms = new Map<string, Realm>();
  plan.forEach((p, i) => {
    if (p.capital) realms.set(p.povo, foundRealm(state, ctx, placed[i]!, `Reino de ${placed[i]!.name}`));
  });
  plan.forEach((p, i) => {
    if (!p.capital) placed[i]!.realm = realms.get(p.povo)!.id;
  });
  for (const s of livingSettlements(state)) {
    initialPolicy(state, ctx, s);
    updateChurch(state, ctx, s);
    recomputeTargets(state, ctx, s);
  }
  return { state, ctx };
}

/** Recria o contexto para um estado existente (ex.: snapshot carregado). */
export function attach(state: SimState, data: GameData = defaultGameData()): Simulation {
  const world = generateWorld(state.seed, data.mundo);
  const maps = new Map<number, LocalMap>();
  for (const s of state.settlements) maps.set(s.id, localMapAt(world, data, s.mapKey, s, s.planPop));
  return { state, ctx: createContext(state, data, world, maps) };
}

export function applyCommand(sim: Simulation, cmd: Command): void {
  const { state, ctx } = sim;
  state.commandLog.push({ tick: state.tick, cmd });
  switch (cmd.type) {
    case 'setProfession': {
      const civ = ctx.civById.get(cmd.civ);
      if (!civ || !civ.alive || !ctx.data.profissao.has(cmd.profession) || civ.profession === cmd.profession) return;
      const trait = refusingTrait(ctx, civ, cmd.profession);
      if (trait) {
        emit(state, 'recusa', [civ.id], { profissao: cmd.profession, traco: trait });
        return;
      }
      changeProfession(state, ctx, civ, cmd.profession);
      emit(state, 'mudou_profissao', [civ.id], { profissao: cmd.profession });
      return;
    }
    case 'setPolicy': {
      const s = state.settlements.find((x) => x.id === cmd.settlement);
      if (s) setPolicy(state, ctx, s, cmd.key, cmd.level);
      return;
    }
    case 'setLaw': {
      const r = state.realms.find((x) => x.id === cmd.realm);
      if (r) setLaw(state, ctx, r, cmd.key, cmd.level);
      return;
    }
  }
}

function shouldInterrupt(sim: Simulation, civ: Civ): boolean {
  const t = civ.task;
  if (!t || civ.jail) return false;
  const { data } = sim.ctx;
  const crit = (n: string) => data.necessidade.get(n)?.critico ?? 0;
  const F = civ.needs.fome ?? 1;
  if (F < 0.3 && t.action !== 'comer' && t.action !== 'roubar') {
    const s = sim.state.settlements.find((x) => x.id === civ.settlement)!;
    const fam = familyOf(sim.ctx, civ);
    if (foodValue(fam.stock, data) > 0 || canBuyFood(sim.ctx, s, fam)) return true;
  }
  const C = civ.needs.calor ?? 1;
  if (C < crit('calor') && coldNow(sim.state.tick, data.config) > 0 &&
      !['aquecer', 'abastecer_casa', 'dormir', 'comer'].includes(t.action)) return true;
  if ((civ.needs.energia ?? 1) < 0.03 && t.action !== 'dormir') return true;
  const S = civ.needs.sede;
  if (S !== undefined && S < crit('sede') && mapOf(sim.ctx, civ.settlement).wells.length > 0 &&
      !['beber_agua', 'comer', 'dormir'].includes(t.action)) return true;
  const B = civ.needs.bebida;
  if (B !== undefined && B < crit('bebida') && t.action !== 'beber' && t.action !== 'bebedeira') {
    const s = sim.state.settlements.find((x) => x.id === civ.settlement)!;
    const fam = familyOf(sim.ctx, civ);
    if (get(fam.stock, 'cerveja') > 0 || canGet(sim.ctx, s, fam, 'cerveja') > 0) return true;
  }
  if (t.action === 'ocioso' && isNight(sim.state.tick, data.config)) return true;
  // Bico que entra pela noite: quem já está cansado larga e vai dormir (senão vira a madrugada e perde o dia seguinte).
  if (t.action === 'bico' && (civ.needs.energia ?? 1) < 0.35 && isNight(sim.state.tick, data.config)) return true;
  // Hora da missa: o sacerdote larga o que fazia (só no tick em que os fiéis começam a ir).
  if (data.profissao.get(civ.profession)?.tags.includes('fe') && !civ.crisis &&
      !['dormir', 'celebrar', 'tratar', 'repousar', 'beber_agua'].includes(t.action)) {
    const tpd = data.config.tempo.ticksPorDia;
    if (data.config.fe.horasMissa.some((h) => sim.state.tick % tpd === Math.round((h - 0.04) * tpd))) return true;
  }
  // Quem tem medo de sair (ex.: sente-se sujo) corre para casa.
  if (afraidToGoOut(sim.ctx, civ) && !['lavar', 'ficar_em_casa', 'comer', 'dormir', 'aquecer', 'beber_agua', 'tratar', 'repousar'].includes(t.action)) return true;
  return false;
}

/** Anuncia faltas no armazém de coisas que o vilarejo precisa. */
function checkShortages(sim: Simulation): void {
  const { state, ctx } = sim;
  const gap = ctx.data.config.tempo.ticksPorDia * 2;
  for (const s of livingSettlements(state)) {
    const announce = (key: string, type: string, item: string) => {
      const last = s.lastShortageEvent[key];
      if (last !== undefined && state.tick - last < gap) return;
      s.lastShortageEvent[key] = state.tick;
      emit(state, type, [], { item }, s.id);
    };
    if (foodValue(s.stock, ctx.data) <= 0 && (s.targets[CAT_FOOD] ?? 0) > 0) announce(CAT_FOOD, 'falta_critica', 'comida');
    if (fuelValue(s.stock, ctx.data) <= 0 && coldNow(state.tick, ctx.data.config) > 0) announce(CAT_FUEL, 'falta_critica', 'lenha');
    for (const it of ctx.data.itens) {
      if (it.categoria === 'comida' || it.categoria === 'combustivel' || it.categoria === 'bruto' || it.categoria === 'insumo') continue;
      if (get(s.stock, it.id) <= 0 && (s.targets[it.id] ?? 0) > ctx.data.config.economia.reservaDuraveis) {
        announce(it.id, 'falta', it.id);
      }
    }
  }
}

export function step(sim: Simulation, commands: readonly Command[] = []): void {
  const { state, ctx } = sim;
  const cfg = ctx.data.config;
  for (const cmd of commands) applyCommand(sim, cmd);

  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick > 0 && state.tick % tpd === 0 && dayOf(state.tick, cfg) % cfg.tempo.diasPorEstacao === 0) {
    emit(state, 'estacao', [], { estacao: seasonOf(state.tick, cfg) });
  }
  if (state.tick % cfg.economia.ticksEntreMetas === 0) {
    for (const s of livingSettlements(state)) recomputeTargets(state, ctx, s);
    checkShortages(sim);
  }
  burnHouseFuel(state, ctx);
  updateFamilies(state, ctx);
  updateCareers(state, ctx);
  updateGuards(state, ctx);
  updatePrisoners(state, ctx);
  updateObras(state, ctx);
  updateRealms(state, ctx);
  updateCarts(state, ctx);
  updateTrade(state, ctx);
  updateFair(state, ctx);
  updateSettlements(state, ctx);
  // Ao fim da tarde o senhor compra o encalhe da feira.
  if (state.tick % tpd === Math.round(cfg.tempo.horaDormir * tpd) - 30) for (const s of livingSettlements(state)) lordBuysStale(state, ctx, s);
  checkImmigration(state, ctx);
  updateCommunity(state, ctx);
  updateSocial(state, ctx);
  // Árvores rebrotam (a lista está em ordem de rebrota).
  for (const s of livingSettlements(state)) {
    const felled = placeOf(ctx, s.id).felled;
    while (s.felled.length > 0 && s.felled[0]!.until <= state.tick) felled.delete(s.felled.shift()!.i);
  }

  for (const civ of state.civs) {
    // Na estrada: come e dorme por conta do frete, e não age no vilarejo até voltar.
    if (!civ.alive || civ.away !== undefined) continue;
    updateNeeds(state, ctx, civ);
    if (!civ.alive) continue;
    rollImpulses(state, ctx, civ);
    if (shouldInterrupt(sim, civ)) civ.task = null;
    if (!civ.task) civ.task = decide(state, ctx, civ);
    executeTask(state, ctx, civ);
  }
  state.tick++;
}

export function runTicks(sim: Simulation, n: number): void {
  for (let i = 0; i < n; i++) step(sim);
}

/** Hash FNV-1a do estado serializado: dois estados iguais têm o mesmo hash. */
export function hashState(state: SimState): string {
  const str = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
