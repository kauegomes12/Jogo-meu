/** Monta textos legíveis a partir de eventos estruturados. Puro: usado pela UI e pelas ferramentas. */
import type { GameData } from '../engine/data/load';
import type { SimEvent } from '../engine/types';

export type NameLookup = (civId: number) => string;

export function itemName(data: GameData, id: string): string {
  return data.item.get(id)?.nome.toLowerCase() ?? id;
}

export function eventImportance(data: GameData, ev: SimEvent): number {
  return data.textos.eventos[ev.type]?.importancia ?? 1;
}

export function formatEvent(data: GameData, ev: SimEvent, name: NameLookup): string {
  const tpl = data.textos.eventos[ev.type]?.texto ?? ev.type;
  return tpl.replace(/\{(\w+)\}/g, (_, key: string) => {
    switch (key) {
      case 'a':
        return ev.actors[0] !== undefined ? name(ev.actors[0]) : '?';
      case 'b':
        return ev.actors[1] !== undefined ? name(ev.actors[1]) : '?';
      case 'item':
        return itemName(data, String(ev.data.item ?? '?'));
      case 'profissao':
      case 'de': {
        const p = String(ev.data[key] ?? '');
        return data.profissao.get(p)?.nome.toLowerCase() ?? p;
      }
      case 'traco': {
        const t = String(ev.data.traco ?? '');
        return data.traco.get(t)?.nome.toLowerCase() ?? t;
      }
      case 'estacao': {
        const e = String(ev.data.estacao ?? '') as keyof GameData['textos']['estacoes'];
        return data.textos.estacoes[e] ?? e;
      }
      case 'doenca': {
        const d = String(ev.data.doenca ?? '');
        return data.doenca.get(d)?.nome.toLowerCase() ?? d;
      }
      case 'povo': {
        const p = String(ev.data.povo ?? '');
        return data.povo.get(p)?.adjetivo ?? p;
      }
      case 'itens':
      case 'comprou':
      case 'vendeu': {
        // "machado:12,roupa" -> "12 machado, roupa"
        const v = String(ev.data[key] ?? '');
        if (v === 'nada') return 'nada';
        return v.split(',').filter(Boolean).map((part) => {
          const [id, q] = part.split(':');
          const nome = (data.item.get(id!)?.nome ?? id!).toLowerCase();
          return q ? `${q} ${nome}` : nome;
        }).join(', ');
      }
      case 'motivo': {
        const m = String(ev.data.motivo ?? '');
        return data.textos.motivos[m] ?? m;
      }
      default:
        return String(ev.data[key] ?? '?');
    }
  });
}

/** "Dia 12 (Verão), ano 1, 14h" */
export function formatTime(data: GameData, tick: number): string {
  const t = data.config.tempo;
  const day = Math.floor(tick / t.ticksPorDia);
  const seasonIdx = Math.floor(day / t.diasPorEstacao) % 4;
  const year = Math.floor(day / (t.diasPorEstacao * 4)) + 1;
  const seasons = ['primavera', 'verao', 'outono', 'inverno'] as const;
  const hour = Math.floor(((tick % t.ticksPorDia) / t.ticksPorDia) * 24);
  const dayInSeason = (day % t.diasPorEstacao) + 1;
  return `Ano ${year}, ${data.textos.estacoes[seasons[seasonIdx]!]} dia ${dayInSeason}, ${String(hour).padStart(2, '0')}h`;
}
