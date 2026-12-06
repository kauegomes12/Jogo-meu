/** Tela: densidade de pixels usada no desenho (limitada em telas muito densas) e se estamos no modo celular. */

/** Pixels de tela por pixel CSS no desenho: até 2, para não pesar em celulares com tela muito densa. */
export function pixelRatio(): number {
  return Math.min(2, window.devicePixelRatio || 1);
}

/** Modo celular: tela estreita (em pé) ou baixa com toque (deitado). */
const query = window.matchMedia('(max-width: 820px), (pointer: coarse) and (max-height: 560px)');

export function isMobile(): boolean {
  return query.matches;
}

export function onMobileChange(fn: () => void): void {
  query.addEventListener('change', fn);
}
