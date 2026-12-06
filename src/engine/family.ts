/**
 * Famílias: quem mora junto divide um bolso e a despensa da casa.
 * Aluguel, compra de casa, despejo e herança (família que acaba deixa tudo para o senhor).
 */
import { getSettlement, modsOf, type Ctx, livingSettlements } from './context';
import { dailyConsumption } from './economy';
import { emit } from './events';
import { onCivGone, remember } from './mood';
import { consignAll, lordFamily, lotsToLord, transfer } from './market';
import { payLodging } from './build';
import { addLedger, churchFamily, giveAlms, lordCiv, taxRate, updateChurch, updateLordPolicy } from './policy';
import { migrateFamily } from './settle';
import type { Building, Civ, Family, Settlement, SimState } from './types';

/** Como se fala de uma família no log: "o senhor" ou "a família Silva". */
export function familyLabel(f: Family): string {
  return f.lord ? 'o senhor' : `a família ${f.name}`;
}

export function familyOf(ctx: Ctx, civ: Civ): Family {
  return ctx.familyById.get(civ.family)!;
}

export function membersOf(ctx: Ctx, fam: Family): Civ[] {
  return fam.members.map((id) => ctx.civById.get(id)!).filter((c) => c && c.alive);
}

export function newFamily(state: SimState, ctx: Ctx | undefined, settlement: number, name: string, house: number, money: number): Family {
  const f: Family = { id: state.nextId++, name, settlement, members: [], house, money, stock: {} };
  state.families.push(f);
  ctx?.familyById.set(f.id, f);
  return f;
}

/**
 * Comida (em nutrição) que a família quer ter em casa; quem é guloso estoca mais (`minDays`).
 * Com a feira quase sem comida (`scarce`), cada um leva só o do dia, para sobrar para os outros.
 */
export function pantryTarget(ctx: Ctx, fam: Family, minDays?: number, scarce = false): number {
  const d = scarce ? 1 : Math.max(ctx.data.config.dinheiro.diasDespensa, minDays ?? 0);
  let t = 0;
  for (const c of membersOf(ctx, fam)) t += dailyConsumption(ctx, c, 'fome') * (scarce ? 1 : Math.max(d, modsOf(ctx, c).pantryDays));
  return t;
}

/** A feira está quase sem comida? */
export function foodScarce(s: { shortage: Record<string, number> }): boolean {
  return (s.shortage['cat:comida'] ?? 0) > 0.6;
}

/** Dono efetivo de algo no vilarejo `s`: se a família dona acabou, é o senhor de lá. */
export function effectiveOwner(ctx: Ctx, id: number | undefined, s: Settlement): Family {
  const f = id !== undefined ? ctx.familyById.get(id) : undefined;
  return f && !f.gone ? f : lordFamily(ctx, s);
}

/**
 * Alguém saiu da família (morte ou partida). Quem vai embora leva a sua parte do dinheiro.
 * Se não sobrou ninguém, a família acaba e o que era dela fica com o senhor.
 */
export function leaveFamily(state: SimState, ctx: Ctx, civ: Civ, kind: 'morte' | 'partida'): void {
  const fam = ctx.familyById.get(civ.family);
  if (!fam) return;
  const k = fam.members.indexOf(civ.id);
  if (k < 0) return;
  if (kind === 'partida') {
    const share = Math.floor(fam.money / fam.members.length);
    fam.money -= share;
    state.moneyOut += share;
  }
  fam.members.splice(k, 1);
  if (fam.members.length === 0) endFamily(state, ctx, fam);
}

export function endFamily(state: SimState, ctx: Ctx, fam: Family): void {
  if (fam.lord) return;
  fam.gone = true;
  const s = getSettlement(ctx, fam.settlement);
  const lord = lordFamily(ctx, s);
  transfer(fam, lord, fam.money);
  delete fam.rent;
  lotsToLord(s, fam.id);
  // O que estava em casa vai para a feira, como mercadoria do senhor.
  consignAll(state, ctx, s, lord.id, fam.stock);
  for (const b of state.buildings) if (b.owner === fam.id) b.owner = lord.id;
}

/** Uma vez por dia: aluguel (com despejo), inquilinos que compram a casa, e a riqueza do meio. */
export function updateFamilies(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round((cfg.tempo.horaAcordar + 0.05) * tpd)) return;
  const d = cfg.dinheiro;
  for (const fam of state.families) {
    if (fam.gone || !fam.lodging) continue;
    const r = payLodging(state, ctx, fam);
    if (r === 'expulso') evict(state, ctx, fam, effectiveOwner(ctx, ctx.buildingById.get(fam.house)?.owner, getSettlement(ctx, fam.settlement)));
  }
  for (const fam of state.families) {
    if (fam.gone || !fam.rent) continue;
    const house = ctx.buildingById.get(fam.house)!;
    const owner = effectiveOwner(ctx, house.owner, getSettlement(ctx, house.settlement));
    if (fam.money >= d.precoCasa + d.aluguelDia * 10) {
      transfer(fam, owner, d.precoCasa);
      house.owner = fam.id;
      delete fam.rent;
      emit(state, 'casa_comprada', [fam.members[0]!], { familia: fam.name, valor: d.precoCasa, dono: familyLabel(owner) });
      for (const c of membersOf(ctx, fam)) remember(state, ctx, c, 'casa_propria');
      continue;
    }
    if (fam.money >= fam.rent.perDay) {
      transfer(fam, owner, fam.rent.perDay);
      fam.rent.unpaid = 0;
      continue;
    }
    fam.rent.unpaid++;
    if (fam.rent.unpaid === d.diasDespejo - 2) emit(state, 'aluguel_atrasado', [fam.members[0]!], { familia: fam.name, dono: familyLabel(owner) });
    if (fam.rent.unpaid >= d.diasDespejo) evict(state, ctx, fam, owner);
  }
  for (const s of livingSettlements(state)) {
    updateChurch(state, ctx, s);
    updateLordPolicy(state, ctx, s);
    // Talha: o senhor recolhe uma parte do dinheiro parado (acima do que a família precisa para viver).
    const lord = lordFamily(ctx, s);
    const rate = taxRate(ctx, s, 'talha');
    let talha = 0;
    for (const fam of state.families) {
      if (fam.gone || fam.lord || fam.settlement !== s.id) continue;
      const free = fam.money - d.isencaoTalhaPorPessoa * Math.max(1, membersOf(ctx, fam).length);
      if (free > 0) talha += transfer(fam, lord, Math.floor(free * rate));
    }
    addLedger(s, 'talha', talha);
    if (talha > 0) emit(state, 'talha', [], { valor: talha }, s.id);
    // Esmola: parte do que passa da reserva do senhor volta às famílias mais pobres (quanto, depende dele).
    const lc = lordCiv(ctx, s);
    const share = Math.min(1, d.esmolaSenhor * (lc ? modsOf(ctx, lc).lord.esmola : 1));
    const budget = Math.floor((lord.money - d.reservaSenhor) * share);
    if (budget > 0) {
      const [given, n] = giveAlms(state, ctx, s, lord, budget, d.isencaoTalhaPorPessoa / 2);
      addLedger(s, 'esmola', given);
      if (given > 0) emit(state, 'esmola_moedas', lc ? [lc.id] : [], { valor: given, qtd: n }, s.id);
    }
    // A igreja também dá esmola com o dízimo que sobra.
    const church = churchFamily(ctx, s);
    const ig = ctx.data.politicas.igreja;
    if (church) {
      const b = Math.floor((church.money - ig.reserva) * ig.esmola);
      if (b > 0) {
        const [given, n] = giveAlms(state, ctx, s, church, b, d.isencaoTalhaPorPessoa / 2);
        addLedger(s, 'esmola_igreja', given);
        const priest = membersOf(ctx, church).find((c) => ctx.data.profissao.get(c.profession)?.tags.includes('fe'));
        if (given > 0) emit(state, 'esmola_igreja', priest ? [priest.id] : [], { valor: given, qtd: n }, s.id);
      }
    }
  }
  for (const s of livingSettlements(state)) {
    s.medianWealth = medianWealth(state, ctx, s);
    s.folk = countFolk(state, s.id);
  }
}

/** Despejo: a família inteira sai do vilarejo (muda para um vilarejo afim com casa vazia, ou vai embora). */
function evict(state: SimState, ctx: Ctx, fam: Family, owner: Family): void {
  const members = membersOf(ctx, fam);
  if (members.length === 0) return;
  emit(state, 'despejo', [members[0]!.id], { familia: fam.name, dono: familyLabel(owner), qtd: members.length });
  if (migrateFamily(state, ctx, fam, 'despejo')) return;
  for (const c of members) departCiv(state, ctx, c);
}

/** A família passa a morar em `house` (casa vazia): compra, se tem dinheiro bastante, ou aluga do dono. */
export function takeHouse(state: SimState, ctx: Ctx, fam: Family, house: Building, civ: Civ): void {
  const d = ctx.data.config.dinheiro;
  const owner = effectiveOwner(ctx, house.owner, getSettlement(ctx, house.settlement));
  if (owner !== fam && fam.money >= d.precoCasa + d.aluguelDia * 10) {
    transfer(fam, owner, d.precoCasa);
    house.owner = fam.id;
    emit(state, 'casa_comprada', [civ.id], { familia: fam.name, valor: d.precoCasa, dono: familyLabel(owner) });
    remember(state, ctx, civ, 'casa_propria');
  } else if (owner !== fam) {
    fam.rent = { landlord: owner.id, perDay: d.aluguelDia, unpaid: 0 };
    emit(state, 'casa_alugada', [civ.id], { valor: d.aluguelDia, dono: familyLabel(owner) });
  }
}

/** Tira um civil do vilarejo agora (vai embora); cama, família e laços são resolvidos em onCivGone. */
export function departCiv(state: SimState, ctx: Ctx, civ: Civ): void {
  if (!civ.alive) return;
  civ.alive = false;
  civ.departed = state.tick;
  civ.task = null;
  delete civ.crisis;
  onCivGone(state, ctx, civ, 'partida');
}

/** Moedas por pessoa da família do meio de um vilarejo (sem o senhor). */
export function medianWealth(state: SimState, ctx: Ctx, s: Settlement): number {
  const vals: number[] = [];
  for (const f of state.families) {
    if (f.gone || f.lord || f.settlement !== s.id) continue;
    const n = membersOf(ctx, f).length;
    if (n > 0) vals.push(f.money / n);
  }
  if (vals.length === 0) return 0;
  vals.sort((a, b) => a - b);
  return Math.round(vals[vals.length >> 1]!);
}

/** Riqueza da família de um civil em relação à do meio (1 = igual). */
export function wealthRatio(ctx: Ctx, civ: Civ, median: number): number {
  const fam = ctx.familyById.get(civ.family);
  if (!fam) return 1;
  const n = Math.max(1, membersOf(ctx, fam).length);
  return median > 0 ? fam.money / n / median : 1;
}

/** Moradores vivos de cada povo num vilarejo (em ordem de chegada do povo). */
export function countFolk(state: SimState, settlement: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of state.civs) if (c.alive && c.settlement === settlement) out[c.povo] = (out[c.povo] ?? 0) + 1;
  return out;
}

/** Casas vazias de um vilarejo (para forasteiros), em ordem de id. */
export function emptyHouses(state: SimState, settlement: number) {
  return state.buildings.filter((b) => b.settlement === settlement && b.kind === 'casa' && b.residents.length === 0);
}

