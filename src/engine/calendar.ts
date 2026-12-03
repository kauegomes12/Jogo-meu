import { ESTACOES, type Config, type Estacao } from './data/schema';

export function dayOf(tick: number, cfg: Config): number {
  return Math.floor(tick / cfg.tempo.ticksPorDia);
}

/** Fração do dia, 0..1 (0 = meia-noite). */
export function hourOf(tick: number, cfg: Config): number {
  return (tick % cfg.tempo.ticksPorDia) / cfg.tempo.ticksPorDia;
}

export function seasonIndex(tick: number, cfg: Config): number {
  return Math.floor(dayOf(tick, cfg) / cfg.tempo.diasPorEstacao) % ESTACOES.length;
}

export function seasonOf(tick: number, cfg: Config): Estacao {
  return ESTACOES[seasonIndex(tick, cfg)]!;
}

export function nextSeasonOf(tick: number, cfg: Config): Estacao {
  return ESTACOES[(seasonIndex(tick, cfg) + 1) % ESTACOES.length]!;
}

/** Progresso dentro da estação atual, 0..1. */
export function seasonProgress(tick: number, cfg: Config): number {
  const ticksPorEstacao = cfg.tempo.ticksPorDia * cfg.tempo.diasPorEstacao;
  return (tick % ticksPorEstacao) / ticksPorEstacao;
}

export function yearOf(tick: number, cfg: Config): number {
  return Math.floor(dayOf(tick, cfg) / (cfg.tempo.diasPorEstacao * ESTACOES.length)) + 1;
}

export function isNight(tick: number, cfg: Config): boolean {
  const h = hourOf(tick, cfg);
  return h < cfg.tempo.horaAcordar || h >= cfg.tempo.horaDormir;
}

/** Próximo tick em que dá a hora de acordar. */
export function nextWakeTick(tick: number, cfg: Config): number {
  const tpd = cfg.tempo.ticksPorDia;
  const wake = Math.round(cfg.tempo.horaAcordar * tpd);
  const dayStart = tick - (tick % tpd);
  const today = dayStart + wake;
  return tick < today ? today : today + tpd;
}

export function coldNow(tick: number, cfg: Config): number {
  return cfg.clima.frio[seasonOf(tick, cfg)];
}

/** Frio que importa para se preparar: o maior entre a estação atual e a próxima. */
export function coldAhead(tick: number, cfg: Config): number {
  return Math.max(cfg.clima.frio[seasonOf(tick, cfg)], cfg.clima.frio[nextSeasonOf(tick, cfg)]);
}
