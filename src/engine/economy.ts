/**
 * Economia comunitária: metas de estoque calculadas a partir das necessidades das pessoas,
 * demanda derivada pelas cadeias de receitas e escolha de trabalho.
 */
import { coldAhead, seasonOf } from './calendar';
import { isHome, modsOf, professionOpen, refusingTrait, type Ctx, type Mods } from './context';
import { updatePrices } from './market';
import type { ReceitaDef } from './data/schema';
import { foodValue, fuelValue, get } from './stock';
import type { Civ, Settlement, SimState } from './types';

export const CAT_FOOD = 'cat:comida';
export const CAT_FUEL = 'cat:combustivel';

/** Consumo esperado por dia de uma necessidade com item (em unidades do item; comida em nutrição). */
export function dailyConsumption(ctx: Ctx, civ: Civ, need: string): number {
  const n = ctx.data.necessidade.get(need);
  if (!n) return 0;
  const m = modsOf(ctx, civ);
  const decay = n.decaimentoPorDia * (m.decay[need] ?? 1);
  const consume = m.consume[need] ?? 1;
  if (need === 'fome') return decay * consume;
  if (!n.restauraPorUnidade) return 0;
  return (decay * consume) / n.restauraPorUnidade;
}

export function hasNeed(ctx: Ctx, civ: Civ, need: string): boolean {
  const n = ctx.data.necessidade.get(need);
  if (!n) return false;
  const m = modsOf(ctx, civ);
  return (n.universal || m.extraNeeds.includes(need)) && !m.noNeeds.includes(need);
}

export function possessionOf(civ: Civ, item: string) {
  return civ.possessions.find((p) => p.item === item);
}

export function hasCategoryPossession(ctx: Ctx, civ: Civ, categoria: string): boolean {
  return civ.possessions.some((p) => ctx.data.item.get(p.item)?.categoria === categoria);
}

/** Bens duráveis que o civil precisa e não tem (ou estão quase gastos). */
export function missingDurables(ctx: Ctx, civ: Civ): string[] {
  const out: string[] = [];
  const low = (item: string) => {
    const p = possessionOf(civ, item);
    if (!p) return true;
    const def = ctx.data.item.get(item);
    return def?.durabilidade !== undefined && p.dur < def.durabilidade * 0.1;
  };
  const tool = ctx.data.profissao.get(civ.profession)?.ferramenta;
  if (tool && low(tool)) out.push(tool);
  for (const r of modsOf(ctx, civ).requires) if (low(r.item)) out.push(r.item);
  for (const it of ctx.data.itens) {
    if (it.categoria === 'vestuario' && low(it.id)) {
      out.push(it.id);
      break;
    }
  }
  return out;
}

function winterReserveFactor(state: SimState, ctx: Ctx): number {
  switch (seasonOf(state.tick, ctx.data.config)) {
    case 'primavera':
      return 0.2;
    case 'verao':
      return 0.7;
    case 'outono':
      return 1;
    case 'inverno':
      return 0.5;
  }
}

function mainOutput(r: ReceitaDef): string {
  return Object.keys(r.saidas)[0]!;
}

/** Recalcula metas, faltas e contagem de trabalhadores de um assentamento. */
export function recomputeTargets(state: SimState, ctx: Ctx, s: Settlement): void {
  const { data } = ctx;
  const eco = data.config.economia;
  const civs = state.civs.filter((c) => c.alive && c.settlement === s.id);
  const targets: Record<string, number> = {};
  const addT = (k: string, v: number) => {
    targets[k] = (targets[k] ?? 0) + v;
  };

  // Comida (em nutrição) e consumíveis.
  let foodPerDay = 0;
  for (const c of civs) {
    foodPerDay += dailyConsumption(ctx, c, 'fome');
    for (const n of data.necessidades) {
      if (n.item && n.satisfeitoPor !== 'comer' && hasNeed(ctx, c, n.id)) {
        addT(n.item, dailyConsumption(ctx, c, n.id) * eco.diasReservaConsumo);
      }
    }
    for (const item of missingDurables(ctx, c)) addT(item, 1);
  }
  // Remédio: reserva por pessoa, mais um para cada doente sem tratamento.
  const sick = civs.filter((c) => c.disease && !c.disease.treated).length;
  for (const it of data.itens) {
    if (it.categoria === 'remedio') addT(it.id, data.config.saude.remedioPorPessoa * civs.length + sick);
  }
  // Taverna: cerveja a mais para as noitadas. Capela: velas para as missas. Casas: móveis que faltam.
  addT('cerveja', data.config.social.cervejaTavernaPorPessoaDia * civs.length * eco.diasReservaConsumo);
  const houseList = state.buildings.filter((b) => isHome(b) && b.settlement === s.id && b.residents.length > 0);
  for (const it of data.itens) {
    if (it.categoria === 'culto') addT(it.id, 2 * data.config.fe.horasMissa.length * eco.diasReservaConsumo);
    if (it.categoria === 'mobilia') {
      const missing = houseList.reduce((a, b) => a + Math.max(0, data.config.conforto.moveisPorCasa - (b.comfort ?? 0)), 0);
      addT(it.id, Math.min(missing, 4) + 1);
    }
  }
  // Obras: o material que falta entregar vira procura na feira (pedra para o pedreiro, tábua para o serrador).
  for (const o of state.obras) {
    if (o.settlement !== s.id) continue;
    for (const [it, q] of Object.entries(data.config.construcao.materiais)) addT(it, Math.max(0, q - (o.have[it] ?? 0)));
  }
  const foodTarget = foodPerDay * (eco.diasReservaComida + eco.diasReservaInverno * winterReserveFactor(state, ctx));
  targets[CAT_FOOD] = foodTarget;

  const houses = state.buildings.filter((b) => isHome(b) && b.settlement === s.id && b.residents.length > 0).length;
  // Lenha: a de agora, mais uma pilha para o inverno (feita no verão e no outono, como a comida).
  const fuelTarget = houses * data.config.clima.combustivelCasaPorDia *
    (Math.max(0.15, coldAhead(state.tick, data.config)) * eco.diasReservaCombustivel +
      eco.diasReservaInvernoLenha * winterReserveFactor(state, ctx));
  targets[CAT_FUEL] = fuelTarget;

  // Reserva de duráveis.
  for (const it of data.itens) {
    if (it.durabilidade !== undefined && (targets[it.id] ?? 0) > 0) addT(it.id, eco.reservaDuraveis);
  }

  const catShortage = (t: number, have: number) => (t > 0 ? Math.max(0, (t - have) / t) : 0);
  const foodShort = catShortage(foodTarget, foodValue(s.stock, data));
  const fuelShort = catShortage(fuelTarget, fuelValue(s.stock, data));

  // Demanda derivada: o déficit de um produto vira demanda pelos insumos das receitas que o fazem.
  // Itens finais têm meta própria; insumos ganham buffer + demanda derivada (até a cadeia estabilizar).
  const base: Record<string, number> = { ...targets };
  for (const r of data.receitas) {
    for (const [inp, q] of Object.entries(r.entradas)) {
      base[inp] = Math.max(base[inp] ?? 0, q * eco.lotesReservaInsumo);
    }
  }
  const deficitOf = (item: string, t: Record<string, number>): number => {
    const def = data.item.get(item);
    if (def?.categoria === 'comida') {
      const nut = def.nutricao ?? 1;
      return (foodShort * foodTarget) / nut / 2; // dividida entre os tipos de comida
    }
    if (def?.combustivel && item === 'tora') {
      return Math.max(fuelShort * fuelTarget, (t[item] ?? 0) - get(s.stock, item));
    }
    return Math.max(0, (t[item] ?? 0) - get(s.stock, item));
  };
  let cur = base;
  for (let pass = 0; pass < 6; pass++) {
    const next: Record<string, number> = { ...base };
    for (const r of data.receitas) {
      const out = mainOutput(r);
      const d = deficitOf(out, cur);
      if (d <= 0) continue;
      const producers = data.receitasQueProduzem.get(out)!.filter((x) => mainOutput(x) === out).length || 1;
      const batches = Math.ceil(d / r.saidas[out]! / producers);
      for (const [inp, q] of Object.entries(r.entradas)) next[inp] = (next[inp] ?? 0) + batches * q;
    }
    cur = next;
  }

  const shortage: Record<string, number> = {};
  for (const it of data.itens) {
    let sh: number;
    if (it.categoria === 'comida') sh = foodShort;
    else {
      const t = cur[it.id] ?? 0;
      sh = t > 0 ? Math.max(0, (t - get(s.stock, it.id)) / t) : 0;
      if (it.combustivel && it.id === 'tora') sh = Math.max(sh, fuelShort);
    }
    shortage[it.id] = Math.round(sh * 1000) / 1000;
  }
  shortage[CAT_FOOD] = foodShort;
  shortage[CAT_FUEL] = fuelShort;

  const rounded: Record<string, number> = {};
  for (const k of Object.keys(cur)) rounded[k] = Math.round(cur[k]!);
  rounded[CAT_FOOD] = Math.round(foodTarget);
  rounded[CAT_FUEL] = Math.round(fuelTarget);
  s.targets = rounded;
  s.shortage = shortage;

  const workers: Record<string, number> = {};
  for (const c of civs) {
    if (c.task?.recipe) workers[c.task.recipe] = (workers[c.task.recipe] ?? 0) + 1;
  }
  s.workers = workers;
  updatePrices(ctx, s);
}

/** Quanto falta de um item para a meta, em unidades (comida e lenha pela falta da categoria). */
export function deficitOf(ctx: Ctx, s: Settlement, item: string): number {
  const def = ctx.data.item.get(item);
  if (def?.categoria === 'comida') {
    return ((s.shortage[CAT_FOOD] ?? 0) * (s.targets[CAT_FOOD] ?? 0)) / (def.nutricao ?? 1) / 2;
  }
  const own = Math.max(0, (s.targets[item] ?? 0) - get(s.stock, item));
  if (def?.combustivel && item === 'tora') return Math.max(own, (s.shortage[CAT_FUEL] ?? 0) * (s.targets[CAT_FUEL] ?? 0));
  return own;
}

export function seasonMult(ctx: Ctx, state: SimState, r: ReceitaDef): number {
  return r.estacoes[seasonOf(state.tick, ctx.data.config)] ?? 1;
}

export type WorkChoice =
  | { ok: true; recipe: ReceitaDef; score: number }
  | { ok: false; reason: 'sem_demanda' | 'fora_de_estacao' | 'sem_insumo'; item?: string };

/** Escolhe a receita mais necessária de uma profissão que dá para fazer agora. */
export function chooseRecipe(state: SimState, ctx: Ctx, s: Settlement, profession: string, crowding: boolean): WorkChoice {
  let best: { recipe: ReceitaDef; score: number } | undefined;
  let fail: WorkChoice = { ok: false, reason: 'sem_demanda' };
  for (const r of ctx.data.receitasPorProfissao.get(profession) ?? []) {
    const sh = s.shortage[mainOutput(r)] ?? 0;
    if (sh <= 0) continue;
    if (seasonMult(ctx, state, r) <= 0) {
      fail = { ok: false, reason: 'fora_de_estacao' };
      continue;
    }
    let missing: string | undefined;
    for (const [inp, q] of Object.entries(r.entradas)) {
      if (get(s.stock, inp) < q) {
        missing = inp;
        break;
      }
    }
    if (missing) {
      fail = { ok: false, reason: 'sem_insumo', item: missing };
      continue;
    }
    const score = crowding ? sh / (1 + 0.5 * (s.workers[r.id] ?? 0)) : sh;
    if (!best || score > best.score) best = { recipe: r, score };
  }
  return best ? { ok: true, ...best } : fail;
}

/** Bico: trabalho temporário em outro ofício que o civil aceita fazer. */
export function chooseOddJob(state: SimState, ctx: Ctx, s: Settlement, civ: Civ): WorkChoice | undefined {
  const limiar = ctx.data.config.trabalho.limiarBico;
  // O senhor e a guarda não fazem bico.
  if (ctx.data.profissao.get(civ.profession)?.tags.includes('cargo')) return undefined;
  let best: { recipe: ReceitaDef; score: number } | undefined;
  for (const p of ctx.data.profissoes) {
    if (p.id === civ.profession || refusingTrait(ctx, civ, p.id)) continue;
    // Bico só em trabalho braçal de coleta, no preparo de comida, ou no ofício que a pessoa ama.
    if (!p.tags.includes('coleta') && !p.tags.includes('alimento') && p.id !== civ.passion) continue;
    const ch = chooseRecipe(state, ctx, s, p.id, true);
    if (!ch.ok || ch.score < limiar) continue;
    const score = ch.score * (0.5 + (civ.skills[p.id] ?? 0));
    if (!best || score > best.score) best = { recipe: ch.recipe, score };
  }
  return best ? { ok: true, ...best } : undefined;
}

/** Multiplicador de velocidade de trabalho de um civil numa receita. */
export function workSpeed(ctx: Ctx, civ: Civ, m: Mods, r: ReceitaDef): number {
  const t = ctx.data.config.trabalho;
  const p = ctx.data.profissao.get(r.profissao)!;
  let mult = m.prod * (t.periciaBase + t.periciaPeso * (civ.skills[p.id] ?? 0));
  for (const pt of m.prodByTag) if (pt.tags.some((tag) => p.tags.includes(tag))) mult *= pt.valor;
  if (civ.passion === p.id) mult *= t.multPaixao;
  if (p.ferramenta && !possessionOf(civ, p.ferramenta)) mult *= t.multSemFerramenta;
  for (const req of m.requires) if (!possessionOf(civ, req.item)) mult *= req.multSem;
  for (const n of ctx.data.necessidades) {
    const v = civ.needs[n.id];
    if (v !== undefined && v < n.critico) mult *= n.multProducaoCritico;
  }
  if (civ.disease) mult *= ctx.data.doenca.get(civ.disease.id)?.multProducao ?? 1;
  if (civ.inspiredUntil !== undefined) mult *= ctx.data.config.humor.multInspiracao;
  return Math.max(0.05, mult);
}

export interface EconomyRow {
  item: string;
  /** Situação: 'ok', 'em produção', 'aguardando' (oficiais ocupados com outra coisa), 'subproduto',
   *  'fora de estação', ou um bloqueio estrutural ('falta X', 'faltam padeiros', 'ninguém é Y'). */
  stock: number;
  target: number;
  shortage: number;
  workers: number;
  status: string;
}

/** Relatório legível da economia, para a interface e para a simulação headless. */
/** Bloqueio estrutural: a cadeia não anda até alguém mudar algo. */
export function isBlocked(row: EconomyRow): boolean {
  return row.status.startsWith('falta') || row.status.startsWith('ninguém ');
}

export function economyReport(state: SimState, ctx: Ctx, s: Settlement): EconomyRow[] {
  const rows: EconomyRow[] = [];
  for (const it of ctx.data.itens) {
    const producers = ctx.data.receitasQueProduzem.get(it.id) ?? [];
    const main = producers.filter((r) => mainOutput(r) === it.id);
    const workers = main.reduce((acc, r) => acc + (s.workers[r.id] ?? 0), 0);
    const sh = s.shortage[it.id] ?? 0;
    let status = 'ok';
    if (sh > 0.05) {
      const r0 = main[0];
      // Falta o produto mas sobram os insumos: o problema é gente, não matéria-prima.
      const inputsPlenty = r0 !== undefined && Object.keys(r0.entradas).length > 0 &&
        Object.keys(r0.entradas).every((inp) => (s.shortage[inp] ?? 0) <= 0.05 && get(s.stock, inp) > 0);
      if (main.length === 0) status = 'subproduto';
      else if (!main.some((r) => professionOpen(ctx, s, r.profissao))) status = 'vem de fora';
      else if (sh > 0.3 && inputsPlenty) status = `faltam ${ctx.data.profissao.get(r0.profissao)?.nome.toLowerCase() ?? r0.profissao}s`;
      else if (workers > 0) status = 'em produção';
      else {
        const r = main[0]!;
        const civsInProf = state.civs.filter((c) => c.alive && c.settlement === s.id && c.profession === r.profissao).length;
        const missing = Object.entries(r.entradas).find(([inp, q]) => get(s.stock, inp) < q);
        if (seasonMult(ctx, state, r) <= 0) status = 'fora de estação';
        else if (missing) status = `falta ${ctx.data.item.get(missing[0])?.nome ?? missing[0]}`;
        else if (civsInProf === 0) status = `ninguém é ${ctx.data.profissao.get(r.profissao)?.nome ?? r.profissao}`;
        else status = 'aguardando';
      }
    }
    rows.push({ item: it.id, stock: get(s.stock, it.id), target: s.targets[it.id] ?? 0, shortage: sh, workers, status });
  }
  return rows;
}
