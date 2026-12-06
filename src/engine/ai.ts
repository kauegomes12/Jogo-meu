/**
 * IA dos civis por utilidade: cada ação possível recebe uma nota a partir das necessidades
 * e dos traços (pesos vindos do JSON); escolhe-se entre as melhores com um pouco de acaso.
 * Cada decisão guarda o motivo, para o jogador entender o que está acontecendo.
 */
import { coldAhead, coldNow, hourOf, isNight, nextWakeTick } from './calendar';
import { buildingOfKind, itemOfCategory, massWindow, seatIn } from './community';
import { bedOf, isHome, mapOf, modsOf, placeOf, planOf, recipeTicks, spotOf, weightOf, type Ctx } from './context';
import { familyOf, foodScarce, membersOf, pantryTarget } from './family';
import { canBuyFood, canGet, dailyFoodCost, foodByValue, lordCanGive, ownedBy, priceOf } from './market';
import type { Acao, ReceitaDef, TipoCrise } from './data/schema';
import {
  chooseOddJob, chooseRecipe, hasNeed, missingDurables, workSpeed,
} from './economy';
import { emit, emitThrottled } from './events';
import { needsTreatment } from './health';
import { afraidToGoOut, isAtHome } from './needs';
import { isRival } from './social';
import { nextFloat, nextInt, pickWeighted } from './rng';
import { foodValue, fuelValue, get, nonFoodCount, total } from './stock';
import { Chao, idx, inMap, restSpot, type Point } from './local';
import { isBuilder, obraToWork } from './build';
import type { Building, Civ, Op, Settlement, SimState, Step, Task } from './types';

interface Candidate {
  action: Acao;
  score: number;
  reason: string;
  outside: boolean;
  plan: () => Task | null;
}

/** Passo de andar até o centro de um tile. Sempre um objeto novo: o caminho calculado fica guardado nele. */
const go = (p: Point): Step => ({ k: 'move', x: p.x + 0.5, y: p.y + 0.5 });

export function storehouseOf(ctx: Ctx, s: Settlement): Building {
  return ctx.buildingById.get(s.storehouse)!;
}

export function settlementOf(state: SimState, civ: Civ): Settlement {
  return state.settlements.find((s) => s.id === civ.settlement)!;
}

function task(action: Acao, reason: string, steps: Step[], extra: Partial<Task> = {}): Task {
  return { action, reason, steps, i: 0, ...extra };
}

export function workPlan(state: SimState, ctx: Ctx, civ: Civ, s: Settlement, r: ReceitaDef, action: Acao, reason: string): Task | null {
  const prof = ctx.data.profissao.get(r.profissao)!;
  const lotes = ctx.data.config.trabalho.lotesPorViagem;
  const n = Math.max(1, Math.ceil(recipeTicks(ctx, r) / workSpeed(ctx, civ, modsOf(ctx, civ), r)));
  const store = storehouseOf(ctx, s);
  const steps: Step[] = [];
  if (prof.local) {
    const all = s.sites[prof.local] ?? [];
    const sites = prof.local === 'floresta' ? all.filter((i) => !placeOf(ctx, s.id).felled.has(i)) : all;
    if (sites.length === 0) return null;
    const idx = sites[Math.floor(nextFloat(state.rng) * Math.min(12, sites.length))]!;
    const L = mapOf(ctx, civ.settlement).size;
    steps.push({ k: 'move', x: (idx % L) + 0.5, y: Math.floor(idx / L) + 0.5, adj: true });
    for (let i = 0; i < lotes; i++) {
      const op: Op = i === lotes - 1 ? { t: 'produce', recipe: r.id, site: idx } : { t: 'produce', recipe: r.id };
      steps.push({ k: 'work', recipe: r.id, n }, { k: 'op', op });
    }
    steps.push(go(spotOf(ctx, store)), { k: 'op', op: { t: 'deposit' } });
  } else {
    steps.push(go(spotOf(ctx, store)), { k: 'op', op: { t: 'takeInputs', recipe: r.id, batches: lotes } });
    steps.push(...craftTail(state, ctx, civ, s, r, lotes, n));
  }
  return task(action, reason, steps, { recipe: r.id });
}

/** Parte final de uma tarefa de oficina, refeita quando se pegam menos insumos que o planejado. */
export function craftTail(state: SimState, ctx: Ctx, civ: Civ, s: Settlement, r: ReceitaDef, batches: number, n: number): Step[] {
  const shop = state.buildings.find((b) => b.settlement === s.id && b.profession === r.profissao);
  const store = storehouseOf(ctx, s);
  const steps: Step[] = [];
  if (shop) steps.push(go(spotOf(ctx, shop)));
  for (let i = 0; i < batches; i++) steps.push({ k: 'work', recipe: r.id, n }, { k: 'op', op: { t: 'produce', recipe: r.id } });
  steps.push(go(spotOf(ctx, store)), { k: 'op', op: { t: 'deposit' } });
  return steps;
}

/** Alguém de outra família passando fome, sem comida em casa e sem dinheiro para comprar. */
function findStarving(state: SimState, ctx: Ctx, civ: Civ, s: Settlement): Civ | undefined {
  const limiar = ctx.data.config.social.limiarFomeDoacao;
  for (const o of state.civs) {
    if (!o.alive || o.away !== undefined || o.family === civ.family || o.settlement !== civ.settlement) continue;
    if ((o.needs.fome ?? 1) >= limiar) continue;
    const of = familyOf(ctx, o);
    if (foodValue(of.stock, ctx.data) < 0.5 && !canBuyFood(ctx, s, of)) return o;
  }
  return undefined;
}

/** Gente de outras famílias com algo em casa (comida, se `foodOnly`). */
function victimsWith(state: SimState, ctx: Ctx, civ: Civ, foodOnly: boolean): Civ[] {
  return state.civs.filter((o) => {
    if (!o.alive || o.family === civ.family || o.settlement !== civ.settlement) return false;
    const st = familyOf(ctx, o).stock;
    return foodOnly ? foodValue(st, ctx.data) > 0 : total(st) > 0;
  });
}

/** Onde a família consegue cerveja: em casa, na feira (comprando), ou em lugar nenhum. */
function beerSource(ctx: Ctx, s: Settlement, civ: Civ): 'home' | 'store' | undefined {
  const fam = familyOf(ctx, civ);
  return get(fam.stock, 'cerveja') > 0 ? 'home' : canGet(ctx, s, fam, 'cerveja') > 0 ? 'store' : undefined;
}

/** Ações que ninguém faz no meio de uma crise. */
const CRISIS_BLOCKED: ReadonlySet<Acao> = new Set<Acao>([
  'trabalhar', 'bico', 'buscar_posse', 'abastecer_casa', 'acumular', 'dividir', 'celebrar', 'mobiliar',
]);

/** Um canto afastado (longe da casa e das ruas) para se isolar. */
function lonelySpot(state: SimState, ctx: Ctx, civ: Civ): Point {
  const L = mapOf(ctx, civ.settlement);
  const door = planOf(ctx, ctx.buildingById.get(civ.home)!).door;
  for (let tries = 0; tries < 30; tries++) {
    const x = door.x + nextInt(state.rng, -22, 22);
    const y = door.y + nextInt(state.rng, -22, 22);
    if (Math.abs(x - door.x) + Math.abs(y - door.y) < 12 || !inMap(L, x, y)) continue;
    const i = idx(L, x, y);
    const g = L.ground[i];
    if (L.cost[i]! > 0 && g !== Chao.Rua && g !== Chao.Piso && g !== Chao.Porta) return { x, y };
  }
  return bedOf(ctx, civ);
}

/** Primeira tarefa de uma crise. Devolve null se esta crise não dá para fazer agora (ex.: bebedeira sem cerveja). */
function crisisTask(state: SimState, ctx: Ctx, civ: Civ, tipo: TipoCrise): Task | null {
  const { data } = ctx;
  const s = settlementOf(state, civ);
  const store = storehouseOf(ctx, s);
  const motivo = civ.crisis?.reason ?? '';
  const tpd = data.config.tempo.ticksPorDia;
  const atStore = () => go(spotOf(ctx, store));
  const atHome = () => go(bedOf(ctx, civ));
  switch (tipo) {
    case 'greve':
      emit(state, 'crise_greve', [civ.id], { motivo });
      return task('greve', 'crise', [atHome(), { k: 'wait', n: Math.round(tpd / 6) }]);
    case 'isolamento':
      emit(state, 'crise_isolamento', [civ.id], { motivo });
      return task('isolar', 'crise', [go(lonelySpot(state, ctx, civ)), { k: 'wait', n: Math.round(tpd / 5) }]);
    case 'bebedeira': {
      const where = beerSource(ctx, s, civ);
      if (!where) return null;
      emit(state, 'crise_bebedeira', [civ.id], { motivo });
      return task('bebedeira', 'crise', [
        where === 'home' ? atHome() : atStore(),
        { k: 'op', op: { t: 'drink', from: where, units: 5 } },
        { k: 'sleep', until: state.tick + Math.round(tpd / 4) },
      ]);
    }
    case 'briga': {
      // Briga com quem está parado por perto (trabalhando, dormindo, esperando).
      let target: Civ | undefined;
      let bd = 30 * 30;
      for (const o of state.civs) {
        if (!o.alive || o.away !== undefined || o.id === civ.id || o.settlement !== civ.settlement) continue;
        const k = o.task?.steps[o.task.i]?.k;
        if (k === 'move') continue;
        // Um rival por perto é o alvo preferido.
        const d = ((o.x - civ.x) * (o.x - civ.x) + (o.y - civ.y) * (o.y - civ.y)) * (isRival(ctx, civ, o.id) ? 0.1 : 1);
        if (d < bd) {
          bd = d;
          target = o;
        }
      }
      if (!target) return null;
      return task('brigar', 'crise', [
        { k: 'move', x: Math.floor(target.x) + 0.5, y: Math.floor(target.y) + 0.5, adj: true },
        { k: 'op', op: { t: 'fight', target: target.id } },
      ], { target: target.id });
    }
    case 'furto':
      if (total(s.stock) <= 0) return null;
      return task('roubar', 'crise', [atStore(), { k: 'op', op: { t: 'pilfer' } }, { k: 'op', op: { t: 'pilfer' } }, atHome()]);
    case 'comilanca':
      if (!canBuyFood(ctx, s, familyOf(ctx, civ))) return null;
      return task('comilanca', 'crise', [atStore(), { k: 'op', op: { t: 'binge' } }]);
    case 'ir_embora':
      emit(state, 'crise_ir_embora', [civ.id], { motivo });
      return task('ir_embora', 'crise', [go(mapOf(ctx, civ.settlement).exit), { k: 'op', op: { t: 'leave' } }]);
  }
}

export function decide(state: SimState, ctx: Ctx, civ: Civ): Task | null {
  const { data } = ctx;
  const cfg = data.config;
  const m = modsOf(ctx, civ);
  const s = settlementOf(state, civ);
  const store = storehouseOf(ctx, s);
  const home = ctx.buildingById.get(civ.home)!;
  const atStore = () => go(spotOf(ctx, store));
  const atHome = () => go(bedOf(ctx, civ));
  const atHouse = (b: Building) => go(spotOf(ctx, b));
  /** Duração como fração do dia, em ticks. */
  const T = (frac: number) => Math.max(1, Math.round(cfg.tempo.ticksPorDia * frac));
  const night = isNight(state.tick, cfg);
  const F = civ.needs.fome ?? 1;
  const E = civ.needs.energia ?? 1;
  const C = civ.needs.calor ?? 1;
  const H = civ.needs.higiene ?? 1;
  const fam = familyOf(ctx, civ);
  /** A família consegue levar isto da feira (é dela ou pode pagar)? */
  const canBuy = (item: string) => canGet(ctx, s, fam, item) > 0;
  // Comida na feira ao alcance: comprando; com muita fome e sem dinheiro, a esmola do senhor; em desespero, crua.
  const storeFood = canBuyFood(ctx, s, fam) ||
    (F < 0.2 && foodByValue(ctx, s).some((k) => lordCanGive(ctx, s, k))) ||
    (F < 0.25 && foodByValue(ctx, s, true).some(canBuy));
  const stashFood = foodValue(fam.stock, data);
  /** Moedas de alguns dias de comida da família (reserva antes de gastar com outras coisas). */
  const foodReserve = (days: number) => dailyFoodCost(ctx, s) * fam.members.length * days;
  const afraid = afraidToGoOut(ctx, civ);
  const crit = (need: string) => data.necessidade.get(need)?.critico ?? 0;
  const cands: Candidate[] = [];
  // --- Preso: fica na cela até cumprir a pena (o carcereiro traz comida e água) ---
  if (civ.jail) {
    const jail = ctx.buildingById.get(civ.jail.building)!;
    const n = state.civs.filter((c) => c.alive && c.jail?.building === jail.id && c.id < civ.id).length;
    return task('preso', 'cadeia', [go(restSpot(planOf(ctx, jail), n)), { k: 'sleep', until: civ.jail.until }]);
  }
  // --- Crise: a primeira tarefa sai na hora; depois, nada de trabalho até a crise passar ---
  if (civ.crisis && !civ.crisis.started) {
    civ.crisis.started = true;
    const def = data.crise.get(civ.crisis.id);
    const t = (def && crisisTask(state, ctx, civ, def.tipo)) ?? crisisTask(state, ctx, civ, 'isolamento');
    if (t) return t;
  }
  const crisisType = civ.crisis ? data.crise.get(civ.crisis.id)?.tipo : undefined;
  const sickDef = civ.disease ? data.doenca.get(civ.disease.id) : undefined;
  const add = (action: Acao, score: number, reason: string, outside: boolean, plan: () => Task | null) => {
    if (crisisType && CRISIS_BLOCKED.has(action)) return;
    if (crisisType && reason === 'curandeiro') return;
    // Doente de cama trabalha pouco.
    if (sickDef?.repouso && (action === 'trabalhar' || action === 'bico')) score *= 0.5;
    if (score > 0) cands.push({ action, score: score * weightOf(m, action), reason, outside, plan });
  };
  if (crisisType === 'greve') {
    add('greve', 0.9, 'crise', false, () => task('greve', 'crise', [atHome(), { k: 'wait', n: T(1 / 6) }]));
  } else if (crisisType === 'isolamento') {
    add('isolar', 0.9, 'crise', true, () => task('isolar', 'crise', [go(lonelySpot(state, ctx, civ)), { k: 'wait', n: T(1 / 5) }]));
  }

  // --- Sede: beber no poço mais perto (antes de dormir também) ---
  const S = civ.needs.sede;
  if (S !== undefined && mapOf(ctx, civ.settlement).wells.length > 0 && (S < 0.5 || (night && S < 0.75))) {
    let well = mapOf(ctx, civ.settlement).wells[0]!;
    let wd = Infinity;
    for (const w of mapOf(ctx, civ.settlement).wells) {
      const d = (w.x - civ.x) * (w.x - civ.x) + (w.y - civ.y) * (w.y - civ.y);
      if (d < wd) {
        wd = d;
        well = w;
      }
    }
    const urgency = (1 - S) * 1.6 + (S < crit('sede') ? 1 : 0) + (night ? 0.8 : 0);
    add('beber_agua', urgency, 'sede', S >= 0.25, () =>
      task('beber_agua', 'sede', [
        { k: 'move', x: well.x + 0.5, y: well.y + 0.5, adj: true }, { k: 'op', op: { t: 'drinkWater' } }, { k: 'wait', n: T(1 / 96) },
      ]));
  }

  // --- Doença: repouso e remédio ---
  if (sickDef && needsTreatment(ctx, civ)) {
    const healers = state.civs.some((o) => o.alive && o.away === undefined && o.id !== civ.id && o.settlement === s.id &&
      data.profissao.get(o.profession)?.tags.includes('cura'));
    if (get(fam.stock, 'remedio') > 0) {
      add('tratar', 1, 'tomar_remedio', false, () => task('tratar', 'tomar_remedio', [{ k: 'op', op: { t: 'medicate' } }]));
    } else if (canBuy('remedio') || lordCanGive(ctx, s, 'remedio')) {
      // Quem está de cama espera o curandeiro; sem curandeiro (ou sem precisar de cama), vai buscar.
      const score = sickDef.repouso && healers ? 0.3 : 0.8;
      add('tratar', score, 'tomar_remedio', true, () =>
        task('tratar', 'tomar_remedio', [atStore(), { k: 'op', op: { t: 'fetch', item: 'remedio', units: 1, gift: true } }, { k: 'op', op: { t: 'medicate' } }]));
    }
  }
  if (sickDef?.repouso) {
    add('repousar', 0.75, 'doente', false, () => task('repousar', 'doente', [atHome(), { k: 'wait', n: T(1 / 6) }]));
  }
  // Curandeiro visita doentes de cama.
  if (!night && data.profissao.get(civ.profession)?.tags.includes('cura')) {
    const hasMed = get(fam.stock, 'remedio') > 0;
    if (hasMed || canBuy('remedio') || lordCanGive(ctx, s, 'remedio')) {
      const patient = state.civs.find((o) =>
        o.alive && o.away === undefined && o.id !== civ.id && o.settlement === s.id && needsTreatment(ctx, o) && isAtHome(ctx, o) &&
        !state.civs.some((h) => h.id !== civ.id && h.task?.action === 'tratar' && h.task.target === o.id));
      if (patient) {
        add('tratar', 0.85, 'curandeiro', true, () =>
          task('tratar', 'curandeiro', [
            ...(hasMed ? [] : [atStore(), { k: 'op', op: { t: 'fetch', item: 'remedio', units: 1, gift: true } } as Step]),
            go(bedOf(ctx, patient)), { k: 'op', op: { t: 'treat', patient: patient.id } },
          ], { target: patient.id }));
      }
    }
  }

  // Anuncia quando o medo de sair começa.
  const lockedIn = afraid && get(fam.stock, 'sabao') <= 0 && !canBuy('sabao');
  if (lockedIn && !civ.flags.trancado) {
    civ.flags.trancado = true;
    emitThrottled(state, civ, 'trancado', cfg.social.intervaloEventoCivilDias * cfg.tempo.ticksPorDia, [civ.id]);
  } else if (!afraid && civ.flags.trancado) civ.flags.trancado = false;

  // --- Impulsos pendentes ---
  if (civ.flags.impulso_roubar) {
    civ.flags.impulso_roubar = false;
    const victims = victimsWith(state, ctx, civ, false);
    const fromStore = total(s.stock) > 0 && (victims.length === 0 || nextFloat(state.rng) < 0.5);
    if (fromStore) {
      add('roubar', 2, 'impulso', true, () => task('roubar', 'impulso', [atStore(), { k: 'op', op: { t: 'pilfer' } }, atHome()]));
    } else if (victims.length > 0) {
      const v = victims[Math.floor(nextFloat(state.rng) * victims.length)]!;
      const vh = ctx.buildingById.get(v.home)!;
      add('roubar', 2, 'impulso', true, () =>
        task('roubar', 'impulso', [atHouse(vh), { k: 'op', op: { t: 'steal', victim: v.id } }, atHome()], { target: v.id }));
    }
  }
  if (civ.flags.impulso_bebedeira) {
    civ.flags.impulso_bebedeira = false;
    const where = beerSource(ctx, s, civ);
    if (where) {
      add('bebedeira', 2, 'impulso', where === 'store', () => {
        emit(state, 'bebedeira', [civ.id]);
        return task('bebedeira', 'impulso', [
          where === 'home' ? atHome() : atStore(),
          { k: 'op', op: { t: 'drink', from: where, units: 4 } },
          { k: 'sleep', until: state.tick + Math.round(cfg.tempo.ticksPorDia / 4) },
        ]);
      });
    }
  }

  // --- Sono ---
  if (night) {
    add('dormir', 1 + (1 - E), 'noite', false, () =>
      task('dormir', 'noite', [atHome(), { k: 'sleep', until: nextWakeTick(state.tick, cfg) }]));
  } else if (E < 0.25) {
    add('dormir', (1 - E) * 1.1, 'cansaco', false, () =>
      task('dormir', 'cansaco', [atHome(), { k: 'sleep', until: state.tick + Math.round(cfg.tempo.ticksPorDia / 4) }]));
  }

  // --- Comer ---
  // Come antes de sair para o trabalho longo e antes de dormir; com muita fome, comer passa na frente de tudo.
  if (F < 0.55 || (night && F < 0.7)) {
    const urgency = (1 - F) * 1.6 + (F < 0.3 ? 1 : 0) + (F < crit('fome') ? 0.6 : 0) + (night ? 1.2 : 0);
    if (stashFood > 0) {
      add('comer', urgency, 'fome', false, () =>
        // Durante o dia come a merenda que leva consigo; à noite, em casa.
        task('comer', 'fome', [...(night ? [atHome()] : []), { k: 'op', op: { t: 'eat', from: 'home' } }, { k: 'wait', n: T(1 / 48) }]));
    } else if (storeFood && (!afraid || F < 0.2)) {
      add('comer', urgency + (afraid ? 1 : 0), afraid ? 'desespero' : 'fome', !afraid, () =>
        task('comer', 'fome', [atStore(), { k: 'op', op: { t: 'eat', from: 'store' } }]));
    }
  }

  // --- Frio ---
  const cold = coldNow(state.tick, cfg);
  if (cold > 0 && C < 0.6) {
    add('aquecer', (1 - C) * 1.5, 'frio', false, () => task('aquecer', 'frio', [atHome(), { k: 'wait', n: T(1 / 8) }]));
  }
  const ahead = coldAhead(state.tick, cfg);
  if (ahead > 0 && home.fuel < cfg.clima.combustivelCasaPorDia * ahead * 3 && fuelValue(s.stock, data) >= 1 &&
      (canBuy('tora') || canBuy('carvao') || lordCanGive(ctx, s, 'tora'))) {
    const someoneOnIt = home.residents.some(
      (rid) => rid !== civ.id && ctx.civById.get(rid)?.task?.action === 'abastecer_casa',
    );
    if (!someoneOnIt) {
      add('abastecer_casa', 0.6 + (C < 0.5 ? 0.4 : 0), 'casa_fria', true, () =>
        task('abastecer_casa', 'casa_fria', [atStore(), { k: 'op', op: { t: 'fuelHouse' } }, atHome()]));
    }
  }

  // --- Higiene ---
  const soapUnits = Math.max(1, Math.ceil(3 * (m.consume.higiene ?? 1)));
  const fetchSoap: Step[] = [atStore(), { k: 'op', op: { t: 'fetch', item: 'sabao', units: soapUnits } }];
  const canFetchSoap = !afraid && get(fam.stock, 'sabao') <= 0 && canBuy('sabao');
  if (H < 0.5) {
    const reason = afraid ? 'medo_germes' : 'sujo';
    add('lavar', (1 - H) * 0.9, reason, canFetchSoap, () =>
      task('lavar', reason, [...(canFetchSoap ? fetchSoap : []), atHome(), { k: 'op', op: { t: 'wash' } }, { k: 'wait', n: T(1 / 40) }]));
  } else if (canFetchSoap && H < 0.8) {
    // Repõe o sabão de casa antes de precisar.
    add('lavar', 0.3, 'sujo', true, () => task('lavar', 'sujo', [...fetchSoap, atHome()]));
  }

  // --- Bebida (vício) ---
  if (hasNeed(ctx, civ, 'bebida') && (civ.needs.bebida ?? 1) < 0.55) {
    const B = civ.needs.bebida ?? 1;
    const where = beerSource(ctx, s, civ);
    if (where === 'home') {
      add('beber', (1 - B) * 1.4, 'abstinencia', false, () =>
        task('beber', 'abstinencia', [atHome(), { k: 'op', op: { t: 'drink', from: 'home', units: 2 } }]));
    } else if (where === 'store') {
      add('beber', (1 - B) * 1.4, 'abstinencia', true, () =>
        task('beber', 'abstinencia', [atStore(), { k: 'op', op: { t: 'drink', from: 'store', units: 2 } }]));
    }
  }

  // --- Posses (ferramenta, roupa, óculos) ---
  if (!night) {
    for (const item of missingDurables(ctx, civ)) {
      const cat = data.item.get(item)?.categoria;
      // Ferramenta de trabalho se compra logo; roupa e óculos, só sobrando dinheiro além da comida.
      const reserve = cat === 'ferramenta' ? 0 : foodReserve(3);
      const affords = canBuy(item) && (ownedBy(s, item, fam.id) > 0 || fam.money >= priceOf(ctx, s, item) + reserve);
      // Sem dinheiro, o senhor dá a ferramenta de trabalho (e a roupa, com o frio chegando): ele paga ao artesão.
      const gift = !affords && !fam.lord && (cat === 'ferramenta' || (cat === 'vestuario' && ahead > 0)) && lordCanGive(ctx, s, item);
      if (!affords && !gift) continue;
      const reason = cat === 'ferramenta' ? 'sem_ferramenta' : cat === 'vestuario' ? 'sem_roupa' : 'sem_oculos';
      add('buscar_posse', 0.7, reason, true, () =>
        task('buscar_posse', reason, [atStore(), { k: 'op', op: { t: 'getPossession', item, gift } }]));
      break;
    }
  }

  // --- Guarda: ronda pela feira, pela taverna e pelas portas das casas ---
  if (!night && data.profissao.get(civ.profession)?.tags.includes('guarda')) {
    add('patrulhar', 0.55, 'ronda', true, () => {
      const spots = state.buildings.filter((b) => b.settlement === s.id && (isHome(b) || b.kind === 'armazem' || b.kind === 'taverna'));
      const b = spots[Math.floor(nextFloat(state.rng) * spots.length)];
      if (!b) return null;
      return task('patrulhar', 'ronda', [go(planOf(ctx, b).door), { k: 'wait', n: nextInt(state.rng, T(0.02), T(0.05)) }]);
    });
  }

  // --- Trabalho ---
  if (!night) {
    const own = chooseRecipe(state, ctx, s, civ.profession, true);
    // Obra: o pedreiro vai antes de cortar pedra; quem está sem trabalho pode ajudar (servente).
    const builder = isBuilder(ctx, civ);
    const obra = state.obras.length > 0 && (builder || !own.ok) && !data.profissao.get(civ.profession)?.tags.includes('cargo')
      ? obraToWork(state, ctx, s, civ) : undefined;
    // Amostra para a troca de ofício: havia trabalho no ofício quando a pessoa foi decidir?
    s.occ.staff[civ.profession] = (s.occ.staff[civ.profession] ?? 0) + 1;
    if (own.ok || (builder && obra)) s.occ.busy[civ.profession] = (s.occ.busy[civ.profession] ?? 0) + 1;
    if (obra) {
      const reason = builder ? 'obra' : 'servente';
      add('construir', builder ? 0.6 : 0.4, reason, true, () => {
        const lot = mapOf(ctx, obra.settlement).lots[obra.lot]!;
        const tph = cfg.tempo.ticksPorDia / 24;
        const n = Math.max(1, Math.round(tph));
        const steps: Step[] = [go(lot.door)];
        for (let h = 0; h < cfg.construcao.horasPorIda; h++) {
          steps.push({ k: 'wait', n }, { k: 'op', op: { t: 'build', obra: obra.id, ticks: n } });
        }
        return task('construir', reason, steps, { target: obra.id });
      });
    }
    if (own.ok) {
      const r = own.recipe;
      add('trabalhar', 0.55, 'demanda', true, () => workPlan(state, ctx, civ, s, r, 'trabalhar', 'demanda'));
    } else if (cfg.trabalho.permitirBico) {
      const odd = chooseOddJob(state, ctx, s, civ);
      if (odd?.ok) {
        const r = odd.recipe;
        add('bico', 0.4, 'sem_trabalho', true, () => {
          const t = workPlan(state, ctx, civ, s, r, 'bico', 'sem_trabalho');
          if (t) emitThrottled(state, civ, 'bico', cfg.tempo.ticksPorDia * 2, [civ.id], { profissao: r.profissao });
          return t;
        });
      }
    }
  }

  // --- Compras da família (despensa) e acúmulo ---
  const shopping = membersOf(ctx, fam).some((o) => o.id !== civ.id && (o.task?.action === 'comprar' || o.task?.action === 'acumular'));
  if (!night && !shopping) {
    const greedy = m.pantryDays > cfg.economia.despensaDias + 2;
    const target = pantryTarget(ctx, fam, m.pantryDays, foodScarce(s));
    if (stashFood < target * (greedy ? 0.8 : 0.5) && canBuyFood(ctx, s, fam)) {
      const urgency = stashFood <= 0 ? 0.3 : 0;
      if (greedy) {
        add('acumular', 0.4 + urgency, 'ganancia', true, () =>
          task('acumular', 'ganancia', [atStore(), { k: 'op', op: { t: 'shop' } }, atHome()]));
      } else {
        add('comprar', 0.35 + urgency, 'despensa_vazia', true, () =>
          task('comprar', 'despensa_vazia', [atStore(), { k: 'op', op: { t: 'shop' } }, atHome()]));
      }
    }
    if (m.hoardItems > 0 && nonFoodCount(fam.stock, data) < m.hoardItems && total(s.stock) > 0 && fam.money > foodReserve(3)) {
      add('acumular', 0.3, 'ganancia', true, () =>
        task('acumular', 'ganancia', [atStore(), { k: 'op', op: { t: 'hoard' } }, atHome()]));
    }
  }

  // --- Roubo por fome ---
  if (F < cfg.social.limiarFomeRoubo && !storeFood && stashFood <= 0) {
    const victims = victimsWith(state, ctx, civ, true);
    if (victims.length > 0) {
      add('roubar', (1 - F) * 1.2, 'fome', true, () => {
        const v = pickWeighted(state.rng, victims, (o) => foodValue(familyOf(ctx, o).stock, data))!;
        return task('roubar', 'fome', [
          atHouse(ctx.buildingById.get(v.home)!), { k: 'op', op: { t: 'steal', victim: v.id } }, atHome(),
        ], { target: v.id });
      });
    }
  }

  // --- Generosidade ---
  if (stashFood >= 1.5 && F > 0.5) {
    const target = findStarving(state, ctx, civ, s);
    if (target) {
      add('dividir', 0.15, 'generosidade', true, () =>
        task('dividir', 'generosidade', [
          atHouse(ctx.buildingById.get(target.home)!), { k: 'op', op: { t: 'give', target: target.id } },
        ], { target: target.id }));
    }
  }

  // --- Missa: o sacerdote celebra; os fiéis vão ---
  const chapel = buildingOfKind(state, s.id, 'capela');
  const mass = chapel && !night ? massWindow(state, ctx) : undefined;
  if (chapel && mass) {
    const prof = data.profissao.get(civ.profession);
    if (prof?.tags.includes('fe') && !chapel.mass && state.tick < mass.end - T(0.02)) {
      add('celebrar', 1.3, 'missa', true, () =>
        task('celebrar', 'missa', [
          go(spotOf(ctx, chapel)), { k: 'op', op: { t: 'startMass' } }, { k: 'wait', n: T(cfg.fe.duracaoMissaDias) },
        ], { target: chapel.id }));
    }
  }
  const Fe = civ.needs.fe;
  if (chapel && Fe !== undefined) {
    if (mass && Fe < 0.5 && state.tick < mass.end - T(0.03)) {
      add('rezar', 0.5 + (1 - Fe) * 0.8, 'missa', true, () =>
        task('rezar', 'missa', [
          go(seatIn(state, ctx, chapel, civ.id)),
          { k: 'wait', n: 1, until: mass.end },
          { k: 'op', op: { t: 'pray' } },
        ], { target: chapel.id }));
    } else if (!night && Fe < 0.2) {
      add('rezar', (1 - Fe) * 0.7, 'fe', true, () =>
        task('rezar', 'fe', [go(seatIn(state, ctx, chapel, civ.id)), { k: 'wait', n: T(0.04) }, { k: 'op', op: { t: 'pray' } }],
          { target: chapel.id }));
    }
  }

  // --- Lazer: à noitinha, a taverna ---
  const tavern = buildingOfKind(state, s.id, 'taverna');
  const Lz = civ.needs.lazer;
  if (tavern && Lz !== undefined && !night && ((hourOf(state.tick, cfg) >= cfg.tempo.horaLazer && Lz < 0.5) || Lz < 0.15)) {
    add('lazer', 0.3 + (1 - Lz) * 0.6, 'tedio', true, () =>
      task('lazer', 'tedio', [
        go(seatIn(state, ctx, tavern, civ.id)),
        { k: 'op', op: { t: 'tavern' } },
        { k: 'wait', n: nextInt(state.rng, T(0.05), T(0.08)) },
      ], { target: tavern.id }));
  }

  // --- Conforto: levar um móvel para casa ---
  const comfort = home.comfort ?? 0;
  const furn = itemOfCategory(data, 'mobilia');
  if (furn && !night && isHome(home) && comfort < cfg.conforto.moveisPorCasa && canBuy(furn) &&
      (ownedBy(s, furn, fam.id) > 0 || fam.money >= priceOf(ctx, s, furn) + foodReserve(4)) &&
      !home.residents.some((r) => r !== civ.id && ctx.civById.get(r)?.task?.action === 'mobiliar')) {
    add('mobiliar', 0.25 + 0.1 * (cfg.conforto.moveisPorCasa - comfort), 'casa_vazia', true, () =>
      task('mobiliar', 'casa_vazia', [
        atStore(), { k: 'op', op: { t: 'fetch', item: furn, units: 1 } }, atHome(), { k: 'op', op: { t: 'furnish' } },
      ]));
  }

  // --- Medo de sair / ócio ---
  if (afraid) {
    add('ficar_em_casa', 0.5, 'medo_germes', false, () => task('ficar_em_casa', 'medo_germes', [atHome(), { k: 'wait', n: T(1 / 6) }]));
  }
  add('ocioso', 0.12, 'nada', true, () => {
    // Passeia perto da porta de casa.
    const door = planOf(ctx, home).door;
    const L = mapOf(ctx, civ.settlement);
    let dest = bedOf(ctx, civ);
    for (let tries = 0; tries < 6; tries++) {
      const x = door.x + nextInt(state.rng, -5, 5);
      const y = door.y + nextInt(state.rng, -5, 5);
      if (inMap(L, x, y) && L.cost[idx(L, x, y)]! > 0 && L.ground[idx(L, x, y)] !== Chao.Piso) {
        dest = { x, y };
        break;
      }
    }
    return task('ocioso', 'nada', [go(dest), { k: 'wait', n: nextInt(state.rng, T(0.05), T(0.12)) }]);
  });

  if (afraid) {
    for (const c of cands) if (c.outside) c.score *= 0.05;
  }

  return choose(state, cands, civ, ctx);
}

function choose(state: SimState, cands: Candidate[], civ: Civ, ctx: Ctx): Task | null {
  const pool = cands.slice();
  while (pool.length > 0) {
    let best = 0;
    for (const c of pool) best = Math.max(best, c.score);
    const top = pool.filter((c) => c.score >= best * 0.7);
    const pickC = pickWeighted(state.rng, top, (c) => c.score * c.score)!;
    const t = pickC.plan();
    if (t) {
      if (pickC.reason === 'nada' && modsOf(ctx, civ).weight.ocioso !== undefined && (modsOf(ctx, civ).weight.ocioso ?? 1) > 1) {
        t.reason = 'preguica';
      }
      if (pickC.reason === 'medo_germes') t.reason = 'medo_germes';
      return t;
    }
    pool.splice(pool.indexOf(pickC), 1);
  }
  return null;
}

