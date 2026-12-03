/** Execução das tarefas: passos que consomem tempo (andar, trabalhar, dormir) e operações instantâneas. */
import { craftTail, settlementOf } from './ai';
import { isNight } from './calendar';
import { modsOf, type Ctx } from './context';
import { dailyConsumption, hasNeed, possessionOf, seasonMult, workSpeed } from './economy';
import { emit, emitThrottled } from './events';
import { distance, isAtHome } from './needs';
import { chance, nextFloat, nextInt, pickWeighted, roundStochastic } from './rng';
import { add, foodValue, get, moveAll, nonFoodCount, take } from './stock';
import type { Civ, Op, SimState, Stock } from './types';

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
        const d = distance(civ.x, civ.y, st.x, st.y);
        if (d < 1e-6) {
          t.i++;
          continue;
        }
        const speed = ctx.data.config.movimento.velocidade * modsOf(ctx, civ).speed;
        if (d <= speed) {
          civ.x = st.x;
          civ.y = st.y;
          t.i++;
        } else {
          civ.x += ((st.x - civ.x) / d) * speed;
          civ.y += ((st.y - civ.y) / d) * speed;
        }
        return;
      }
      case 'wait':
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
    const nut = ctx.data.item.get(it)!.nutricao ?? 0;
    civ.needs.fome = Math.min(1, (civ.needs.fome ?? 0) + nut / consume);
  }
  return eaten;
}

/** Desespero: sem comida de verdade, come grão ou caça crus (rendem pouco). */
function eatRaw(state: SimState, ctx: Ctx, civ: Civ, s: Stock): void {
  const consume = modsOf(ctx, civ).consume.fome ?? 1;
  let eaten = 0;
  let last = '';
  while ((civ.needs.fome ?? 1) < 0.6) {
    const raw = Object.keys(s).filter((k) => (ctx.data.item.get(k)?.emergencia ?? 0) > 0 && s[k]! > 0);
    if (raw.length === 0) break;
    raw.sort((a, b) => s[b]! - s[a]! || (a < b ? -1 : 1));
    const it = raw[0]!;
    take(s, it, 1);
    eaten++;
    last = it;
    civ.needs.fome = Math.min(1, (civ.needs.fome ?? 0) + (ctx.data.item.get(it)!.emergencia ?? 0) / consume);
  }
  if (eaten > 0) {
    emitThrottled(state, civ, 'comeu_cru', ctx.data.config.tempo.ticksPorDia * 3, [civ.id], { item: last, qtd: eaten });
  }
}

/** Leva comida do armazém para a despensa até a meta pessoal. */
function fillPantry(state: SimState, ctx: Ctx, civ: Civ, store: Stock, announce: boolean): void {
  const m = modsOf(ctx, civ);
  const cap = ctx.data.config.economia.capacidadeCarga;
  const target = m.pantryDays * dailyConsumption(ctx, civ, 'fome');
  let taken = 0;
  let lastItem = '';
  while (foodValue(civ.stash, ctx.data) < target && taken < cap) {
    const items = foodItems(ctx, store);
    if (items.length === 0) break;
    items.sort((a, b) => store[b]! - store[a]! || (a < b ? -1 : 1));
    const it = items[0]!;
    take(store, it, 1);
    add(civ.stash, it, 1);
    taken++;
    lastItem = it;
  }
  const greedy = m.pantryDays > ctx.data.config.economia.despensaDias + 2;
  if (announce && greedy && taken >= 8) {
    emit(state, 'acumulo', [civ.id], { qtd: taken, item: lastItem, motivo: 'ganancia' });
  }
}

function runOp(state: SimState, ctx: Ctx, civ: Civ, op: Op): boolean {
  const { data } = ctx;
  const s = settlementOf(state, civ);
  const m = modsOf(ctx, civ);
  switch (op.t) {
    case 'deposit':
      moveAll(civ.carried, s.stock);
      return true;

    case 'takeInputs': {
      moveAll(civ.carried, s.stock);
      const r = data.receita.get(op.recipe)!;
      let k = op.batches;
      for (const [inp, q] of Object.entries(r.entradas)) k = Math.min(k, Math.floor(get(s.stock, inp) / q));
      if (k <= 0) return false;
      for (const [inp, q] of Object.entries(r.entradas)) {
        take(s.stock, inp, q * k);
        add(civ.carried, inp, q * k);
      }
      if (k < op.batches && civ.task) {
        const n = Math.max(1, Math.ceil(r.ticks / workSpeed(ctx, civ, m, r)));
        civ.task.steps = civ.task.steps.slice(0, civ.task.i + 1).concat(craftTail(state, ctx, civ, s, r, k, n));
      }
      return true;
    }

    case 'produce': {
      const r = data.receita.get(op.recipe)!;
      for (const [inp, q] of Object.entries(r.entradas)) if (get(civ.carried, inp) < q) return false;
      for (const [inp, q] of Object.entries(r.entradas)) take(civ.carried, inp, q);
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
      if (op.from === 'stash') {
        eatFrom(ctx, civ, civ.stash);
      } else {
        moveAll(civ.carried, s.stock);
        eatFrom(ctx, civ, s.stock);
        if (foodItems(ctx, s.stock).length === 0) eatRaw(state, ctx, civ, s.stock);
        fillPantry(state, ctx, civ, s.stock, true);
      }
      return true;
    }

    case 'hoard': {
      moveAll(civ.carried, s.stock);
      fillPantry(state, ctx, civ, s.stock, true);
      if (m.hoardItems > 0) {
        const nonFood = Object.keys(s.stock).filter((k) => data.item.get(k)?.categoria !== 'comida' && s.stock[k]! > 0);
        let room = m.hoardItems - nonFoodCount(civ.stash, data);
        let first = '';
        let firstQty = 0;
        for (let tries = 0; tries < 3 && room > 0 && nonFood.length > 0; tries++) {
          const it = nonFood[Math.floor(nextFloat(state.rng) * nonFood.length)]!;
          const q = take(s.stock, it, Math.min(room, nextInt(state.rng, 1, 4)));
          add(civ.stash, it, q);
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
      const used = take(civ.stash, 'sabao', units);
      const restore = (n.restauraPorUnidade ?? 0.5) * used;
      civ.needs.higiene = used > 0 ? Math.min(1, (civ.needs.higiene ?? 0) + restore + 0.3) : Math.max(civ.needs.higiene ?? 0, 0.55);
      return true;
    }

    case 'fetch': {
      moveAll(civ.carried, s.stock);
      add(civ.stash, op.item, take(s.stock, op.item, op.units));
      return true;
    }

    case 'drink': {
      const src = op.from === 'stash' ? civ.stash : s.stock;
      if (op.from === 'store') moveAll(civ.carried, s.stock);
      const n = data.necessidade.get('bebida');
      const got = take(src, 'cerveja', op.units);
      if (n && hasNeed(ctx, civ, 'bebida')) {
        civ.needs.bebida = Math.min(1, (civ.needs.bebida ?? 0) + got * (n.restauraPorUnidade ?? 0.5));
      }
      if (op.from === 'store') add(civ.stash, 'cerveja', take(s.stock, 'cerveja', 2));
      return got > 0;
    }

    case 'fuelHouse': {
      moveAll(civ.carried, s.stock);
      const home = ctx.buildingById.get(civ.home)!;
      const want = data.config.clima.combustivelCasaPorDia * 4 - home.fuel;
      let got = 0;
      for (const it of ['tora', 'carvao']) {
        const val = data.item.get(it)?.combustivel ?? 1;
        while (got < want && get(s.stock, it) > 0 && got < data.config.economia.capacidadeCarga) {
          take(s.stock, it, 1);
          got += val;
        }
      }
      home.fuel += got;
      const ash = Math.floor(home.ash);
      if (ash > 0) {
        add(s.stock, 'cinza', ash);
        home.ash -= ash;
      }
      return got > 0;
    }

    case 'getPossession': {
      moveAll(civ.carried, s.stock);
      const def = data.item.get(op.item);
      if (!def || take(s.stock, op.item, 1) === 0) return false;
      const premium = take(s.premium, op.item, 1) > 0;
      // Devolve ao armazém o que ocupa o mesmo lugar (ex.: a ferramenta do ofício antigo).
      for (let i = civ.possessions.length - 1; i >= 0; i--) {
        const p = civ.possessions[i]!;
        const pd = data.item.get(p.item);
        const replace = def.categoria === 'acessorio' ? p.item === op.item : pd?.categoria === def.categoria;
        if (!replace) continue;
        civ.possessions.splice(i, 1);
        if (def.categoria === 'ferramenta' && p.item !== op.item && p.dur > 1) add(s.stock, p.item, 1);
      }
      civ.possessions.push({ item: op.item, dur: (def.durabilidade ?? 1) * (premium ? 1.8 : 1) });
      emit(state, 'recebeu_posse', [civ.id], { item: op.item });
      return true;
    }

    case 'steal': {
      const victim = ctx.civById.get(op.victim);
      if (!victim || !victim.alive) return false;
      const house = ctx.buildingById.get(victim.home)!;
      const witness = house.residents
        .map((id) => ctx.civById.get(id)!)
        .find((o) => o.alive && o.id !== civ.id && isAtHome(ctx, o));
      if (witness && chance(state.rng, data.config.social.chanceFlagrante)) {
        emit(state, 'flagrante', [civ.id, witness.id]);
        return false;
      }
      const impulse = civ.task?.reason === 'impulso';
      const pool = impulse
        ? Object.keys(victim.stash).filter((k) => victim.stash[k]! > 0)
        : foodItems(ctx, victim.stash);
      if (pool.length === 0) return false;
      const it = pickWeighted(state.rng, pool, (k) => victim.stash[k]!)!;
      const want = impulse ? nextInt(state.rng, 1, 3) : Math.ceil(dailyConsumption(ctx, civ, 'fome') * 2 / 0.5);
      const q = take(victim.stash, it, want);
      add(civ.stash, it, q);
      emit(state, 'roubo', [civ.id, victim.id], { qtd: q, item: it, motivo: impulse ? 'impulso' : 'desespero' });
      return true;
    }

    case 'pilfer': {
      const pool = Object.keys(s.stock).filter((k) => s.stock[k]! > 0);
      if (pool.length === 0) return false;
      const it = pool[Math.floor(nextFloat(state.rng) * pool.length)]!;
      const q = take(s.stock, it, nextInt(state.rng, 1, 3));
      add(civ.stash, it, q);
      emit(state, 'furto_armazem', [civ.id], { qtd: q, item: it, motivo: 'impulso' });
      return true;
    }

    case 'give': {
      const target = ctx.civById.get(op.target);
      if (!target || !target.alive) return false;
      const items = foodItems(ctx, civ.stash);
      if (items.length === 0) return false;
      const it = items[0]!;
      const q = take(civ.stash, it, Math.max(2, Math.floor(get(civ.stash, it) / 2)));
      add(target.stash, it, q);
      emit(state, 'doacao', [civ.id, target.id], { qtd: q, item: it });
      return true;
    }
  }
}

