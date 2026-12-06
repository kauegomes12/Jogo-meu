/**
 * Obras: casas novas em lotes vazios. Quem encomenda (o senhor, uma família rica ou um forasteiro
 * com posses) compra os materiais na feira e paga por hora a quem trabalha na obra. A casa pronta
 * entra no mapa e pode ser vendida ou alugada como qualquer outra.
 */
import { storehouseOf } from './ai';
import { getSettlement, mapOf, spotOf, type Ctx, livingSettlements } from './context';
import { emit, emitThrottled } from './events';
import { effectiveOwner, emptyHouses, familyLabel, membersOf } from './family';
import { findSites } from './init';
import { buildLot, idx, lotWalls } from './local';
import { buy, lordFamily, priceOf, transfer } from './market';
import { remember } from './mood';
import type { Building, Civ, Family, Obra, Settlement, SimState } from './types';

/** Quem trabalha em obra por ofício (pedreiro). */
export function isBuilder(ctx: Ctx, civ: Civ): boolean {
  return ctx.data.profissao.get(civ.profession)?.tags.includes('obra') ?? false;
}

/** Custo estimado de uma casa: materiais ao preço da feira mais as horas de trabalho. */
export function houseCost(ctx: Ctx, s: Settlement): number {
  const c = ctx.data.config.construcao;
  let v = c.horas * ctx.data.config.dinheiro.salarioHora;
  for (const [it, q] of Object.entries(c.materiais)) v += priceOf(ctx, s, it) * q;
  return Math.round(v);
}

/** Lotes sem casa nem obra de um vilarejo, do mais perto do centro ao mais longe. */
export function freeLots(state: SimState, ctx: Ctx, s: Settlement): number[] {
  const used = new Set<number>();
  for (const b of state.buildings) if (b.lot !== undefined && b.settlement === s.id) used.add(b.lot);
  for (const o of state.obras) if (o.settlement === s.id) used.add(o.lot);
  const out: number[] = [];
  const n = mapOf(ctx, s.id).lots.length;
  for (let i = 0; i < n; i++) if (!used.has(i)) out.push(i);
  return out;
}

/** Materiais que ainda faltam entregar na obra. */
export function missingMaterials(ctx: Ctx, o: Obra): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [it, q] of Object.entries(ctx.data.config.construcao.materiais)) {
    const m = q - (o.have[it] ?? 0);
    if (m > 0) out[it] = m;
  }
  return out;
}

/** Fração da obra feita, 0..1. */
export function obraProgress(o: Obra): number {
  return Math.min(1, o.done / o.total);
}

/** Quanto trabalho (ticks) os materiais entregues ainda deixam fazer: a obra avança junto com o material. */
function workRoom(ctx: Ctx, o: Obra): number {
  let f = 1;
  for (const [it, q] of Object.entries(ctx.data.config.construcao.materiais)) f = Math.min(f, (o.have[it] ?? 0) / q);
  return f * o.total - o.done;
}

/** Gente trabalhando agora em cada obra. */
function hands(state: SimState, obra: number): number {
  let n = 0;
  for (const c of state.civs) if (c.alive && c.task?.action === 'construir' && c.task.target === obra) n++;
  return n;
}

/** Uma obra onde dá para trabalhar agora (tem material, vaga e dono que paga), a mais adiantada primeiro. */
export function obraToWork(state: SimState, ctx: Ctx, s: Settlement, civ: Civ): Obra | undefined {
  const c = ctx.data.config.construcao;
  const tph = ctx.data.config.tempo.ticksPorDia / 24;
  let best: Obra | undefined;
  for (const o of state.obras) {
    if (o.settlement !== s.id || workRoom(ctx, o) < tph * 0.5) continue;
    if (hands(state, o.id) >= c.maxTrabalhadores) continue;
    const owner = effectiveOwner(ctx, o.owner, s);
    if (owner.id !== civ.family && owner.money < ctx.data.config.dinheiro.salarioHora) continue;
    if (!best || o.done > best.done) best = o;
  }
  return best;
}

export function startObra(state: SimState, ctx: Ctx, s: Settlement, owner: Family, purpose: Obra['purpose']): Obra | undefined {
  const lot = freeLots(state, ctx, s)[0];
  if (lot === undefined) return undefined;
  const tpd = ctx.data.config.tempo.ticksPorDia;
  const o: Obra = {
    id: state.nextId++, settlement: s.id, lot, owner: owner.id, purpose, have: {},
    done: 0, total: Math.round((ctx.data.config.construcao.horas * tpd) / 24), started: state.tick,
  };
  state.obras.push(o);
  const who = membersOf(ctx, owner)[0];
  emit(state, 'obra_encomendada', who ? [who.id] : [], {
    dono: familyLabel(owner), valor: houseCost(ctx, s),
    motivo: purpose === 'morar' ? 'obra_morar' : owner.lord ? 'obra_senhor' : 'obra_alugar',
  }, s.id);
  return o;
}

/**
 * Trabalho numa obra (op da tarefa 'construir'): avança a obra e o dono paga as horas.
 * Pedreiro rende inteiro; quem ajuda sem ser do ofício rende menos e ganha menos.
 */
export function workObra(state: SimState, ctx: Ctx, civ: Civ, obraId: number, ticks: number): boolean {
  const o = state.obras.find((x) => x.id === obraId);
  if (!o) return false;
  const room = workRoom(ctx, o);
  if (room <= 0) return false;
  const c = ctx.data.config.construcao;
  const tph = ctx.data.config.tempo.ticksPorDia / 24;
  const mult = isBuilder(ctx, civ) ? 1 : c.multServente;
  let add = Math.min(room, ticks * mult);
  const owner = effectiveOwner(ctx, o.owner, getSettlement(ctx, o.settlement));
  const fam = ctx.familyById.get(civ.family)!;
  if (owner !== fam) {
    const wage = Math.round((ctx.data.config.dinheiro.salarioHora * add) / tph);
    const paid = transfer(owner, fam, wage);
    if (paid < wage) {
      add = wage > 0 ? (add * paid) / wage : add;
      emitThrottled(state, civ, 'obra_sem_dinheiro', ctx.data.config.tempo.ticksPorDia * 3, [civ.id], { dono: familyLabel(owner) });
    }
  }
  o.done += add;
  if (o.done >= o.total - 1e-6) finishObra(state, ctx, o);
  return add > 0;
}

/** A casa fica pronta: entra no mapa, quem estava em cima das paredes sai, e o dono decide o que fazer. */
function finishObra(state: SimState, ctx: Ctx, o: Obra): void {
  const s = getSettlement(ctx, o.settlement);
  const plan = buildLot(mapOf(ctx, s.id), o.lot);
  const owner = effectiveOwner(ctx, o.owner, s);
  const b: Building = {
    id: state.nextId++, kind: 'casa', settlement: s.id, plan, lot: o.lot, residents: [], fuel: 0, ash: 0, owner: owner.id, comfort: 0,
  };
  state.buildings.push(b);
  ctx.buildingById.set(b.id, b);
  state.obras.splice(state.obras.indexOf(o), 1);
  settleMap(state, ctx, s, o.lot);
  const days = Math.max(1, Math.round((state.tick - o.started) / ctx.data.config.tempo.ticksPorDia));
  if (o.purpose === 'morar' && owner.lodging) {
    moveIn(state, ctx, owner, b);
    emit(state, 'casa_pronta', owner.members.slice(0, 1), { dono: familyLabel(owner), dias: days, motivo: 'obra_morar' }, s.id);
  } else {
    emit(state, 'casa_pronta', owner.members.slice(0, 1), { dono: familyLabel(owner), dias: days, motivo: owner.lord ? 'obra_senhor' : 'obra_alugar' }, s.id);
  }
}

/** Depois de erguer paredes: tira quem ficou em cima delas, refaz caminhos que as atravessam e os locais de coleta. */
function settleMap(state: SimState, ctx: Ctx, s: Settlement, lot: number): void {
  const local = mapOf(ctx, s.id);
  const walls = lotWalls(local, lot);
  const spot = local.lots[lot]!.spot;
  for (const c of state.civs) {
    if (!c.alive || c.settlement !== s.id) continue;
    if (walls.has(idx(local, Math.floor(c.x), Math.floor(c.y)))) {
      c.x = spot.x + 0.5;
      c.y = spot.y + 0.5;
    }
    for (const st of c.task?.steps ?? []) {
      if (st.k === 'move' && st.path?.some((i) => walls.has(i))) delete st.path;
    }
  }
  s.sites = findSites(ctx.data, local, spotOf(ctx, storehouseOf(ctx, s)));
}

/** A família hospedada na taverna se muda para a casa nova. */
function moveIn(state: SimState, ctx: Ctx, fam: Family, house: Building): void {
  const old = ctx.buildingById.get(fam.house);
  for (const c of membersOf(ctx, fam)) {
    if (old) {
      const k = old.residents.indexOf(c.id);
      if (k >= 0) old.residents.splice(k, 1);
    }
    house.residents.push(c.id);
    c.home = house.id;
    c.task = null;
    remember(state, ctx, c, 'casa_propria');
  }
  fam.house = house.id;
  delete fam.lodging;
}

/**
 * Uma vez por dia, de manhã: os donos compram material para as suas obras, e, se faltam casas
 * (forasteiros procurando onde morar), o senhor ou uma família rica encomenda uma.
 */
export function updateObras(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round((cfg.tempo.horaAcordar + 0.07) * tpd)) return;
  const c = cfg.construcao;
  for (const s of livingSettlements(state)) {
    const lord = lordFamily(ctx, s);
    // Material: o dono compra o que falta e pode pagar (famílias guardam o dinheiro de alguns dias de comida).
    for (const o of state.obras) {
      if (o.settlement !== s.id) continue;
      let owner = ctx.familyById.get(o.owner);
      if (!owner || owner.gone) {
        o.owner = lord.id;
        o.purpose = 'vender';
        owner = lord;
      }
      const keep = owner.lord ? 0 : 40 * Math.max(1, membersOf(ctx, owner).length) + c.hospedagemDia * 3;
      for (const [it, q] of Object.entries(missingMaterials(ctx, o))) {
        const can = Math.floor(Math.max(0, owner.money - keep) / Math.max(1, priceOf(ctx, s, it)));
        const got = buy(ctx, s, owner, it, Math.min(q, can));
        if (got > 0) o.have[it] = (o.have[it] ?? 0) + got;
      }
    }
    // Encomendas: só quando forasteiros procuram casa e não há casa vazia (nem obra para vender a caminho).
    const last = s.lastShortageEvent.casas;
    if (last === undefined || state.tick - last > tpd * 10) continue;
    const mine = state.obras.filter((o) => o.settlement === s.id);
    if (mine.length >= c.maxObras || freeLots(state, ctx, s).length === 0) continue;
    const coming = mine.filter((o) => o.purpose === 'vender').length;
    if (emptyHouses(state, s.id).length + coming >= c.casasVaziasMin) continue;
    const cost = houseCost(ctx, s);
    if (!mine.some((o) => o.owner === lord.id) && lord.money >= cfg.dinheiro.reservaSenhor + c.folgaSenhor + cost) {
      startObra(state, ctx, s, lord, 'vender');
      continue;
    }
    let rich: Family | undefined;
    for (const f of state.families) {
      if (f.gone || f.lord || f.lodging || f.settlement !== s.id || mine.some((o) => o.owner === f.id) || membersOf(ctx, f).length === 0) continue;
      if (f.money < cost * c.folgaRico) continue;
      if (!rich || f.money > rich.money) rich = f;
    }
    if (rich) startObra(state, ctx, s, rich, 'vender');
  }
}

/** Família hospedada na taverna paga a hospedagem ao dono da taverna (sem pagar, vai embora). */
export function payLodging(state: SimState, ctx: Ctx, fam: Family): 'ok' | 'atrasado' | 'expulso' {
  const lodging = fam.lodging!;
  const host = effectiveOwner(ctx, ctx.buildingById.get(fam.house)?.owner, getSettlement(ctx, fam.settlement));
  if (host === fam || transfer(fam, host, lodging.perDay) >= lodging.perDay) {
    lodging.unpaid = 0;
    return 'ok';
  }
  lodging.unpaid++;
  return lodging.unpaid >= ctx.data.config.dinheiro.diasDespejo ? 'expulso' : 'atrasado';
}
