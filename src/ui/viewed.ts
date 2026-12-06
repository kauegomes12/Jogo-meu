/** Qual vilarejo o jogador está vendo de perto (o snapshot só traz as pessoas dele). */
import type { Realm, Settlement, SimState } from '../engine/types';

let viewed = 0;

export function setViewed(id: number): void {
  viewed = id;
}

export function viewedId(): number {
  return viewed;
}

/** O vilarejo visto. */
export function here(state: SimState): Settlement {
  return state.settlements.find((s) => s.id === viewed) ?? state.settlements[0]!;
}

export function realmOfVillage(state: SimState, s: Settlement): Realm | undefined {
  return state.realms.find((r) => r.id === s.realm);
}

/** Moradores de um vilarejo (contados pelo motor uma vez por dia, por povo). */
export function population(s: Settlement): number {
  return Object.values(s.folk).reduce((a, n) => a + n, 0);
}

/** Cor de cada reino no mapa (pela ordem de fundação). */
const REALM_COLORS: [number, number, number][] = [
  [214, 64, 52], [52, 112, 214], [40, 170, 160], [146, 72, 196], [40, 168, 120], [220, 110, 170], [90, 90, 90],
];

export function realmColor(state: SimState, realmId: number): [number, number, number] {
  const i = state.realms.findIndex((r) => r.id === realmId);
  return REALM_COLORS[(i < 0 ? 0 : i) % REALM_COLORS.length]!;
}
