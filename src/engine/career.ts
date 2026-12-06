/**
 * Troca de ofício pelo ganho: quem está parado no seu ofício (sem procura, fora de estação,
 * sem insumo) muda para um ofício em que todos estão ocupados e o produto falta. Entre as
 * opções, escolhe a que rende mais: o tamanho da falta em moedas (preço do dia das saídas menos
 * o dos insumos) dividido entre quem já está no ofício, limitado ao que uma pessoa faz num dia.
 * Poucas trocas por dia, e ninguém troca de novo antes de uma estação.
 */
import { modsOf, populationOf, professionOpen, refusingTrait, type Ctx, livingSettlements } from './context';
import { emit } from './events';
import { priceOf } from './market';
import { remember } from './mood';
import { deficitOf, seasonMult } from './economy';
import { get } from './stock';
import type { Civ, Settlement, SimState } from './types';

/** Ofícios que não entram na troca (o senhor, o sacerdote, o curandeiro, a guarda). */
export function isFixedProfession(ctx: Ctx, prof: string): boolean {
  const p = ctx.data.profissao.get(prof);
  if (!p) return true;
  if (p.tags.some((t) => t === 'nobre' || t === 'fe' || t === 'cura' || t === 'guarda')) return true;
  return (ctx.data.receitasPorProfissao.get(prof) ?? []).length === 0;
}

/** Moedas por hora que um ofício rende hoje (a melhor receita que dá para fazer e tem procura). */
export function hourlyValue(state: SimState, ctx: Ctx, s: Settlement, prof: string): number {
  return bestRecipeValue(state, ctx, s, prof).hourly;
}

/**
 * A melhor receita do ofício hoje: moedas por hora e o tamanho da falta em moedas por dia
 * (o que todos os do ofício, juntos, podem faturar cobrindo a falta no horizonte).
 */
function bestRecipeValue(state: SimState, ctx: Ctx, s: Settlement, prof: string): { hourly: number; pool: number } {
  let hourly = 0;
  let pool = 0;
  for (const r of ctx.data.receitasPorProfissao.get(prof) ?? []) {
    const out = Object.keys(r.saidas)[0]!;
    if ((s.shortage[out] ?? 0) <= 0) continue;
    const season = seasonMult(ctx, state, r);
    if (season <= 0) continue;
    let value = 0;
    // Lotes que dá para fazer com o insumo à venda (sem insumo, a falta não vira trabalho).
    let batches = Infinity;
    for (const [inp, q] of Object.entries(r.entradas)) {
      batches = Math.min(batches, Math.floor(get(s.stock, inp) / q));
      value -= q * priceOf(ctx, s, inp);
    }
    if (batches <= 0) continue;
    for (const [o, q] of Object.entries(r.saidas)) value += q * priceOf(ctx, s, o);
    const h = (value / r.horas) * season;
    if (h <= hourly) continue;
    hourly = h;
    const o = ctx.data.config.oficio;
    pool = (Math.min(deficitOf(ctx, s, out) / r.saidas[out]!, batches) * value) / o.diasHorizonte;
  }
  return { hourly, pool };
}

/** Moedas por dia que mais uma pessoa ganharia no ofício (com `n` pessoas já nele). */
function dailyShare(state: SimState, ctx: Ctx, s: Settlement, prof: string, n: number): number {
  const v = bestRecipeValue(state, ctx, s, prof);
  return Math.min(v.hourly * ctx.data.config.oficio.horasDia, v.pool / Math.max(1, n));
}

/** Uma vez por dia: ganho e ocupação de cada ofício (suavizados), e zera as amostras do dia. */
export function updateEarnings(state: SimState, ctx: Ctx, s: Settlement, count: Record<string, number>): void {
  const k = ctx.data.config.oficio.suavizacao;
  for (const p of ctx.data.profissoes) {
    if (isFixedProfession(ctx, p.id)) continue;
    const v = dailyShare(state, ctx, s, p.id, count[p.id] ?? 0);
    const cur = s.earnings[p.id];
    s.earnings[p.id] = Math.round((cur === undefined ? v : cur + (v - cur) * k) * 100) / 100;
    const staff = s.occ.staff[p.id] ?? 0;
    const occ = staff > 0 ? (s.occ.busy[p.id] ?? 0) / staff : 0;
    const o = s.occupation[p.id];
    s.occupation[p.id] = Math.round((o === undefined ? occ : o + (occ - o) * k) * 1000) / 1000;
  }
  s.occ = { busy: {}, staff: {} };
}

/** O ofício tem receitas, mas nenhuma rende nesta estação (ex.: lavoura no inverno). */
function offSeason(state: SimState, ctx: Ctx, prof: string): boolean {
  const rs = ctx.data.receitasPorProfissao.get(prof) ?? [];
  return rs.length > 0 && rs.every((r) => seasonMult(ctx, state, r) <= 0);
}

/** O produto do ofício está faltando (alguma receita dele tem falta acima do limiar). */
function lacking(ctx: Ctx, s: Settlement, prof: string): boolean {
  const lim = ctx.data.config.oficio.faltaMinima;
  return (ctx.data.receitasPorProfissao.get(prof) ?? []).some((r) => (s.shortage[Object.keys(r.saidas)[0]!] ?? 0) >= lim);
}

/** Quanto a pessoa renderia num ofício, em relação a um mestre (perícia, paixão, ferramenta). */
function personalFactor(ctx: Ctx, civ: Civ, prof: string): number {
  const t = ctx.data.config.trabalho;
  let f = t.periciaBase + t.periciaPeso * (civ.skills[prof] ?? 0);
  if (civ.passion === prof) f *= t.multPaixao;
  const tool = ctx.data.profissao.get(prof)?.ferramenta;
  if (tool && !civ.possessions.some((p) => p.item === tool)) f *= ctx.data.config.oficio.multSemFerramenta;
  return f;
}

/** Muda o ofício de alguém (pelo jogador ou por conta própria). */
export function changeProfession(state: SimState, ctx: Ctx, civ: Civ, prof: string, forced = true): void {
  if (forced && civ.profession === civ.passion) remember(state, ctx, civ, 'tiraram_oficio');
  civ.profession = prof;
  civ.careerSince = state.tick;
  if (civ.task?.action === 'trabalhar' || civ.task?.action === 'bico') civ.task = null;
}

/** Uma vez por dia, de madrugada: quem ganha muito menos do que poderia troca de ofício. */
export function updateCareers(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round(cfg.tempo.horaAcordar * tpd) - 20) return;
  const o = cfg.oficio;
  for (const s of livingSettlements(state)) {
    const civs = state.civs.filter((c) => c.alive && c.settlement === s.id);
    const count: Record<string, number> = {};
    for (const c of civs) count[c.profession] = (count[c.profession] ?? 0) + 1;
    updateEarnings(state, ctx, s, count);
    const pop = populationOf(s);
    const options = ctx.data.profissoes.filter((p) => !isFixedProfession(ctx, p.id) && professionOpen(ctx, s, p.id, pop));
    const moves: { civ: Civ; to: string; gain: number; from: number; target: number }[] = [];
    // Para onde se vai: ofício com trabalho para todos, produto faltando e que rende hoje.
    const wanted = options.filter((p) => (s.occupation[p.id] ?? 0) >= o.ocupacaoAlta && lacking(ctx, s, p.id) &&
      hourlyValue(state, ctx, s, p.id) > 0);
    for (const civ of civs) {
      if (wanted.length === 0) break;
      // Quem ama o próprio ofício não o larga por dinheiro.
      if (isFixedProfession(ctx, civ.profession) || civ.crisis || civ.away !== undefined || civ.profession === civ.passion) continue;
      if (civ.careerSince !== undefined && state.tick - civ.careerSince < o.diasMinimos * tpd) continue;
      // Parado só pela estação (o agricultor no inverno): a terra volta a dar trabalho, não se larga o ofício.
      if (offSeason(state, ctx, civ.profession)) continue;
      // Quem sai: ofício com gente parada. O último do ofício fica (para a cadeia não se perder).
      if ((s.occupation[civ.profession] ?? 0) >= o.ocupacaoBaixa || (count[civ.profession] ?? 0) <= 1) continue;
      const now = (s.earnings[civ.profession] ?? 0) * personalFactor(ctx, civ, civ.profession);
      const need = o.limiarTroca * modsOf(ctx, civ).careerResist;
      let best: { to: string; v: number } | undefined;
      for (const p of wanted) {
        if (p.id === civ.profession || refusingTrait(ctx, civ, p.id)) continue;
        // Quanto ganharia chegando lá (a falta dividida com quem já está, mais ele).
        const v = dailyShare(state, ctx, s, p.id, (count[p.id] ?? 0) + 1) * personalFactor(ctx, civ, p.id);
        if (v - now < o.ganhoMinimo || (v + 1) / (now + 1) < need) continue;
        if (!best || v > best.v) best = { to: p.id, v };
      }
      if (best) moves.push({ civ, to: best.to, gain: (best.v + 1) / (now + 1), from: now, target: best.v });
    }
    moves.sort((a, b) => b.gain - a.gain || a.civ.id - b.civ.id);
    const used = new Set<string>();
    let done = 0;
    for (const m of moves) {
      if (done >= o.maxTrocasPorDia) break;
      if (used.has(m.to) || (count[m.civ.profession] ?? 0) <= 1) continue;
      used.add(m.to);
      const from = m.civ.profession;
      count[from] = (count[from] ?? 0) - 1;
      count[m.to] = (count[m.to] ?? 0) + 1;
      changeProfession(state, ctx, m.civ, m.to, false);
      emit(state, 'troca_oficio', [m.civ.id], {
        de: from, profissao: m.to, antes: Math.round(m.from), depois: Math.round(m.target),
      });
      done++;
    }
  }
}
