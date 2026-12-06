/**
 * Humor: soma das necessidades, das lembranças recentes, dos traços e da saúde.
 * Humor muito baixo dispara uma crise (o tipo depende do defeito); muito alto, inspiração.
 * Cada parte do humor tem um rótulo, para o jogador (e o log) saberem o porquê.
 */
import type { Mods } from './context';
import { getSettlement, isHome, modsOf, type Ctx } from './context';
import { leaveFamily, wealthRatio } from './family';
import type { GameData } from './data/load';
import type { Lembranca } from './data/schema';
import { emit } from './events';
import { chance, nextFloat } from './rng';
import { foreignShare } from './names';
import { forgetCiv } from './social';
import type { Civ, SimState } from './types';

export interface MoodPart {
  label: string;
  value: number;
}

/** Guarda (ou renova) uma lembrança. A mesma lembrança se soma até o limite `pilha`. */
export function remember(state: SimState, ctx: Ctx, civ: Civ, id: Lembranca): void {
  const def = ctx.data.lembranca.get(id);
  if (!def || !civ.alive) return;
  const until = state.tick + Math.round(def.dias * ctx.data.config.tempo.ticksPorDia);
  const m = civ.memories.find((x) => x.id === id);
  if (m) {
    m.until = until;
    m.n = Math.min(def.pilha, m.n + 1);
  } else civ.memories.push({ id, until, n: 1 });
}

/**
 * Partes do humor de uma pessoa (positivas e negativas), sem a base.
 * `comfort` = móveis da casa onde mora; `wealth` = riqueza da família em relação à do meio (undefined = não conta).
 */
export function moodParts(data: GameData, mods: Mods, civ: Civ, comfort?: number, wealth?: number, folk?: Record<string, number>): MoodPart[] {
  const parts: MoodPart[] = [];
  for (const t of mods.moodTraits) parts.push({ label: data.traco.get(t.trait)?.nome ?? t.trait, value: t.valor });
  for (const n of data.necessidades) {
    const v = civ.needs[n.id];
    if (v === undefined || n.humorPeso <= 0 || v >= n.humorLimiar) continue;
    parts.push({ label: n.humorTexto ?? n.nome, value: (-n.humorPeso * (n.humorLimiar - v)) / n.humorLimiar });
  }
  const h = data.config.humor;
  if (civ.health < 0.7) parts.push({ label: 'Com dor', value: (-h.pesoSaude * (0.7 - civ.health)) / 0.7 });
  if (civ.disease) {
    const d = data.doenca.get(civ.disease.id);
    if (d && d.humor > 0) parts.push({ label: `Doente (${d.nome.toLowerCase()})`, value: -d.humor });
  }
  if (comfort !== undefined) {
    const cf = data.config.conforto;
    const v = cf.humorBase + cf.humorPorMovel * comfort;
    if (v !== 0) parts.push({ label: v < 0 ? 'Casa sem conforto' : 'Casa confortável', value: v });
  }
  if (wealth !== undefined) {
    const d = data.config.dinheiro;
    // Abaixo de 70% da família do meio pesa (pobreza); acima de 150% alegra (prosperidade).
    if (wealth < 0.7) parts.push({ label: wealth <= 0.05 ? 'Família sem dinheiro' : 'Família pobre', value: -d.humorPobreza * Math.min(1.5, (0.7 - wealth) / 0.2) });
    else if (wealth > 1.5) parts.push({ label: 'Família próspera', value: d.humorRiqueza * Math.min(1, (wealth - 1.5) / 0.5) });
  }
  if (folk && mods.xeno.humor > 0) {
    // Quem desconfia de estrangeiros azeda com o vilarejo cheio de gente de outro povo (pior se não entende a língua).
    const share = foreignShare(data, civ.povo, folk);
    if (share > 0.02) parts.push({ label: 'Estrangeiros no vilarejo', value: -mods.xeno.humor * share });
  }
  for (const m of civ.memories) {
    const def = data.lembranca.get(m.id);
    if (def) parts.push({ label: def.nome + (m.n > 1 ? ` (×${m.n})` : ''), value: def.valor * m.n });
  }
  return parts;
}

export function moodTarget(data: GameData, mods: Mods, civ: Civ, comfort?: number, wealth?: number, folk?: Record<string, number>): number {
  let v = data.config.humor.base;
  for (const p of moodParts(data, mods, civ, comfort, wealth, folk)) v += p.value;
  return Math.min(100, Math.max(0, v));
}

/** Abaixo deste humor a pessoa pode entrar em crise. */
export function crisisThreshold(data: GameData, mods: Mods): number {
  return data.config.humor.limiarCrise + mods.crisisThreshold;
}

/** O pior motivo do humor agora (para explicar a crise). */
export function worstReason(data: GameData, mods: Mods, civ: Civ, comfort?: number, wealth?: number, folk?: Record<string, number>): string {
  let worst: MoodPart | undefined;
  for (const p of moodParts(data, mods, civ, comfort, wealth, folk)) if (p.value < 0 && (!worst || p.value < worst.value)) worst = p;
  return worst ? worst.label.toLowerCase() : 'tudo junto';
}

/** Atualiza humor, lembranças, inspiração e crises de um civil (uma vez por tick). */
export function updateMood(state: SimState, ctx: Ctx, civ: Civ): void {
  const { data } = ctx;
  const h = data.config.humor;
  const tpd = data.config.tempo.ticksPorDia;
  const m = modsOf(ctx, civ);

  for (let i = civ.memories.length - 1; i >= 0; i--) if (civ.memories[i]!.until <= state.tick) civ.memories.splice(i, 1);

  const target = moodTarget(data, m, civ, homeComfort(ctx, civ), wealthOf(state, ctx, civ), getSettlement(ctx, civ.settlement).folk);
  const step = h.velocidadePorDia / tpd;
  if (civ.mood < target) civ.mood = Math.min(target, civ.mood + step);
  else civ.mood = Math.max(target, civ.mood - step);

  if (civ.inspiredUntil !== undefined && civ.inspiredUntil <= state.tick) delete civ.inspiredUntil;

  // Fim da crise: desabafou, o humor sobe por uns dias.
  if (civ.crisis && state.tick >= civ.crisis.until) {
    delete civ.crisis;
    remember(state, ctx, civ, 'desabafou');
    const a = civ.task?.action;
    if (a === 'greve' || a === 'isolar') civ.task = null;
    return;
  }
  if (civ.crisis) return;

  const thr = crisisThreshold(data, m);
  if (civ.mood < thr) {
    const perDay = h.chanceCrisePorDia * (0.5 + (thr - civ.mood) / Math.max(1, thr));
    if (chance(state.rng, perDay / tpd)) startCrisis(state, ctx, civ);
  } else if (civ.mood >= h.limiarInspiracao && civ.inspiredUntil === undefined) {
    if (chance(state.rng, h.chanceInspiracaoPorDia / tpd)) {
      civ.inspiredUntil = state.tick + Math.round(h.diasInspiracao * tpd);
      remember(state, ctx, civ, 'inspirado');
      emit(state, 'inspirado', [civ.id]);
    }
  }
}

/** Móveis da casa de um civil (só casas contam). */
export function homeComfort(ctx: Ctx, civ: Civ): number | undefined {
  const h = ctx.buildingById.get(civ.home);
  return h && isHome(h) ? (h.comfort ?? 0) : undefined;
}

/** Riqueza da família em relação à do meio do vilarejo (undefined antes do primeiro cálculo). */
export function wealthOf(state: SimState, ctx: Ctx, civ: Civ): number | undefined {
  const s = state.settlements.find((x) => x.id === civ.settlement);
  return s && s.medianWealth > 0 ? wealthRatio(ctx, civ, s.medianWealth) : undefined;
}

/** Sorteia o tipo de crise pelos pesos (os defeitos multiplicam). A tarefa é montada pela IA. */
function startCrisis(state: SimState, ctx: Ctx, civ: Civ): void {
  const m = modsOf(ctx, civ);
  const pool = ctx.data.crises.filter((c) => c.abaixoDe === undefined || civ.mood < c.abaixoDe);
  const weights = pool.map((c) => c.peso * (m.crisisWeight[c.id] ?? 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return;
  let r = nextFloat(state.rng) * sum;
  let k = 0;
  while (k < pool.length - 1 && r >= weights[k]!) r -= weights[k++]!;
  const c = pool[k]!;
  civ.crisis = {
    id: c.id,
    until: state.tick + Math.round(c.dias * ctx.data.config.tempo.ticksPorDia),
    started: false,
    reason: worstReason(ctx.data, m, civ, homeComfort(ctx, civ), wealthOf(state, ctx, civ), getSettlement(ctx, civ.settlement).folk),
  };
  civ.task = null;
}

/** Alguém saiu do vilarejo (morte ou partida): libera a cama e deixa lembranças em quem fica. */
export function onCivGone(state: SimState, ctx: Ctx, civ: Civ, kind: 'morte' | 'partida'): void {
  const home = ctx.buildingById.get(civ.home);
  if (home) {
    const k = home.residents.indexOf(civ.id);
    if (k >= 0) home.residents.splice(k, 1);
  }
  for (const o of state.civs) {
    if (!o.alive || o.id === civ.id || o.settlement !== civ.settlement) continue;
    if (o.home === civ.home) remember(state, ctx, o, kind === 'morte' ? 'morte_casa' : 'foi_embora_casa');
    else if (kind === 'morte') remember(state, ctx, o, 'morte_vila');
  }
  forgetCiv(state, ctx, civ, kind === 'morte');
  leaveFamily(state, ctx, civ, kind);
}
