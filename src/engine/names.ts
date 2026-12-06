/**
 * Nomes na língua de cada povo: tirados das listas da língua ou montados de sílabas
 * (começo + meio opcional + fim). Tudo sai do RNG do estado (determinístico).
 */
import type { GameData } from './data/load';
import type { LinguaDef, PovoDef } from './data/schema';
import { chance, pick, type RngState } from './rng';

function compose(rng: RngState, l: LinguaDef, end: 'fimMasculino' | 'fimFeminino' | 'fimSobrenome' | 'fimLugar'): string {
  const s = l.silabas!;
  const word = pick(rng, s.inicio) + (chance(rng, 0.35) ? pick(rng, s.meio) : '') + pick(rng, s[end]);
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function languageOf(data: GameData, povo: string): LinguaDef {
  return data.linguas.get(data.povo.get(povo)!.lingua)!;
}

export function firstName(rng: RngState, l: LinguaDef, sex: 'm' | 'f'): string {
  const list = sex === 'm' ? l.masculinos : l.femininos;
  return list ? pick(rng, list) : compose(rng, l, sex === 'm' ? 'fimMasculino' : 'fimFeminino');
}

export function surname(rng: RngState, l: LinguaDef): string {
  return l.sobrenomes ? pick(rng, l.sobrenomes) : compose(rng, l, 'fimSobrenome');
}

export function placeName(rng: RngState, l: LinguaDef): string {
  return l.vilarejos ? pick(rng, l.vilarejos) : compose(rng, l, 'fimLugar');
}

/**
 * Quanto duas pessoas se entendem, de 0 a 1: mesma língua, língua da mesma família ou estrangeira.
 * É também a afinidade entre povos (para onde se migra, com quem se funda).
 */
export function understanding(data: GameData, a: string, b: string): number {
  const e = data.config.povos.entendimento;
  if (a === b) return e.mesmaLingua;
  const pa: PovoDef | undefined = data.povo.get(a);
  const pb: PovoDef | undefined = data.povo.get(b);
  if (!pa || !pb) return e.estrangeira;
  if (pa.lingua === pb.lingua) return e.mesmaLingua;
  return data.linguas.get(pa.lingua)?.familia === data.linguas.get(pb.lingua)?.familia ? e.mesmaFamilia : e.estrangeira;
}

/**
 * Fração "estrangeira" de um vilarejo para alguém do povo `povo`: moradores de outros povos,
 * pesados pelo quanto não se entendem (0 = todos do mesmo povo; perto de 1 = todos de fora).
 */
export function foreignShare(data: GameData, povo: string, folk: Record<string, number>): number {
  let all = 0;
  let foreign = 0;
  for (const [p, n] of Object.entries(folk)) {
    all += n;
    if (p !== povo) foreign += n * (1 - understanding(data, povo, p));
  }
  return all > 0 ? foreign / all : 0;
}
