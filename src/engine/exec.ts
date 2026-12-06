/** Execução das tarefas: passos que consomem tempo (andar, trabalhar, dormir) e operações instantâneas. */
import { craftTail, settlementOf } from './ai';
import { isNight } from './calendar';
import { mapOf, modsOf, placeOf, planOf, recipeTicks, type Ctx } from './context';
import { idx, standTiles } from './local';
import { findPath } from './path';
import { dailyConsumption, hasNeed, possessionOf, seasonMult, workSpeed } from './economy';
import { emit, emitThrottled } from './events';
import { applyTreatment, injure, treatedBy } from './health';
import { itemOfCategory, massWindow } from './community';
import { remember } from './mood';
import { distance, isAtHome } from './needs';
import { coldAhead, coldNow } from './calendar';
import { chance, nextFloat, nextInt, pickWeighted, roundStochastic } from './rng';
import { add, foodValue, get, nonFoodCount, take } from './stock';
import { departCiv, effectiveOwner, familyLabel, familyOf, foodScarce, membersOf, pantryTarget } from './family';
import {
  buy, consign, consignAll, dailyFoodCost, familyById, foodByValue, lordGives, lordFamily, ownedBy, priceOf, takeFree, transfer,
} from './market';
import { tryCatch } from './law';
import { workObra } from './build';
import { migrateCiv } from './settle';
import type { ReceitaDef } from './data/schema';
import type { Civ, Family, Op, Settlement, SimState, Step, Stock } from './types';

export function executeTask(state: SimState, ctx: Ctx, civ: Civ): void {
  let guard = 0;
  while (civ.task && guard++ < 25) {
    const t = civ.task;
    const st = t.steps[t.i];
    if (!st) {
      civ.task = null;
      return;
    }
    switch (st.k) {
      case 'move': {
        if (!advance(ctx, civ, st)) {
          // Sem caminho: desiste da tarefa (a IA escolhe outra coisa).
          civ.task = null;
          return;
        }
        if (st.path && st.path.length === 0 && civ.x === st.x && civ.y === st.y) {
          t.i++;
          continue;
        }
        return;
      }
      case 'wait':
        if (st.until !== undefined) {
          if (state.tick < st.until) return;
          t.i++;
          continue;
        }
        st.n--;
        if (st.n <= 0) t.i++;
        return;
      case 'work': {
        const r = ctx.data.receita.get(st.recipe)!;
        const m = modsOf(ctx, civ);
        const k = ctx.data.config.trabalho.aprendizadoPorTick * m.learn;
        const sk = civ.skills[r.profissao] ?? 0;
        civ.skills[r.profissao] = sk + k * (1 - sk);
        st.n--;
        if (st.n <= 0) t.i++;
        return;
      }
      case 'sleep':
        if (state.tick >= st.until && ((civ.needs.energia ?? 1) > 0.5 || !isNight(state.tick, ctx.data.config))) {
          if (t.action === 'dormir') wokeUp(state, ctx, civ);
          t.i++;
          continue;
        }
        return;
      case 'op':
        if (!runOp(state, ctx, civ, st.op)) {
          // Falhou: devolve ao armazém o que der e encerra a tarefa.
          civ.task = null;
          return;
        }
        t.i++;
        continue;
    }
  }
}

/** Ao acordar em casa: casa cheia (dormiu no chão) e casa fria pesam no humor. */
function wokeUp(state: SimState, ctx: Ctx, civ: Civ): void {
  if (!isAtHome(ctx, civ)) return;
  const home = ctx.buildingById.get(civ.home)!;
  if (home.residents.indexOf(civ.id) >= planOf(ctx, home).beds.length) remember(state, ctx, civ, 'dormiu_chao');
  if (home.fuel <= 0 && coldNow(state.tick, ctx.data.config) > 0) remember(state, ctx, civ, 'casa_fria');
}

/**
 * Anda um tick ao longo do caminho (calculado na primeira vez). O passo termina com o civil
 * no centro do tile final e `path` vazio. Devolve false se não há caminho.
 */
function advance(ctx: Ctx, civ: Civ, st: Extract<Step, { k: 'move' }>): boolean {
  const L = mapOf(ctx, civ.settlement);
  if (!st.path) {
    const start = idx(L, Math.floor(civ.x), Math.floor(civ.y));
    const target = idx(L, Math.floor(st.x), Math.floor(st.y));
    const goals = st.adj ? standTiles(L, target) : [target];
    const path = findPath(L, start, goals);
    if (!path) return false;
    st.path = path;
    // Ao lado de árvore/rocha, o destino real é o tile onde se fica de pé.
    const end = path.length > 0 ? path[path.length - 1]! : start;
    st.x = (end % L.size) + 0.5;
    st.y = Math.floor(end / L.size) + 0.5;
    if (path.length === 0) {
      civ.x = st.x;
      civ.y = st.y;
      return true;
    }
  }
  let budget = ctx.data.config.movimento.velocidade * modsOf(ctx, civ).speed;
  while (budget > 1e-9 && st.path.length > 0) {
    const next = st.path[0]!;
    const tx = (next % L.size) + 0.5;
    const ty = Math.floor(next / L.size) + 0.5;
    // Ruas aceleram, mato e lavoura atrasam.
    const cost = L.cost[idx(L, Math.floor(civ.x), Math.floor(civ.y))] || 10;
    const speedHere = (budget * 10) / cost;
    const d = distance(civ.x, civ.y, tx, ty);
    if (d <= speedHere) {
      civ.x = tx;
      civ.y = ty;
      st.path.shift();
      budget -= (d * cost) / 10;
    } else {
      civ.x += ((tx - civ.x) / d) * speedHere;
      civ.y += ((ty - civ.y) / d) * speedHere;
      budget = 0;
    }
  }
  return true;
}

function foodItems(ctx: Ctx, s: Stock): string[] {
  return Object.keys(s).filter((k) => ctx.data.item.get(k)?.categoria === 'comida' && s[k]! > 0);
}

/** Come do estoque até ficar satisfeito. Devolve unidades consumidas. */
function eatFrom(ctx: Ctx, civ: Civ, s: Stock): number {
  const consume = modsOf(ctx, civ).consume.fome ?? 1;
  let eaten = 0;
  while ((civ.needs.fome ?? 1) < 0.95) {
    const items = foodItems(ctx, s);
    if (items.length === 0) break;
    // Come primeiro o que tem mais.
    items.sort((a, b) => s[b]! - s[a]! || (a < b ? -1 : 1));
    const it = items[0]!;
    take(s, it, 1);
    eaten++;
    feed(ctx, civ, it, consume);
  }
  return eaten;
}

function feed(ctx: Ctx, civ: Civ, item: string, consume: number, raw = false): void {
  const def = ctx.data.item.get(item)!;
  const nut = (raw ? def.emergencia : def.nutricao) ?? 0;
  civ.needs.fome = Math.min(1, (civ.needs.fome ?? 0) + nut / consume);
}

/** Na feira: compra e come na hora, do mais barato por nutrição, até ficar satisfeito (ou `upTo`). */
function buyAndEat(ctx: Ctx, civ: Civ, s: Settlement, fam: Family, upTo = 0.95, raw = false, charity = false): number {
  const consume = modsOf(ctx, civ).consume.fome ?? 1;
  let eaten = 0;
  let last = '';
  while ((civ.needs.fome ?? 1) < upTo) {
    let got = 0;
    for (const it of foodByValue(ctx, s, raw)) {
      got = charity ? lordGives(ctx, s, it, 1) : buy(ctx, s, fam, it, 1);
      if (got > 0) {
        feed(ctx, civ, it, consume, raw);
        last = it;
        break;
      }
    }
    if (got === 0) break;
    eaten++;
  }
  lastEaten = last;
  return eaten;
}
let lastEaten = '';

/** Leva comida da feira para a despensa da família até a meta (comprando). */
function fillPantry(state: SimState, ctx: Ctx, civ: Civ, s: Settlement, fam: Family, announce: boolean): number {
  const m = modsOf(ctx, civ);
  const cap = ctx.data.config.economia.capacidadeCarga * 2;
  const target = pantryTarget(ctx, fam, m.pantryDays, foodScarce(s));
  let taken = 0;
  let lastItem = '';
  for (const it of foodByValue(ctx, s)) {
    const have = foodValue(fam.stock, ctx.data);
    if (have >= target || taken >= cap) break;
    const nut = ctx.data.item.get(it)!.nutricao ?? 1;
    const got = buy(ctx, s, fam, it, Math.min(cap - taken, Math.ceil((target - have) / nut)));
    if (got <= 0) continue;
    add(fam.stock, it, got);
    taken += got;
    lastItem = it;
  }
  const greedy = m.pantryDays > ctx.data.config.economia.despensaDias + 2;
  if (announce && greedy && taken >= 8) {
    emit(state, 'acumulo', [civ.id], { qtd: taken, item: lastItem, motivo: 'ganancia' });
  }
  return taken;
}

/** Larga na feira o que carrega, à venda em nome de quem é dono (o patrão ou a própria família). */
function dropCarried(state: SimState, ctx: Ctx, civ: Civ, s: Settlement): void {
  consignAll(state, ctx, s, civ.carriedFor ?? civ.family, civ.carried);
  delete civ.carriedFor;
}

/** Salário de um lote de receita para quem trabalha para outra família. */
export function wageOf(ctx: Ctx, r: ReceitaDef): number {
  const d = ctx.data.config.dinheiro;
  return Math.round(d.fatorSalario * d.salarioHora * r.horas);
}

/** Taxa de uso por lote que quem trabalha por conta própria paga ao dono da oficina. */
export function shopFeeOf(ctx: Ctx, r: ReceitaDef): number {
  const d = ctx.data.config.dinheiro;
  return Math.round(d.taxaOficina * d.salarioHora * r.horas);
}

function shopOf(state: SimState, s: Settlement, r: ReceitaDef) {
  return state.buildings.find((b) => b.settlement === s.id && b.profession === r.profissao);
}

/**
 * Quem banca um trabalho de oficina: a própria família, se pode pagar os insumos (trabalha por conta
 * e paga o uso da oficina ao dono); senão vira empregado do mestre (salário por lote); por último, do senhor.
 * Devolve também quantos lotes dá.
 */
export function choosePayer(state: SimState, ctx: Ctx, s: Settlement, civ: Civ, r: ReceitaDef, batches: number): { payer: Family; k: number } | undefined {
  let maxK = batches;
  for (const [inp, q] of Object.entries(r.entradas)) maxK = Math.min(maxK, Math.floor(get(s.stock, inp) / q));
  if (maxK <= 0) return undefined;
  const shop = shopOf(state, s, r);
  const owner = shop ? effectiveOwner(ctx, shop.owner, s) : undefined;
  const cands: Family[] = [];
  const push = (f: Family) => {
    if (!f.gone && !cands.includes(f)) cands.push(f);
  };
  push(familyOf(ctx, civ));
  if (owner) push(owner);
  push(lordFamily(ctx, s));
  for (const f of cands) {
    const wage = (f.id === civ.family ? 0 : wageOf(ctx, r)) + (owner && f !== owner ? shopFeeOf(ctx, r) : 0);
    for (let k = maxK; k >= 1; k--) {
      let cost = wage * k;
      for (const [inp, q] of Object.entries(r.entradas)) cost += priceOf(ctx, s, inp) * Math.max(0, q * k - ownedBy(s, inp, f.id));
      if (f.money >= cost) return { payer: f, k };
    }
  }
  return undefined;
}

function runOp(state: SimState, ctx: Ctx, civ: Civ, op: Op): boolean {
  const { data } = ctx;
  const s = settlementOf(state, civ);
  const m = modsOf(ctx, civ);
  const fam = familyOf(ctx, civ);
  const d = data.config.dinheiro;
  switch (op.t) {
    case 'deposit':
      dropCarried(state, ctx, civ, s);
      return true;
    case 'build':
      return workObra(state, ctx, civ, op.obra, op.ticks);

    case 'takeInputs': {
      dropCarried(state, ctx, civ, s);
      const r = data.receita.get(op.recipe)!;
      const deal = choosePayer(state, ctx, s, civ, r, op.batches);
      if (!deal) return false;
      for (const [inp, q] of Object.entries(r.entradas)) add(civ.carried, inp, buy(ctx, s, deal.payer, inp, q * deal.k));
      civ.carriedFor = deal.payer.id;
      if (civ.task) civ.task.payer = deal.payer.id;
      let k = deal.k;
      for (const [inp, q] of Object.entries(r.entradas)) k = Math.min(k, Math.floor(get(civ.carried, inp) / q));
      if (k <= 0) return false;
      if (k < op.batches && civ.task) {
        const n = Math.max(1, Math.ceil(recipeTicks(ctx, r) / workSpeed(ctx, civ, m, r)));
        civ.task.steps = civ.task.steps.slice(0, civ.task.i + 1).concat(craftTail(state, ctx, civ, s, r, k, n));
      }
      return true;
    }

    case 'produce': {
      const r = data.receita.get(op.recipe)!;
      for (const [inp, q] of Object.entries(r.entradas)) if (get(civ.carried, inp) < q) return false;
      for (const [inp, q] of Object.entries(r.entradas)) take(civ.carried, inp, q);
      if (civ.carriedFor === undefined) civ.carriedFor = civ.task?.payer ?? civ.family;
      const sm = seasonMult(ctx, state, r);
      for (const [out, q] of Object.entries(r.saidas)) {
        let n = roundStochastic(state.rng, q * sm);
        if (m.waste > 0) {
          let kept = 0;
          for (let i = 0; i < n; i++) if (!chance(state.rng, m.waste)) kept++;
          n = kept;
        }
        if (n <= 0) continue;
        add(civ.carried, out, n);
        if (m.durability !== 1 && data.item.get(out)?.durabilidade !== undefined) {
          add(s.premium, out, n);
        }
        if ((state.produced[out] ?? 0) === 0) emit(state, 'primeira_producao', [civ.id], { item: out });
        state.produced[out] = (state.produced[out] ?? 0) + n;
      }
      // Quem trabalha para outra família recebe por lote; quem usa a oficina de outro paga o uso.
      const payerId = civ.task?.payer;
      const payer = payerId !== undefined ? familyById(ctx, payerId) : undefined;
      const shop = payer && Object.keys(r.entradas).length > 0 ? shopOf(state, s, r) : undefined;
      if (payer && shop) {
        const owner = effectiveOwner(ctx, shop.owner, s);
        if (owner !== payer) transfer(payer, owner, shopFeeOf(ctx, r));
      }
      if (payer && payerId !== civ.family) {
        const wage = wageOf(ctx, r);
        if (transfer(payer, fam, wage) < wage) {
          remember(state, ctx, civ, 'sem_salario');
          emitThrottled(state, civ, 'sem_salario', data.config.tempo.ticksPorDia * 2, [civ.id], { familia: familyLabel(payer) });
        }
      }
      // Lenhador derruba a árvore no fim da viagem; ela rebrota depois de alguns dias.
      const felled = placeOf(ctx, s.id).felled;
      if (op.site !== undefined && (r.saidas.tora ?? 0) > 0 && !felled.has(op.site)) {
        felled.add(op.site);
        s.felled.push({ i: op.site, until: state.tick + Math.round(data.mundo.local.diasRebrotaArvore * data.config.tempo.ticksPorDia) });
      }
      if (r.profissao === civ.passion) remember(state, ctx, civ, 'trabalho_paixao');
      const prof = data.profissao.get(r.profissao);
      if (prof?.tags.includes('pesado') && chance(state.rng, data.config.saude.acidentePorLote) && injure(state, ctx, civ)) {
        emit(state, 'ferido_trabalho', [civ.id]);
      }
      // Desgaste da ferramenta.
      const tool = data.profissao.get(r.profissao)?.ferramenta;
      const p = tool ? possessionOf(civ, tool) : undefined;
      if (p) {
        p.dur -= m.wear;
        if (p.dur <= 0) {
          civ.possessions.splice(civ.possessions.indexOf(p), 1);
          emit(state, 'ferramenta_quebrou', [civ.id], { item: p.item });
        }
      }
      return true;
    }

    case 'eat': {
      if (op.from === 'home') {
        if (eatFrom(ctx, civ, fam.stock) > 0) remember(state, ctx, civ, 'refeicao_boa');
        return true;
      }
      dropCarried(state, ctx, civ, s);
      if (buyAndEat(ctx, civ, s, fam) > 0) remember(state, ctx, civ, 'refeicao_boa');
      else if ((civ.needs.fome ?? 1) < 0.2 && fam !== lordFamily(ctx, s) && buyAndEat(ctx, civ, s, fam, 0.5, false, true) > 0) {
        // Sem dinheiro e com muita fome: o senhor dá de esmola, da mercadoria dele.
        remember(state, ctx, civ, 'pediu_esmola');
        emitThrottled(state, civ, 'esmola', data.config.tempo.ticksPorDia * 3, [civ.id], { item: lastEaten });
      } else if ((civ.needs.fome ?? 1) < 0.3) {
        // Desespero: grão ou caça crus (rendem muito menos do que o pão feito com eles).
        const n = buyAndEat(ctx, civ, s, fam, 0.3, true);
        if (n > 0) {
          remember(state, ctx, civ, 'comeu_cru');
          emitThrottled(state, civ, 'comeu_cru', data.config.tempo.ticksPorDia * 3, [civ.id], { item: lastEaten, qtd: n });
        }
      }
      fillPantry(state, ctx, civ, s, fam, true);
      return true;
    }

    case 'shop': {
      dropCarried(state, ctx, civ, s);
      fillPantry(state, ctx, civ, s, fam, true);
      const members = membersOf(ctx, fam);
      const soap = members.filter((c) => hasNeed(ctx, c, 'higiene')).length * 2 - get(fam.stock, 'sabao');
      if (soap > 0) add(fam.stock, 'sabao', buy(ctx, s, fam, 'sabao', soap));
      const beer = members.filter((c) => hasNeed(ctx, c, 'bebida')).length * 3 - get(fam.stock, 'cerveja');
      if (beer > 0) add(fam.stock, 'cerveja', buy(ctx, s, fam, 'cerveja', beer));
      return true;
    }

    case 'hoard': {
      dropCarried(state, ctx, civ, s);
      fillPantry(state, ctx, civ, s, fam, true);
      if (m.hoardItems > 0) {
        const nonFood = Object.keys(s.stock).filter((k) => data.item.get(k)?.categoria !== 'comida' && s.stock[k]! > 0);
        let room = m.hoardItems - nonFoodCount(fam.stock, data);
        let first = '';
        let firstQty = 0;
        for (let tries = 0; tries < 3 && room > 0 && nonFood.length > 0; tries++) {
          const it = nonFood[Math.floor(nextFloat(state.rng) * nonFood.length)]!;
          const q = buy(ctx, s, fam, it, Math.min(room, nextInt(state.rng, 1, 4)));
          add(fam.stock, it, q);
          room -= q;
          if (!first && q > 0) {
            first = it;
            firstQty = q;
          }
        }
        if (first && firstQty >= 2) {
          emitThrottled(state, civ, 'acumulo', data.config.tempo.ticksPorDia, [civ.id], { qtd: firstQty, item: first, motivo: 'compulsao' });
        }
      }
      return true;
    }

    case 'wash': {
      const n = data.necessidade.get('higiene');
      if (!n) return true;
      const units = Math.max(1, Math.round(m.consume.higiene ?? 1));
      const used = take(fam.stock, 'sabao', units);
      const restore = (n.restauraPorUnidade ?? 0.5) * used;
      civ.needs.higiene = used > 0 ? Math.min(1, (civ.needs.higiene ?? 0) + restore + 0.3) : Math.max(civ.needs.higiene ?? 0, 0.55);
      return true;
    }

    case 'fetch': {
      dropCarried(state, ctx, civ, s);
      let got = buy(ctx, s, fam, op.item, op.units);
      // Remédio para quem não pode pagar: o senhor paga.
      if (got < op.units && op.gift && !fam.lord) got += lordGives(ctx, s, op.item, op.units - got);
      add(fam.stock, op.item, got);
      return got > 0;
    }

    case 'drink': {
      if (op.from === 'store') {
        dropCarried(state, ctx, civ, s);
        add(fam.stock, 'cerveja', buy(ctx, s, fam, 'cerveja', op.units + 2));
      }
      const n = data.necessidade.get('bebida');
      const got = take(fam.stock, 'cerveja', op.units);
      if (n && hasNeed(ctx, civ, 'bebida')) {
        civ.needs.bebida = Math.min(1, (civ.needs.bebida ?? 0) + got * (n.restauraPorUnidade ?? 0.5));
      }
      if (got > 0) remember(state, ctx, civ, 'bebeu');
      return got > 0;
    }

    case 'fuelHouse': {
      dropCarried(state, ctx, civ, s);
      const home = ctx.buildingById.get(civ.home)!;
      const want = data.config.clima.combustivelCasaPorDia * 4 - home.fuel;
      const cap = data.config.economia.capacidadeCarga;
      let got = 0;
      let carried = 0;
      for (const it of ['tora', 'carvao']) {
        const val = data.item.get(it)?.combustivel ?? 1;
        if (got >= want || carried >= cap) break;
        const n = buy(ctx, s, fam, it, Math.min(cap - carried, Math.ceil((want - got) / val)));
        got += n * val;
        carried += n;
      }
      if (got <= 0 && coldAhead(state.tick, data.config) > 0) {
        // Sem dinheiro e com frio chegando: o senhor dá lenha de esmola (a dele, ou compra para dar).
        const n = fam === lordFamily(ctx, s) ? 0 : lordGives(ctx, s, 'tora', Math.ceil(data.config.clima.combustivelCasaPorDia * 3));
        got += n * (data.item.get('tora')?.combustivel ?? 1);
        if (n > 0) {
          remember(state, ctx, civ, 'pediu_esmola');
          emitThrottled(state, civ, 'esmola_lenha', data.config.tempo.ticksPorDia * 3, [civ.id], { qtd: n });
        }
      }
      home.fuel += got;
      // A cinza da lareira vai à venda (o saboeiro e o vidreiro precisam dela).
      const ash = Math.floor(home.ash);
      if (ash > 0) {
        consign(state, ctx, s, fam.id, 'cinza', ash);
        home.ash -= ash;
      }
      return got > 0;
    }

    case 'getPossession': {
      dropCarried(state, ctx, civ, s);
      const def = data.item.get(op.item);
      if (!def) return false;
      if (op.gift) {
        if (lordGives(ctx, s, op.item, 1) === 0) return false;
        emit(state, 'presente_senhor', [civ.id], { item: op.item });
      } else if (buy(ctx, s, fam, op.item, 1) === 0) return false;
      const premium = take(s.premium, op.item, 1) > 0;
      // Vende na feira o que ocupa o mesmo lugar (ex.: a ferramenta do ofício antigo).
      for (let i = civ.possessions.length - 1; i >= 0; i--) {
        const p = civ.possessions[i]!;
        const pd = data.item.get(p.item);
        const replace = def.categoria === 'acessorio' ? p.item === op.item : pd?.categoria === def.categoria;
        if (!replace) continue;
        civ.possessions.splice(i, 1);
        if (def.categoria === 'ferramenta' && p.item !== op.item && p.dur > 1) consign(state, ctx, s, fam.id, p.item, 1);
      }
      civ.possessions.push({ item: op.item, dur: (def.durabilidade ?? 1) * (premium ? 1.8 : 1) });
      emit(state, 'recebeu_posse', [civ.id], { item: op.item });
      return true;
    }

    case 'steal': {
      const victim = ctx.civById.get(op.victim);
      if (!victim || !victim.alive) return false;
      const vf = familyOf(ctx, victim);
      if (vf === fam) return false;
      const house = ctx.buildingById.get(victim.home)!;
      const witness = house.residents
        .map((id) => ctx.civById.get(id)!)
        .find((o) => o.alive && o.id !== civ.id && isAtHome(ctx, o));
      if (witness && chance(state.rng, data.config.social.chanceFlagrante)) {
        emit(state, 'flagrante', [civ.id, witness.id]);
        remember(state, ctx, witness, 'ladrao_em_casa');
        remember(state, ctx, civ, 'pego_roubando');
        return false;
      }
      const impulse = civ.task?.reason === 'impulso';
      const pool = impulse ? Object.keys(vf.stock).filter((k) => vf.stock[k]! > 0) : foodItems(ctx, vf.stock);
      if (pool.length === 0) return false;
      const it = pickWeighted(state.rng, pool, (k) => vf.stock[k]!)!;
      const want = impulse ? nextInt(state.rng, 1, 3) : Math.ceil(dailyConsumption(ctx, civ, 'fome') * 2 / 0.5);
      const q = take(vf.stock, it, want);
      add(fam.stock, it, q);
      emit(state, 'roubo', [civ.id, victim.id], { qtd: q, item: it, motivo: impulse ? 'impulso' : 'desespero' });
      remember(state, ctx, victim, 'foi_roubado');
      tryCatch(state, ctx, civ, { item: it, q, victim: vf });
      return true;
    }

    case 'pilfer': {
      const pool = Object.keys(s.stock).filter((k) => s.stock[k]! > 0);
      if (pool.length === 0) return false;
      const it = pool[Math.floor(nextFloat(state.rng) * pool.length)]!;
      const q = takeFree(s, it, nextInt(state.rng, 1, 3));
      add(fam.stock, it, q);
      if (civ.task?.reason === 'crise') emit(state, 'crise_furto', [civ.id], { qtd: q, item: it, motivo: civ.crisis?.reason ?? '' });
      else emit(state, 'furto_armazem', [civ.id], { qtd: q, item: it, motivo: 'impulso' });
      tryCatch(state, ctx, civ, { item: it, q });
      return true;
    }

    case 'give': {
      const target = ctx.civById.get(op.target);
      if (!target || !target.alive) return false;
      const tf = familyOf(ctx, target);
      const items = foodItems(ctx, fam.stock);
      if (items.length === 0 || tf === fam) return false;
      const it = items[0]!;
      const q = take(fam.stock, it, Math.max(2, Math.floor(get(fam.stock, it) / 2)));
      add(tf.stock, it, q);
      emit(state, 'doacao', [civ.id, target.id], { qtd: q, item: it });
      remember(state, ctx, target, 'recebeu_ajuda');
      remember(state, ctx, civ, 'ajudou');
      return true;
    }

    case 'drinkWater':
      if (civ.needs.sede !== undefined) civ.needs.sede = 1;
      return true;

    case 'medicate': {
      if (!civ.disease || take(fam.stock, 'remedio', 1) === 0) return false;
      const id = civ.disease.id;
      if (applyTreatment(state, ctx, civ)) emit(state, 'tomou_remedio', [civ.id], { doenca: id });
      return true;
    }

    case 'treat': {
      const patient = ctx.civById.get(op.patient);
      if (!patient || !patient.alive || !patient.disease || patient.disease.treated) return false;
      if (get(fam.stock, 'remedio') <= 0) return false;
      // A família do doente paga o remédio e a visita.
      const pf = familyOf(ctx, patient);
      if (pf !== fam) transfer(pf, fam, Math.round(priceOf(ctx, s, 'remedio')) + d.taxaCurandeiro);
      if (distance(civ.x, civ.y, patient.x, patient.y) > 2.5) {
        // Não estava em casa: deixa o remédio com a família.
        add(pf.stock, 'remedio', take(fam.stock, 'remedio', 1));
        return true;
      }
      take(fam.stock, 'remedio', 1);
      treatedBy(state, ctx, patient, civ);
      applyTreatment(state, ctx, patient);
      return true;
    }

    case 'fight': {
      const target = ctx.civById.get(op.target);
      if (!target || !target.alive || distance(civ.x, civ.y, target.x, target.y) > 4) return false;
      emit(state, 'crise_briga', [civ.id, target.id], { motivo: civ.crisis?.reason ?? '' });
      remember(state, ctx, target, 'apanhou');
      remember(state, ctx, civ, 'brigou');
      if (chance(state.rng, 0.5) && injure(state, ctx, target)) emit(state, 'ferido_briga', [target.id]);
      if (chance(state.rng, 0.2) && injure(state, ctx, civ)) emit(state, 'ferido_briga', [civ.id]);
      // Quem apanha larga o que fazia.
      if (target.task && target.task.action !== 'dormir') target.task = null;
      return true;
    }

    case 'binge': {
      dropCarried(state, ctx, civ, s);
      // Come o equivalente a três dias de comida, de uma vez (e gasta o dinheiro da família nisso).
      let want = dailyConsumption(ctx, civ, 'fome') * 3;
      let eaten = 0;
      let last = '';
      while (want > 0) {
        let got = 0;
        for (const it of foodByValue(ctx, s)) {
          got = buy(ctx, s, fam, it, 1);
          if (got > 0) {
            last = it;
            want -= data.item.get(it)!.nutricao ?? 0.5;
            break;
          }
        }
        if (got === 0) break;
        eaten++;
      }
      if (eaten === 0) return false;
      civ.needs.fome = 1;
      emit(state, 'crise_comilanca', [civ.id], { qtd: eaten, item: last, motivo: civ.crisis?.reason ?? '' });
      return true;
    }

    case 'leave': {
      dropCarried(state, ctx, civ, s);
      if (migrateCiv(state, ctx, civ, civ.crisis?.reason ?? 'crise')) return true;
      emit(state, 'foi_embora', [civ.id]);
      departCiv(state, ctx, civ);
      return true;
    }

    case 'tavern': {
      // Noite na taverna: paga a entrada ao dono e, se a cerveja não está em falta, bebe uma caneca.
      dropCarried(state, ctx, civ, s);
      remember(state, ctx, civ, 'noite_taverna');
      const tavern = civ.task?.target !== undefined ? ctx.buildingById.get(civ.task.target) : undefined;
      // Quem está apertado senta e conversa, mas não gasta.
      const spare = fam.money - dailyFoodCost(ctx, s) * fam.members.length * 3;
      if (tavern && spare > d.taxaTaverna) transfer(fam, effectiveOwner(ctx, tavern.owner, s), d.taxaTaverna);
      if ((s.shortage.cerveja ?? 0) < 0.5 && spare > priceOf(ctx, s, 'cerveja') * 2 && buy(ctx, s, fam, 'cerveja', 1) > 0) {
        const n = data.necessidade.get('bebida');
        if (n && hasNeed(ctx, civ, 'bebida')) civ.needs.bebida = Math.min(1, (civ.needs.bebida ?? 0) + (n.restauraPorUnidade ?? 0.5));
        remember(state, ctx, civ, 'bebeu');
      }
      return true;
    }

    case 'startMass': {
      const chapel = civ.task?.target !== undefined ? ctx.buildingById.get(civ.task.target) : undefined;
      if (!chapel || chapel.mass) return false;
      // As velas saem do bolso do sacerdote (que vive das ofertas).
      const vela = itemOfCategory(data, 'culto');
      const candles = vela !== undefined && buy(ctx, s, fam, vela, 2) > 0;
      const tpd = data.config.tempo.ticksPorDia;
      // A missa vai pelo menos até a hora marcada (os fiéis rezam no fim do horário, mesmo que o padre comece cedo).
      const slot = massWindow(state, ctx);
      const until = Math.max(state.tick + Math.round(data.config.fe.duracaoMissaDias * tpd), slot?.end ?? 0);
      chapel.mass = { until, priest: civ.id, candles, n: 0 };
      return true;
    }

    case 'pray': {
      // Na missa (ou logo depois dela) a fé enche muito, e deixa-se uma oferta; rezando sozinho, um pouco.
      const fe = data.config.fe;
      const chapel = civ.task?.target !== undefined ? ctx.buildingById.get(civ.task.target) : undefined;
      const mass = chapel?.mass;
      let gain = fe.ganhoRezaSozinho;
      if (mass && state.tick <= mass.until + 10) {
        gain = mass.candles ? fe.ganhoMissa : fe.ganhoMissaSemVela;
        mass.n++;
        remember(state, ctx, civ, mass.candles ? 'missa_com_velas' : 'missa');
        const priest = ctx.civById.get(mass.priest);
        if (priest) transfer(fam, familyOf(ctx, priest), d.ofertaMissa);
      }
      if (civ.needs.fe !== undefined) civ.needs.fe = Math.min(1, civ.needs.fe + gain);
      return true;
    }

    case 'furnish': {
      const home = ctx.buildingById.get(civ.home);
      const furn = itemOfCategory(data, 'mobilia');
      if (!home || !furn || take(fam.stock, furn, 1) <= 0) return false;
      home.comfort = Math.min(data.config.conforto.moveisPorCasa, (home.comfort ?? 0) + 1);
      return true;
    }
  }
}
