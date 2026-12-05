import { coldNow } from './calendar';
import { isHome, isInside, modsOf, type Ctx } from './context';
import { hasCategoryPossession, hasNeed } from './economy';
import { emit, emitThrottled } from './events';
import { updateDisease } from './health';
import { onCivGone, updateMood } from './mood';
import { chance } from './rng';
import { familyOf } from './family';
import { canBuyFood, canGet } from './market';
import { foodValue, get } from './stock';
import type { Building, Civ, SimState } from './types';

export function distance(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function isAtHome(ctx: Ctx, civ: Civ): boolean {
  return isInside(ctx, ctx.buildingById.get(civ.home)!, civ.x, civ.y);
}

export function isSleeping(civ: Civ): boolean {
  const st = civ.task?.steps[civ.task.i];
  return st?.k === 'sleep';
}

/** Queima de lenha nas casas (no frio) e geração de cinza. */
export function burnHouseFuel(state: SimState, ctx: Ctx): void {
  const cold = coldNow(state.tick, ctx.data.config);
  if (cold <= 0) return;
  const perTick = (ctx.data.config.clima.combustivelCasaPorDia * cold) / ctx.data.config.tempo.ticksPorDia;
  for (const b of state.buildings) {
    if (!isHome(b) || b.fuel <= 0) continue;
    const burn = Math.min(b.fuel, perTick);
    b.fuel -= burn;
    b.ash += burn * 0.5;
  }
}

export function inTavern(ctx: Ctx, civ: Civ): boolean {
  const b = civ.task?.target !== undefined ? ctx.buildingById.get(civ.task.target) : undefined;
  return !!b && b.kind === 'taverna' && isInside(ctx, b, civ.x, civ.y);
}

export function houseIsWarm(b: Building): boolean {
  return b.fuel > 0;
}

/** Atualiza necessidades, desgaste diário de posses, saúde e morte de um civil. */
export function updateNeeds(state: SimState, ctx: Ctx, civ: Civ): void {
  const { config } = ctx.data;
  const tpd = config.tempo.ticksPorDia;
  const m = modsOf(ctx, civ);
  const sleeping = isSleeping(civ);
  const cold = coldNow(state.tick, config);
  const atHome = isAtHome(ctx, civ);

  for (const n of ctx.data.necessidades) {
    if (!hasNeed(ctx, civ, n.id)) continue;
    let v = civ.needs[n.id] ?? 1;
    const mult = m.decay[n.id] ?? 1;
    switch (n.satisfeitoPor) {
      case 'dormir':
        v += sleeping ? config.saude.energiaRecuperacaoPorDia / tpd : -(n.decaimentoPorDia * mult) / tpd;
        break;
      case 'aquecer': {
        const clima = config.clima;
        if (cold <= 0) v += clima.ganhoCalorCasaQuentePorDia / 2 / tpd;
        else if (atHome) {
          const house = ctx.buildingById.get(civ.home)!;
          v += houseIsWarm(house)
            ? clima.ganhoCalorCasaQuentePorDia / tpd
            : -(clima.perdaCalorCasaFriaPorDia * cold * mult) / tpd;
        } else {
          const roupa = hasCategoryPossession(ctx, civ, 'vestuario') ? clima.multRoupa : 1;
          v -= (clima.perdaCalorForaPorDia * cold * roupa * mult) / tpd;
        }
        break;
      }
      case 'lazer': {
        // Dormindo não muda; à toa (ou na taverna) descansa a cabeça; trabalhando, cansa dela.
        if (sleeping) break;
        const a = civ.task?.action;
        if (a === 'ocioso' || a === 'ficar_em_casa' || a === 'lazer' || a === 'bebedeira') {
          const soc = config.social;
          v += (soc.ganhoLazerPorDia + (a === 'lazer' && inTavern(ctx, civ) ? soc.ganhoLazerTaverna : 0)) / tpd;
        } else v -= (n.decaimentoPorDia * mult) / tpd;
        break;
      }
      case 'companhia':
        // Ganha-se perto de gente (social.ts); dormindo não se sente falta.
        if (!sleeping) v -= (n.decaimentoPorDia * mult) / tpd;
        break;
      default:
        v -= (n.decaimentoPorDia * mult) / tpd;
    }
    civ.needs[n.id] = Math.min(1, Math.max(0, v));
  }

  // Posses que se gastam com o tempo (roupa, óculos).
  for (let i = civ.possessions.length - 1; i >= 0; i--) {
    const p = civ.possessions[i]!;
    if (ctx.data.item.get(p.item)?.desgaste !== 'dia') continue;
    p.dur -= 1 / tpd;
    if (p.dur <= 0) {
      civ.possessions.splice(i, 1);
      emit(state, 'posse_gasta', [civ.id], { item: p.item });
    }
  }

  // Saúde: dano das necessidades críticas, recuperação quando tudo está bem.
  let damage = 0;
  let worst = '';
  let worstDmg = 0;
  for (const n of ctx.data.necessidades) {
    const v = civ.needs[n.id];
    if (v === undefined || v >= n.critico || n.danoSaudePorDia <= 0) continue;
    const d = (n.danoSaudePorDia * (1 + (n.critico - v) / n.critico)) / tpd;
    damage += d;
    if (d > worstDmg) {
      worstDmg = d;
      worst = n.id;
    }
  }
  const sick = updateDisease(state, ctx, civ);
  if (sick > worstDmg) worst = 'doenca:' + civ.disease!.id;
  damage += sick;
  if (damage > 0) civ.health -= damage * m.health;
  else civ.health += config.saude.recuperacaoPorDia / tpd;
  civ.health = Math.min(1, Math.max(0, civ.health));

  announceStates(state, ctx, civ);
  updateMood(state, ctx, civ);

  if (civ.health <= 0) {
    civ.alive = false;
    const cause = worst === 'fome' ? 'fome' : worst === 'calor' ? 'frio' : worst === 'sede' ? 'sede'
      : worst.startsWith('doenca:') ? (ctx.data.doenca.get(worst.slice(7))?.nome.toLowerCase() ?? 'doença') : 'doença';
    civ.death = { tick: state.tick, cause };
    civ.task = null;
    emit(state, 'morte', [civ.id], { causa: cause });
    onCivGone(state, ctx, civ, 'morte');
  }
}

/**
 * Anuncia crises pessoais só quando são de verdade: fome sem comida acessível,
 * frio fora de uma casa aquecida, abstinência sem cerveja no vilarejo.
 */
function announceStates(state: SimState, ctx: Ctx, civ: Civ): void {
  const gap = ctx.data.config.social.intervaloEventoCivilDias * ctx.data.config.tempo.ticksPorDia;
  const s = state.settlements.find((x) => x.id === civ.settlement)!;
  const fam = familyOf(ctx, civ);
  const watch: [string, string, () => boolean][] = [
    ['fome', 'fome_grave', () => foodValue(fam.stock, ctx.data) <= 0 && !canBuyFood(ctx, s, fam)],
    ['calor', 'frio_grave', () => !houseIsWarm(ctx.buildingById.get(civ.home)!)],
    ['bebida', 'abstinencia', () => get(fam.stock, 'cerveja') <= 0 && canGet(ctx, s, fam, 'cerveja') <= 0],
  ];
  for (const [need, ev, real] of watch) {
    const v = civ.needs[need];
    const n = ctx.data.necessidade.get(need);
    if (v === undefined || !n) continue;
    if (v < n.critico && !civ.flags[ev] && real()) {
      civ.flags[ev] = true;
      emitThrottled(state, civ, ev, gap, [civ.id]);
    } else if (v > n.critico + 0.15 && civ.flags[ev]) {
      civ.flags[ev] = false;
    }
  }
}

/** Impulsos (cleptomania, bebedeira): marcam uma ação pendente que a IA vai priorizar. */
export function rollImpulses(state: SimState, ctx: Ctx, civ: Civ): void {
  const m = modsOf(ctx, civ);
  if (m.impulses.length === 0) return;
  const tpd = ctx.data.config.tempo.ticksPorDia;
  for (const imp of m.impulses) {
    const key = 'impulso_' + imp.acao;
    if (!civ.flags[key] && chance(state.rng, imp.porDia / tpd)) civ.flags[key] = true;
  }
}

/** O civil está com medo de sair (ex.: maníaco por limpeza sem sabão)? */
export function afraidToGoOut(ctx: Ctx, civ: Civ): boolean {
  for (const a of modsOf(ctx, civ).avoidOut) {
    const v = civ.needs[a.need];
    if (v !== undefined && v < a.below) return true;
  }
  return false;
}
