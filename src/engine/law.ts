/**
 * Lei: o senhor contrata guardas (pagos com os impostos), que fazem a ronda e podem pegar
 * ladrões em flagrante. O ladrão pego devolve o que roubou e fica alguns dias na cadeia;
 * na terceira vez, é expulso do vilarejo. O guarda covarde às vezes finge que não viu;
 * o ganancioso aceita suborno.
 */
import { changeProfession, isFixedProfession } from './career';
import { modsOf, refusingTrait, type Ctx, livingSettlements } from './context';
import { emit } from './events';
import { departCiv, familyOf } from './family';
import { consign, foodByValue, lordFamily, lordGives, transfer } from './market';
import { remember } from './mood';
import { addLedger } from './policy';
import { lawValue } from './realm';
import { chance } from './rng';
import { add, take } from './stock';
import type { Building, Civ, Family, Settlement, SimState } from './types';

export function isGuard(ctx: Ctx, civ: Civ): boolean {
  return ctx.data.profissao.get(civ.profession)?.tags.includes('guarda') ?? false;
}

function guardProfession(ctx: Ctx): string | undefined {
  return ctx.data.profissoes.find((p) => p.tags.includes('guarda'))?.id;
}

export function jailOf(state: SimState, s: Settlement): Building | undefined {
  return state.buildings.find((b) => b.settlement === s.id && b.kind === 'cadeia');
}

/**
 * Quantos guardas o senhor quer (pela população) e pode pagar (pelo cofre). Para contratar,
 * exige o salário de todos por `diasReservaSalario`; para manter, só um terço disso (assim não
 * contrata e dispensa o mesmo guarda dia sim, dia não).
 */
export function wantedGuards(state: SimState, ctx: Ctx, s: Settlement, hiring = true): number {
  const lei = ctx.data.config.lei;
  const pop = state.civs.filter((c) => c.alive && c.settlement === s.id).length;
  if (pop < lei.populacaoMinima || !guardProfession(ctx) || !jailOf(state, s)) return 0;
  let n = Math.floor(pop / lei.habitantesPorGuarda);
  const money = lordFamily(ctx, s).money;
  const days = hiring ? lei.diasReservaSalario : lei.diasReservaSalario / 3;
  while (n > 0 && money < n * lei.salarioGuarda * days) n--;
  return n;
}

/** Tira alguém da guarda: volta ao ofício de antes. */
function leaveGuard(state: SimState, ctx: Ctx, civ: Civ, type: 'guarda_dispensado' | 'guarda_largou', motivo: string): void {
  const back = civ.prevProfession && ctx.data.profissao.has(civ.prevProfession) ? civ.prevProfession
    : ctx.data.profissoes.find((p) => !isFixedProfession(ctx, p.id) && !refusingTrait(ctx, civ, p.id))?.id;
  if (!back) return;
  changeProfession(state, ctx, civ, back, false);
  delete civ.prevProfession;
  delete civ.unpaid;
  emit(state, type, [civ.id], { profissao: back, motivo });
}

/** Uma vez por dia, de manhã: o senhor contrata ou dispensa guardas e paga os salários. */
export function updateGuards(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round((cfg.tempo.horaAcordar + 0.06) * tpd)) return;
  const lei = cfg.lei;
  const gp = guardProfession(ctx);
  if (!gp) return;
  for (const s of livingSettlements(state)) {
    const lord = lordFamily(ctx, s);
    const civs = state.civs.filter((c) => c.alive && c.settlement === s.id);
    const guards = civs.filter((c) => isGuard(ctx, c));
    const want = wantedGuards(state, ctx, s);
    const keep = wantedGuards(state, ctx, s, false);
    if (guards.length < want) {
      // Quem ganha menos do que o salário de guarda, e não está preso, em crise nem tem ficha suja.
      let best: { civ: Civ; now: number } | undefined;
      const count = new Map<string, number>();
      for (const c of civs) count.set(c.profession, (count.get(c.profession) ?? 0) + 1);
      for (const c of civs) {
        // O último do ofício fica (como na troca de ofício: a cadeia não se perde).
        if ((count.get(c.profession) ?? 0) <= 1) continue;
        if (isFixedProfession(ctx, c.profession) || c.jail || c.crisis || c.away !== undefined || (c.crimes ?? 0) > 0) continue;
        if (c.profession === c.passion || refusingTrait(ctx, c, gp) || familyOf(ctx, c).lord) continue;
        const now = s.earnings[c.profession] ?? 0;
        if (now >= lei.salarioGuarda) continue;
        if (!best || now < best.now || (now === best.now && c.id < best.civ.id)) best = { civ: c, now };
      }
      if (best) {
        const c = best.civ;
        const from = c.profession;
        c.prevProfession = from;
        changeProfession(state, ctx, c, gp, false);
        remember(state, ctx, c, 'virou_guarda');
        emit(state, 'guarda_contratado', [c.id], { valor: lei.salarioGuarda, antes: Math.round(best.now), de: from });
      }
    } else if (guards.length > keep) {
      // Dispensa o mais novo na guarda.
      const last = guards.reduce((a, b) => ((b.careerSince ?? 0) > (a.careerSince ?? 0) ? b : a));
      leaveGuard(state, ctx, last, 'guarda_dispensado', 'cofre_sem_salario');
    }
    // Salários.
    for (const g of civs.filter((c) => isGuard(ctx, c))) {
      const paid = transfer(lord, familyOf(ctx, g), lei.salarioGuarda);
      addLedger(s, 'guarda', paid);
      if (paid >= lei.salarioGuarda) {
        g.unpaid = 0;
        continue;
      }
      g.unpaid = (g.unpaid ?? 0) + 1;
      remember(state, ctx, g, 'sem_salario');
      if (g.unpaid >= lei.diasSemSalario) leaveGuard(state, ctx, g, 'guarda_largou', 'sem_salario');
    }
  }
}

/** O guarda está de serviço (acordado, livre, fora de crise)? */
function onDuty(ctx: Ctx, g: Civ): boolean {
  return g.alive && isGuard(ctx, g) && !g.jail && !g.crisis && g.task?.action !== 'dormir';
}

export interface Loot {
  item: string;
  q: number;
  /** Família roubada (casa); sem ela, o furto foi na feira. */
  victim?: Family;
}

/**
 * Um roubo acabou de acontecer: algum guarda por perto viu? Se pegar, o ladrão devolve o que levou
 * e vai preso (ou é expulso, se for reincidente). Devolve true se o ladrão foi pego.
 */
export function tryCatch(state: SimState, ctx: Ctx, thief: Civ, loot: Loot): boolean {
  const lei = ctx.data.config.lei;
  const s = state.settlements.find((x) => x.id === thief.settlement)!;
  let guard: Civ | undefined;
  let dist = Infinity;
  for (const g of state.civs) {
    if (g === thief || g.settlement !== s.id || !onDuty(ctx, g)) continue;
    const d = Math.sqrt((g.x - thief.x) ** 2 + (g.y - thief.y) ** 2);
    if (d <= lei.raioGuarda && (d < dist || (d === dist && guard && g.id < guard.id))) {
      guard = g;
      dist = d;
    }
  }
  if (!guard) return false;
  const spear = ctx.data.profissao.get(guard.profession)?.ferramenta;
  const armed = !spear || guard.possessions.some((p) => p.item === spear);
  const p = lei.chancePegar * (1 - (dist / lei.raioGuarda) * 0.5) * (armed ? 1 : lei.multSemLanca);
  if (!chance(state.rng, p)) return false;
  const gm = modsOf(ctx, guard).guard;
  if (gm.ignora > 0 && chance(state.rng, gm.ignora)) {
    emit(state, 'guarda_ignorou', [thief.id, guard.id]);
    return false;
  }
  const tf = familyOf(ctx, thief);
  if (gm.suborno > 0 && tf.money >= lei.subornoMin && chance(state.rng, gm.suborno)) {
    const v = transfer(tf, familyOf(ctx, guard), Math.min(tf.money, lei.subornoMax));
    emit(state, 'suborno', [thief.id, guard.id], { valor: v });
    return false;
  }
  // Devolve o que roubou (à casa roubada, ou à feira, como mercadoria do senhor).
  const back = take(tf.stock, loot.item, loot.q);
  if (loot.victim && !loot.victim.gone) add(loot.victim.stock, loot.item, back);
  else consign(state, ctx, s, s.lord, loot.item, back);
  thief.crimes = (thief.crimes ?? 0) + 1;
  remember(state, ctx, thief, 'pego_roubando');
  if (thief.crimes >= lawValue(ctx, state, s, 'justica')) {
    emit(state, 'expulso', [thief.id, guard.id], { vezes: thief.crimes });
    departCiv(state, ctx, thief);
    return true;
  }
  const jail = jailOf(state, s)!;
  thief.jail = { until: state.tick + Math.round(lei.diasPrisao * ctx.data.config.tempo.ticksPorDia), building: jail.id };
  thief.task = null;
  emit(state, 'preso', [thief.id, guard.id], { qtd: loot.q, item: loot.item, dias: lei.diasPrisao });
  return true;
}

/** Presos: o carcereiro dá comida (do senhor), água e cobertor nas horas certas; quem cumpriu a pena sai. */
export function updatePrisoners(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  const meal = cfg.lei.horasRefeicaoPresos.some((h) => state.tick % tpd === Math.round(h * tpd));
  for (const c of state.civs) {
    if (!c.alive || !c.jail) continue;
    if (state.tick >= c.jail.until) {
      delete c.jail;
      c.task = null;
      remember(state, ctx, c, 'preso');
      emit(state, 'solto', [c.id]);
      continue;
    }
    if (!meal) continue;
    const s = state.settlements.find((x) => x.id === c.settlement)!;
    for (const it of foodByValue(ctx, s)) {
      const nut = ctx.data.item.get(it)?.nutricao ?? 0;
      while ((c.needs.fome ?? 1) < 0.85 && nut > 0 && lordGives(ctx, s, it, 1) > 0) c.needs.fome = Math.min(1, (c.needs.fome ?? 0) + nut);
      if ((c.needs.fome ?? 1) >= 0.85) break;
    }
    if (c.needs.sede !== undefined) c.needs.sede = 1;
    if (c.needs.calor !== undefined) c.needs.calor = Math.max(c.needs.calor, 0.6);
  }
}
