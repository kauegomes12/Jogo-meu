/**
 * Doenças: aparecem pelo frio, pela sujeira ou por ferimentos; passam para quem mora junto;
 * remédio (feito pelo curandeiro com ervas) para o dano e encurta a doença.
 */
import { coldNow } from './calendar';
import type { Ctx } from './context';
import type { DoencaDef } from './data/schema';
import { emit } from './events';
import { remember } from './mood';
import { chance, nextFloat } from './rng';
import type { Civ, SimState } from './types';

export function infect(state: SimState, ctx: Ctx, civ: Civ, d: DoencaDef, from?: Civ): boolean {
  if (civ.disease || !civ.alive) return false;
  const tpd = ctx.data.config.tempo.ticksPorDia;
  const days = d.dias[0] + nextFloat(state.rng) * (d.dias[1] - d.dias[0]);
  civ.disease = { id: d.id, until: state.tick + Math.round(days * tpd), treated: false };
  if (from) emit(state, 'contagio', [civ.id, from.id], { doenca: d.id });
  else if (d.origem !== 'ferimento') emit(state, 'adoeceu', [civ.id], { doenca: d.id });
  return true;
}

/** Fere alguém (briga, acidente). Devolve true se a pessoa ficou ferida. */
export function injure(state: SimState, ctx: Ctx, civ: Civ): boolean {
  const d = ctx.data.doencas.find((x) => x.origem === 'ferimento');
  return d ? infect(state, ctx, civ, d) : false;
}

/** A doença tem cura com remédio e ainda não foi tratada? */
export function needsTreatment(ctx: Ctx, civ: Civ): boolean {
  if (!civ.disease || civ.disease.treated) return false;
  return (ctx.data.doenca.get(civ.disease.id)?.multCura ?? 1) < 1;
}

export function applyTreatment(state: SimState, ctx: Ctx, civ: Civ): boolean {
  if (!needsTreatment(ctx, civ)) return false;
  const dis = civ.disease!;
  const d = ctx.data.doenca.get(dis.id)!;
  dis.treated = true;
  dis.until = state.tick + Math.round((dis.until - state.tick) * d.multCura);
  return true;
}

/**
 * Doença de um civil neste tick: pega doenças novas, passa para a casa, cura no prazo.
 * Devolve o dano à saúde deste tick (0 se tratado ou saudável).
 */
export function updateDisease(state: SimState, ctx: Ctx, civ: Civ): number {
  const { data } = ctx;
  const tpd = data.config.tempo.ticksPorDia;
  if (!civ.disease) {
    const cold = coldNow(state.tick, data.config);
    for (const d of data.doencas) {
      let perDay = 0;
      if (d.origem === 'frio') perDay = d.chancePorDia * cold * (0.5 + 1.5 * (1 - (civ.needs.calor ?? 1)));
      else if (d.origem === 'sujeira') perDay = d.chancePorDia * Math.max(0, (0.35 - (civ.needs.higiene ?? 1)) / 0.35);
      if (perDay > 0 && chance(state.rng, perDay / tpd)) {
        infect(state, ctx, civ, d);
        break;
      }
    }
    return 0;
  }
  const dis = civ.disease;
  const d = data.doenca.get(dis.id);
  if (!d || state.tick >= dis.until) {
    delete civ.disease;
    if (d) emit(state, 'curou', [civ.id], { doenca: d.id });
    return 0;
  }
  // Contágio dentro de casa.
  if (d.contagioPorDia > 0) {
    const home = ctx.buildingById.get(civ.home);
    for (const rid of home?.residents ?? []) {
      if (rid === civ.id) continue;
      const o = ctx.civById.get(rid);
      if (o && o.alive && !o.disease && chance(state.rng, d.contagioPorDia / tpd)) infect(state, ctx, o, d, civ);
    }
  }
  return dis.treated ? 0 : d.danoSaudePorDia / tpd;
}

/** Quem cuidou: lembranças boas para os dois. */
export function treatedBy(state: SimState, ctx: Ctx, patient: Civ, healer: Civ): void {
  patient.health = Math.min(1, patient.health + 0.05);
  remember(state, ctx, patient, 'foi_tratado');
  remember(state, ctx, healer, 'curou_alguem');
  emit(state, 'tratou', [healer.id, patient.id], { doenca: patient.disease!.id });
}
