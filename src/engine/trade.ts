/**
 * Compras fora: o senhor manda buscar na vila vizinha o que ninguém faz no seu vilarejo
 * (a aldeia pequena não tem ferreiro nem tecelão) e, em emergência, comida. Paga os donos lá
 * (as moedas mudam de vilarejo, não somem) e põe à venda na sua feira, como mercadoria dele.
 * Por enquanto a mercadoria chega na hora; na 5c ela viaja de carroça.
 */
import { livingSettlements, type Ctx } from './context';
import { emit } from './events';
import { buy, consign, lordFamily, priceOf } from './market';
import { addLedger, lordCiv } from './policy';
import { foodValue, get } from './stock';
import { CAT_FOOD, deficitOf, dailyConsumption } from './economy';
import type { Settlement, SimState } from './types';

/** Alguém do vilarejo faz este item (como produto principal ou subproduto)? */
function madeHere(ctx: Ctx, item: string, count: Record<string, number>): boolean {
  return (ctx.data.receitasQueProduzem.get(item) ?? []).some((r) => (count[r.profissao] ?? 0) > 0);
}

/** Uma vez por dia, de manhã: cada senhor compra fora o que falta e ninguém faz no vilarejo. */
export function updateTrade(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round((cfg.tempo.horaAcordar + 0.1) * tpd)) return;
  const c = cfg.comercio;
  const alive = livingSettlements(state);
  if (alive.length < 2) return;
  for (const s of alive) {
    const civs = state.civs.filter((x) => x.alive && x.settlement === s.id);
    if (civs.length === 0) continue;
    const count: Record<string, number> = {};
    for (const x of civs) count[x.profession] = (count[x.profession] ?? 0) + 1;
    const perDay = civs.reduce((a, x) => a + dailyConsumption(ctx, x, 'fome'), 0);
    const hungry = foodValue(s.stock, ctx.data) / Math.max(0.01, perDay) < c.diasComidaEmergencia;
    const lord = lordFamily(ctx, s);
    let budget = Math.floor(Math.max(0, lord.money - cfg.dinheiro.reservaSenhor * 0.5) * c.parteDoCofre);
    if (budget <= 0) continue;
    // O que comprar: o mais em falta primeiro (e comida, se o vilarejo está passando fome).
    const wants = ctx.data.itens
      .filter((it) => (s.shortage[it.id] ?? 0) >= c.faltaMinima && (!madeHere(ctx, it.id, count) || (hungry && it.categoria === 'comida')))
      .sort((a, b) => (s.shortage[b.id] ?? 0) - (s.shortage[a.id] ?? 0) || (a.id < b.id ? -1 : 1))
      .slice(0, c.maxItensPorDia);
    for (const it of wants) {
      // Do vizinho mais perto que tem sobra (acima da meta dele).
      let src: Settlement | undefined;
      let spare = 0;
      let best = Infinity;
      for (const o of alive) {
        if (o === s) continue;
        // Comida: só se o vizinho tem mais do que a meta de comida dele (não se tira a comida de ninguém).
        const extra = it.categoria === 'comida'
          ? Math.min(get(o.stock, it.id), Math.floor(((foodValue(o.stock, ctx.data) - (o.targets[CAT_FOOD] ?? 0)) / (it.nutricao ?? 1)) * c.parteDaSobra))
          : Math.floor((get(o.stock, it.id) - (o.targets[it.id] ?? 0)) * c.parteDaSobra);
        if (extra <= 0) continue;
        const d = (o.x - s.x) * (o.x - s.x) + (o.y - s.y) * (o.y - s.y);
        if (d < best) {
          best = d;
          src = o;
          spare = extra;
        }
      }
      if (!src) continue;
      const price = priceOf(ctx, src, it.id);
      const q = Math.min(Math.ceil(deficitOf(ctx, s, it.id)), spare, Math.floor(budget / Math.max(0.01, price)));
      if (q <= 0) continue;
      const before = lord.money;
      const got = buy(ctx, src, lord, it.id, q);
      if (got <= 0) continue;
      const paid = before - lord.money;
      budget -= paid;
      consign(state, ctx, s, lord.id, it.id, got);
      addLedger(s, 'compras', paid);
      const lc = lordCiv(ctx, s);
      emit(state, 'compra_fora', lc ? [lc.id] : [], { qtd: got, item: it.id, vila: src.name, valor: paid }, s.id);
    }
  }
}
