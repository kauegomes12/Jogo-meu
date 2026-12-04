/** Gente que chega: forasteiros vêm morar num vilarejo que vai bem (humor alto, comida sobrando, casa vaga). */
import { computeMods, type Ctx } from './context';
import { dailyConsumption } from './economy';
import { emit } from './events';
import { createCiv, rollPerson } from './init';
import { remember } from './mood';
import { chance, pick } from './rng';
import { foodValue } from './stock';
import type { Settlement, SimState } from './types';

/** O ofício mais em falta (falta do produto dividida por quem já trabalha nele) que a pessoa aceita. */
function neededProfession(state: SimState, ctx: Ctx, s: Settlement, traits: string[]): string {
  const refused = computeMods(traits, ctx.data).refuse;
  const accepted = ctx.data.profissoes.filter((p) => !p.tags.some((tag) => refused.includes(tag)));
  let best: { id: string; score: number } | undefined;
  for (const p of accepted) {
    let sh = 0;
    for (const r of ctx.data.receitasPorProfissao.get(p.id) ?? []) sh = Math.max(sh, s.shortage[Object.keys(r.saidas)[0]!] ?? 0);
    const n = state.civs.filter((c) => c.alive && c.settlement === s.id && c.profession === p.id).length;
    const score = sh / (1 + n);
    if (score > 0 && (!best || score > best.score)) best = { id: p.id, score };
  }
  return best?.id ?? pick(state.rng, accepted.length ? accepted : ctx.data.profissoes).id;
}

/** Uma vez por dia, ao amanhecer: talvez chegue alguém. */
export function checkImmigration(state: SimState, ctx: Ctx): void {
  const { data } = ctx;
  const cfg = data.config;
  const tpd = cfg.tempo.ticksPorDia;
  if (state.tick % tpd !== Math.round(cfg.tempo.horaAcordar * tpd)) return;
  const im = cfg.imigracao;
  for (const s of state.settlements) {
    const civs = state.civs.filter((c) => c.alive && c.settlement === s.id);
    if (civs.length === 0 || civs.length >= im.maxPopulacao) continue;
    const avgMood = civs.reduce((a, c) => a + c.mood, 0) / civs.length;
    const perDay = civs.reduce((a, c) => a + dailyConsumption(ctx, c, 'fome'), 0);
    const foodDays = foodValue(s.stock, data) / Math.max(0.01, perDay);
    if (avgMood < im.humorMedioMin || foodDays < im.diasComidaMin) continue;
    const houses = state.buildings
      .filter((b) => b.kind === 'casa' && b.settlement === s.id)
      .sort((a, b) => a.residents.length - b.residents.length || a.id - b.id);
    const house = houses[0];
    if (!house || house.residents.length >= cfg.populacao.moradoresPorCasa[1]) continue;
    if (!chance(state.rng, im.chancePorDia)) continue;

    const person = rollPerson(state.rng, data, new Set(state.civs.map((c) => c.name)));
    const profession = neededProfession(state, ctx, s, person.traits);
    const civ = createCiv(state, data, state.rng, { ...person, profession }, house.id);
    civ.x = ctx.local.exit.x + 0.5;
    civ.y = ctx.local.exit.y + 0.5;
    state.civs.push(civ);
    house.residents.push(civ.id);
    ctx.civById.set(civ.id, civ);
    ctx.mods.set(civ.id, computeMods(civ.traits, data));
    remember(state, ctx, civ, 'chegou_vila');
    emit(state, 'forasteiro', [civ.id], { profissao: profession });
  }
}
