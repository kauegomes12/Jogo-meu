/**
 * Feira: tudo o que está à venda tem dono (lotes). Quem compra paga ao dono, ao preço do dia;
 * o senhor fica com uma taxa de cada venda. O preço sobe com a falta e cai com a sobra.
 * Mercadoria encalhada é comprada pelo senhor com desconto (ele revende por último).
 * As moedas são inteiras e nunca se criam nem se perdem aqui: só mudam de bolso.
 */
import type { Ctx } from './context';
import { emit } from './events';
import { add, get } from './stock';
import { addLedger, churchFamily, taxRate } from './policy';
import type { Family, Lot, Settlement, SimState, Stock } from './types';

export function familyById(ctx: Ctx, id: number): Family {
  return ctx.familyById.get(id)!;
}

/** Família do senhor de um vilarejo. */
export function lordFamily(ctx: Ctx, s: Settlement): Family {
  return ctx.familyById.get(s.lord)!;
}

/** Passa moedas de uma família a outra (até o que ela tem). Devolve quanto passou. */
export function transfer(from: Family, to: Family, amount: number): number {
  const n = Math.max(0, Math.min(from.money, Math.floor(amount)));
  if (n <= 0 || from === to) return 0;
  from.money -= n;
  to.money += n;
  return n;
}

export function priceOf(ctx: Ctx, s: Settlement, item: string): number {
  return s.prices[item] ?? ctx.basePrice.get(item) ?? 1;
}

/** Preço do dia: do mínimo (sobrando) ao máximo (faltando tudo), suavizado. */
export function updatePrices(ctx: Ctx, s: Settlement): void {
  const d = ctx.data.config.dinheiro;
  for (const it of ctx.data.itens) {
    const base = ctx.basePrice.get(it.id) ?? 1;
    const sh = s.shortage[it.id] ?? 0;
    const target = base * (d.precoMin + (d.precoMax - d.precoMin) * sh);
    const cur = s.prices[it.id] ?? target;
    s.prices[it.id] = Math.round((cur + (target - cur) * d.suavizacaoPreco) * 100) / 100;
  }
}

/** Põe mercadoria à venda em nome de uma família (junta com o lote do mesmo dono e do mesmo dia). */
export function consign(state: SimState, ctx: Ctx, s: Settlement, owner: number, item: string, q: number): void {
  if (q <= 0) return;
  const tpd = ctx.data.config.tempo.ticksPorDia;
  const lots = (s.lots[item] ??= []);
  const last = lots[lots.length - 1];
  if (last && last.f === owner && Math.floor(last.t / tpd) === Math.floor(state.tick / tpd)) last.q += q;
  else lots.push({ f: owner, q, t: state.tick });
  add(s.stock, item, q);
}

export function consignAll(state: SimState, ctx: Ctx, s: Settlement, owner: number, stock: Stock): void {
  for (const k of Object.keys(stock)) {
    consign(state, ctx, s, owner, k, stock[k]!);
    delete stock[k];
  }
}

/** Ordem de venda: primeiro o que já é de quem compra, depois os produtores (o mais antigo antes), por último o senhor. */
function saleOrder(s: Settlement, lots: Lot[], buyer: number): number[] {
  const rank = (l: Lot) => (l.f === buyer ? 0 : l.f === s.lord ? 2 : 1);
  return lots.map((_, i) => i).sort((a, b) => rank(lots[a]!) - rank(lots[b]!) || lots[a]!.t - lots[b]!.t || a - b);
}

function cleanLots(s: Settlement, item: string): void {
  const lots = s.lots[item];
  if (!lots) return;
  const kept = lots.filter((l) => l.q > 0);
  if (kept.length === 0) delete s.lots[item];
  else s.lots[item] = kept;
}

/** Paga uma venda: o dono recebe, menos a taxa do senhor e o dízimo da igreja. */
function paySale(ctx: Ctx, s: Settlement, buyer: Family, sellerId: number, cost: number): void {
  if (cost <= 0) return;
  buyer.money -= cost;
  credit(ctx, s, sellerId, cost);
}

/** O dono recebe uma venda (as moedas já saíram de quem comprou): menos a taxa do senhor e o dízimo. */
function credit(ctx: Ctx, s: Settlement, sellerId: number, cost: number): void {
  const seller = familyById(ctx, sellerId);
  const lord = lordFamily(ctx, s);
  const tax = seller === lord ? 0 : Math.floor(cost * taxRate(ctx, s, 'feira'));
  const church = churchFamily(ctx, s);
  const tithe = seller === lord || !church || church === seller ? 0 : Math.floor(cost * taxRate(ctx, s, 'dizimo'));
  seller.money += cost - tax - tithe;
  lord.money += tax;
  if (church) church.money += tithe;
  addLedger(s, 'feira', tax);
  addLedger(s, 'dizimo', tithe);
}

/**
 * Compra até `want` unidades (o que já é da família sai de graça). Devolve quantas comprou;
 * quem chama decide para onde vão (despensa, mãos, boca).
 */
export function buy(ctx: Ctx, s: Settlement, buyer: Family, item: string, want: number): number {
  const lots = s.lots[item];
  if (!lots || want <= 0) return 0;
  const price = priceOf(ctx, s, item);
  let got = 0;
  for (const i of saleOrder(s, lots, buyer.id)) {
    if (got >= want) break;
    const lot = lots[i]!;
    let n = Math.min(lot.q, want - got);
    if (lot.f !== buyer.id) {
      n = Math.min(n, Math.floor(buyer.money / price));
      if (n <= 0) break;
      paySale(ctx, s, buyer, lot.f, Math.round(price * n));
    }
    lot.q -= n;
    got += n;
  }
  if (got > 0) {
    add(s.stock, item, -got);
    cleanLots(s, item);
  }
  return got;
}

/** Quantas unidades a família consegue levar (as suas, mais as que pode pagar). */
export function canGet(ctx: Ctx, s: Settlement, fam: Family, item: string): number {
  const lots = s.lots[item];
  if (!lots) return 0;
  let own = 0;
  let others = 0;
  for (const l of lots) {
    if (l.f === fam.id) own += l.q;
    else others += l.q;
  }
  return own + Math.min(others, Math.floor(fam.money / priceOf(ctx, s, item)));
}

/** Tira da feira sem pagar (furto, esmola). Só dos lotes de `owner`, se dado. Devolve quanto tirou. */
export function takeFree(s: Settlement, item: string, want: number, owner?: number): number {
  const lots = s.lots[item];
  if (!lots || want <= 0) return 0;
  let got = 0;
  for (const lot of lots) {
    if (got >= want) break;
    if (owner !== undefined && lot.f !== owner) continue;
    const n = Math.min(lot.q, want - got);
    lot.q -= n;
    got += n;
  }
  if (got > 0) {
    add(s.stock, item, -got);
    cleanLots(s, item);
  }
  return got;
}

/**
 * Esmola: o senhor dá da mercadoria dele e, se não tem, compra dos produtores para dar.
 * Devolve quantas unidades saíram da feira.
 */
export function lordGives(ctx: Ctx, s: Settlement, item: string, want: number): number {
  const own = takeFree(s, item, want, s.lord);
  return own + (own < want ? buy(ctx, s, lordFamily(ctx, s), item, want - own) : 0);
}

/** O senhor tem como dar isto de esmola (é dele, ou pode comprar)? */
export function lordCanGive(ctx: Ctx, s: Settlement, item: string): boolean {
  return canGet(ctx, s, lordFamily(ctx, s), item) > 0;
}

/** Quantidade à venda de um item que pertence a uma família. */
export function ownedBy(s: Settlement, item: string, owner: number): number {
  let n = 0;
  for (const l of s.lots[item] ?? []) if (l.f === owner) n += l.q;
  return n;
}

/** Comida à venda, por ordem do mais barato por nutrição. */
export function foodByValue(ctx: Ctx, s: Settlement, emergency = false): string[] {
  const out: string[] = [];
  for (const k of Object.keys(s.stock)) {
    const it = ctx.data.item.get(k);
    const nut = emergency ? it?.emergencia : it?.categoria === 'comida' ? it.nutricao : undefined;
    if (nut && get(s.stock, k) > 0) out.push(k);
  }
  const per = (k: string) => {
    const it = ctx.data.item.get(k)!;
    return priceOf(ctx, s, k) / ((emergency ? it.emergencia : it.nutricao) ?? 1);
  };
  return out.sort((a, b) => per(a) - per(b) || (a < b ? -1 : 1));
}

/** A família consegue comprar (ou já tem na feira) alguma comida? */
export function canBuyFood(ctx: Ctx, s: Settlement, fam: Family): boolean {
  for (const k of foodByValue(ctx, s)) if (canGet(ctx, s, fam, k) > 0) return true;
  return false;
}

/** Moedas de um dia de comida para uma pessoa, ao preço de agora (do item mais barato). */
export function dailyFoodCost(ctx: Ctx, s: Settlement): number {
  const fome = ctx.data.necessidade.get('fome')?.decaimentoPorDia ?? 1;
  const cheapest = foodByValue(ctx, s)[0] ?? ctx.data.itens.find((i) => i.categoria === 'comida')?.id;
  if (!cheapest) return 0;
  return (fome / (ctx.data.item.get(cheapest)?.nutricao ?? 1)) * priceOf(ctx, s, cheapest);
}

/**
 * Uma vez por dia: o senhor compra o que encalhou na feira, com desconto. Com o cofre cheio,
 * compra mais cedo e paga melhor (assim as moedas voltam a circular).
 */
export function lordBuysStale(state: SimState, ctx: Ctx, s: Settlement): void {
  const d = ctx.data.config.dinheiro;
  const tpd = ctx.data.config.tempo.ticksPorDia;
  const lord = lordFamily(ctx, s);
  const rich = lord.money > d.reservaSenhor;
  const age = (rich ? Math.max(1, d.diasEncalhe / 2) : d.diasEncalhe) * tpd;
  const disc = rich ? d.descontoSenhor / 2 : d.descontoSenhor;
  let qty = 0;
  let paid = 0;
  for (const item of Object.keys(s.lots)) {
    const price = priceOf(ctx, s, item) * (1 - disc);
    const lots = s.lots[item]!;
    const bought: Lot[] = [];
    for (const lot of lots) {
      if (lot.f === lord.id || state.tick - lot.t < age) continue;
      const n = Math.min(lot.q, Math.floor(lord.money / price));
      if (n <= 0) continue;
      const cost = Math.round(price * n);
      lord.money -= cost;
      familyById(ctx, lot.f).money += cost;
      lot.q -= n;
      bought.push({ f: lord.id, q: n, t: state.tick });
      qty += n;
      paid += cost;
    }
    if (bought.length > 0) {
      lots.push({ f: lord.id, q: bought.reduce((a, l) => a + l.q, 0), t: state.tick });
      cleanLots(s, item);
    }
  }
  if (qty > 0) emit(state, 'encalhe', [], { qtd: qty, valor: paid }, s.id);
}

/**
 * Mercadores de fora compram até `want` unidades, do lote mais antigo ao mais novo, a `price` cada.
 * As moedas são novas no mundo (entram pela fronteira, `moneyIn`); cada dono recebe a sua parte,
 * com a taxa da feira e o dízimo. Devolve [unidades, moedas].
 */
export function sellToOutsiders(state: SimState, ctx: Ctx, s: Settlement, item: string, want: number, price: number): [number, number] {
  const lots = s.lots[item];
  if (!lots || want <= 0 || price <= 0) return [0, 0];
  const order = lots.map((_, i) => i).sort((a, b) => lots[a]!.t - lots[b]!.t || a - b);
  let got = 0;
  let paid = 0;
  for (const i of order) {
    if (got >= want) break;
    const lot = lots[i]!;
    const n = Math.min(lot.q, want - got);
    const cost = Math.round(price * n);
    if (n <= 0 || cost <= 0) continue;
    state.moneyIn += cost;
    credit(ctx, s, lot.f, cost);
    lot.q -= n;
    got += n;
    paid += cost;
  }
  if (got > 0) {
    add(s.stock, item, -got);
    cleanLots(s, item);
  }
  return [got, paid];
}

/** Passa para o senhor tudo o que uma família tinha à venda (família que acabou). */
export function lotsToLord(s: Settlement, owner: number): void {
  for (const item of Object.keys(s.lots)) for (const l of s.lots[item]!) if (l.f === owner) l.f = s.lord;
}

/** Total de moedas no mundo (para o teste de conservação). */
export function totalMoney(state: SimState): number {
  return state.families.reduce((a, f) => a + f.money, 0) + state.carts.reduce((a, c) => a + c.money, 0);
}
