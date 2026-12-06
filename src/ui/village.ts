/**
 * Vista do vilarejo de perto: terreno em pixel art, árvores, pessoas animadas, noite e balões.
 * Só lê o snapshot; nunca altera o estado.
 */
import { pixelRatio } from './screen';
import { here } from './viewed';
import { hourOf, seasonOf, seasonProgress } from '../engine/calendar';
import type { GameData } from '../engine/data/load';
import { Chao, Obj, type BuildingPlan } from '../engine/local';
import type { Civ, Obra, SimState } from '../engine/types';
import {
  PAWN_H, PAWN_W, T, TREE_H, TREE_W, hash, itemIcon, lookOf, pawnSprite, renderGround, treeSprite,
  type Dir, type Look, type Season,
} from './art';

export interface LocalInfo {
  size: number;
  ground: Uint8Array;
  obj: Uint8Array;
  plans: BuildingPlan[];
  /** Lotes vazios reservados para casas novas. */
  lots?: BuildingPlan[];
}

const ZOOMS = [0.75, 1, 1.5, 2, 3, 4];
const GROUND_NAMES: Record<number, string> = {
  [Chao.Agua]: 'Água', [Chao.Areia]: 'Areia', [Chao.Grama]: 'Campo', [Chao.Fertil]: 'Terra fértil', [Chao.Mata]: 'Mata',
  [Chao.Pedra]: 'Pedreira', [Chao.Penhasco]: 'Penhasco', [Chao.Rua]: 'Rua', [Chao.Lavoura]: 'Lavoura', [Chao.Piso]: 'Assoalho',
  [Chao.Parede]: 'Parede', [Chao.Porta]: 'Porta',
};

export class VillageView {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private local: LocalInfo | undefined;
  private ground: HTMLCanvasElement | undefined;
  private groundKey = '';
  private dark: HTMLCanvasElement = document.createElement('canvas');
  /** Câmera: centro em tiles e zoom (pixels de tela por pixel da arte). */
  cam = { x: 64, y: 64, zoom: 2 };
  selected: number | undefined;
  hovered: number | undefined;
  private prev = new Map<number, { x: number; y: number }>();
  private cur = new Map<number, { x: number; y: number }>();
  private dirs = new Map<number, Dir>();
  private moving = new Set<number>();
  private looks = new Map<number, Look>();
  private snapAt = 0;
  private snapInterval = 100;

  constructor(canvas: HTMLCanvasElement, private data: GameData) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d')!;
  }

  /** Centro do armazém (onde a câmera começa). */
  storeSpot(state: SimState): { x: number; y: number } | undefined {
    const store = state.buildings.find((b) => b.kind === 'armazem');
    const p = store && this.local?.plans[store.plan];
    return p ? { x: p.spot.x + 0.5, y: p.spot.y + 0.5 } : undefined;
  }

  setLocal(local: LocalInfo): void {
    this.local = local;
    this.ground = undefined;
    this.groundKey = '';
    this.prev.clear();
    this.cur.clear();
    this.looks.clear();
  }

  get lotCount(): number {
    return this.local?.lots?.length ?? 0;
  }

  /** Uma casa nova ficou pronta: troca o mapa sem perder a animação das pessoas. */
  updateLocal(local: LocalInfo): void {
    this.local = local;
    this.ground = undefined;
    this.groundKey = '';
  }

  /** Lote sob o ponto (que ainda não virou casa) e a obra nele, se houver. */
  private lotAt(state: SimState, x: number, y: number): { lot: number; plan: BuildingPlan; obra?: Obra } | undefined {
    const lots = this.local?.lots ?? [];
    for (let i = 0; i < lots.length; i++) {
      const p = lots[i]!;
      if (x < p.x || y < p.y || x >= p.x + p.w || y >= p.y + p.h) continue;
      if (state.buildings.some((b) => b.lot === i)) return undefined;
      return { lot: i, plan: p, obra: state.obras.find((o) => o.lot === i) };
    }
    return undefined;
  }

  onSnapshot(state: SimState): void {
    const now = performance.now();
    this.snapInterval = Math.min(500, Math.max(16, now - this.snapAt));
    this.snapAt = now;
    this.prev = this.cur;
    this.cur = new Map();
    this.moving.clear();
    for (const c of state.civs) {
      this.cur.set(c.id, { x: c.x, y: c.y });
      const p = this.prev.get(c.id);
      if (p) {
        const dx = c.x - p.x;
        const dy = c.y - p.y;
        if (Math.abs(dx) + Math.abs(dy) > 0.001) {
          this.moving.add(c.id);
          this.dirs.set(c.id, Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 2 : 3) : dy < 0 ? 1 : 0);
        }
      }
    }
  }

  centerOn(x: number, y: number): void {
    this.cam.x = x;
    this.cam.y = y;
  }

  resize(): void {
    const dpr = pixelRatio();
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
  }

  private get scale(): number {
    return this.cam.zoom * pixelRatio();
  }

  screenToTile(px: number, py: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    const tpx = (T * this.scale) / pixelRatio();
    return { x: this.cam.x + (px - r.left - r.width / 2) / tpx, y: this.cam.y + (py - r.top - r.height / 2) / tpx };
  }

  zoomAt(px: number, py: number, dir: number): void {
    const before = this.screenToTile(px, py);
    let k = ZOOMS.indexOf(this.cam.zoom);
    if (k < 0) k = 3;
    k = Math.min(ZOOMS.length - 1, Math.max(0, k + dir));
    this.cam.zoom = ZOOMS[k]!;
    const after = this.screenToTile(px, py);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  /** Quantos tiles por pixel de tela (para arrastar). */
  get tilesPerCssPixel(): number {
    return 1 / (T * this.cam.zoom);
  }

  civPosition(c: Civ): { x: number; y: number } {
    const cur = this.cur.get(c.id) ?? c;
    const prev = this.prev.get(c.id) ?? cur;
    const a = Math.min(1, (performance.now() - this.snapAt) / this.snapInterval);
    return { x: prev.x + (cur.x - prev.x) * a, y: prev.y + (cur.y - prev.y) * a };
  }

  /** Pessoa sob o ponto; `radius` em tiles (no toque, maior que no mouse). */
  pickCiv(state: SimState, px: number, py: number, radius = 0.7): number | undefined {
    const p = this.screenToTile(px, py);
    let best: number | undefined;
    let bestD = radius;
    for (const c of state.civs) {
      // Quem está na estrada (carroceiro) não está no vilarejo.
      if (!c.alive || c.away !== undefined) continue;
      const q = this.civPosition(c);
      // O boneco fica um pouco acima do ponto onde a pessoa está.
      const d = Math.hypot(q.x - p.x, q.y - 0.35 - p.y);
      if (d < bestD) {
        bestD = d;
        best = c.id;
      }
    }
    return best;
  }

  /** Descrição do tile sob o mouse. */
  tileName(state: SimState | undefined, px: number, py: number): string {
    const m = this.local;
    if (!m || !state) return '';
    const p = this.screenToTile(px, py);
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= m.size || y >= m.size) return '';
    const i = y * m.size + x;
    const plan = m.plans.findIndex((b) => x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h);
    if (plan >= 0) return this.buildingName(state, plan);
    const lot = this.lotAt(state, x, y);
    if (lot) return lot.obra ? this.obraName(state, lot.obra) : 'Lote vazio · reservado para uma casa nova';
    const o = m.obj[i];
    const felled = (here(state).felled ?? []).some((f) => f.i === i);
    const obj = o === Obj.Arvore ? (felled ? ' · toco (vai rebrotar)' : ' · árvore') : o === Obj.Rocha ? ' · rocha' : o === Obj.Minerio ? ' · minério de ferro' : o === Obj.Arbusto ? ' · arbusto' : o === Obj.Poco ? ' · poço' : '';
    return `${GROUND_NAMES[m.ground[i]!] ?? ''}${obj}`;
  }

  buildingName(state: SimState, plan: number): string {
    const p = this.local?.plans[plan];
    if (!p) return '';
    const fam = (id: number | undefined) => state.families.find((f) => f.id === id);
    const ownerOf = (b: { owner?: number } | undefined) => {
      const f = fam(b?.owner);
      return !f ? '' : f.lord ? ' · do senhor' : ` · dos ${f.name}`;
    };
    if (p.kind === 'armazem') return 'Feira e armazém do senhor';
    if (p.kind === 'solar') {
      const lord = state.families.find((f) => f.lord);
      return `Solar do senhor${lord ? ` · ${lord.money} moedas` : ''}`;
    }
    if (p.kind === 'cadeia') {
      const b = state.buildings.find((x) => x.plan === plan);
      const n = b ? state.civs.filter((c) => c.alive && c.jail?.building === b.id).length : 0;
      return `Cadeia do senhor${n > 0 ? ` · ${n} ${n === 1 ? 'preso' : 'presos'}` : ' · vazia'}`;
    }
    if (p.kind === 'taverna') {
      const b = state.buildings.find((x) => x.plan === plan);
      const n = b ? state.civs.filter((c) => c.alive && c.task?.action === 'lazer' && c.task.target === b.id).length : 0;
      return n > 0 ? `Taverna · ${n} ${n === 1 ? 'pessoa' : 'pessoas'}` : 'Taverna';
    }
    if (p.kind === 'capela') {
      const b = state.buildings.find((x) => x.plan === plan);
      return b?.mass ? `Capela · missa agora${b.mass.candles ? ', com velas' : ''}` : 'Capela';
    }
    if (p.kind === 'oficina') {
      const prof = this.data.profissao.get(p.profession ?? '');
      const b = state.buildings.find((x) => x.plan === plan);
      return (prof?.oficina ?? `Oficina (${prof?.nome ?? '?'})`) + ownerOf(b);
    }
    const b = state.buildings.find((x) => x.plan === plan);
    const first = b?.residents.map((id) => state.civs.find((c) => c.id === id)).find((c) => c);
    if (!first) return `Casa vazia${ownerOf(b)} · à venda ou para alugar`;
    const f = fam(first.family);
    const rent = f?.rent ? ' · de aluguel' : '';
    return `Casa dos ${f?.name ?? '?'}${rent} · móveis ${b?.comfort ?? 0}/${this.data.config.conforto.moveisPorCasa}`;
  }

  obraName(state: SimState, o: Obra): string {
    const f = state.families.find((x) => x.id === o.owner);
    const who = !f ? '' : f.lord ? ' do senhor' : ` dos ${f.name}`;
    const pct = Math.floor(Math.min(1, o.done / o.total) * 100);
    const missing = Object.entries(this.data.config.construcao.materiais)
      .map(([it, q]) => [it, q - (o.have[it] ?? 0)] as const)
      .filter(([, q]) => q > 0)
      .map(([it, q]) => `${q} ${(this.data.item.get(it)?.nome ?? it).toLowerCase()}`);
    const n = state.civs.filter((c) => c.alive && c.task?.action === 'construir' && c.task.target === o.id).length;
    return `Obra da casa${who} · ${pct}%${n > 0 ? ` · ${n} trabalhando` : ''}${missing.length ? ` · falta: ${missing.join(', ')}` : ''}`;
  }

  /** Lote vazio: estacas nos cantos. Obra: paredes de pedra subindo com o progresso, andaime e material. */
  private drawLots(g: CanvasRenderingContext2D, state: SimState, ox: number, oy: number, s: number, x0: number, y0: number, x1: number, y1: number): void {
    const lots = this.local?.lots ?? [];
    const px = (tx: number) => ox + tx * T * s;
    const py = (ty: number) => oy + ty * T * s;
    for (let i = 0; i < lots.length; i++) {
      const p = lots[i]!;
      if (p.x + p.w < x0 || p.x > x1 || p.y + p.h < y0 || p.y > y1) continue;
      if (state.buildings.some((b) => b.lot === i)) continue;
      const o = state.obras.find((q) => q.lot === i);
      if (!o) {
        g.fillStyle = '#7a5a32';
        for (const [cx, cy] of [[p.x, p.y], [p.x + p.w - 1, p.y], [p.x, p.y + p.h - 1], [p.x + p.w - 1, p.y + p.h - 1]] as const) {
          g.fillRect(px(cx) + 7 * s, py(cy) + 4 * s, 2 * s, 8 * s);
        }
        continue;
      }
      // Perímetro, em volta, a partir do canto de cima; a parte feita é pedra.
      const ring: [number, number][] = [];
      for (let x = p.x; x < p.x + p.w; x++) ring.push([x, p.y]);
      for (let y = p.y + 1; y < p.y + p.h; y++) ring.push([p.x + p.w - 1, y]);
      for (let x = p.x + p.w - 2; x >= p.x; x--) ring.push([x, p.y + p.h - 1]);
      for (let y = p.y + p.h - 2; y > p.y; y--) ring.push([p.x, y]);
      const walls = ring.filter(([x, y]) => !(x === p.door.x && y === p.door.y));
      const done = Math.round(Math.min(1, o.done / o.total) * walls.length);
      g.fillStyle = 'rgba(150,120,80,0.35)';
      g.fillRect(px(p.x + 1), py(p.y + 1), (p.w - 2) * T * s, (p.h - 2) * T * s);
      walls.forEach(([x, y], k) => {
        if (k < done) {
          g.fillStyle = '#8f877a';
          g.fillRect(px(x) + 1 * s, py(y) + 2 * s, 14 * s, 13 * s);
          g.fillStyle = '#b5ad9e';
          g.fillRect(px(x) + 2 * s, py(y) + 3 * s, 5 * s, 5 * s);
          g.fillRect(px(x) + 9 * s, py(y) + 9 * s, 5 * s, 5 * s);
          g.fillStyle = '#5c564c';
          g.fillRect(px(x) + 1 * s, py(y) + 8 * s, 14 * s, 1 * s);
        } else {
          g.fillStyle = '#9a6a36';
          g.fillRect(px(x) + 1 * s, py(y) + 6 * s, 14 * s, 3 * s);
          g.fillStyle = '#6a4420';
          g.fillRect(px(x) + 1 * s, py(y) + 9 * s, 14 * s, 1 * s);
        }
      });
      // Andaime nos cantos.
      g.fillStyle = '#8a5a2a';
      for (const [cx, cy] of [[p.x, p.y], [p.x + p.w - 1, p.y], [p.x, p.y + p.h - 1], [p.x + p.w - 1, p.y + p.h - 1]] as const) {
        g.fillRect(px(cx) + 1 * s, py(cy) - 6 * s, 2 * s, 20 * s);
        g.fillRect(px(cx) + 13 * s, py(cy) - 6 * s, 2 * s, 20 * s);
        g.fillRect(px(cx) + 1 * s, py(cy) - 2 * s, 14 * s, 2 * s);
      }
      // Material entregue, ao lado da porta.
      const mx = p.x + 1;
      const my = p.y + p.h - 2;
      if ((o.have.pedra ?? 0) > 0) g.drawImage(itemIcon('pedra'), px(mx), py(my), 8 * s, 8 * s);
      if ((o.have.tabua ?? 0) > 0) g.drawImage(itemIcon('tabua'), px(mx) + 8 * s, py(my), 8 * s, 8 * s);
    }
  }

  private lookFor(c: Civ): Look {
    const cloth = this.data.profissao.get(c.profession)?.cor ?? '#888888';
    let l = this.looks.get(c.id);
    if (!l || l.cloth !== cloth) {
      const povo = this.data.povo.get(c.povo);
      l = lookOf(c.id, c.sex, cloth, povo?.pele, povo?.cabelo);
      this.looks.set(c.id, l);
    }
    return l;
  }

  portraitLook(c: Civ): Look {
    return this.lookFor(c);
  }

  draw(state: SimState | undefined): void {
    const g = this.g;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#16191c';
    g.fillRect(0, 0, W, H);
    const m = this.local;
    if (!m || !state) return;
    const cfg = this.data.config;
    const season = seasonOf(state.tick, cfg) as Season;
    const progress = seasonProgress(state.tick, cfg);
    const key = `${season}:${Math.floor(progress * 10)}`;
    if (key !== this.groundKey || !this.ground) {
      this.ground = renderGround(m, season, progress);
      this.groundKey = key;
    }
    const s = this.scale;
    const tp = T * s;
    const ox = Math.round(W / 2 - this.cam.x * tp);
    const oy = Math.round(H / 2 - this.cam.y * tp);
    g.imageSmoothingEnabled = false;

    // Chão (só a parte visível).
    const x0 = Math.max(0, Math.floor(-ox / tp) - 1);
    const y0 = Math.max(0, Math.floor(-oy / tp) - 1);
    const x1 = Math.min(m.size, Math.ceil((W - ox) / tp) + 1);
    const y1 = Math.min(m.size, Math.ceil((H - oy) / tp) + 2);
    if (x1 > x0 && y1 > y0) {
      g.drawImage(this.ground, x0 * T, y0 * T, (x1 - x0) * T, (y1 - y0) * T, ox + x0 * tp, oy + y0 * tp, (x1 - x0) * tp, (y1 - y0) * tp);
    }

    this.drawLots(g, state, ox, oy, s, x0, y0, x1, y1);

    // Fogo nas lareiras das casas com lenha.
    const now = performance.now();
    for (const b of state.buildings) {
      if ((b.kind !== 'casa' && b.kind !== 'solar') || b.fuel <= 0) continue;
      const p = m.plans[b.plan];
      const f = p?.furniture.find((q) => q.k === 'lareira');
      if (!f || f.x < x0 || f.x > x1 || f.y < y0 || f.y > y1) continue;
      const flick = Math.floor(now / 140 + f.x) % 3;
      g.fillStyle = '#e0702c';
      g.fillRect(ox + (f.x * T + 5) * s, oy + (f.y * T + 7 - flick) * s, 6 * s, (5 + flick) * s);
      g.fillStyle = '#f2c94a';
      g.fillRect(ox + (f.x * T + 7) * s, oy + (f.y * T + 9 - flick) * s, 2 * s, (3 + flick) * s);
    }

    // Árvores e pessoas, ordenadas pela linha do chão (quem está mais embaixo fica na frente).
    type D = { y: number; draw: () => void };
    const list: D[] = [];
    const felled = new Set((here(state).felled ?? []).map((f) => f.i));
    for (let ty = y0; ty < y1; ty++) {
      for (let tx = x0; tx < x1; tx++) {
        const i = ty * m.size + tx;
        if (m.obj[i] !== Obj.Arvore) continue;
        const spr = treeSprite(Math.floor(hash(tx, ty, 33) * 6), season, felled.has(i));
        const dx = ox + ((tx + 0.5) * T - TREE_W / 2 + Math.floor(hash(tx, ty, 34) * 5) - 2) * s;
        const dy = oy + ((ty + 1) * T - TREE_H + 1) * s;
        list.push({ y: ty + 0.95, draw: () => g.drawImage(spr, dx, dy, TREE_W * s, TREE_H * s) });
      }
    }
    const labels: { x: number; y: number; text: string; sel: boolean }[] = [];
    let selBox: { x: number; y: number } | undefined;
    for (const c of state.civs) {
      // Quem está na estrada (carroceiro) não está no vilarejo.
      if (!c.alive || c.away !== undefined) continue;
      const p = this.civPosition(c);
      if (p.x < x0 - 1 || p.x > x1 + 1 || p.y < y0 - 1 || p.y > y1 + 1) continue;
      const step = c.task?.steps[c.task.i];
      const sleeping = step?.k === 'sleep';
      const working = step?.k === 'work';
      const walking = this.moving.has(c.id);
      let frame = 0;
      if (walking) frame = 1 + (Math.floor(now / 160 + c.id) % 2);
      else if (working) frame = Math.floor(now / 300 + c.id) % 2 ? 3 : 0;
      const dir: Dir = working && !walking ? 0 : this.dirs.get(c.id) ?? 0;
      const spr = pawnSprite(this.lookFor(c), dir, frame);
      const px = ox + (p.x * T - PAWN_W / 2) * s;
      const py = oy + (p.y * T + 6 - PAWN_H) * s;
      list.push({
        y: p.y + 0.4,
        draw: () => {
          g.fillStyle = 'rgba(20,25,10,0.3)';
          g.beginPath();
          g.ellipse(ox + p.x * T * s, oy + (p.y * T + 6) * s, 5 * s, 2 * s, 0, 0, Math.PI * 2);
          g.fill();
          if (sleeping) {
            g.save();
            g.translate(ox + p.x * T * s, oy + (p.y * T + 2) * s);
            g.rotate(-Math.PI / 2);
            g.drawImage(spr, -PAWN_H / 2 * s, -PAWN_W / 2 * s, PAWN_W * s, PAWN_H * s);
            g.restore();
          } else {
            g.drawImage(spr, px, py, PAWN_W * s, PAWN_H * s);
          }
          // O que leva nas mãos.
          const carried = Object.keys(c.carried).filter((k) => c.carried[k]! > 0);
          if (carried.length > 0 && !sleeping) {
            carried.sort((a, b) => c.carried[b]! - c.carried[a]! || (a < b ? -1 : 1));
            g.drawImage(itemIcon(carried[0]!), px + 4 * s, py + 9 * s, 8 * s, 8 * s);
          }
          const bubble = this.bubbleFor(c, sleeping);
          if (bubble) this.drawBubble(g, ox + p.x * T * s, oy + (p.y * T + 6 - PAWN_H) * s, s, bubble, now);
        },
      });
      if (c.id === this.selected) selBox = { x: px, y: py };
      if (this.cam.zoom >= 1.5 || c.id === this.selected || c.id === this.hovered) {
        labels.push({ x: ox + p.x * T * s, y: oy + (p.y * T + 7) * s, text: c.name.split(' ')[0]!, sel: c.id === this.selected });
      }
    }
    list.sort((a, b) => a.y - b.y);
    for (const d of list) d.draw();

    // Noite: escurece tudo, menos as casas com gente e fogo aceso.
    this.drawNight(state, ox, oy, tp);

    // Nomes, seleção e placas das construções (em pixels de tela, nítidos).
    const dpr = pixelRatio();
    if (selBox) {
      const L = 4 * s;
      const w = PAWN_W * s;
      const h = PAWN_H * s;
      g.fillStyle = '#ffd257';
      for (const [ax, ay, sx, sy] of [[selBox.x, selBox.y, 1, 1], [selBox.x + w, selBox.y, -1, 1], [selBox.x, selBox.y + h, 1, -1], [selBox.x + w, selBox.y + h, -1, -1]] as const) {
        g.fillRect(sx > 0 ? ax : ax - L, sy > 0 ? ay : ay - dpr * 2, L, dpr * 2);
        g.fillRect(sx > 0 ? ax : ax - dpr * 2, sy > 0 ? ay : ay - L, dpr * 2, L);
      }
    }
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.font = `600 ${Math.round(11 * dpr)}px system-ui, sans-serif`;
    for (const l of labels) {
      const w = g.measureText(l.text).width + 6 * dpr;
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(l.x - w / 2, l.y, w, 14 * dpr);
      g.fillStyle = l.sel ? '#ffd257' : '#f2efe6';
      g.fillText(l.text, l.x, l.y + 1.5 * dpr);
    }
    if (this.cam.zoom >= 1) {
      g.font = `italic 600 ${Math.round(12 * dpr)}px system-ui, sans-serif`;
      g.textBaseline = 'bottom';
      m.plans.forEach((p, n) => {
        if (p.kind === 'casa' && this.cam.zoom < 2) return;
        const text = this.buildingName(state, n);
        const x = ox + (p.x + p.w / 2) * tp;
        const y = oy + p.y * tp - 2 * dpr;
        if (x < -200 || x > W + 200 || y < -20 || y > H + 40) return;
        g.fillStyle = 'rgba(0,0,0,0.65)';
        g.fillText(text, x + dpr, y + dpr);
        g.fillStyle = p.kind === 'casa' ? '#e8dcc0' : '#f7e9c8';
        g.fillText(text, x, y);
      });
      // Obras: rótulo com o progresso, sempre (são raras e o jogador quer achá-las).
      for (const o of state.obras) {
        const p = m.lots?.[o.lot];
        if (!p) continue;
        const f = state.families.find((x) => x.id === o.owner);
        const text = `Obra${f ? (f.lord ? ' do senhor' : ` dos ${f.name}`) : ''} · ${Math.floor(Math.min(1, o.done / o.total) * 100)}%`;
        const x = ox + (p.x + p.w / 2) * tp;
        const y = oy + p.y * tp - 8 * s;
        g.fillStyle = 'rgba(0,0,0,0.65)';
        g.fillText(text, x + dpr, y + dpr);
        g.fillStyle = '#ffd890';
        g.fillText(text, x, y);
      }
    }
  }

  private bubbleFor(c: Civ, sleeping: boolean): string | undefined {
    if (c.crisis) return 'crise';
    if (sleeping) return 'zz';
    if (c.flags.fome_grave) return 'pao';
    if ((c.needs.sede ?? 1) < 0.15) return 'agua';
    if (c.disease && !c.disease.treated) return 'doente';
    if (c.flags.frio_grave) return 'frio';
    if (c.flags.trancado) return 'sabao';
    if (c.flags.abstinencia) return 'cerveja';
    return undefined;
  }

  private drawBubble(g: CanvasRenderingContext2D, cx: number, top: number, s: number, kind: string, now: number): void {
    const bob = Math.floor(now / 400) % 2;
    const x = cx + 2 * s;
    const y = top - (12 + bob) * s;
    if (kind === 'zz') {
      g.fillStyle = '#e8eef8';
      g.font = `bold ${Math.round(7 * s)}px monospace`;
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      g.fillText('z', x, y + 9 * s);
      g.fillText('z', x + 4 * s, y + 5 * s);
      return;
    }
    g.fillStyle = '#1c1712';
    g.fillRect(x, y, 12 * s, 11 * s);
    g.fillRect(x + 2 * s, y + 11 * s, 2 * s, 2 * s);
    g.fillStyle = '#f4f0e6';
    g.fillRect(x + s, y + s, 10 * s, 9 * s);
    g.fillRect(x + 2 * s, y + 10 * s, s, 2 * s);
    if (kind === 'crise') {
      g.fillStyle = '#e0483c';
      g.fillRect(x + 5 * s, y + 2 * s, 2 * s, 5 * s);
      g.fillRect(x + 5 * s, y + 8 * s, 2 * s, s);
    } else if (kind === 'doente') {
      g.fillStyle = '#4caf50';
      g.fillRect(x + 5 * s, y + 2 * s, 2 * s, 7 * s);
      g.fillRect(x + 2.5 * s, y + 4.5 * s, 7 * s, 2 * s);
    } else if (kind === 'frio') {
      g.fillStyle = '#6fa8dc';
      g.fillRect(x + 5.5 * s, y + 2 * s, s, 7 * s);
      g.fillRect(x + 2.5 * s, y + 5 * s, 7 * s, s);
      g.fillRect(x + 3.5 * s, y + 3 * s, s, s);
      g.fillRect(x + 7.5 * s, y + 7 * s, s, s);
    } else {
      g.drawImage(itemIcon(kind), x + 2 * s, y + 1.5 * s, 8 * s, 8 * s);
      g.fillStyle = '#e0483c';
      g.fillRect(x + 2 * s, y + 9 * s, 8 * s, s);
    }
  }

  private drawNight(state: SimState, ox: number, oy: number, tp: number): void {
    const cfg = this.data.config;
    const h = hourOf(state.tick, cfg);
    const wake = cfg.tempo.horaAcordar;
    const sleep = cfg.tempo.horaDormir;
    const ramp = 0.05;
    let a = 0;
    if (h < wake - ramp || h >= sleep + ramp) a = 1;
    else if (h < wake) a = (wake - h) / ramp;
    else if (h >= sleep) a = (h - sleep) / ramp;
    else if (h > sleep - ramp) a = 0.25 * (1 - (sleep - h) / ramp);
    if (a <= 0) return;
    const W = this.canvas.width;
    const H = this.canvas.height;
    if (this.dark.width !== W || this.dark.height !== H) {
      this.dark.width = W;
      this.dark.height = H;
    }
    const d = this.dark.getContext('2d')!;
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W, H);
    d.fillStyle = `rgba(10,14,40,${0.72 * a})`;
    d.fillRect(0, 0, W, H);
    // Luz das casas com gente em casa e fogo aceso.
    d.globalCompositeOperation = 'destination-out';
    const m = this.local!;
    for (const b of state.buildings) {
      const p = m.plans[b.plan];
      if (!p) continue;
      const lit = (b.kind !== 'casa' && b.kind !== 'solar') ? false : b.fuel > 0 || b.residents.length > 0;
      if (!lit) continue;
      const cx = ox + (p.x + p.w / 2) * tp;
      const cy = oy + (p.y + p.h / 2) * tp;
      const r = Math.max(p.w, p.h) * tp * 0.7;
      const grad = d.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      grad.addColorStop(0, `rgba(0,0,0,${b.fuel > 0 ? 0.85 : 0.5})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      d.fillStyle = grad;
      d.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    d.globalCompositeOperation = 'source-over';
    const g = this.g;
    g.drawImage(this.dark, 0, 0);
    // Um toque quente sobre as casas aquecidas.
    g.globalCompositeOperation = 'lighter';
    for (const b of state.buildings) {
      if ((b.kind !== 'casa' && b.kind !== 'solar') || b.fuel <= 0) continue;
      const p = m.plans[b.plan];
      if (!p) continue;
      g.fillStyle = `rgba(90,50,10,${0.25 * a})`;
      g.fillRect(ox + (p.x + 1) * tp, oy + (p.y + 1) * tp, (p.w - 2) * tp, (p.h - 2) * tp);
    }
    g.globalCompositeOperation = 'source-over';
  }
}
