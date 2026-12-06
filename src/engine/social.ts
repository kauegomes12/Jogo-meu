/**
 * Convívio: quem está perto de alguém ganha companhia; de vez em quando duas pessoas conversam.
 * Boa conversa aproxima (amizade), discussão afasta (rivalidade). Os laços ficam em `civ.ties`
 * e são a base para as relações da Fatia 6.
 */
import { modsOf, type Ctx } from './context';
import { emit, emitThrottled } from './events';
import { remember } from './mood';
import { isSleeping } from './needs';
import { chance, nextInt } from './rng';
import { understanding } from './names';
import type { Civ, SimState } from './types';

const TIE_MAX = 10;

export function tieOf(civ: Civ, other: number): number {
  return civ.ties.find((t) => t.id === other)?.v ?? 0;
}

/** Muda o laço de `civ` com `other` e devolve o valor novo. Com laços demais, esquece o mais fraco. */
function shiftTie(ctx: Ctx, civ: Civ, other: number, dv: number): number {
  let t = civ.ties.find((x) => x.id === other);
  if (!t) {
    if (civ.ties.length >= ctx.data.config.social.maxLacos) {
      let weak = 0;
      for (let i = 1; i < civ.ties.length; i++) if (Math.abs(civ.ties[i]!.v) < Math.abs(civ.ties[weak]!.v)) weak = i;
      if (Math.abs(civ.ties[weak]!.v) >= Math.abs(dv) * 2) return 0;
      civ.ties.splice(weak, 1);
    }
    t = { id: other, v: 0 };
    civ.ties.push(t);
  }
  t.v = Math.max(-TIE_MAX, Math.min(TIE_MAX, Math.round((t.v + dv) * 100) / 100));
  return t.v;
}

export function isFriend(ctx: Ctx, civ: Civ, other: number): boolean {
  return tieOf(civ, other) >= ctx.data.config.social.amizade;
}

export function isRival(ctx: Ctx, civ: Civ, other: number): boolean {
  return tieOf(civ, other) <= ctx.data.config.social.rivalidade;
}

/** Quem pode conversar agora: vivo, acordado, parado (esperando, trabalhando, sentado). */
function available(civ: Civ): boolean {
  if (!civ.alive || civ.away !== undefined || isSleeping(civ)) return false;
  const k = civ.task?.steps[civ.task.i]?.k;
  return k !== 'move';
}

/** Testa companhia e conversas a cada `intervaloConversa` ticks. */
export function updateSocial(state: SimState, ctx: Ctx): void {
  const soc = ctx.data.config.social;
  if (state.tick % soc.intervaloConversa !== 0) return;
  const tpd = ctx.data.config.tempo.ticksPorDia;
  const r2 = soc.raioConversa * soc.raioConversa;
  const gain = (soc.ganhoCompanhiaPorDia * soc.intervaloConversa) / tpd;
  const pool = state.civs.filter(available);
  const talked = new Set<number>();
  for (const a of pool) {
    const near: Civ[] = [];
    for (const b of pool) {
      if (b === a || b.settlement !== a.settlement) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      if (dx * dx + dy * dy <= r2) near.push(b);
    }
    if (near.length === 0) continue;
    if (a.needs.companhia !== undefined) a.needs.companhia = Math.min(1, a.needs.companhia + gain);
    if (talked.has(a.id) || !chance(state.rng, soc.chanceConversa)) continue;
    const free = near.filter((b) => !talked.has(b.id));
    if (free.length === 0) continue;
    const b = free[nextInt(state.rng, 0, free.length - 1)]!;
    // Língua diferente: a conversa muitas vezes não engata.
    const und = understanding(ctx.data, a.povo, b.povo);
    if (und < 1 && !chance(state.rng, und)) continue;
    talked.add(a.id);
    talked.add(b.id);
    converse(state, ctx, a, b);
  }
}

function converse(state: SimState, ctx: Ctx, a: Civ, b: Civ): void {
  const soc = ctx.data.config.social;
  const tie = (tieOf(a, b.id) + tieOf(b, a.id)) / 2;
  const ma = modsOf(ctx, a);
  const mb = modsOf(ctx, b);
  let p = soc.chanceDiscussao * ma.quarrel * mb.quarrel;
  // Quem desconfia de estrangeiros briga mais com gente de outro povo.
  if (a.povo !== b.povo) p *= ma.xeno.discussao * mb.xeno.discussao;
  if (tie <= soc.rivalidade) p *= 2.5;
  else if (tie >= soc.amizade) p *= 0.3;
  if (a.mood < 35 || b.mood < 35) p *= 1.5;
  const quarrel = chance(state.rng, Math.min(0.9, p));
  const dv = quarrel ? -1.5 : 1;
  const before = Math.min(tieOf(a, b.id), tieOf(b, a.id));
  const beforeMax = Math.max(tieOf(a, b.id), tieOf(b, a.id));
  const va = shiftTie(ctx, a, b.id, dv);
  const vb = shiftTie(ctx, b, a.id, dv);
  if (quarrel) {
    remember(state, ctx, a, 'discussao');
    remember(state, ctx, b, 'discussao');
    emitThrottled(state, a, 'discussao', ctx.data.config.tempo.ticksPorDia, [a.id, b.id]);
    if (beforeMax > soc.rivalidade && Math.max(va, vb) <= soc.rivalidade) emit(state, 'rivalidade', [a.id, b.id]);
  } else {
    const friends = tie >= soc.amizade;
    remember(state, ctx, a, friends ? 'conversa_amigo' : 'boa_conversa');
    remember(state, ctx, b, friends ? 'conversa_amigo' : 'boa_conversa');
    if (before < soc.amizade && Math.min(va, vb) >= soc.amizade) emit(state, 'amizade', [a.id, b.id]);
  }
}

/** Alguém saiu do vilarejo: amigos sentem a morte; os laços com a pessoa somem. */
export function forgetCiv(state: SimState, ctx: Ctx, gone: Civ, died: boolean): void {
  for (const o of state.civs) {
    if (o.id === gone.id) continue;
    const k = o.ties.findIndex((t) => t.id === gone.id);
    if (k < 0) continue;
    if (died && o.alive && o.ties[k]!.v >= ctx.data.config.social.amizade) remember(state, ctx, o, 'amigo_morreu');
    o.ties.splice(k, 1);
  }
}
