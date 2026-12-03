/** Mapa em Canvas 2D: terreno pré-renderizado, construções e pessoas, com zoom e arraste. */
import type { GameData } from '../engine/data/load';
import type { Civ, SimState } from '../engine/types';
import { BIOME_NAMES, type BiomeId } from '../engine/world';
import type { WorldMsg } from '../worker/protocol';

const BIOME_COLORS: Record<number, [number, number, number]> = {
  0: [52, 98, 150],
  1: [226, 210, 150],
  2: [150, 192, 98],
  3: [196, 190, 120],
  4: [58, 112, 56],
  5: [150, 134, 100],
  6: [110, 106, 106],
};

export interface Camera {
  x: number;
  y: number;
  /** Pixels por tile. */
  zoom: number;
}

export class MapView {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private terrain: HTMLCanvasElement | undefined;
  private world: WorldMsg | undefined;
  cam: Camera = { x: 256, y: 256, zoom: 8 };
  selected: number | undefined;
  /** Posições anteriores e atuais, para interpolar entre snapshots. */
  private prev = new Map<number, { x: number; y: number }>();
  private cur = new Map<number, { x: number; y: number }>();
  private snapAt = 0;
  private snapInterval = 100;

  constructor(canvas: HTMLCanvasElement, private data: GameData) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d')!;
  }

  setWorld(w: WorldMsg): void {
    this.world = w;
    const c = document.createElement('canvas');
    c.width = w.width;
    c.height = w.height;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w.width, w.height);
    for (let i = 0; i < w.biome.length; i++) {
      let [r, gg, b] = BIOME_COLORS[w.biome[i]!] ?? [255, 0, 255];
      // Sombreado leve em xadrez para dar textura; jazidas de minério mais escuras e avermelhadas.
      const x = i % w.width;
      const y = (i / w.width) | 0;
      const shade = ((x * 7 + y * 13) % 5) - 2;
      r += shade * 2;
      gg += shade * 2;
      b += shade * 2;
      if (w.ore[i]) {
        r = r * 0.75 + 30;
        gg *= 0.62;
        b *= 0.55;
      }
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = gg;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    this.terrain = c;
  }

  onSnapshot(state: SimState): void {
    const now = performance.now();
    this.snapInterval = Math.min(500, Math.max(16, now - this.snapAt));
    this.snapAt = now;
    this.prev = this.cur;
    this.cur = new Map();
    for (const c of state.civs) this.cur.set(c.id, { x: c.x, y: c.y });
  }

  centerOn(x: number, y: number): void {
    this.cam.x = x;
    this.cam.y = y;
  }

  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
  }

  screenToWorld(px: number, py: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: this.cam.x + (px - r.left - r.width / 2) / this.cam.zoom,
      y: this.cam.y + (py - r.top - r.height / 2) / this.cam.zoom,
    };
  }

  zoomAt(px: number, py: number, factor: number): void {
    const before = this.screenToWorld(px, py);
    this.cam.zoom = Math.min(48, Math.max(1, this.cam.zoom * factor));
    const after = this.screenToWorld(px, py);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
  }

  /** Desvio visual fixo por pessoa, para quem está no mesmo lugar não ficar empilhado. */
  private jitter(id: number): { dx: number; dy: number } {
    const h = Math.imul(id, 2654435761) >>> 0;
    return { dx: ((h & 0xff) / 255 - 0.5) * 0.6, dy: (((h >>> 8) & 0xff) / 255 - 0.5) * 0.6 };
  }

  civPosition(c: Civ): { x: number; y: number } {
    const cur = this.cur.get(c.id) ?? c;
    const prev = this.prev.get(c.id) ?? cur;
    const a = Math.min(1, (performance.now() - this.snapAt) / this.snapInterval);
    const j = this.jitter(c.id);
    return { x: prev.x + (cur.x - prev.x) * a + j.dx, y: prev.y + (cur.y - prev.y) * a + j.dy };
  }

  pickCiv(state: SimState, px: number, py: number): number | undefined {
    const p = this.screenToWorld(px, py);
    let best: number | undefined;
    let bestD = Math.max(0.6, 10 / this.cam.zoom);
    for (const c of state.civs) {
      if (!c.alive) continue;
      const q = this.civPosition(c);
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = c.id;
      }
    }
    return best;
  }

  tileName(px: number, py: number): string {
    if (!this.world) return '';
    const p = this.screenToWorld(px, py);
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= this.world.width || y >= this.world.height) return '';
    const i = y * this.world.width + x;
    const ore = this.world.ore[i] ? ' · minério' : '';
    return `(${x}, ${y}) ${BIOME_NAMES[this.world.biome[i] as BiomeId]}${ore}`;
  }

  draw(state: SimState | undefined): void {
    const g = this.g;
    const dpr = window.devicePixelRatio || 1;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#0e1a24';
    g.fillRect(0, 0, W, H);
    if (!this.terrain || !state) return;
    const z = this.cam.zoom * dpr;
    const ox = W / 2 - this.cam.x * z;
    const oy = H / 2 - this.cam.y * z;
    g.setTransform(z, 0, 0, z, ox, oy);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.terrain, 0, 0);

    // Construções.
    const s = state.settlements[0];
    for (const b of state.buildings) {
      if (b.kind === 'armazem') {
        g.fillStyle = '#6b3f1d';
        g.fillRect(b.x - 0.25, b.y - 0.25, 1.5, 1.5);
        g.fillStyle = '#e3b341';
        g.fillRect(b.x + 0.2, b.y + 0.2, 0.6, 0.6);
      } else if (b.kind === 'oficina') {
        const p = this.data.profissao.get(b.profession ?? '');
        g.fillStyle = '#3b3027';
        g.fillRect(b.x + 0.05, b.y + 0.05, 0.9, 0.9);
        g.fillStyle = p?.cor ?? '#888';
        g.fillRect(b.x + 0.2, b.y + 0.2, 0.6, 0.6);
      } else {
        g.fillStyle = b.fuel > 0 ? '#b5835a' : '#7d6a5c';
        g.fillRect(b.x + 0.15, b.y + 0.25, 0.7, 0.6);
        g.fillStyle = '#5a2e1e';
        g.beginPath();
        g.moveTo(b.x + 0.05, b.y + 0.3);
        g.lineTo(b.x + 0.5, b.y + 0.02);
        g.lineTo(b.x + 0.95, b.y + 0.3);
        g.fill();
      }
    }

    // Pessoas.
    const r = Math.max(0.12, Math.min(0.28, 2.5 / this.cam.zoom));
    let selectedPos: { x: number; y: number } | undefined;
    for (const c of state.civs) {
      if (!c.alive) continue;
      const p = this.civPosition(c);
      g.fillStyle = this.data.profissao.get(c.profession)?.cor ?? '#fff';
      g.beginPath();
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      g.fill();
      if (this.cam.zoom >= 10) {
        g.lineWidth = 0.04;
        g.strokeStyle = '#000a';
        g.stroke();
      }
      if (c.id === this.selected) selectedPos = p;
    }
    if (selectedPos) {
      g.lineWidth = 2 / z;
      g.strokeStyle = '#fff';
      g.beginPath();
      g.arc(selectedPos.x, selectedPos.y, r + 4 / z, 0, Math.PI * 2);
      g.stroke();
    }

    // Nome do vilarejo.
    if (s) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      const sx = ox + (s.x + 0.5) * z;
      const sy = oy + (s.y - 7) * z;
      g.font = `${Math.round(13 * dpr)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = '#000a';
      g.fillText(s.name, sx + dpr, sy + dpr);
      g.fillStyle = '#fff';
      g.fillText(s.name, sx, sy);
    }
  }
}
