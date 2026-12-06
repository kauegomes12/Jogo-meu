/**
 * Worker da simulação: dono do laço de tempo. Roda ticks fixos na taxa da velocidade escolhida,
 * aplica comandos da UI no próximo tick e manda snapshots. O motor em si não sabe de nada disso.
 */
import { economyReport } from '../engine/economy';
import { livingSettlements, mapOf } from '../engine/context';
import { influenceRadius, realmOf, territoryGrid } from '../engine/realm';
import { isRoad, routeBetween } from '../engine/road';
import { createSimulation, step, type Simulation } from '../engine/sim';
import type { Command, SimEvent } from '../engine/types';
import type { FromWorker, RoadLine, Speed, ToWorker } from './protocol';

interface WorkerScope {
  postMessage(msg: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
}
const scope = self as unknown as WorkerScope;

const LOOP_MS = 25;
const MAX_TICKS_PER_LOOP = 25;

let sim: Simulation | undefined;
let speed: Speed = 0;
let pending: Command[] = [];
let lastEventSent = 0;
let carry = 0;
let last = performance.now();
let tpsWindow: number[] = [];
let timer: ReturnType<typeof setInterval> | undefined;
/** Quantas plantas o mapa tinha na última vez que foi mandado à UI. */
let plansSent = 0;
/** Vilarejo visto de perto (só ele vai inteiro no snapshot). */
let viewed = 0;
/** Eventos contados por vilarejo (o estado só conta no mundo todo). */
let counts = new Map<number, Record<string, number>>();

/** O que decide o território: vilarejos vivos, o reino de cada um e o raio (cresce com a gente). */
let territoryKey = '';
function currentTerritoryKey(): string {
  const { state, ctx } = sim!;
  return livingSettlements(state).map((s) => `${s.id}:${s.realm}:${Math.round(influenceRadius(ctx.data, s))}`).join(',');
}

function sendTerritory(): void {
  if (!sim) return;
  territoryKey = currentTerritoryKey();
  const territory = territoryGrid(sim.state, sim.ctx.world, sim.ctx.data);
  scope.postMessage({ type: 'territory', territory }, [territory.buffer]);
}

/** Os caminhos a desenhar: os já percorridos e os das carroças na estrada agora. */
let roadsKey = '';
function roadPairs(): { a: number; b: number; road: boolean }[] {
  const { state, ctx } = sim!;
  const out = state.roads.map((r) => ({ a: r.a, b: r.b, road: isRoad(ctx, r) }));
  for (const c of state.carts) {
    const a = Math.min(c.home, c.dest);
    const b = Math.max(c.home, c.dest);
    if (!out.some((r) => r.a === a && r.b === b)) out.push({ a, b, road: false });
  }
  return out;
}

function sendRoads(force = false): void {
  if (!sim) return;
  const pairs = roadPairs();
  const key = pairs.map((r) => `${r.a}-${r.b}${r.road ? '*' : ''}`).join(',');
  if (!force && key === roadsKey) return;
  roadsKey = key;
  const { ctx } = sim;
  const roads: RoadLine[] = pairs.map((p) => {
    const route = routeBetween(ctx, ctx.settlementById.get(p.a)!, ctx.settlementById.get(p.b)!);
    return { ...p, path: route.path, boat: route.boat };
  });
  scope.postMessage({ type: 'roads', roads });
}

/** O vilarejo visto virou ruína: o jogador passa à capital do reino (ou ao primeiro vilarejo vivo). */
function leaveRuin(): void {
  const { state, ctx } = sim!;
  const cur = ctx.settlementById.get(viewed)!;
  if (cur.ruin === undefined) return;
  const cap = ctx.settlementById.get(realmOf(state, cur).capital);
  const next = cap && cap.ruin === undefined ? cap : livingSettlements(state)[0];
  if (!next) return;
  viewed = next.id;
  sendLocal(true);
}

/** Vilarejo de um evento: o que veio no evento ou o de quem o protagoniza. */
function eventPlace(ev: SimEvent): number {
  if (ev.s !== undefined) return ev.s;
  const c = ev.actors[0] !== undefined ? sim!.ctx.civById.get(ev.actors[0]) : undefined;
  return c?.settlement ?? 0;
}

function sendLocal(fresh: boolean): void {
  if (!sim) return;
  const local = mapOf(sim.ctx, viewed);
  plansSent = local.plans.length;
  const ground = local.ground.slice();
  const obj = local.obj.slice();
  scope.postMessage({ type: 'local', settlement: viewed, fresh, local: { size: local.size, ground, obj, plans: local.plans, lots: local.lots } }, [ground.buffer, obj.buffer]);
}

function sendSnapshot(): void {
  if (!sim) return;
  const { state, ctx } = sim;
  const fresh = state.eventCount - lastEventSent;
  const raw = fresh > 0 ? state.events.slice(-Math.min(fresh, state.events.length)) : [];
  lastEventSent = state.eventCount;
  const names: Record<number, string> = {};
  const events = raw.map((ev) => {
    const at = eventPlace(ev);
    const c = counts.get(at) ?? {};
    c[ev.type] = (c[ev.type] ?? 0) + 1;
    counts.set(at, c);
    for (const id of ev.actors) {
      const civ = ctx.civById.get(id);
      if (civ && civ.settlement !== viewed) names[id] = civ.name;
    }
    return { ...ev, s: at };
  });
  const now = performance.now();
  tpsWindow = tpsWindow.filter((t) => now - t < 1000);
  const here = <T extends { settlement: number }>(list: T[]) => list.filter((x) => x.settlement === viewed);
  scope.postMessage({
    type: 'snapshot',
    viewed,
    state: {
      ...state, events: [], civs: here(state.civs), families: here(state.families), buildings: here(state.buildings),
      obras: here(state.obras), eventsByType: counts.get(viewed) ?? {},
    },
    events,
    names,
    economy: economyReport(state, ctx, ctx.settlementById.get(viewed)!),
    speed,
    tps: tpsWindow.length,
  });
}

function loop(): void {
  if (!sim) return;
  const now = performance.now();
  const dt = (now - last) / 1000;
  last = now;
  let n = 0;
  if (speed > 0) {
    carry += dt * sim.ctx.data.config.tempo.ticksPorSegundo * speed;
    n = Math.min(MAX_TICKS_PER_LOOP, Math.floor(carry));
    // Se o computador não acompanhar, descarta o atraso em vez de acumular (evita espiral).
    carry = Math.min(carry - n, 1);
  }
  // Comandos com o jogo pausado são aplicados num único tick.
  if (n === 0 && pending.length > 0) n = 1;
  for (let i = 0; i < n; i++) {
    step(sim, pending);
    pending = [];
    tpsWindow.push(now);
  }
  if (n > 0) {
    leaveRuin();
    if (currentTerritoryKey() !== territoryKey) sendTerritory();
    sendRoads();
    // Casa nova pronta: manda o mapa de perto de novo, antes do snapshot que já tem a construção.
    if (mapOf(sim.ctx, viewed).plans.length !== plansSent) sendLocal(false);
    sendSnapshot();
  }
}

scope.onmessage = (e) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init': {
      sim = createSimulation(msg.seed);
      lastEventSent = 0;
      speed = 0;
      pending = [];
      counts = new Map();
      viewed = sim.state.settlements[0]!.id;
      const { world, data } = sim.ctx;
      const biome = world.biome.slice();
      const ore = world.ore.slice();
      const territory = territoryGrid(sim.state, world, data);
      territoryKey = currentTerritoryKey();
      const villageSpan = mapOf(sim.ctx, viewed).size * data.mundo.local.escala;
      scope.postMessage({
        type: 'world', seed: msg.seed, width: world.width, height: world.height, biome, ore, territory, villageSpan,
      }, [biome.buffer, ore.buffer, territory.buffer]);
      sendLocal(true);
      sendRoads(true);
      sendSnapshot();
      last = performance.now();
      timer ??= setInterval(loop, LOOP_MS);
      break;
    }
    case 'speed':
      speed = msg.speed;
      carry = 0;
      last = performance.now();
      sendSnapshot();
      break;
    case 'command':
      pending.push(msg.cmd);
      break;
    case 'view':
      const target = sim?.ctx.settlementById.get(msg.settlement);
      if (!target || target.ruin !== undefined || msg.settlement === viewed) break;
      viewed = msg.settlement;
      sendLocal(true);
      sendSnapshot();
      break;
  }
};
