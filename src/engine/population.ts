/** Gente que chega: forasteiros vêm morar num vilarejo que vai bem (humor alto, comida sobrando) se há casa vazia. */
import { computeMods, mapOf, type Ctx } from './context';
import { dailyConsumption } from './economy';
import { emit } from './events';
import { createCiv, rollPerson } from './init';
import { remember } from './mood';
import { effectiveOwner, emptyHouses, familyLabel, newFamily } from './family';
import { transfer } from './market';
import { chance, nextInt, pick } from './rng';
import { foodValue } from './stock';
import type { Building, Civ, Family, Settlement, SimState } from './types';
import { freeLots, startObra } from './build';
import { buildingOfKind } from './community';

/** O ofício mais em falta (falta do produto dividida por quem já trabalha nele) que a pessoa aceita. */
function neededProfession(state: SimState, ctx: Ctx, s: Settlement, traits: string[]): string {
  const refused = computeMods(traits, ctx.data).refuse;
  const accepted = ctx.data.profissoes.filter((p) => !p.tags.includes('cargo') && !p.tags.some((tag) => refused.includes(tag)));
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

/** Chega um forasteiro com o seu dinheiro e vai morar em `home` (casa vazia, ou a taverna enquanto a casa fica pronta). */
function arrive(state: SimState, ctx: Ctx, s: Settlement, home: Building, money: number): { fam: Family; civ: Civ } {
  const { data } = ctx;
  // Quase sempre do povo do vilarejo; às vezes, gente de outro povo.
  const others = data.povos.filter((p) => p.id !== s.povo);
  const povo = others.length > 0 && chance(state.rng, data.config.imigracao.chanceOutroPovo) ? pick(state.rng, others).id : s.povo;
  const person = rollPerson(state.rng, data, new Set(state.civs.map((c) => c.name)), povo);
  const profession = neededProfession(state, ctx, s, person.traits);
  state.moneyIn += money;
  const fam = newFamily(state, ctx, s.id, person.name.slice(person.first.length + 1), home.id, money);
  const civ = createCiv(state, data, state.rng, { ...person, profession }, s.id, home.id, fam.id);
  fam.members.push(civ.id);
  const exit = mapOf(ctx, s.id).exit;
  civ.x = exit.x + 0.5;
  civ.y = exit.y + 0.5;
  state.civs.push(civ);
  home.residents.push(civ.id);
  ctx.civById.set(civ.id, civ);
  ctx.mods.set(civ.id, computeMods(civ.traits, data));
  return { fam, civ };
}

function announceArrival(state: SimState, s: Settlement, civ: Civ): void {
  if (civ.povo === s.povo) emit(state, 'forasteiro', [civ.id], { profissao: civ.profession });
  else emit(state, 'forasteiro_estrangeiro', [civ.id], { profissao: civ.profession, povo: civ.povo });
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
    if (!chance(state.rng, im.chancePorDia)) continue;
    // Só vem quem tem onde morar: compra a casa vazia (se tiver dinheiro) ou aluga do dono.
    // Sem casa vazia, quem tem posses pode se hospedar na taverna e encomendar a própria casa num lote.
    const house = emptyHouses(state, s.id)[0];
    const cc = cfg.construcao;
    if (!house) {
      const last = s.lastShortageEvent.casas;
      if (last === undefined || state.tick - last >= tpd * 5) {
        s.lastShortageEvent.casas = state.tick;
        emit(state, 'faltam_casas', [], {}, s.id);
      }
      const tavern = buildingOfKind(state, s.id, 'taverna');
      const busy = state.obras.filter((o) => o.settlement === s.id).length >= cc.maxObras;
      if (!tavern || busy || freeLots(state, ctx, s).length === 0 || state.families.some((f) => !f.gone && f.lodging && f.settlement === s.id)) continue;
      if (!chance(state.rng, cc.chanceForasteiroRico)) continue;
      const money = nextInt(state.rng, cc.dinheiroForasteiroRico[0], cc.dinheiroForasteiroRico[1]);
      const { fam, civ } = arrive(state, ctx, s, tavern, money);
      fam.lodging = { perDay: cc.hospedagemDia, unpaid: 0 };
      emit(state, 'forasteiro_hospedado', [civ.id], { valor: cc.hospedagemDia });
      remember(state, ctx, civ, 'chegou_vila');
      announceArrival(state, s, civ);
      startObra(state, ctx, s, fam, 'morar');
      continue;
    }

    const d = cfg.dinheiro;
    const money = nextInt(state.rng, d.dinheiroForasteiro[0], d.dinheiroForasteiro[1]);
    const { fam, civ } = arrive(state, ctx, s, house, money);
    const owner = effectiveOwner(ctx, house.owner, s);
    if (money >= d.precoCasa + d.aluguelDia * 10) {
      transfer(fam, owner, d.precoCasa);
      house.owner = fam.id;
      emit(state, 'casa_comprada', [civ.id], { familia: fam.name, valor: d.precoCasa, dono: familyLabel(owner) });
      remember(state, ctx, civ, 'casa_propria');
    } else {
      fam.rent = { landlord: owner.id, perDay: d.aluguelDia, unpaid: 0 };
      emit(state, 'casa_alugada', [civ.id], { valor: d.aluguelDia, dono: familyLabel(owner) });
    }
    remember(state, ctx, civ, 'chegou_vila');
    announceArrival(state, s, civ);
  }
}
