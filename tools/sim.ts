/**
 * Simulação headless: roda o motor sem interface e imprime o log e um resumo.
 *   npm run sim -- --seed 42 --minutos 10
 *   npm run sim -- --seeds 1-10 --minutos 10 --resumo
 *   --uma-vila: só a capital do primeiro povo (compara com o balanceamento de antes dos reinos)
 */
import { defaultGameData } from '../src/engine/data/bundle';
import { CAT_FOOD, CAT_FUEL, economyReport } from '../src/engine/economy';
import { LAWS, kingOf, livingRealms, realmOf } from '../src/engine/realm';
import { getSettlement, livingSettlements } from '../src/engine/context';
import { createSimulation, step, type Simulation } from '../src/engine/sim';
import type { Settlement } from '../src/engine/types';
import { foodValue, fuelValue } from '../src/engine/stock';
import { eventImportance, formatEvent, formatTime, itemName } from '../src/text/format';

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? 'true' : v;
}

const data = defaultGameData();
const minutes = Number(arg('minutos', '10'));
const ticks = Math.round(minutes * 60 * data.config.tempo.ticksPorSegundo);
const minImportance = Number(arg('nivel', '2'));
const summaryOnly = arg('resumo') !== undefined;
const seedsArg = arg('seeds');
const seeds = seedsArg
  ? (() => {
      const [a, b] = seedsArg.split('-').map(Number);
      return Array.from({ length: (b ?? a!) - a! + 1 }, (_, i) => String(a! + i));
    })()
  : [arg('seed', '42')!];

const oneVillage = arg('uma-vila') !== undefined;

function villageLines(sim: Simulation, s: Settlement): string[] {
  const { state, ctx } = sim;
  const people = state.civs.filter((c) => c.settlement === s.id);
  const alive = people.filter((c) => c.alive).length;
  const deaths = people.filter((c) => !c.alive);
  const lines: string[] = [];
  const origin = s.founded ? ` — fundada por gente de ${getSettlement(ctx, s.founded.from).name} em ${formatTime(data, s.founded.tick)}` : '';
  if (s.ruin !== undefined) {
    const died = people.filter((c) => !c.alive && c.departed === undefined).length;
    return [`Ruína ${s.name} @ (${s.x},${s.y}) — abandonada em ${formatTime(data, s.ruin)}; mortos lá ${died} de ${people.length}${origin}`];
  }
  const realm = realmOf(state, s);
  const role = realm.capital === s.id ? `capital do ${realm.name}` : `vassalo do ${realm.name}`;
  const folk = Object.entries(s.folk).map(([p, n]) => `${p} ${n}`).join(', ');
  lines.push(`Vilarejo ${s.name} @ (${s.x},${s.y}) — ${data.povo.get(s.povo)!.nome}, ${role}; moradores: ${folk}${origin}`);
  lines.push(`Vivos: ${alive}/${people.length}  Mortes: ${deaths.map((d) => `${d.name} (${d.departed !== undefined ? 'foi embora' : d.death?.cause})`).join(', ') || 'nenhuma'}`);
  lines.push(`Comida: ${foodValue(s.stock, data).toFixed(0)}/${s.targets[CAT_FOOD]} nutrição   Combustível: ${fuelValue(s.stock, data).toFixed(0)}/${s.targets[CAT_FUEL]}`);
  const mine = state.families.filter((f) => f.settlement === s.id);
  const fams = mine.filter((f) => !f.gone && !f.lord);
  const lord = mine.find((f) => f.lord)!;
  const money = fams.map((f) => f.money).sort((a, b) => a - b);
  const total = mine.reduce((a, f) => a + f.money, 0);
  const broke = fams.filter((f) => f.money < 20).length;
  lines.push(`Dinheiro: total ${total}  senhor ${lord.money}  famílias ${fams.length}: mín ${money[0] ?? 0} meio ${money[money.length >> 1] ?? 0} máx ${money[money.length - 1] ?? 0}, quase sem nada ${broke}  aluguel ${fams.filter((f) => f.rent).length}`);
  const lvl = (k: 'feira' | 'talha' | 'dizimo') => data.politicas.niveis[s.policy[k]];
  const houses = state.buildings.filter((b) => b.settlement === s.id);
  lines.push(`Lei: impostos feira ${lvl('feira')} talha ${lvl('talha')} dízimo ${lvl('dizimo')}  tributo pago ${s.ledger.tributo ?? 0}  guardas ${people.filter((c) => c.alive && c.profession === 'guarda').length}  casas novas ${houses.filter((b) => b.lot !== undefined).length} vazias ${houses.filter((b) => b.kind === 'casa' && b.residents.length === 0).length}`);
  const price = (k: string) => (s.prices[k] ?? 0).toFixed(1);
  lines.push(`Preços: pão ${price('pao')} carne ${price('carne')} trigo ${price('trigo')} tora ${price('tora')} sabão ${price('sabao')} roupa ${price('roupa')} machado ${price('machado')}`);
  const rows = economyReport(state, ctx, s).filter((r) => r.status !== 'ok');
  if (rows.length) lines.push('Faltas: ' + rows.map((r) => `${itemName(data, r.item)} ${r.stock}/${r.target} [${r.status}]`).join('; '));
  return lines;
}

function summarize(sim: Simulation): string {
  const { state } = sim;
  const lines: string[] = [];
  const alive = state.civs.filter((c) => c.alive).length;
  const total = state.families.reduce((a, f) => a + f.money, 0) + state.carts.reduce((a, c) => a + c.money, 0);
  lines.push(`Mundo — ${formatTime(data, state.tick)}: ${livingSettlements(state).length} vilarejos (${state.settlements.length - livingSettlements(state).length} ruínas), ${livingRealms(state).length} reinos, vivos ${alive}/${state.civs.length}, dinheiro ${total} (entrou ${state.moneyIn}, saiu ${state.moneyOut})`);
  for (const r of livingRealms(state)) {
    const laws = LAWS.map((k) => `${data.politicas.reino.leis[k].nome.toLowerCase()} ${data.politicas.reino.leis[k].nomesNiveis[r.laws[k]]}`).join(', ');
    const king = kingOf(sim.ctx, r);
    lines.push(`${r.name} (${data.povo.get(r.povo)!.nome}): rei ${king?.name ?? '—'}; ${laws}; tributo recebido ${r.ledger.tributo ?? 0}`);
  }
  const ev = (t: string) => state.eventsByType[t] ?? 0;
  lines.push(`Lei (todos): roubos ${ev('roubo') + ev('furto_armazem') + ev('crise_furto')} presos ${ev('preso')} subornos ${ev('suborno')} expulsos ${ev('expulso')}  trocas de ofício ${ev('troca_oficio')}  obras ${ev('obra_encomendada')} faltam_casas ${ev('faltam_casas')}`);
  const roads = state.roads.filter((r) => r.trips >= data.config.comercio.viagensEstrada).length;
  lines.push(`Comércio: viagens de compra ${ev('carroca_parte')} compras fora ${ev('compra_fora')} tributos por carroça ${ev('tributo_chega')}  caminhos ${state.roads.length} estradas ${roads}  feiras grandes ${ev('feira_grande')}  na estrada agora ${state.carts.length}`);
  for (const s of state.settlements) lines.push('', ...villageLines(sim, s));
  const byType = Object.entries(state.eventsByType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' ');
  lines.push('', `Eventos: ${byType}`);
  const prod = Object.entries(state.produced).map(([k, v]) => `${k}:${v}`).join(' ');
  lines.push(`Produzido: ${prod}`);
  return lines.join('\n');
}

for (const seed of seeds) {
  const t0 = performance.now();
  const sim = createSimulation(seed, data, { oneVillage });
  const name = (id: number) => sim.ctx.civById.get(id)?.name ?? '?';
  let printed = 0;
  for (let i = 0; i < ticks; i++) {
    step(sim);
    if (!summaryOnly) {
      const evs = sim.state.events;
      for (let k = evs.length - (sim.state.eventCount - printed); k < evs.length; k++) {
        const ev = evs[k];
        if (ev && eventImportance(data, ev) >= minImportance) {
          console.log(`[${formatTime(data, ev.tick)}] ${formatEvent(data, ev, name)}`);
        }
      }
      printed = sim.state.eventCount;
    }
  }
  const ms = performance.now() - t0;
  console.log(`\n=== seed ${seed} (${ticks} ticks em ${ms.toFixed(0)} ms) ===`);
  console.log(summarize(sim));
}
