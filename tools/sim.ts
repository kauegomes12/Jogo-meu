/**
 * Simulação headless: roda o motor sem interface e imprime o log e um resumo.
 *   npm run sim -- --seed 42 --minutos 10
 *   npm run sim -- --seeds 1-10 --minutos 10 --resumo
 */
import { defaultGameData } from '../src/engine/data/bundle';
import { CAT_FOOD, CAT_FUEL, economyReport } from '../src/engine/economy';
import { createSimulation, step, type Simulation } from '../src/engine/sim';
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

function summarize(sim: Simulation): string {
  const { state, ctx } = sim;
  const s = state.settlements[0]!;
  const alive = state.civs.filter((c) => c.alive).length;
  const deaths = state.civs.filter((c) => !c.alive);
  const lines: string[] = [];
  lines.push(`Vilarejo ${s.name} @ (${s.x},${s.y}) — ${formatTime(data, state.tick)}`);
  lines.push(`Vivos: ${alive}/${state.civs.length}  Mortes: ${deaths.map((d) => `${d.name} (${d.departed !== undefined ? 'foi embora' : d.death?.cause})`).join(', ') || 'nenhuma'}`);
  lines.push(`Comida: ${foodValue(s.stock, data).toFixed(0)}/${s.targets[CAT_FOOD]} nutrição   Combustível: ${fuelValue(s.stock, data).toFixed(0)}/${s.targets[CAT_FUEL]}`);
  const fams = state.families.filter((f) => !f.gone && !f.lord);
  const lord = state.families.find((f) => f.lord)!;
  const money = fams.map((f) => f.money).sort((a, b) => a - b);
  const total = state.families.reduce((a, f) => a + f.money, 0);
  const broke = fams.filter((f) => f.money < 20).length;
  lines.push(`Dinheiro: total ${total} (entrou ${state.moneyIn}, saiu ${state.moneyOut})  senhor ${lord.money}  famílias ${fams.length}: mín ${money[0] ?? 0} meio ${money[money.length >> 1] ?? 0} máx ${money[money.length - 1] ?? 0}, quase sem nada ${broke}  aluguel ${fams.filter((f) => f.rent).length}`);
  const price = (k: string) => (s.prices[k] ?? 0).toFixed(1);
  const s0 = state.settlements[0]!;
  const ev = (t: string) => state.eventsByType[t] ?? 0;
  const lvl = (k: 'feira' | 'talha' | 'dizimo') => sim.ctx.data.politicas.niveis[s0.policy[k]];
  lines.push(`Lei: impostos feira ${lvl('feira')} talha ${lvl('talha')} dízimo ${lvl('dizimo')}  guardas ${state.civs.filter((c) => c.alive && c.profession === 'guarda').length}  roubos ${ev('roubo') + ev('furto_armazem') + ev('crise_furto')} presos ${ev('preso')} subornos ${ev('suborno')} expulsos ${ev('expulso')}  trocas de ofício ${ev('troca_oficio')}`);
  lines.push(`Obras: casas novas ${state.buildings.filter((b) => b.lot !== undefined).length} em andamento ${state.obras.length} encomendas ${ev('obra_encomendada')} hospedados ${ev('forasteiro_hospedado')} faltam_casas ${ev('faltam_casas')}  casas vazias ${state.buildings.filter((b) => b.kind === 'casa' && b.residents.length === 0).length}`);
  lines.push(`Preços: pão ${price('pao')} carne ${price('carne')} trigo ${price('trigo')} tora ${price('tora')} sabão ${price('sabao')} roupa ${price('roupa')} machado ${price('machado')}`);
  const byType = Object.entries(state.eventsByType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' ');
  lines.push(`Eventos: ${byType}`);
  const rows = economyReport(state, ctx, s).filter((r) => r.status !== 'ok');
  if (rows.length) lines.push('Faltas: ' + rows.map((r) => `${itemName(data, r.item)} ${r.stock}/${r.target} [${r.status}]`).join('; '));
  const prod = Object.entries(state.produced).map(([k, v]) => `${k}:${v}`).join(' ');
  lines.push(`Produzido: ${prod}`);
  return lines.join('\n');
}

for (const seed of seeds) {
  const t0 = performance.now();
  const sim = createSimulation(seed, data);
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
