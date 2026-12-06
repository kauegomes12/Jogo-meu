import type { Civ, SimEvent, SimState } from './types';

export const MAX_EVENTS = 3000;

export function emit(
  state: SimState,
  type: string,
  actors: number[],
  data: Record<string, string | number> = {},
  settlement?: number,
): SimEvent {
  const ev: SimEvent = { id: state.eventCount, tick: state.tick, type, actors, data };
  if (settlement !== undefined) ev.s = settlement;
  state.eventCount++;
  state.eventsByType[type] = (state.eventsByType[type] ?? 0) + 1;
  state.events.push(ev);
  if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
  return ev;
}

/** Emite um evento pessoal no máximo uma vez a cada `interval` ticks. */
export function emitThrottled(
  state: SimState,
  civ: Civ,
  type: string,
  interval: number,
  actors: number[],
  data: Record<string, string | number> = {},
): boolean {
  const last = civ.lastEvent[type];
  if (last !== undefined && state.tick - last < interval) return false;
  civ.lastEvent[type] = state.tick;
  emit(state, type, actors, data);
  return true;
}
