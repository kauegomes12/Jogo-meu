/**
 * Reinos: todo senhor responde a um rei (o senhor da capital). As leis do reino valem em todos
 * os seus vilarejos: o tributo que cada senhor manda ao rei, o teto dos impostos que os senhores
 * podem cobrar e a justiça (quantas vezes até a expulsão). Dentro disso, cada senhor decide sozinho.
 * Um vilarejo que passa a outro reino segue as leis do reino novo na mesma hora.
 */
import { getSettlement, livingSettlements, modsOf, populationOf, type Ctx } from './context';
import type { GameData } from './data/load';
import type { LeiId } from './data/schema';
import { emit } from './events';
import { lordFamily, transfer } from './market';
import { addLedger, lordCiv } from './policy';
import type { Civ, Family, Realm, Settlement, SimState } from './types';
import type { World } from './world';

export const LAWS: readonly LeiId[] = ['tributo', 'teto', 'justica'];

export function realmOf(state: SimState, s: Settlement): Realm {
  return state.realms.find((r) => r.id === s.realm)!;
}

/** Valor da lei no nível atual do reino do vilarejo. */
export function lawValue(ctx: Ctx, state: SimState, s: Settlement, key: LeiId): number {
  const r = realmOf(state, s);
  return ctx.data.politicas.reino.leis[key].niveis[r.laws[key]]!;
}

/** O rei em pessoa (o senhor da capital) e a família dele (o cofre do reino). */
export function kingOf(ctx: Ctx, r: Realm): Civ | undefined {
  return lordCiv(ctx, getSettlement(ctx, r.capital));
}

export function kingFamily(ctx: Ctx, r: Realm): Family {
  return lordFamily(ctx, getSettlement(ctx, r.capital));
}

/** Cria um reino com capital em `capital` (o senhor de lá vira rei). As leis começam no gosto dele. */
export function foundRealm(state: SimState, ctx: Ctx, capital: Settlement, name: string): Realm {
  const r: Realm = {
    id: state.nextId++, name, povo: capital.povo, capital: capital.id,
    laws: { tributo: 1, teto: 1, justica: 1 }, lawsByPlayer: {}, lawsChanged: state.tick, ledger: {},
  };
  state.realms.push(r);
  capital.realm = r.id;
  const king = kingOf(ctx, r);
  for (const k of LAWS) r.laws[k] = preferredLaw(ctx, k, king);
  return r;
}

/** A lei que o rei prefere: o ganancioso cobra mais tributo e pune mais duro; o generoso, o contrário, e põe teto nos impostos dos senhores. */
function preferredLaw(ctx: Ctx, key: LeiId, king: Civ | undefined): number {
  const m = king ? modsOf(ctx, king).lord : { imposto: 0, dizimo: 0, esmola: 1 };
  let level = 1 + m.imposto;
  // O teto normal é livre (cada senhor decide); só o rei generoso segura os senhores.
  if (key === 'teto') level = 2 + Math.min(0, m.imposto);
  if (key === 'justica' && m.esmola > 1) level = Math.min(level, 0);
  return Math.max(0, Math.min(2, level));
}

function lawLabel(data: GameData, key: LeiId): string {
  const l = data.politicas.reino.leis[key];
  return `${l.artigo} ${l.nome.toLowerCase()}`;
}

/** O vilarejo passa a responder a outro reino (e segue as leis dele dali em diante). */
export function moveToRealm(state: SimState, ctx: Ctx, s: Settlement, realm: Realm, type = 'vilarejo_muda_reino'): void {
  if (s.realm === realm.id) return;
  const old = realmOf(state, s);
  s.realm = realm.id;
  const lord = lordCiv(ctx, s);
  emit(state, type, lord ? [lord.id] : [], { vila: s.name, antigo: old.name, reino: realm.name }, s.id);
}

/** Comando do jogador: fixa uma lei do reino, ou devolve a decisão ao rei. */
export function setLaw(state: SimState, ctx: Ctx, r: Realm, key: LeiId, level: number | null): void {
  if (!LAWS.includes(key)) return;
  if (level === null) {
    delete r.lawsByPlayer[key];
    return;
  }
  const lv = Math.max(0, Math.min(2, Math.round(level)));
  r.lawsByPlayer[key] = true;
  if (r.laws[key] === lv) return;
  r.laws[key] = lv;
  emit(state, 'lei_jogador', [], { lei: lawLabel(ctx.data, key), nivel: ctx.data.politicas.reino.leis[key].nomesNiveis[lv]!, reino: r.name }, r.capital);
}

/**
 * Uma vez por dia: o rei ajusta uma lei (um passo de cada vez). No primeiro dia de cada estação,
 * cada senhor manda ao rei a parte dos impostos que recolheu na estação que passou.
 */
export function updateRealms(state: SimState, ctx: Ctx): void {
  const cfg = ctx.data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round((cfg.tempo.horaAcordar + 0.08) * tpd)) return;
  for (const r of livingRealms(state)) {
    if (state.tick - r.lawsChanged < ctx.data.politicas.reino.diasEntreMudancas * tpd) continue;
    const king = kingOf(ctx, r);
    for (const k of LAWS) {
      if (r.lawsByPlayer[k]) continue;
      const want = preferredLaw(ctx, k, king);
      if (want === r.laws[k]) continue;
      const step = want > r.laws[k] ? 1 : -1;
      r.laws[k] += step;
      r.lawsChanged = state.tick;
      emit(state, 'lei_muda', king ? [king.id] : [], {
        lei: lawLabel(ctx.data, k), nivel: ctx.data.politicas.reino.leis[k].nomesNiveis[r.laws[k]]!, reino: r.name,
      }, r.capital);
      break;
    }
  }
  const day = Math.floor(state.tick / tpd);
  if (day === 0 || day % cfg.tempo.diasPorEstacao !== 0) return;
  for (const s of livingSettlements(state)) {
    const taxes = (s.ledger.feira ?? 0) + (s.ledger.talha ?? 0);
    const due = Math.floor((taxes - s.taxMark) * lawValue(ctx, state, s, 'tributo'));
    s.taxMark = taxes;
    const r = realmOf(state, s);
    if (r.capital === s.id || due <= 0) continue;
    const paid = transfer(lordFamily(ctx, s), kingFamily(ctx, r), due);
    addLedger(s, 'tributo', paid);
    r.ledger.tributo = (r.ledger.tributo ?? 0) + paid;
    const lord = lordCiv(ctx, s);
    const king = kingOf(ctx, r);
    emit(state, paid >= due ? 'tributo' : 'tributo_atrasado', [lord?.id, king?.id].filter((x): x is number => x !== undefined), {
      valor: paid, devido: due, vila: s.name, reino: r.name,
    }, s.id);
  }
  updateDomination(state, ctx);
}

/** Raio do território de um vilarejo: cresce com os moradores. */
export function influenceRadius(data: GameData, s: Settlement): number {
  const r = data.mundo.reinos;
  return Math.min(r.raioMaximo, r.raioMinimo + r.raioPorMorador * populationOf(s));
}

/**
 * De quem é o ponto (x, y): do vilarejo vivo com mais influência ali (raio do território menos a
 * distância). Fora do território de todos, é terra de ninguém (undefined).
 */
export function ownerAt(state: SimState, data: GameData, x: number, y: number): Settlement | undefined {
  let best: Settlement | undefined;
  let bestV = 0;
  for (const s of livingSettlements(state)) {
    const v = influenceRadius(data, s) - Math.sqrt((x - s.x) * (x - s.x) + (y - s.y) * (y - s.y));
    if (v > bestV) {
      bestV = v;
      best = s;
    }
  }
  return best;
}

/**
 * Território: cada tile do mundo é do reino do vilarejo com mais influência ali (o raio cresce com
 * os moradores). Devolve o id do reino em cada tile (0 = terra de ninguém).
 */
export function territoryGrid(state: SimState, world: World, data: GameData): Int32Array {
  const out = new Int32Array(world.width * world.height);
  const best = new Float64Array(world.width * world.height);
  for (const s of livingSettlements(state)) {
    const R = influenceRadius(data, s);
    const x0 = Math.max(0, Math.floor(s.x - R));
    const x1 = Math.min(world.width - 1, Math.ceil(s.x + R));
    const y0 = Math.max(0, Math.floor(s.y - R));
    const y1 = Math.min(world.height - 1, Math.ceil(s.y + R));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const v = R - Math.sqrt((x - s.x) * (x - s.x) + (y - s.y) * (y - s.y));
        const i = y * world.width + x;
        if (v > best[i]!) {
          best[i] = v;
          out[i] = s.realm;
        }
      }
    }
  }
  return out;
}

/** Reinos que ainda existem. */
export function livingRealms(state: SimState): Realm[] {
  return state.realms.filter((r) => r.end === undefined);
}

/**
 * A capital ficou sem gente: a coroa passa ao vilarejo mais populoso do reino (o senhor de lá vira
 * rei). Sem outro vilarejo, o reino acaba.
 */
export function transferCrown(state: SimState, ctx: Ctx, r: Realm): void {
  const heirs = livingSettlements(state).filter((s) => s.realm === r.id && s.id !== r.capital)
    .sort((a, b) => populationOf(b) - populationOf(a) || a.id - b.id);
  const old = getSettlement(ctx, r.capital);
  const heir = heirs[0];
  if (!heir) {
    r.end = state.tick;
    emit(state, 'reino_acaba', [], { reino: r.name, vila: old.name }, old.id);
    return;
  }
  r.capital = heir.id;
  const king = kingOf(ctx, r);
  emit(state, 'capital_muda', king ? [king.id] : [], { reino: r.name, vila: heir.name, antiga: old.name }, heir.id);
}

/**
 * Domínio: um vilarejo dentro do território de outro reino, com muito menos gente que o vilarejo
 * que o cerca, passa a esse reino (e segue as leis dele). A capital de um reino com vassalos só cai
 * na guerra (Fatia 9); um reino de um vilarejo só é absorvido inteiro.
 */
export function updateDomination(state: SimState, ctx: Ctx): void {
  const R = ctx.data.mundo.reinos;
  const living = livingSettlements(state);
  for (const v of living) {
    const rv = realmOf(state, v);
    if (rv.capital === v.id && living.some((o) => o !== v && o.realm === rv.id)) continue;
    let best: { w: Settlement; margin: number } | undefined;
    for (const w of living) {
      if (w.realm === v.realm || populationOf(w) < R.fatorDominio * populationOf(v)) continue;
      const margin = influenceRadius(ctx.data, w) - Math.sqrt((w.x - v.x) * (w.x - v.x) + (w.y - v.y) * (w.y - v.y));
      if (margin > 0 && (!best || margin > best.margin)) best = { w, margin };
    }
    if (!best) continue;
    const to = realmOf(state, best.w);
    moveToRealm(state, ctx, v, to, 'vilarejo_dominado');
    if (rv.capital === v.id) {
      rv.end = state.tick;
      emit(state, 'reino_absorvido', [], { reino: rv.name, vencedor: to.name, vila: v.name }, v.id);
    }
  }
}
