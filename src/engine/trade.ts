/**
 * Carroças: o senhor manda um carroceiro buscar na vila vizinha o que ninguém faz no seu vilarejo
 * (a aldeia pequena não tem ferreiro nem tecelão) e, em emergência, comida; e manda o tributo ao rei.
 * O carroceiro é um morador parado, pago por dia de viagem; leva o dinheiro, compra lá (pagando os
 * donos de lá: as moedas mudam de vilarejo, não somem) e volta com a carga, que vai à feira como
 * mercadoria do senhor. Enquanto viaja, está fora do vilarejo. Cada viagem marca o caminho; com
 * bastante uso, vira estrada (mais rápida).
 */
import { isFixedProfession } from './career';
import { getSettlement, livingSettlements, mapOf, type Ctx } from './context';
import { CAT_FOOD, dailyConsumption, deficitOf } from './economy';
import { emit } from './events';
import { departCiv, familyOf } from './family';
import { isGuard } from './law';
import { buy, consign, consignAll, lordFamily, priceOf, transfer } from './market';
import { addLedger } from './policy';
import { kingFamily, kingOf, realmOf } from './realm';
import { addTrip, travelTicks } from './road';
import { migrateCiv } from './settle';
import { add, foodValue, get } from './stock';
import type { Cart, Civ, Settlement, SimState, Stock } from './types';

/** Alguém do vilarejo faz este item (como produto principal ou subproduto)? */
function madeHere(ctx: Ctx, item: string, count: Record<string, number>): boolean {
  return (ctx.data.receitasQueProduzem.get(item) ?? []).some((r) => (count[r.profissao] ?? 0) > 0);
}

/** Serve para alguém aqui? Bem de uso serve sempre; matéria-prima e insumo, só se há quem os use numa receita. */
function usefulHere(ctx: Ctx, item: string, count: Record<string, number>): boolean {
  const cat = ctx.data.item.get(item)?.categoria;
  if (cat !== 'bruto' && cat !== 'insumo') return true;
  return ctx.data.receitas.some((r) => (r.entradas[item] ?? 0) > 0 && (count[r.profissao] ?? 0) > 0);
}

/** Quanto do item o vilarejo `o` pode vender a quem vem de fora (parte da sobra acima da meta). */
export function spareOf(ctx: Ctx, o: Settlement, item: string): number {
  const c = ctx.data.config.comercio;
  const it = ctx.data.item.get(item);
  // Comida: só se o vilarejo tem mais do que a meta de comida dele (não se tira a comida de ninguém).
  if (it?.categoria === 'comida') {
    const extra = Math.floor(((foodValue(o.stock, ctx.data) - (o.targets[CAT_FOOD] ?? 0)) / (it.nutricao ?? 1)) * c.parteDaSobra);
    return Math.max(0, Math.min(get(o.stock, item), extra));
  }
  return Math.max(0, Math.floor((get(o.stock, item) - (o.targets[item] ?? 0)) * c.parteDaSobra));
}

/** Quem vai de carroceiro: um morador parado (quem ganha menos no ofício), livre e com saúde. */
export function pickCarter(state: SimState, ctx: Ctx, s: Settlement): Civ | undefined {
  let best: { civ: Civ; v: number } | undefined;
  for (const c of state.civs) {
    if (!c.alive || c.settlement !== s.id || c.away !== undefined || c.jail || c.crisis || c.disease) continue;
    if (c.family === s.lord || isFixedProfession(ctx, c.profession) || isGuard(ctx, c)) continue;
    const v = s.earnings[c.profession] ?? 0;
    if (!best || v < best.v) best = { civ: c, v };
  }
  return best?.civ;
}

/** Carroças de um vilarejo na estrada (de um tipo). */
export function cartsOf(state: SimState, home: number, kind?: Cart['kind']): Cart[] {
  return state.carts.filter((c) => c.home === home && (kind === undefined || c.kind === kind));
}

/** O carroceiro parte: recebe do senhor o frete (dias de ida e volta) e sai do vilarejo. */
function depart(state: SimState, ctx: Ctx, kind: Cart['kind'], home: Settlement, dest: Settlement, civ: Civ, money: number, want: string[]): Cart {
  const tpd = ctx.data.config.tempo.ticksPorDia;
  const t = travelTicks(state, ctx, home, dest);
  const lord = lordFamily(ctx, home);
  const wage = transfer(lord, familyOf(ctx, civ), Math.round((ctx.data.config.comercio.salarioDia * 2 * t) / tpd));
  addLedger(home, 'fretes', wage);
  consignAll(state, ctx, home, civ.carriedFor ?? civ.family, civ.carried);
  delete civ.carriedFor;
  const cart: Cart = { id: state.nextId++, kind, home: home.id, dest: dest.id, civ: civ.id, leg: 'ida', start: state.tick, arrive: state.tick + t, money, cargo: {}, want };
  civ.away = cart.id;
  civ.task = null;
  const exit = mapOf(ctx, home.id).exit;
  civ.x = exit.x + 0.5;
  civ.y = exit.y + 0.5;
  state.carts.push(cart);
  return cart;
}

/** "machado:12,roupa:4": a carga, para o texto do diário. */
function cargoText(st: Stock): string {
  return Object.entries(st).filter(([, q]) => q > 0).map(([k, q]) => `${k}:${q}`).join(',');
}

/** Uma vez por dia, de manhã: o senhor que precisa de algo que ninguém faz manda a carroça buscar. */
export function updateTrade(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round((cfg.tempo.horaAcordar + 0.1) * tpd)) return;
  const c = cfg.comercio;
  const alive = livingSettlements(state);
  if (alive.length < 2) return;
  for (const s of alive) {
    if (cartsOf(state, s.id, 'compra').length >= c.carrocasPorVilarejo) continue;
    const civs = state.civs.filter((x) => x.alive && x.settlement === s.id);
    if (civs.length === 0) continue;
    const count: Record<string, number> = {};
    for (const x of civs) count[x.profession] = (count[x.profession] ?? 0) + 1;
    const perDay = civs.reduce((a, x) => a + dailyConsumption(ctx, x, 'fome'), 0);
    const hungry = foodValue(s.stock, ctx.data) / Math.max(0.01, perDay) < c.diasComidaEmergencia;
    const lord = lordFamily(ctx, s);
    const budget = Math.floor(Math.max(0, lord.money - cfg.dinheiro.reservaSenhor * 0.5) * c.parteDoCofre);
    if (budget <= 0) continue;
    // O que buscar: com fome, comida antes de tudo; depois o mais em falta que ninguém faz aqui
    // (e que serve para alguém daqui: areia sem vidreiro não serve).
    const food = (it: { categoria: string }) => hungry && it.categoria === 'comida';
    const wants = ctx.data.itens
      .filter((it) => food(it) || ((s.shortage[it.id] ?? 0) >= c.faltaMinima && !madeHere(ctx, it.id, count) && usefulHere(ctx, it.id, count)))
      .sort((a, b) => Number(food(b)) - Number(food(a)) || (s.shortage[b.id] ?? 0) - (s.shortage[a.id] ?? 0) || (a.id < b.id ? -1 : 1));
    if (wants.length === 0) continue;
    // Para onde: a vila mais perto que tem sobra do primeiro da lista (com fome, de alguma comida);
    // lá se compra o que houver da lista.
    const nearest = (ids: string[]) => {
      let src: Settlement | undefined;
      let best = Infinity;
      for (const o of alive) {
        if (o === s || !ids.some((id) => spareOf(ctx, o, id) > 0)) continue;
        const d = (o.x - s.x) * (o.x - s.x) + (o.y - s.y) * (o.y - s.y);
        if (d < best) {
          best = d;
          src = o;
        }
      }
      return src;
    };
    const other = wants.find((it) => !food(it));
    const src = (hungry ? nearest(wants.filter(food).map((it) => it.id)) : undefined) ?? (other ? nearest([other.id]) : undefined);
    if (!src) continue;
    const want = wants.filter((it) => spareOf(ctx, src!, it.id) > 0).slice(0, c.maxItensPorViagem).map((it) => it.id);
    const carter = pickCarter(state, ctx, s);
    if (!carter) continue;
    lord.money -= budget;
    const cart = depart(state, ctx, 'compra', s, src, carter, budget, want);
    emit(state, 'carroca_parte', [carter.id], { vila: src.name, itens: want.join(','), dias: Math.round(((cart.arrive - cart.start) * 2) / tpd) }, s.id);
  }
}

/** O tributo vai de carroça até a capital; sem carroceiro livre, o senhor manda as moedas por um mensageiro (na hora). */
export function sendTribute(state: SimState, ctx: Ctx, s: Settlement, due: number): number {
  const r = realmOf(state, s);
  const lord = lordFamily(ctx, s);
  const paid = Math.min(due, Math.max(0, lord.money));
  if (paid <= 0) return 0;
  const capital = getSettlement(ctx, r.capital);
  const carter = pickCarter(state, ctx, s);
  if (!carter || capital.ruin !== undefined) {
    transfer(lord, kingFamily(ctx, r), paid);
    r.ledger.tributo = (r.ledger.tributo ?? 0) + paid;
    return paid;
  }
  lord.money -= paid;
  depart(state, ctx, 'tributo', s, capital, carter, paid, []);
  return paid;
}

/** O carroceiro chega em casa: entrega a carga e o troco ao senhor e volta à vida do vilarejo. */
function endTrip(state: SimState, ctx: Ctx, cart: Cart): void {
  const home = getSettlement(ctx, cart.home);
  const civ = ctx.civById.get(cart.civ);
  const lord = lordFamily(ctx, home);
  if (home.ruin === undefined) {
    lord.money += cart.money;
    for (const [k, q] of Object.entries(cart.cargo)) consign(state, ctx, home, lord.id, k, q);
  } else state.moneyOut += cart.money;
  cart.money = 0;
  state.carts.splice(state.carts.indexOf(cart), 1);
  const dest = getSettlement(ctx, cart.dest);
  if (addTrip(state, ctx, cart.home, cart.dest)) emit(state, 'estrada_nova', [], { vila: home.name, outra: dest.name }, home.id);
  if (!civ || !civ.alive) return;
  delete civ.away;
  civ.task = null;
  const at = getSettlement(ctx, civ.settlement);
  if (at.ruin !== undefined) {
    // O vilarejo ficou vazio enquanto viajava: procura outro lugar, ou vai embora.
    if (!migrateCiv(state, ctx, civ, 'abandono')) departCiv(state, ctx, civ);
    return;
  }
  const exit = mapOf(ctx, at.id).exit;
  civ.x = exit.x + 0.5;
  civ.y = exit.y + 0.5;
  if (cart.kind === 'compra') emit(state, 'carroca_volta', [civ.id], { vila: dest.name, itens: cargoText(cart.cargo) || 'nada' }, home.id);
}

/** Carroça que chega ao destino: compra (ou entrega o tributo) e pega o caminho de volta. */
function arriveAtDest(state: SimState, ctx: Ctx, cart: Cart): void {
  const home = getSettlement(ctx, cart.home);
  const dest = getSettlement(ctx, cart.dest);
  const c = ctx.data.config.comercio;
  const civ = ctx.civById.get(cart.civ);
  if (dest.ruin === undefined && cart.kind === 'compra') {
    const lord = lordFamily(ctx, home);
    const base = lord.money;
    lord.money += cart.money;
    for (const item of cart.want) {
      const room = c.capacidade - Object.values(cart.cargo).reduce((a, q) => a + q, 0);
      const price = priceOf(ctx, dest, item);
      const q = Math.min(room, spareOf(ctx, dest, item), Math.ceil(deficitOf(ctx, home, item)), Math.floor((lord.money - base) / Math.max(0.01, price)));
      if (q <= 0) continue;
      add(cart.cargo, item, buy(ctx, dest, lord, item, q));
    }
    const spent = base + cart.money - lord.money;
    cart.money = lord.money - base;
    lord.money = base;
    addLedger(home, 'compras', spent);
    if (spent > 0) emit(state, 'compra_fora', civ ? [civ.id] : [], { itens: cargoText(cart.cargo), vila: dest.name, valor: spent }, home.id);
  } else if (cart.kind === 'tributo') {
    const r = realmOf(state, home);
    const cap = getSettlement(ctx, r.capital);
    if (r.end === undefined && cap.ruin === undefined && cap.id !== home.id) {
      const king = kingOf(ctx, r);
      kingFamily(ctx, r).money += cart.money;
      r.ledger.tributo = (r.ledger.tributo ?? 0) + cart.money;
      emit(state, 'tributo_chega', [civ?.id, king?.id].filter((x): x is number => x !== undefined), { valor: cart.money, de: home.name, vila: cap.name }, cap.id);
      cart.money = 0;
    }
  }
  cart.leg = 'volta';
  cart.start = state.tick;
  cart.arrive = state.tick + travelTicks(state, ctx, home, dest);
}

/** A cada tick: carroças que chegam ao destino ou de volta em casa. */
export function updateCarts(state: SimState, ctx: Ctx): void {
  if (state.carts.length === 0) return;
  for (const cart of state.carts.slice()) {
    if (cart.arrive > state.tick) continue;
    if (cart.leg === 'ida') arriveAtDest(state, ctx, cart);
    else endTrip(state, ctx, cart);
  }
}

/** Onde a carroça está agora (fração do caminho, 0 = em casa, 1 = no destino). */
export function cartProgress(state: SimState, cart: Cart): number {
  const f = Math.min(1, Math.max(0, (state.tick - cart.start) / Math.max(1, cart.arrive - cart.start)));
  return cart.leg === 'ida' ? f : 1 - f;
}
