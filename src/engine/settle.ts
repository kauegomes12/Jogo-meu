/**
 * Vilarejos que nascem e morrem.
 * - Migração: quem sai de um vilarejo (despejo, crise) muda para o vilarejo mais afim por perto
 *   que tenha casa vazia; sem nenhum, vai embora do mundo como antes.
 * - Abandono: com pouca gente, os que restam mudam e o vilarejo vira ruína.
 * - Fundação: forasteiros mandados embora por falta de casa empurram gente a fundar uma aldeia por
 *   perto, com os sem-casa do vilarejo; ela entra num reino afim ou funda um reino novo.
 */
import { changeProfession } from './career';
import { createContext, getSettlement, livingSettlements, mapOf, populationOf, professionOpen, type Ctx } from './context';
import { recomputeTargets } from './economy';
import { emit } from './events';
import { seasonOf } from './calendar';
import { countFolk, departCiv, emptyHouses, endFamily, familyOf, foodScarce, membersOf, newFamily, takeHouse } from './family';
import { foundVillage } from './init';
import { localMapAt, mapQuality, type LocalMap } from './local';
import { canBuyFood, consignAll, lordFamily, totalMoney, transfer } from './market';
import { remember } from './mood';
import { understanding } from './names';
import { neededProfession } from './population';
import { addLedger, initialPolicy, updateChurch } from './policy';
import { foundRealm, kingFamily, ownerAt, realmOf, transferCrown } from './realm';
import { nextInt } from './rng';
import { scoreSite } from './site';
import { foodValue } from './stock';
import type { Building, Civ, Family, Realm, Settlement, SimState } from './types';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));

/** Para onde vai quem é do povo `povo` e sai de `from`: o vilarejo mais afim (e mais perto) com casa vazia. */
export function findNewHome(state: SimState, ctx: Ctx, from: Settlement, povo: string): { s: Settlement; house: Building } | undefined {
  const f = ctx.data.config.fundacao;
  let best: { s: Settlement; house: Building } | undefined;
  let bestScore = -Infinity;
  for (const s of livingSettlements(state)) {
    if (s === from) continue;
    const aff = understanding(ctx.data, povo, s.povo);
    const d = dist(from, s);
    if (aff < f.afinidadeMinima || d > f.raioMigracao) continue;
    const house = emptyHouses(state, s.id)[0];
    if (!house) continue;
    const score = aff * 1000 - d;
    if (score > bestScore) {
      bestScore = score;
      best = { s, house };
    }
  }
  return best;
}

/** Leva um civil para a casa `house` do vilarejo `to` (chega pela entrada do mapa de lá). */
function relocate(state: SimState, ctx: Ctx, civ: Civ, to: Settlement, house: Building): void {
  const from = getSettlement(ctx, civ.settlement);
  consignAll(state, ctx, from, civ.carriedFor ?? civ.family, civ.carried);
  delete civ.carriedFor;
  const old = ctx.buildingById.get(civ.home);
  if (old) {
    const k = old.residents.indexOf(civ.id);
    if (k >= 0) old.residents.splice(k, 1);
  }
  civ.settlement = to.id;
  civ.home = house.id;
  house.residents.push(civ.id);
  const exit = mapOf(ctx, to.id).exit;
  civ.x = exit.x + 0.5;
  civ.y = exit.y + 0.5;
  civ.task = null;
  delete civ.crisis;
  delete civ.jail;
  // O guarda era do senhor de lá; e um ofício que não existe aqui (aldeia pequena) vira o que faz falta.
  const prof = ctx.data.profissao.get(civ.profession);
  if (prof?.tags.includes('guarda')) {
    civ.profession = civ.prevProfession ?? neededProfession(state, ctx, to, civ.traits);
    delete civ.prevProfession;
    delete civ.unpaid;
  }
  if (!professionOpen(ctx, to, civ.profession)) changeProfession(state, ctx, civ, neededProfession(state, ctx, to, civ.traits));
  remember(state, ctx, civ, 'chegou_vila');
}

/** A família inteira muda para a casa `house` do vilarejo `to`. O que ela tinha de seu lá fica com o senhor de lá. */
export function moveFamily(state: SimState, ctx: Ctx, fam: Family, to: Settlement, house: Building): void {
  const from = getSettlement(ctx, fam.settlement);
  const members = membersOf(ctx, fam);
  for (const b of state.buildings) if (b.owner === fam.id && b.settlement === from.id) b.owner = from.lord;
  state.obras = state.obras.filter((o) => o.owner !== fam.id);
  delete fam.rent;
  delete fam.lodging;
  for (const c of members) relocate(state, ctx, c, to, house);
  fam.settlement = to.id;
  fam.house = house.id;
  if (members[0]) takeHouse(state, ctx, fam, house, members[0]);
}

/** Um civil sozinho muda para `to`: sai da família levando a sua parte do dinheiro e começa uma família lá. */
export function moveCiv(state: SimState, ctx: Ctx, civ: Civ, to: Settlement, house: Building): void {
  const fam = familyOf(ctx, civ);
  if (membersOf(ctx, fam).length <= 1) {
    moveFamily(state, ctx, fam, to, house);
    return;
  }
  for (const o of state.civs) if (o.alive && o !== civ && o.home === civ.home) remember(state, ctx, o, 'foi_embora_casa');
  const nf = newFamily(state, ctx, to.id, fam.name, house.id, 0);
  transfer(fam, nf, Math.floor(fam.money / Math.max(1, fam.members.length)));
  relocate(state, ctx, civ, to, house);
  fam.members.splice(fam.members.indexOf(civ.id), 1);
  if (fam.members.length === 0) endFamily(state, ctx, fam);
  civ.family = nf.id;
  nf.members.push(civ.id);
  takeHouse(state, ctx, nf, house, civ);
}

function announce(state: SimState, civ: Civ, from: Settlement, to: Settlement, qtd: number, motivo: string): void {
  emit(state, qtd > 1 ? 'familia_migrou' : 'migrou', [civ.id], { de: from.name, vila: to.name, qtd, motivo, para: to.id }, from.id);
}

/** A família sai do vilarejo: muda para um vilarejo afim, se houver casa. Devolve se mudou. */
export function migrateFamily(state: SimState, ctx: Ctx, fam: Family, motivo: string): boolean {
  const members = membersOf(ctx, fam);
  if (members.length === 0 || fam.lord) return false;
  const from = getSettlement(ctx, fam.settlement);
  const dest = findNewHome(state, ctx, from, members[0]!.povo);
  if (!dest) return false;
  moveFamily(state, ctx, fam, dest.s, dest.house);
  announce(state, members[0]!, from, dest.s, members.length, motivo);
  return true;
}

/** Um civil vai embora (crise): muda sozinho para um vilarejo afim, se houver casa. Devolve se mudou. */
export function migrateCiv(state: SimState, ctx: Ctx, civ: Civ, motivo: string): boolean {
  if (familyOf(ctx, civ).lord) return false;
  const from = getSettlement(ctx, civ.settlement);
  const dest = findNewHome(state, ctx, from, civ.povo);
  if (!dest) return false;
  moveCiv(state, ctx, civ, dest.s, dest.house);
  announce(state, civ, from, dest.s, 1, motivo);
  return true;
}

/**
 * Vilarejo abandonado: quem resta muda (ou vai embora), o senhor entrega o cofre ao rei e parte,
 * e o lugar vira ruína. Se era a capital, a coroa passa a outro vilarejo do reino.
 */
export function abandonSettlement(state: SimState, ctx: Ctx, s: Settlement): void {
  emit(state, 'vilarejo_abandonado', [], { vila: s.name, qtd: state.civs.filter((c) => c.alive && c.settlement === s.id).length }, s.id);
  for (const fam of state.families.filter((f) => !f.gone && !f.lord && f.settlement === s.id)) {
    if (!migrateFamily(state, ctx, fam, 'abandono')) for (const c of membersOf(ctx, fam)) departCiv(state, ctx, c);
  }
  s.ruin = state.tick;
  state.obras = state.obras.filter((o) => o.settlement !== s.id);
  const realm = realmOf(state, s);
  if (realm.capital === s.id) transferCrown(state, ctx, realm);
  const lord = lordFamily(ctx, s);
  if (realm.end === undefined && realm.capital !== s.id) {
    const sent = transfer(lord, kingFamily(ctx, realm), lord.money);
    addLedger(s, 'tributo', sent);
  }
  for (const c of state.civs) if (c.alive && c.settlement === s.id) departCiv(state, ctx, c);
  state.moneyOut += lord.money;
  lord.money = 0;
  s.folk = {};
}

/** Lugar para a aldeia nova: perto da origem, longe dos outros vilarejos, fora de terra de povo estranho. */
function pickSite(state: SimState, ctx: Ctx, origin: Settlement, pop: number): { map: LocalMap; key: string; owner?: Settlement } | undefined {
  const { data, world } = ctx;
  const F = data.config.fundacao;
  const R = data.mundo.reinos;
  const margin = data.mundo.vilarejo.margemBorda;
  const living = livingSettlements(state);
  const cands: { x: number; y: number; score: number; owner?: Settlement }[] = [];
  const step = 10;
  for (let y = margin; y < world.height - margin; y += step) {
    if (Math.abs(y - origin.y) > F.raio) continue;
    for (let x = margin; x < world.width - margin; x += step) {
      const p = { x, y };
      if (dist(p, origin) > F.raio || living.some((o) => dist(p, o) < R.distanciaAldeia)) continue;
      const owner = ownerAt(state, data, x, y);
      if (owner && understanding(data, realmOf(state, owner).povo, origin.povo) < F.afinidadeMinima) continue;
      const score = scoreSite(world, data, x, y);
      if (score > -Infinity) cands.push(owner ? { x, y, score, owner } : { x, y, score });
    }
  }
  cands.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
  for (const c of cands.slice(0, F.tentativas)) {
    const key = `${state.seed}#f${state.nextId}`;
    const map = localMapAt(world, data, key, c, pop);
    if (mapQuality(map, data).ok) return c.owner ? { map, key, owner: c.owner } : { map, key };
  }
  return undefined;
}

/** Quem sai para fundar: famílias sem casa própria (inquilinos, hospedados) ou pobres, sem nada de seu no vilarejo. */
function founders(state: SimState, ctx: Ctx, origin: Settlement, room: number): Family[] {
  const F = ctx.data.config.fundacao;
  const pool = state.families.filter((f) => {
    if (f.gone || f.lord || f.settlement !== origin.id || f.id === origin.church) return false;
    const m = membersOf(ctx, f);
    if (m.length === 0 || m.some((c) => c.jail || c.away !== undefined || understanding(ctx.data, c.povo, origin.povo) < F.afinidadeMinima)) return false;
    if (state.buildings.some((b) => b.owner === f.id)) return false;
    return f.rent !== undefined || f.lodging !== undefined || f.money / m.length < origin.medianWealth / 2;
  });
  const rank = (f: Family) => (f.lodging ? 0 : f.rent ? 1 : 2);
  pool.sort((a, b) => rank(a) - rank(b) || a.money / a.members.length - b.money / b.members.length || a.id - b.id);
  const out: Family[] = [];
  let n = 0;
  for (const f of pool) {
    if (out.length >= F.maxFamilias) break;
    const k = membersOf(ctx, f).length;
    if (n + k > room) continue;
    out.push(f);
    n += k;
  }
  return out;
}

/** Funda uma aldeia com gente de `origin`. Devolve a aldeia, ou nada se não achou lugar. */
export function foundHamlet(state: SimState, ctx: Ctx, origin: Settlement): Settlement | undefined {
  const { data } = ctx;
  const F = data.config.fundacao;
  const P = nextInt(state.rng, F.populacao[0], F.populacao[1]);
  const site = pickSite(state, ctx, origin, P);
  if (!site) return undefined;
  const fams = founders(state, ctx, origin, P - F.minimoMoradores);
  const movers = fams.reduce((a, f) => a + membersOf(ctx, f).length, 0);
  // Os que faltam são forasteiros (os que vinham e não acharam casa), com o seu dinheiro.
  const money0 = totalMoney(state);
  const s = foundVillage(state, data, site.map, site.key, origin.povo, P - movers,
    { scale: P / data.config.populacao.inicial, planPop: P });
  state.moneyIn += totalMoney(state) - money0;
  s.founded = { tick: state.tick, from: origin.id };
  const maps = new Map<number, LocalMap>();
  for (const [id, p] of ctx.places) maps.set(id, p.local);
  maps.set(s.id, site.map);
  Object.assign(ctx, createContext(state, data, ctx.world, maps));
  // Reino: o do território onde fica; fora de todos, o da origem se a capital é perto; senão, um reino novo.
  let realm: Realm | undefined = site.owner ? realmOf(state, site.owner) : undefined;
  if (!realm) {
    const or = realmOf(state, origin);
    const near = data.mundo.reinos.raioReino;
    if (dist(getSettlement(ctx, or.capital), s) <= near || dist(origin, s) <= near) realm = or;
  }
  // Os ofícios das famílias que vêm valem para a aldeia do tamanho planejado.
  s.folk = { [s.povo]: P };
  for (const f of fams) {
    const house = emptyHouses(state, s.id)[0];
    if (!house) break;
    const lead = membersOf(ctx, f)[0]!;
    moveFamily(state, ctx, f, s, house);
    announce(state, lead, origin, s, membersOf(ctx, f).length, 'fundar');
  }
  s.folk = countFolk(state, s.id);
  origin.folk = countFolk(state, origin.id);
  if (realm) s.realm = realm.id;
  else {
    realm = foundRealm(state, ctx, s, `Reino de ${s.name}`);
    emit(state, 'reino_fundado', [], { reino: realm.name, vila: s.name }, s.id);
  }
  initialPolicy(state, ctx, s);
  updateChurch(state, ctx, s);
  recomputeTargets(state, ctx, s);
  emit(state, 'aldeia_fundada', [], { vila: s.name, origem: origin.name, qtd: populationOf(s), reino: realm.name }, s.id);
  return s;
}

/** Uma vez por dia: vilarejos com pouca gente viram ruína; vilarejos cheios fundam aldeias. */
export function updateSettlements(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round((cfg.tempo.horaAcordar + 0.15) * tpd)) return;
  const F = cfg.fundacao;
  for (const s of livingSettlements(state)) {
    if (livingSettlements(state).length < 2) break;
    const people = state.civs.filter((c) => c.alive && c.settlement === s.id && c.family !== s.lord).length;
    if (people < F.minimoMoradores) abandonSettlement(state, ctx, s);
  }
  // Fome: famílias sem comida em casa, que não acham (ou não podem pagar) comida na feira, saem para
  // um vilarejo afim (antes de morrer).
  for (const s of livingSettlements(state)) {
    if (!foodScarce(s)) continue;
    const starving = state.families.filter((f) => !f.gone && !f.lord && f.settlement === s.id && foodValue(f.stock, ctx.data) <= 0 &&
      membersOf(ctx, f).some((c) => (c.needs.fome ?? 1) < 0.3) && !canBuyFood(ctx, s, f));
    for (const f of starving.slice(0, F.fugaFomePorDia)) migrateFamily(state, ctx, f, 'fome');
  }
  if (seasonOf(state.tick, cfg) !== F.estacao) return;
  for (const s of livingSettlements(state)) {
    if (s.pressure < F.pressao || populationOf(s) < F.populacaoOrigem) continue;
    if (s.lastFounding !== undefined && state.tick - s.lastFounding < F.diasEntre * tpd) continue;
    s.lastFounding = state.tick;
    s.pressure = 0;
    foundHamlet(state, ctx, s);
  }
}
