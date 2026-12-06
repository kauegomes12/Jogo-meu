/**
 * Mapa do mundo em Canvas 2D: terreno pré-renderizado, território de cada reino, vilarejos
 * (nome, moradores, capital) e a área do vilarejo visto. Tocar num vilarejo entra nele.
 */
import { pixelRatio } from './screen';
import type { Settlement, SimState } from '../engine/types';
import { population, realmColor, viewedId } from './viewed';
import { BIOME_NAMES, type BiomeId } from '../engine/world';
import type { RoadLine, WorldMsg } from '../worker/protocol';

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
  private borders: HTMLCanvasElement | undefined;
  private bordersKey = '';
  private roads: RoadLine[] = [];
  cam: Camera = { x: 256, y: 256, zoom: 2 };
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d')!;
  }

  /** Território novo (vem do worker quando muda). */
  setTerritory(t: Int32Array): void {
    if (!this.world) return;
    this.world.territory = t;
    this.borders = undefined;
  }

  /** Caminhos entre vilarejos (vêm do worker quando mudam). */
  setRoads(roads: RoadLine[]): void {
    this.roads = roads;
  }

  /** Ponto do caminho a uma fração `f` (0 = vilarejo de menor id, 1 = o de maior). */
  private pointOn(r: RoadLine, f: number): { x: number; y: number } {
    const W = this.world?.width ?? 1;
    const n = r.path.length - 1;
    const at = Math.max(0, Math.min(n, f * n));
    const i = Math.floor(at);
    const j = Math.min(n, i + 1);
    const t = at - i;
    const p = r.path[i]!;
    const q = r.path[j]!;
    return { x: ((p % W) * (1 - t) + (q % W) * t) + 0.5, y: (((p / W) | 0) * (1 - t) + ((q / W) | 0) * t) + 0.5 };
  }

  /** Trilhas (finas, tracejadas), estradas (largas) e rotas de barco (pontilhadas, azuis). */
  private drawRoads(g: CanvasRenderingContext2D, z: number, dpr: number): void {
    const W = this.world?.width ?? 1;
    const px = (n: number) => (n * dpr) / z;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const r of this.roads) {
      if (r.path.length < 2) continue;
      g.beginPath();
      r.path.forEach((p, k) => (k === 0 ? g.moveTo((p % W) + 0.5, ((p / W) | 0) + 0.5) : g.lineTo((p % W) + 0.5, ((p / W) | 0) + 0.5)));
      if (r.boat) {
        g.setLineDash([px(2), px(5)]);
        g.lineWidth = px(1.5);
        g.strokeStyle = '#bfe3ffcc';
      } else if (r.road) {
        g.setLineDash([]);
        g.lineWidth = px(4.5);
        g.strokeStyle = '#3a2a18cc';
        g.stroke();
        g.lineWidth = px(2.5);
        g.strokeStyle = '#e2c48a';
      } else {
        g.setLineDash([px(4), px(3)]);
        g.lineWidth = px(1.5);
        g.strokeStyle = '#5a3c1ee6';
      }
      g.stroke();
    }
    g.setLineDash([]);
  }

  /** Carroças na estrada: quadradinho marrom (compra) ou dourado (tributo), sobre o caminho. */
  private drawCarts(g: CanvasRenderingContext2D, state: SimState, ox: number, oy: number, z: number, dpr: number): void {
    for (const c of state.carts) {
      const a = Math.min(c.home, c.dest);
      const r = this.roads.find((x) => x.a === a && x.b === Math.max(c.home, c.dest));
      if (!r) continue;
      const f = Math.min(1, Math.max(0, (state.tick - c.start) / Math.max(1, c.arrive - c.start)));
      // Fração a partir de casa: na ida vai de 0 a 1; na volta, de 1 a 0.
      const fromHome = c.leg === 'ida' ? f : 1 - f;
      const p = this.pointOn(r, c.home === a ? fromHome : 1 - fromHome);
      const sx = ox + p.x * z;
      const sy = oy + p.y * z;
      const m = 3 * dpr;
      g.fillStyle = '#000c';
      g.fillRect(sx - m - dpr, sy - m - dpr, 2 * m + 2 * dpr, 2 * m + 2 * dpr);
      g.fillStyle = c.kind === 'tributo' ? '#ffd257' : '#a8743a';
      g.fillRect(sx - m, sy - m, 2 * m, 2 * m);
    }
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
    this.borders = undefined;
    this.bordersKey = '';
  }

  /** Território pintado com a cor do reino (fraco por dentro, forte na fronteira). */
  private territoryLayer(state: SimState): HTMLCanvasElement | undefined {
    const w = this.world;
    if (!w) return undefined;
    const key = state.realms.map((r) => r.id).join(',');
    if (this.borders && key === this.bordersKey) return this.borders;
    const c = document.createElement('canvas');
    c.width = w.width;
    c.height = w.height;
    const g = c.getContext('2d')!;
    const img = g.createImageData(w.width, w.height);
    const t = w.territory;
    for (let y = 0; y < w.height; y++) {
      for (let x = 0; x < w.width; x++) {
        const i = y * w.width + x;
        const r = t[i]!;
        if (!r) continue;
        const edge = (x > 0 && t[i - 1] !== r) || (x < w.width - 1 && t[i + 1] !== r) || (y > 0 && t[i - w.width] !== r) || (y < w.height - 1 && t[i + w.width] !== r);
        const [cr, cg, cb] = realmColor(state, r);
        img.data[i * 4] = cr;
        img.data[i * 4 + 1] = cg;
        img.data[i * 4 + 2] = cb;
        img.data[i * 4 + 3] = edge ? 230 : 60;
      }
    }
    g.putImageData(img, 0, 0);
    this.borders = c;
    this.bordersKey = key;
    return c;
  }

  /** Vilarejo sob o ponto (ou perto dele), para entrar nele com um toque. */
  pickVillage(state: SimState, px: number, py: number, touch = false): Settlement | undefined {
    const p = this.screenToWorld(px, py);
    const reach = Math.max((this.world?.villageSpan ?? 8) / 2, (touch ? 28 : 16) / this.cam.zoom);
    let best: Settlement | undefined;
    let bestD = reach;
    for (const s of state.settlements) {
      if (s.ruin !== undefined) continue;
      const d = Math.max(Math.abs(s.x + 0.5 - p.x), Math.abs(s.y + 0.5 - p.y));
      if (d <= bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  /** Enquadra todos os vilarejos (com a área de cada um) na tela. */
  fitVillages(state: SimState): void {
    const alive = state.settlements.filter((s) => s.ruin === undefined);
    if (alive.length === 0) return;
    const pad = (this.world?.villageSpan ?? 16) * 1.5;
    const xs = alive.map((s) => s.x);
    const ys = alive.map((s) => s.y);
    const x0 = Math.min(...xs) - pad;
    const x1 = Math.max(...xs) + pad;
    const y0 = Math.min(...ys) - pad;
    const y1 = Math.max(...ys) + pad;
    const r = this.canvas.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    this.cam.zoom = Math.min(48, Math.max(1, Math.min(r.width / (x1 - x0), r.height / (y1 - y0))));
    this.cam.x = (x0 + x1) / 2;
    this.cam.y = (y0 + y1) / 2;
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

  tileName(px: number, py: number, state?: SimState): string {
    if (!this.world) return '';
    if (state) {
      const v = this.pickVillage(state, px, py);
      if (v) return `${v.name} · ${population(v)} moradores · ${state.realms.find((r) => r.id === v.realm)?.name ?? ''} — clique para entrar`;
    }
    const p = this.screenToWorld(px, py);
    const ruin = state?.settlements.find((s) => s.ruin !== undefined && Math.abs(s.x + 0.5 - p.x) <= 4 && Math.abs(s.y + 0.5 - p.y) <= 4);
    if (ruin) return `Ruínas de ${ruin.name} — vilarejo abandonado`;
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= this.world.width || y >= this.world.height) return '';
    const i = y * this.world.width + x;
    const ore = this.world.ore[i] ? ' · minério' : '';
    const realm = state?.realms.find((r) => r.id === this.world!.territory[i]);
    return `(${x}, ${y}) ${BIOME_NAMES[this.world.biome[i] as BiomeId]}${ore}${realm ? ` · ${realm.name}` : ' · terra de ninguém'}`;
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

    const layer = this.territoryLayer(state);
    if (layer) g.drawImage(layer, 0, 0);
    this.drawRoads(g, z, dpr);

    // Área do vilarejo visto (o mapa de perto).
    const span = this.world?.villageSpan ?? 0;
    const cur = state.settlements.find((s) => s.id === viewedId());
    if (cur) {
      g.lineWidth = 2 / z;
      g.strokeStyle = '#ffd257';
      g.strokeRect(cur.x + 0.5 - span / 2, cur.y + 0.5 - span / 2, span, span);
    }

    // Vilarejos: marca na cor do reino (coroa na capital), nome e moradores.
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.drawCarts(g, state, ox, oy, z, dpr);
    const fs = Math.round(12 * dpr);
    g.textAlign = 'center';
    const order = [...state.settlements.filter((s) => s.ruin !== undefined), ...state.settlements.filter((s) => s.ruin === undefined)];
    for (const s of order) {
      const sx = ox + (s.x + 0.5) * z;
      const sy = oy + (s.y + 0.5) * z;
      if (s.ruin !== undefined) {
        // Ruína: marca cinza, pequena, com o nome apagado (um vilarejo vivo no mesmo lugar fica por cima).
        const m = 3 * dpr;
        g.fillStyle = '#000a';
        g.fillRect(sx - m - dpr, sy - m - dpr, 2 * m + 2 * dpr, 2 * m + 2 * dpr);
        g.fillStyle = '#8a8478';
        g.fillRect(sx - m, sy - m, 2 * m, 2 * m);
        if (state.settlements.some((o) => o.ruin === undefined && Math.abs(o.x - s.x) < 8 && Math.abs(o.y - s.y) < 8)) continue;
        g.font = `italic ${Math.round(11 * dpr)}px system-ui, sans-serif`;
        g.fillStyle = '#000b';
        g.fillText(`ruínas de ${s.name}`, sx + dpr, sy - m - 4 * dpr + dpr);
        g.fillStyle = '#c8c0b0';
        g.fillText(`ruínas de ${s.name}`, sx, sy - m - 4 * dpr);
        continue;
      }
      const capital = state.realms.some((r) => r.capital === s.id && r.end === undefined);
      const [r, gg, b] = realmColor(state, s.realm);
      const m = (capital ? 7 : 5) * dpr;
      g.fillStyle = '#000c';
      g.fillRect(sx - m - dpr, sy - m - dpr, 2 * m + 2 * dpr, 2 * m + 2 * dpr);
      g.fillStyle = `rgb(${r},${gg},${b})`;
      g.fillRect(sx - m, sy - m, 2 * m, 2 * m);
      if (capital) {
        g.fillStyle = '#ffd257';
        g.font = `${Math.round(11 * dpr)}px system-ui, sans-serif`;
        g.fillText('♛', sx, sy + 4 * dpr);
      }
      const label = `${s.name} · ${population(s)}`;
      const ly = sy - m - 5 * dpr;
      g.font = `${s.id === viewedId() ? 'bold ' : ''}${fs}px system-ui, sans-serif`;
      g.fillStyle = '#000b';
      g.fillText(label, sx + dpr, ly + dpr);
      g.fillStyle = s.id === viewedId() ? '#ffd257' : '#fff';
      g.fillText(label, sx, ly);
    }
  }
}
