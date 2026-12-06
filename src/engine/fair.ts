/**
 * Feira grande: uma vez por estação, mercadores de fora passam pelos vilarejos maiores. Compram o
 * que encalha (com desconto, de cada dono) e vendem ao senhor ferramentas, roupas e móveis que faltam.
 * As moedas entram e saem pela fronteira, como com os forasteiros.
 */
import { dayOf } from './calendar';
import { livingSettlements, populationOf, type Ctx } from './context';
import { emit } from './events';
import { consign, lordFamily, priceOf, sellToOutsiders } from './market';
import { addLedger } from './policy';
import { get } from './stock';
import type { Settlement, SimState } from './types';

/** "machado:12,roupa:4" (o mesmo formato da carga das carroças). */
function listText(q: Map<string, number>): string {
  return [...q].map(([k, n]) => `${k}:${n}`).join(',');
}

/** É o dia e a hora da feira grande? */
export function isFairTime(state: SimState, ctx: Ctx): boolean {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  return dayOf(state.tick, cfg) % cfg.tempo.diasPorEstacao === cfg.feiraGrande.diaDaEstacao - 1 &&
    state.tick % tpd === Math.round((cfg.tempo.horaAcordar + 0.2) * tpd);
}

/** Os mercadores num vilarejo: compram a sobra, vendem o que falta. */
export function holdFair(state: SimState, ctx: Ctx, s: Settlement): void {
  const f = ctx.data.config.feiraGrande;
  // Compram o que sobra muito além da meta (o que ninguém vai usar tão cedo), até o orçamento deles:
  // primeiro o encalhe que vale mais.
  const extraOf = (id: string) => get(s.stock, id) - Math.ceil(f.sobraMinima * (s.targets[id] ?? 0));
  const offer = ctx.data.itens
    .filter((it) => !f.naoCompram.includes(it.categoria) && extraOf(it.id) > 0)
    .map((it) => ({ id: it.id, extra: extraOf(it.id), price: priceOf(ctx, s, it.id) * (1 - f.desconto) }))
    .sort((a, b) => b.extra * b.price - a.extra * a.price || (a.id < b.id ? -1 : 1));
  const bought = new Map<string, number>();
  let budget = f.orcamento;
  let valueIn = 0;
  for (const { id, extra, price } of offer) {
    if (budget <= 0) break;
    const n = Math.min(extra, Math.floor(budget / Math.max(0.01, price)));
    const [got, paid] = sellToOutsiders(state, ctx, s, id, n, price);
    if (got <= 0) continue;
    bought.set(id, got);
    budget -= paid;
    valueIn += paid;
  }
  // Vendem ao senhor, ao preço do dia, o que falta das categorias que trazem (o mais em falta primeiro),
  // com a parte do cofre que ele separa para isso.
  const lord = lordFamily(ctx, s);
  let purse = Math.floor(Math.max(0, lord.money - ctx.data.config.dinheiro.reservaSenhor * 0.5) * f.parteDoCofre);
  const sold = new Map<string, number>();
  let valueOut = 0;
  const wants = ctx.data.itens
    .filter((it) => f.vendem.includes(it.categoria) && (s.shortage[it.id] ?? 0) >= f.faltaMinima)
    .sort((a, b) => (s.shortage[b.id] ?? 0) - (s.shortage[a.id] ?? 0) || (a.id < b.id ? -1 : 1));
  for (const it of wants) {
    const price = priceOf(ctx, s, it.id);
    const want = Math.min(f.maxPorItem, Math.max(0, (s.targets[it.id] ?? 0) - get(s.stock, it.id)));
    const n = Math.min(want, Math.floor(purse / Math.max(0.01, price)));
    if (n <= 0) continue;
    const cost = Math.round(price * n);
    purse -= cost;
    lord.money -= cost;
    state.moneyOut += cost;
    consign(state, ctx, s, lord.id, it.id, n);
    sold.set(it.id, n);
    valueOut += cost;
  }
  addLedger(s, 'mercadores', valueOut);
  if (bought.size > 0 || sold.size > 0) {
    emit(state, 'feira_grande', [], {
      comprou: listText(bought) || 'nada', valorCompra: valueIn,
      vendeu: listText(sold) || 'nada', valorVenda: valueOut,
    }, s.id);
  }
}

/** Uma vez por estação, nos vilarejos com gente bastante. */
export function updateFair(state: SimState, ctx: Ctx): void {
  if (!isFairTime(state, ctx)) return;
  const min = ctx.data.config.feiraGrande.populacaoMinima;
  for (const s of livingSettlements(state)) if (populationOf(s) >= min) holdFair(state, ctx, s);
}
