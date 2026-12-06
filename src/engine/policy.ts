/**
 * O senhor governa: o nível de cada imposto (taxa da feira, talha, dízimo) sai da personalidade
 * dele e do estado do cofre. O jogador pode fixar um imposto; aí o senhor não mexe mais nele.
 * O dízimo vai para a família do sacerdote, que dá esmola com o que sobra.
 */
import { modsOf, type Ctx } from './context';
import type { ImpostoId } from './data/schema';
import { emit } from './events';
import { lordFamily, transfer } from './market';
import { lawValue } from './realm';
import type { Civ, Family, Settlement, SimState } from './types';

export const TAXES: readonly ImpostoId[] = ['feira', 'talha', 'dizimo'];

/** Alíquota de um imposto no nível atual. */
export function taxRate(ctx: Ctx, s: Settlement, key: ImpostoId): number {
  return ctx.data.politicas.impostos[key].niveis[s.policy[key]] ?? 0;
}

/** "a taxa da feira", "o dízimo" (para os textos do log). */
function taxLabel(ctx: Ctx, key: ImpostoId): string {
  const t = ctx.data.politicas.impostos[key];
  return `${t.artigo} ${t.nome.toLowerCase()}`;
}

/** O senhor em pessoa (o membro vivo da família do senhor com ofício de nobre). */
export function lordCiv(ctx: Ctx, s: Settlement): Civ | undefined {
  for (const id of lordFamily(ctx, s).members) {
    const c = ctx.civById.get(id);
    if (c?.alive && ctx.data.profissao.get(c.profession)?.tags.includes('nobre')) return c;
  }
  return undefined;
}

/**
 * O nível que o senhor prefere para um imposto: normal, mudado pela personalidade e pelo cofre,
 * sem passar do teto que o reino permite (`cap`; o dízimo é da igreja e não tem teto).
 */
function preferredLevel(ctx: Ctx, key: ImpostoId, lord: Civ | undefined, money: number, cap = 2): number {
  const p = ctx.data.politicas.senhor;
  const reserve = ctx.data.config.dinheiro.reservaSenhor;
  const m = lord ? modsOf(ctx, lord).lord : { imposto: 0, dizimo: 0, esmola: 1 };
  let level = 1 + (key === 'dizimo' ? m.dizimo : m.imposto);
  if (key !== 'dizimo') {
    if (money < reserve * p.cofreBaixo) level++;
    else if (money > reserve * p.cofreAlto) level--;
    level = Math.min(level, cap);
  }
  return Math.max(0, Math.min(2, level));
}

/** Os níveis com que o vilarejo começa (sem olhar o cofre). */
export function initialPolicy(state: SimState, ctx: Ctx, s: Settlement): void {
  const lord = lordCiv(ctx, s);
  const reserve = ctx.data.config.dinheiro.reservaSenhor;
  const cap = lawValue(ctx, state, s, 'teto');
  for (const k of TAXES) s.policy[k] = preferredLevel(ctx, k, lord, reserve, cap);
}

/** Uma vez por dia: o senhor ajusta um imposto (um passo de cada vez, sem mexer no que o jogador fixou). */
export function updateLordPolicy(state: SimState, ctx: Ctx, s: Settlement): void {
  enforceCap(state, ctx, s);
  const tpd = ctx.data.config.tempo.ticksPorDia;
  if (state.tick - s.policyChanged < ctx.data.politicas.senhor.diasEntreMudancas * tpd) return;
  const lord = lordCiv(ctx, s);
  const money = lordFamily(ctx, s).money;
  const cap = lawValue(ctx, state, s, 'teto');
  for (const k of TAXES) {
    if (s.policyByPlayer[k]) continue;
    const want = preferredLevel(ctx, k, lord, money, cap);
    if (want === s.policy[k]) continue;
    const step = want > s.policy[k] ? 1 : -1;
    s.policy[k] += step;
    s.policyChanged = state.tick;
    emit(state, step > 0 ? 'imposto_sobe' : 'imposto_desce', lord ? [lord.id] : [], {
      imposto: taxLabel(ctx, k),
      nivel: ctx.data.politicas.niveis[s.policy[k]]!,
      motivo: money < ctx.data.config.dinheiro.reservaSenhor * ctx.data.politicas.senhor.cofreBaixo ? 'cofre_vazio'
        : money > ctx.data.config.dinheiro.reservaSenhor * ctx.data.politicas.senhor.cofreAlto ? 'cofre_cheio' : 'gosto_senhor',
    }, s.id);
    return;
  }
}

/**
 * A lei do reino vale na hora: imposto acima do teto (do senhor ou fixado pelo jogador) desce
 * para o teto (ex.: o rei baixou o teto, ou o vilarejo passou a um reino mais brando).
 */
function enforceCap(state: SimState, ctx: Ctx, s: Settlement): void {
  const cap = lawValue(ctx, state, s, 'teto');
  for (const k of TAXES) {
    if (k === 'dizimo' || s.policy[k] <= cap) continue;
    s.policy[k] = cap;
    const lord = lordCiv(ctx, s);
    emit(state, 'imposto_desce', lord ? [lord.id] : [], {
      imposto: taxLabel(ctx, k), nivel: ctx.data.politicas.niveis[cap]!, motivo: 'lei_reino',
    }, s.id);
  }
}

/** Comando do jogador: fixa um imposto num nível, ou devolve a decisão ao senhor. */
export function setPolicy(state: SimState, ctx: Ctx, s: Settlement, key: ImpostoId, level: number | null): void {
  if (!TAXES.includes(key)) return;
  if (level === null) {
    delete s.policyByPlayer[key];
    return;
  }
  const cap = key === 'dizimo' ? 2 : lawValue(ctx, state, s, 'teto');
  const lv = Math.max(0, Math.min(cap, Math.round(level)));
  s.policyByPlayer[key] = true;
  if (s.policy[key] === lv) return;
  s.policy[key] = lv;
  emit(state, 'imposto_jogador', [], {
    imposto: taxLabel(ctx, key), nivel: ctx.data.politicas.niveis[lv]!,
  }, s.id);
}

/** Família do sacerdote vivo do vilarejo (recebe o dízimo). */
export function updateChurch(state: SimState, ctx: Ctx, s: Settlement): void {
  const priest = state.civs.find((c) => c.alive && c.settlement === s.id && ctx.data.profissao.get(c.profession)?.tags.includes('fe'));
  if (priest) s.church = priest.family;
  else delete s.church;
}

export function churchFamily(ctx: Ctx, s: Settlement): Family | undefined {
  const f = s.church !== undefined ? ctx.familyById.get(s.church) : undefined;
  return f && !f.gone ? f : undefined;
}

export function addLedger(s: Settlement, key: string, v: number): void {
  if (v !== 0) s.ledger[key] = (s.ledger[key] ?? 0) + v;
}

/** Moedas para os mais pobres: quem tem menos (por pessoa) recebe primeiro, até um piso. Devolve [dado, famílias]. */
export function giveAlms(state: SimState, ctx: Ctx, s: Settlement, giver: Family, budget: number, perPersonFloor: number): [number, number] {
  const poor = state.families
    .filter((f) => !f.gone && !f.lord && f !== giver && f.settlement === s.id && f.members.length > 0)
    .map((f) => ({ f, gap: Math.floor(perPersonFloor * f.members.length - f.money) }))
    .filter((x) => x.gap > 0)
    .sort((a, b) => b.gap - a.gap || a.f.id - b.f.id);
  let given = 0;
  let n = 0;
  for (const { f, gap } of poor) {
    if (budget <= 0) break;
    const g = transfer(giver, f, Math.min(gap, budget));
    budget -= g;
    given += g;
    n++;
  }
  return [given, n];
}
