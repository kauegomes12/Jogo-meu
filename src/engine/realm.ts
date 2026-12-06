/**
 * Reinos: todo senhor responde a um rei (o senhor da capital). As leis do reino valem em todos
 * os seus vilarejos: o tributo que cada senhor manda ao rei, o teto dos impostos que os senhores
 * podem cobrar e a justiça (quantas vezes até a expulsão). Dentro disso, cada senhor decide sozinho.
 * Um vilarejo que passa a outro reino segue as leis do reino novo na mesma hora.
 */
import { getSettlement, modsOf, type Ctx } from './context';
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
export function moveToRealm(state: SimState, ctx: Ctx, s: Settlement, realm: Realm): void {
  if (s.realm === realm.id) return;
  const old = realmOf(state, s);
  s.realm = realm.id;
  const lord = lordCiv(ctx, s);
  emit(state, 'vilarejo_muda_reino', lord ? [lord.id] : [], { vila: s.name, antigo: old.name, reino: realm.name }, s.id);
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
  for (const r of state.realms) {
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
  for (const s of state.settlements) {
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
}

/**
 * Território: cada tile do mundo até `raioTerritorio` de um vilarejo é do reino do vilarejo mais
 * perto. Devolve o id do reino em cada tile (0 = terra de ninguém).
 */
export function territoryGrid(state: SimState, world: World, data: GameData): Int32Array {
  const R = data.mundo.reinos.raioTerritorio;
  const out = new Int32Array(world.width * world.height);
  const best = new Float64Array(world.width * world.height).fill(Infinity);
  for (const s of state.settlements) {
    const x0 = Math.max(0, Math.floor(s.x - R));
    const x1 = Math.min(world.width - 1, Math.ceil(s.x + R));
    const y0 = Math.max(0, Math.floor(s.y - R));
    const y1 = Math.min(world.height - 1, Math.ceil(s.y + R));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d2 = (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y);
        if (d2 > R * R) continue;
        const i = y * world.width + x;
        if (d2 < best[i]!) {
          best[i] = d2;
          out[i] = s.realm;
        }
      }
    }
  }
  return out;
}
