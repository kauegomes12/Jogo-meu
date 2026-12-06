/** Mapa do mundo em Canvas 2D: terreno pré-renderizado e a área do vilarejo, com zoom e arraste. */
import { pixelRatio } from './screen';
import type { SimState } from '../engine/types';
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

export class WorldView {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private terrain: HTMLCanvasElement | undefined;
  private world: WorldMsg | undefined;
  cam: Camera = { x: 256, y: 256, zoom: 2 };
  constructor(canvas: HTMLCanvasElement) {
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
    const dpr = pixelRatio();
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

    // Área do vilarejo (o mapa de perto).
    const s = state.settlements[0];
    if (s && this.world) {
      const half = (this.world.local.size * this.world.local.escala) / 2;
      g.lineWidth = 2 / z;
      g.strokeStyle = '#ffd257';
      g.strokeRect(s.x + 0.5 - half, s.y + 0.5 - half, half * 2, half * 2);
    }

    // Nome do vilarejo.
    if (s) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      const sx = ox + (s.x + 0.5) * z;
      const sy = oy + (s.y - (this.world?.local.size ?? 0) * (this.world?.local.escala ?? 0) / 2 - 2) * z;
      g.font = `${Math.round(13 * dpr)}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = '#000a';
      g.fillText(s.name, sx + dpr, sy + dpr);
      g.fillStyle = '#fff';
      g.fillText(s.name, sx, sy);
    }
  }
}
