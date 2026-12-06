/**
 * Pixel art própria, gerada por código: terreno, construções, móveis, árvores, pessoas e ícones.
 * Tudo em 16 px por tile; a câmera amplia sem suavizar. Nada aqui afeta a simulação.
 */
import { Chao, Obj, type BuildingPlan, type Furniture } from '../engine/local';

export const T = 16;

type RGB = [number, number, number];

export function hash(x: number, y: number, s = 0): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const css = (c: RGB, a = 1) => (a === 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const shade = (h: string, f: number): string => {
  const c = hex(h);
  return css([Math.min(255, c[0] * f), Math.min(255, c[1] * f), Math.min(255, c[2] * f)]);
};

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string): void {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
}

/** Sprite em texto: cada letra é uma cor da paleta; "." é transparente. */
function sprite(g: CanvasRenderingContext2D, rows: readonly string[], pal: Record<string, string>, x: number, y: number): void {
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j]!;
    for (let i = 0; i < row.length; i++) {
      const col = pal[row[i]!];
      if (col) rect(g, x + i, y + j, 1, 1, col);
    }
  }
}

/** Contorno escuro de 1 px em volta do que não é transparente (o "jeito" de pixel art). */
function outline(c: HTMLCanvasElement, col: RGB = [28, 22, 16]): void {
  const g = c.getContext('2d')!;
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const W = c.width;
  const H = c.height;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3]! > 0;
  const add: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (solid(x, y)) continue;
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) add.push(y * W + x);
  }
  for (const i of add) {
    d[i * 4] = col[0];
    d[i * 4 + 1] = col[1];
    d[i * 4 + 2] = col[2];
    d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

// =====================================================================
// Terreno
// =====================================================================

export type Season = 'primavera' | 'verao' | 'outono' | 'inverno';

const GROUND: Record<string, Record<Season | 'all', RGB[]> | undefined> = {};
function pal(spring: string[], autumn?: string[], winter?: string[]): Record<Season | 'all', RGB[]> {
  const s = spring.map(hex);
  return { all: s, primavera: s, verao: s, outono: (autumn ?? spring).map(hex), inverno: (winter ?? spring).map(hex) };
}
GROUND[Chao.Grama] = pal(['#6c9347', '#638942', '#73994c', '#5f8540'], ['#8a8f45', '#7e8640', '#94964c', '#76803c'], ['#c9d2cf', '#bcc6c3', '#d6ddda', '#aab6ad']);
GROUND[Chao.Fertil] = pal(['#5b8239', '#557a35', '#61883e', '#4f7232'], ['#76803a', '#6c7634', '#808a40', '#647030'], ['#c2ccc6', '#b4beb9', '#cfd7d2', '#a3ae9f']);
GROUND[Chao.Mata] = pal(['#4b6e33', '#456630', '#52753a', '#3f5e2c'], ['#5e6a33', '#56612f', '#667237', '#4f5a2b'], ['#a9b6ad', '#9caa9f', '#b5c1b8', '#8d9b8c']);
GROUND[Chao.Areia] = pal(['#d6bf8a', '#cdb47e', '#dcc795', '#c9b07a']);
GROUND[Chao.Pedra] = pal(['#8c8a7e', '#828075', '#959386', '#7a786d'], undefined, ['#b9bcb6', '#adb0aa', '#c4c7c1', '#a0a39d']);
GROUND[Chao.Penhasco] = pal(['#5d5a55', '#56534e', '#64615b']);
GROUND[Chao.Agua] = pal(['#3a6ca2', '#376799', '#3d70a8'], undefined, ['#7fa7c9', '#79a0c2', '#86aed0']);
GROUND[Chao.Rua] = pal(['#8a6a44', '#816240', '#93734c', '#7a5c3b'], undefined, ['#b5a58e', '#a99985', '#c0b19b', '#9e8f7c']);
const NATURAL = new Set<number>([Chao.Grama, Chao.Fertil, Chao.Mata, Chao.Areia, Chao.Pedra, Chao.Rua]);

export interface GroundInput {
  size: number;
  ground: Uint8Array;
  obj: Uint8Array;
  plans: BuildingPlan[];
}

/** Estágio das lavouras pela estação: 0 terra, 1 broto, 2 verde, 3 maduro. */
function cropStage(season: Season, progress: number): number {
  if (season === 'inverno') return 0;
  if (season === 'primavera') return progress < 0.3 ? 0 : 1;
  if (season === 'verao') return progress < 0.5 ? 2 : 3;
  return progress < 0.6 ? 3 : 0;
}

/**
 * Desenha o chão do mapa local inteiro (16 px por tile), com rochas, arbustos, paredes e móveis.
 * As árvores ficam de fora: são desenhadas a cada quadro, por cima das pessoas que passam atrás.
 */
export function renderGround(m: GroundInput, season: Season, progress: number): HTMLCanvasElement {
  const L = m.size;
  const W = L * T;
  const [c, g] = canvas(W, W);
  const img = g.createImageData(W, W);
  const d = img.data;
  const stage = cropStage(season, progress);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= L || y >= L ? -1 : m.ground[y * L + x]!);

  for (let ty = 0; ty < L; ty++) {
    for (let tx = 0; tx < L; tx++) {
      const gt = m.ground[ty * L + tx]!;
      for (let j = 0; j < T; j++) {
        for (let i = 0; i < T; i++) {
          const px = tx * T + i;
          const py = ty * T + j;
          let type = gt;
          // Bordas suaves entre terrenos naturais: perto da borda, às vezes usa a cor do vizinho.
          if (NATURAL.has(gt)) {
            const r = hash(px, py, 77);
            const pick = (nx: number, ny: number, dist: number) => {
              const n = at(nx, ny);
              if (n >= 0 && n !== gt && NATURAL.has(n) && r < (4 - dist) / 9) type = n;
            };
            if (i < 4) pick(tx - 1, ty, i);
            else if (i > 11) pick(tx + 1, ty, 15 - i);
            if (j < 4) pick(tx, ty - 1, j);
            else if (j > 11) pick(tx, ty + 1, 15 - j);
          }
          let col: RGB;
          const p = GROUND[type];
          if (p) {
            const arr = p[season];
            const v = type === Chao.Agua ? hash(px >> 2, py, 5) : hash(px >> 1, py >> 1, 1) * 0.6 + hash(px, py, 2) * 0.4;
            col = arr[Math.floor(v * arr.length) % arr.length]!;
          } else if (type === Chao.Lavoura) {
            col = cropPixel(i, j, px, py, stage, season);
          } else if (type === Chao.Piso || type === Chao.Porta) {
            const plank = Math.floor(py / 4);
            const seam = py % 4 === 3 || (px + plank * 7) % 16 === 0;
            col = seam ? [106, 74, 44] : plank % 2 ? [154, 111, 69] : [162, 119, 75];
          } else {
            col = [122, 82, 48];
          }
          // Margem molhada perto da água.
          if (type !== Chao.Agua && (at(tx - 1, ty) === Chao.Agua && i < 2 || at(tx + 1, ty) === Chao.Agua && i > 13 ||
              at(tx, ty - 1) === Chao.Agua && j < 2 || at(tx, ty + 1) === Chao.Agua && j > 13)) {
            col = mix(col, [70, 60, 40], 0.35);
          }
          const k = (py * W + px) * 4;
          d[k] = col[0];
          d[k + 1] = col[1];
          d[k + 2] = col[2];
          d[k + 3] = 255;
        }
      }
    }
  }
  g.putImageData(img, 0, 0);

  // Detalhes por cima.
  const wallKind = new Int16Array(L * L).fill(-1);
  m.plans.forEach((p, n) => {
    for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) wallKind[y * L + x] = n;
  });
  for (let ty = 0; ty < L; ty++) {
    for (let tx = 0; tx < L; tx++) {
      const i = ty * L + tx;
      const gt = m.ground[i]!;
      const X = tx * T;
      const Y = ty * T;
      if (gt === Chao.Grama || gt === Chao.Fertil || gt === Chao.Mata) grassDetail(g, tx, ty, season);
      if (gt === Chao.Rua && hash(tx, ty, 18) < 0.5) rect(g, X + Math.floor(hash(tx, ty, 19) * 13) + 1, Y + Math.floor(hash(tx, ty, 20) * 13) + 1, 2, 1, season === 'inverno' ? '#d8d0c4' : '#a68b66');
      if (gt === Chao.Agua) {
        for (let n = 0; n < 2; n++) rect(g, X + Math.floor(hash(tx, ty, 21 + n) * 10), Y + Math.floor(hash(tx, ty, 23 + n) * 14), 4, 1, season === 'inverno' ? '#b9d2e6' : '#6d9bd0');
      }
      if (gt === Chao.Penhasco) cliffDetail(g, tx, ty, at(tx, ty + 1) !== Chao.Penhasco);
      if (gt === Chao.Parede) {
        const plan = m.plans[wallKind[i]!];
        wall(g, tx, ty, plan?.kind ?? 'casa', (x, y) => at(x, y) === Chao.Parede, season);
      }
      if (gt === Chao.Porta) door(g, X, Y, at(tx, ty - 1) === Chao.Parede || at(tx, ty + 1) === Chao.Parede);
      const o = m.obj[i];
      if (o === Obj.Rocha || o === Obj.Minerio) drawRock(g, X + 8, Y + 14, o === Obj.Minerio, hash(tx, ty, 40), season);
      if (o === Obj.Arbusto) drawBush(g, X + 8, Y + 12, hash(tx, ty, 41), season);
      if (o === Obj.Poco) drawWell(g, X, Y, season);
    }
  }
  for (const p of m.plans) for (const f of p.furniture) drawFurniture(g, f, p);
  return c;
}

function cropPixel(i: number, j: number, px: number, py: number, stage: number, season: Season): RGB {
  const soil: RGB = (j % 4) < 2 ? [107, 74, 46] : [92, 63, 39];
  if (season === 'inverno') return mix(soil, [205, 210, 205], hash(px, py, 9) < 0.55 ? 0.8 : 0.3);
  if (stage === 0) return hash(px, py, 8) < 0.1 ? [124, 90, 58] : soil;
  const row = j % 4;
  const stalk = i % 2 === 0;
  if (stage === 1) return row === 1 && stalk && hash(px, py, 6) < 0.6 ? [110, 160, 70] : soil;
  if (row >= 2 && !stalk) return soil;
  const tip = row === 0;
  if (stage === 2) return tip ? [120, 170, 76] : hash(px, py, 7) < 0.5 ? [86, 136, 58] : [98, 148, 62];
  return tip ? [236, 210, 122] : hash(px, py, 7) < 0.5 ? [217, 184, 74] : [196, 162, 58];
}

function grassDetail(g: CanvasRenderingContext2D, tx: number, ty: number, season: Season): void {
  const X = tx * T;
  const Y = ty * T;
  if (hash(tx, ty, 11) < 0.35) {
    const x = X + Math.floor(hash(tx, ty, 12) * 12) + 2;
    const y = Y + Math.floor(hash(tx, ty, 13) * 12) + 2;
    const dark = season === 'inverno' ? '#8f9c92' : season === 'outono' ? '#6a6a2e' : '#46652b';
    const light = season === 'inverno' ? '#e8eeec' : season === 'outono' ? '#a9a24f' : '#7aa352';
    rect(g, x, y, 1, 2, dark);
    rect(g, x + 2, y, 1, 2, dark);
    rect(g, x + 1, y - 1, 1, 3, light);
  }
  if (season !== 'inverno' && hash(tx, ty, 14) < (season === 'primavera' ? 0.1 : 0.04)) {
    const x = X + Math.floor(hash(tx, ty, 15) * 12) + 2;
    const y = Y + Math.floor(hash(tx, ty, 16) * 12) + 2;
    const fc = ['#e8e0d0', '#e6c84a', '#c86a8a', '#8a8ae0'][Math.floor(hash(tx, ty, 17) * 4)]!;
    rect(g, x, y, 1, 1, fc);
    rect(g, x + 3, y + 2, 1, 1, fc);
  }
}

function cliffDetail(g: CanvasRenderingContext2D, tx: number, ty: number, front: boolean): void {
  const X = tx * T;
  const Y = ty * T;
  for (let n = 0; n < 3; n++) {
    rect(g, X + Math.floor(hash(tx, ty, 50 + n) * 12), Y + Math.floor(hash(tx, ty, 60 + n) * 10), 4, 1, '#77736c');
  }
  if (front) {
    rect(g, X, Y + 10, T, 6, '#45423e');
    rect(g, X, Y + 10, T, 1, '#2e2c29');
  }
}

const WALL: Record<string, [string, string, string]> = {
  casa: ['#8a5c34', '#a8784a', '#5b3b20'],
  oficina: ['#7d7a72', '#9c9890', '#4f4c46'],
  armazem: ['#6e4a2a', '#8c6238', '#43301b'],
  taverna: ['#7a4426', '#9a5c36', '#4a2814'],
  capela: ['#b4ada0', '#d6d0c4', '#7a7468'],
  solar: ['#a89a86', '#c9bca6', '#6e6252'],
  cadeia: ['#5e5f62', '#7d7e82', '#38393c'],
};

function wall(g: CanvasRenderingContext2D, tx: number, ty: number, kind: string, isWall: (x: number, y: number) => boolean, season: Season): void {
  const [fill, top, dark] = WALL[kind] ?? WALL.casa!;
  const X = tx * T;
  const Y = ty * T;
  rect(g, X, Y, T, T, fill);
  if (kind === 'oficina' || kind === 'capela' || kind === 'solar' || kind === 'cadeia') {
    // Pedras.
    for (let j = 0; j < T; j += 4) for (let i = (j / 4) % 2 ? 0 : 4; i < T; i += 8) rect(g, X + i, Y + j, 1, 4, dark);
    for (let j = 3; j < T; j += 4) rect(g, X, Y + j, T, 1, dark);
  } else {
    for (let j = 4; j < T; j += 4) rect(g, X, Y + j, T, 1, dark);
  }
  rect(g, X, Y, T, 3, season === 'inverno' ? '#eef2f2' : top);
  if (!isWall(tx, ty + 1)) {
    rect(g, X, Y + T - 4, T, 4, dark);
    rect(g, X, Y + T - 4, T, 1, shade(dark, 0.7));
  }
  const ol = '#2a1c10';
  if (!isWall(tx - 1, ty)) rect(g, X, Y, 1, T, ol);
  if (!isWall(tx + 1, ty)) rect(g, X + T - 1, Y, 1, T, ol);
  if (!isWall(tx, ty - 1)) rect(g, X, Y, T, 1, ol);
}

function door(g: CanvasRenderingContext2D, X: number, Y: number, vertical: boolean): void {
  if (vertical) {
    rect(g, X + 6, Y + 1, 4, 14, '#b8874f');
    rect(g, X + 6, Y + 1, 1, 14, '#d2a36a');
    rect(g, X + 9, Y + 8, 1, 1, '#2a1c10');
  } else {
    rect(g, X + 1, Y + 6, 14, 4, '#b8874f');
    rect(g, X + 1, Y + 6, 14, 1, '#d2a36a');
    rect(g, X + 11, Y + 7, 1, 1, '#2a1c10');
  }
}

function blob(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, cols: string[], ol?: string): void {
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) {
      const dd = Math.sqrt(i * i + j * j);
      if (dd > r + 0.4) continue;
      const light = (-i - j) / (r * 1.4) + (hash(cx + i, cy + j, 31) - 0.5) * 0.5;
      let col = light > 0.35 ? cols[2]! : light > -0.25 ? cols[1]! : cols[0]!;
      if (ol && dd > r - 0.6) col = ol;
      rect(g, cx + i, cy + j, 1, 1, col);
    }
  }
}

function drawRock(g: CanvasRenderingContext2D, x: number, y: number, ore: boolean, v: number, season: Season): void {
  g.fillStyle = 'rgba(20,25,10,0.28)';
  g.beginPath();
  g.ellipse(x + 1, y, 7, 2.5, 0, 0, Math.PI * 2);
  g.fill();
  const r = 5 + Math.floor(v * 2);
  blob(g, x, y - r + 1, r, ['#5c5c58', '#7c7c76', '#9c9c95'], '#3a3a37');
  if (season === 'inverno') for (let i = -r + 2; i < r - 1; i++) rect(g, x + i, y - 2 * r + 2 + Math.abs(i) / 2, 1, 1, '#eef2f2');
  if (ore) {
    for (const [i, j] of [[-3, -5], [1, -3], [2, -7], [-1, -8]] as const) {
      rect(g, x + i, y + j, 2, 1, '#c26a3a');
      rect(g, x + i, y + j + 1, 1, 1, '#3a3a37');
    }
  }
}

function drawBush(g: CanvasRenderingContext2D, x: number, y: number, v: number, season: Season): void {
  const cols = season === 'inverno' ? ['#7a857c', '#98a399', '#d6ddda'] : season === 'outono' ? ['#6a5a28', '#8a7430', '#b0923e'] : ['#2f5a2a', '#3e7334', '#5a9142'];
  blob(g, x - 2, y, 3, cols, '#1d3a1c');
  blob(g, x + 2, y, 3, cols, '#1d3a1c');
  blob(g, x, y - 2, 3, cols);
  if (v < 0.3 && season !== 'inverno') rect(g, x + 1, y - 2, 1, 1, '#c84a4a');
}

/** Poço de pedra com telhadinho de madeira e balde. */
function drawWell(g: CanvasRenderingContext2D, X: number, Y: number, season: Season): void {
  const O = '#1e1a16';
  // Sombra e anel de pedra.
  rect(g, X + 1, Y + 13, 14, 2, 'rgba(0,0,0,0.25)');
  rect(g, X + 1, Y + 6, 14, 8, O);
  rect(g, X + 2, Y + 7, 12, 6, '#8d8a84');
  for (let i = 0; i < 4; i++) rect(g, X + 2 + i * 3, Y + 9 + (i % 2), 2, 1, '#6c6963');
  rect(g, X + 3, Y + 7, 10, 2, season === 'inverno' ? '#cfe2f0' : '#2c4f7c');
  rect(g, X + 4, Y + 7, 3, 1, season === 'inverno' ? '#ffffff' : '#4f7fb4');
  // Postes, telhado e balde.
  rect(g, X + 2, Y + 1, 1, 6, '#5a3c20');
  rect(g, X + 13, Y + 1, 1, 6, '#5a3c20');
  rect(g, X + 1, Y - 1, 14, 2, O);
  rect(g, X + 2, Y - 1, 12, 1, season === 'inverno' ? '#e8eef2' : '#8a4a2a');
  rect(g, X + 3, Y + 2, 10, 1, '#3a2614');
  rect(g, X + 8, Y + 3, 1, 2, '#3a2614');
  rect(g, X + 7, Y + 5, 3, 2, '#7a5a34');
}

// ---------- Móveis ----------

const STATION_ART: Record<string, string> = {
  moleiro: 'mo', padeiro: 'forno', acougueiro: 'cepo', cervejeiro: 'tina', serrador: 'serra',
  carpinteiro: 'bancada', fundidor: 'fornalha', ferreiro: 'bigorna', vidreiro: 'fornalha', oculista: 'lupa',
  saboeiro: 'caldeirao', tecelao: 'tear', alfaiate: 'costura', carvoeiro: 'carvoaria', curandeiro: 'caldeirao',
};

function drawFurniture(g: CanvasRenderingContext2D, f: Furniture, p: BuildingPlan): void {
  const X = f.x * T;
  const Y = f.y * T;
  const v = hash(f.x, f.y, 90);
  switch (f.k) {
    case 'cama': {
      const blanket = ['#8a3a3a', '#3a5a8a', '#4a7a3a', '#8a6a2a', '#6a3a7a'][Math.floor(v * 5)]!;
      rect(g, X + 2, Y + 1, 12, 14, '#3a2614');
      rect(g, X + 3, Y + 2, 10, 4, '#ece6d8');
      rect(g, X + 3, Y + 6, 10, 8, blanket);
      rect(g, X + 3, Y + 6, 10, 1, shade(blanket, 1.3));
      rect(g, X + 3, Y + 13, 10, 1, shade(blanket, 0.7));
      break;
    }
    case 'mesa':
      rect(g, X + 2, Y + 4, 12, 9, '#3a2614');
      rect(g, X + 3, Y + 5, 10, 6, '#a77a4c');
      rect(g, X + 3, Y + 11, 10, 1, '#5e3f24');
      rect(g, X + 5, Y + 6, 3, 2, '#d8cfc0');
      break;
    case 'lareira':
      rect(g, X + 1, Y + 1, 14, 13, '#2a2622');
      rect(g, X + 2, Y + 2, 12, 11, '#8a7f72');
      rect(g, X + 4, Y + 5, 8, 7, '#1e1a16');
      break;
    case 'bancada':
      rect(g, X + 1, Y + 3, 14, 10, '#3a2614');
      rect(g, X + 2, Y + 4, 12, 6, '#9a6e44');
      rect(g, X + 4, Y + 5, 4, 1, '#c0c4ca');
      rect(g, X + 9, Y + 6, 3, 2, '#6e4c2e');
      break;
    case 'caixote':
      rect(g, X + 3, Y + 3, 10, 10, '#3a2614');
      rect(g, X + 4, Y + 4, 8, 8, '#b08050');
      rect(g, X + 4, Y + 7, 8, 1, '#7a5230');
      rect(g, X + 7, Y + 4, 1, 8, '#7a5230');
      break;
    case 'barril':
      rect(g, X + 4, Y + 2, 8, 12, '#2e1d10');
      rect(g, X + 5, Y + 3, 6, 10, '#8c6239');
      rect(g, X + 5, Y + 5, 6, 1, '#4a4a4a');
      rect(g, X + 5, Y + 10, 6, 1, '#4a4a4a');
      break;
    case 'prateleira':
      rect(g, X + 1, Y + 1, 14, 12, '#3a2614');
      rect(g, X + 2, Y + 2, 12, 4, '#8c6239');
      rect(g, X + 2, Y + 7, 12, 4, '#8c6239');
      for (let i = 0; i < 3; i++) {
        rect(g, X + 3 + i * 4, Y + 2, 3, 3, ['#d8c79e', '#cf9a52', '#9aa0a8', '#7a5230'][Math.floor(hash(f.x + i, f.y, 91) * 4)]!);
        rect(g, X + 3 + i * 4, Y + 7, 3, 3, ['#d8c79e', '#cf9a52', '#c7a6e0', '#e0c050'][Math.floor(hash(f.x + i, f.y, 92) * 4)]!);
      }
      break;
    case 'estacao':
      drawStation(g, X, Y, STATION_ART[p.profession ?? ''] ?? 'bancada');
      break;
    case 'balcao':
      rect(g, X, Y + 3, 16, 11, '#2e1d10');
      rect(g, X, Y + 4, 16, 5, '#a8784a');
      rect(g, X, Y + 9, 16, 4, '#6e4a2a');
      if (v > 0.5) {
        // Caneca em cima do balcão.
        rect(g, X + 5, Y + 1, 4, 4, '#2e1d10');
        rect(g, X + 6, Y + 2, 2, 2, '#e8c070');
      }
      break;
    case 'banco':
      rect(g, X + 1, Y + 6, 14, 5, '#2e1d10');
      rect(g, X + 2, Y + 7, 12, 2, '#9a6e44');
      rect(g, X + 2, Y + 11, 2, 3, '#2e1d10');
      rect(g, X + 12, Y + 11, 2, 3, '#2e1d10');
      break;
    case 'altar':
      rect(g, X + 1, Y + 2, 14, 12, '#2a2622');
      rect(g, X + 2, Y + 3, 12, 10, '#e8e2d4');
      rect(g, X + 2, Y + 3, 12, 2, '#b8323e');
      rect(g, X + 7, Y + 6, 2, 6, '#d4a83a');
      rect(g, X + 5, Y + 8, 6, 2, '#d4a83a');
      break;
    case 'castical':
      rect(g, X + 6, Y + 6, 4, 8, '#2a2622');
      rect(g, X + 7, Y + 7, 2, 6, '#d4a83a');
      rect(g, X + 7, Y + 3, 2, 4, '#f4f0e6');
      rect(g, X + 7, Y + 1, 2, 2, '#f2c94a');
      break;
  }
}

function drawStation(g: CanvasRenderingContext2D, X: number, Y: number, k: string): void {
  const O = '#1e1a16';
  switch (k) {
    case 'forno':
    case 'fornalha':
    case 'carvoaria':
      rect(g, X, Y, 16, 15, O);
      rect(g, X + 1, Y + 1, 14, 13, k === 'carvoaria' ? '#5a5048' : '#8a7f72');
      rect(g, X + 4, Y + 5, 8, 6, O);
      rect(g, X + 5, Y + 7, 6, 3, '#e0702c');
      rect(g, X + 6, Y + 8, 3, 1, '#f2c94a');
      break;
    case 'bigorna':
      rect(g, X + 2, Y + 5, 12, 3, O);
      rect(g, X + 3, Y + 5, 10, 2, '#7a808a');
      rect(g, X + 6, Y + 8, 4, 3, '#4a4e58');
      rect(g, X + 4, Y + 11, 8, 3, '#3a3e48');
      break;
    case 'mo':
      g.fillStyle = O;
      g.beginPath();
      g.arc(X + 8, Y + 8, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#9a968c';
      g.beginPath();
      g.arc(X + 8, Y + 8, 6, 0, Math.PI * 2);
      g.fill();
      rect(g, X + 7, Y + 7, 2, 2, O);
      rect(g, X + 8, Y + 1, 1, 7, '#6a4a2c');
      break;
    case 'tear':
      rect(g, X + 1, Y + 2, 14, 12, O);
      rect(g, X + 2, Y + 3, 12, 10, '#9a6e44');
      for (let i = 3; i < 13; i += 2) rect(g, X + i, Y + 4, 1, 8, '#d67fb0');
      break;
    case 'costura':
      rect(g, X + 1, Y + 3, 14, 10, O);
      rect(g, X + 2, Y + 4, 12, 8, '#a77a4c');
      rect(g, X + 4, Y + 5, 6, 5, '#9b4fb3');
      rect(g, X + 11, Y + 6, 1, 4, '#c0c4ca');
      break;
    case 'caldeirao':
      g.fillStyle = O;
      g.beginPath();
      g.arc(X + 8, Y + 9, 6, 0, Math.PI * 2);
      g.fill();
      rect(g, X + 4, Y + 6, 8, 5, '#c7a6e0');
      rect(g, X + 5, Y + 7, 2, 1, '#ead8f6');
      break;
    case 'tina':
      g.fillStyle = O;
      g.beginPath();
      g.arc(X + 8, Y + 8, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#8c6239';
      g.beginPath();
      g.arc(X + 8, Y + 8, 6, 0, Math.PI * 2);
      g.fill();
      rect(g, X + 4, Y + 5, 8, 6, '#b5751c');
      break;
    case 'serra':
      rect(g, X + 1, Y + 6, 14, 5, O);
      rect(g, X + 2, Y + 7, 12, 3, '#9c6b3f');
      rect(g, X + 7, Y + 2, 1, 12, '#c0c4ca');
      break;
    case 'cepo':
      g.fillStyle = O;
      g.beginPath();
      g.arc(X + 8, Y + 8, 6, 0, Math.PI * 2);
      g.fill();
      rect(g, X + 4, Y + 5, 8, 6, '#a07a48');
      rect(g, X + 6, Y + 6, 4, 1, '#a8323e');
      break;
    case 'lupa':
      rect(g, X + 1, Y + 3, 14, 10, O);
      rect(g, X + 2, Y + 4, 12, 8, '#a77a4c');
      rect(g, X + 4, Y + 6, 3, 3, '#6fc3d6');
      rect(g, X + 9, Y + 6, 3, 3, '#6fc3d6');
      rect(g, X + 7, Y + 7, 2, 1, '#3a3e48');
      break;
    default:
      rect(g, X + 1, Y + 3, 14, 10, O);
      rect(g, X + 2, Y + 4, 12, 8, '#9a6e44');
  }
}

// =====================================================================
// Árvores (desenhadas a cada quadro)
// =====================================================================

const treeCache = new Map<string, HTMLCanvasElement>();
export const TREE_W = 32;
export const TREE_H = 40;

/** Sprite de árvore; âncora: centro embaixo (x = 16, y = 38). */
export function treeSprite(variant: number, season: Season, stump: boolean): HTMLCanvasElement {
  const key = `${variant}:${season}:${stump}`;
  const hit = treeCache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(TREE_W, TREE_H);
  const x = 16;
  const y = 38;
  g.fillStyle = 'rgba(20,25,10,0.28)';
  g.beginPath();
  g.ellipse(x + 2, y, stump ? 4 : 9, stump ? 2 : 3.5, 0, 0, Math.PI * 2);
  g.fill();
  if (stump) {
    rect(g, x - 3, y - 4, 6, 4, '#5b3b22');
    rect(g, x - 3, y - 5, 6, 2, '#c9a26b');
    rect(g, x - 1, y - 5, 2, 1, '#a07a48');
    outline(c);
    treeCache.set(key, c);
    return c;
  }
  const pine = variant % 3 === 2;
  rect(g, x - 2, y - 8, 4, 8, '#5b3b22');
  rect(g, x - 2, y - 8, 1, 8, '#77502f');
  if (pine) {
    const cols = season === 'inverno' ? ['#1f3d2a', '#2c5236', '#e8eeec'] : ['#1f3d2a', '#2c5236', '#3d6b45'];
    for (let k = 0; k < 4; k++) {
      const w = 11 - k * 2;
      const top = y - 10 - k * 6;
      for (let j = 0; j < 7; j++) {
        const half = Math.floor((w * j) / 7);
        for (let i = -half; i <= half; i++) {
          const col = i < 0 ? cols[1]! : i === -half || j === 0 ? cols[0]! : cols[1]!;
          rect(g, x + i, top + j, 1, 1, i < -half / 2 && j > 2 ? cols[2]! : col);
        }
      }
    }
  } else {
    let cols = ['#2f5a2a', '#3e7334', '#5a9142'];
    if (variant % 3 === 1) cols = ['#284f2a', '#356a33', '#4b8740'];
    if (season === 'outono') cols = variant % 2 ? ['#7a4a1a', '#b06a20', '#d89a3a'] : ['#6a5a1a', '#9a8420', '#c8b040'];
    if (season === 'inverno') {
      // Galhos sem folhas, com neve.
      const br = '#4a3220';
      rect(g, x - 1, y - 22, 2, 14, br);
      for (const [dx, dy, len] of [[-1, -14, -6], [1, -17, 6], [-1, -20, -5], [1, -22, 4]] as const) {
        for (let k = 0; k < Math.abs(len); k++) rect(g, x + dx + Math.sign(len) * k, y + dy - Math.floor(k / 2), 1, 1, br);
        rect(g, x + dx + len, y + dy - Math.floor(Math.abs(len) / 2) - 1, 2, 1, '#eef2f2');
      }
      outline(c);
      treeCache.set(key, c);
      return c;
    }
    blob(g, x - 5, y - 14, 6, cols);
    blob(g, x + 5, y - 14, 6, cols);
    blob(g, x, y - 20, 7, cols);
    if (season === 'primavera' && variant % 2 === 0) {
      for (let n = 0; n < 6; n++) rect(g, x - 6 + Math.floor(hash(variant, n, 3) * 12), y - 24 + Math.floor(hash(variant, n, 4) * 14), 1, 1, '#f2c4d4');
    }
  }
  outline(c);
  treeCache.set(key, c);
  return c;
}

// =====================================================================
// Pessoas
// =====================================================================

export interface Look {
  skin: string;
  hair: string;
  style: number;
  beard: boolean;
  female: boolean;
  cloth: string;
}

const SKIN = ['#f0c8a0', '#e3b48c', '#d9a77a', '#b07a4f', '#8a5a36', '#6e4428'];
const HAIR = ['#2a1c12', '#4a2e18', '#6a3e1e', '#a8743a', '#c9a050', '#8a2e1a', '#3a3a3a', '#d8d0c0'];

/** Aparência da pessoa: pele e cabelo sorteados (por id) entre os tons do seu povo. */
export function lookOf(id: number, sex: 'm' | 'f', cloth: string, skins: readonly string[] = SKIN, hairs: readonly string[] = HAIR): Look {
  const h = (k: number) => hash(id, k, 501);
  return {
    skin: skins[Math.floor(h(1) * skins.length)]!,
    hair: hairs[Math.floor(h(2) * hairs.length)]!,
    style: Math.floor(h(3) * 3),
    beard: sex === 'm' && h(4) < 0.35,
    female: sex === 'f',
    cloth,
  };
}

export type Dir = 0 | 1 | 2 | 3; // 0 baixo, 1 cima, 2 esquerda, 3 direita
const pawnCache = new Map<string, HTMLCanvasElement>();
export const PAWN_W = 16;
export const PAWN_H = 18;

/**
 * Boneco 16x18 (cabeça grande, corpo pequeno). frame: 0 parado, 1 e 2 andando, 3 trabalhando (braços erguidos).
 */
export function pawnSprite(look: Look, dir: Dir, frame: number): HTMLCanvasElement {
  const key = `${look.skin}${look.hair}${look.style}${look.beard}${look.female}${look.cloth}:${dir}:${frame}`;
  const hit = pawnCache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(PAWN_W, PAWN_H);
  const S = look.skin;
  const Hc = look.hair;
  const C = look.cloth;
  const D = shade(C, 0.72);
  const P = look.female ? D : '#4a4038';
  const side = dir >= 2;
  const right = dir === 3;
  const flip = (x: number, w = 1) => (side && !right ? 16 - x - w : x);
  const r = (x: number, y: number, w: number, h: number, col: string) => rect(g, flip(x, w), y, w, h, col);

  // Pernas.
  const walk = frame === 1 || frame === 2;
  const lOff = frame === 1 ? -1 : 0;
  const rOff = frame === 2 ? -1 : 0;
  if (look.female) {
    r(4, 12, 8, 3, D);
    r(5, 15 + lOff, 2, 2 - lOff * 0, '#3a2a1e');
    r(9, 15 + rOff, 2, 2, '#3a2a1e');
  } else if (side) {
    r(6, 13, 3, 3 + (walk ? 0 : 0), P);
    r(walk ? (frame === 1 ? 4 : 8) : 6, 15, 3, 2, '#3a2a1e');
    if (walk) r(frame === 1 ? 8 : 5, 14, 2, 2, P);
  } else {
    r(5, 13, 2, 3 + lOff, P);
    r(9, 13, 2, 3 + rOff, P);
    r(5, 16 + lOff, 2, 1, '#3a2a1e');
    r(9, 16 + rOff, 2, 1, '#3a2a1e');
  }
  // Tronco.
  r(4, 8, 8, 5, C);
  r(4, 12, 8, 1, D);
  if (side) r(right ? 4 : 4, 8, 2, 5, D);
  // Braços.
  const up = frame === 3;
  if (side) {
    if (up) {
      r(8, 5, 2, 4, C);
      r(8, 4, 2, 1, S);
    } else {
      r(7, 9, 2, 3, D);
      r(7, 12, 2, 1, S);
    }
  } else if (up) {
    r(2, 5, 2, 4, C);
    r(12, 5, 2, 4, C);
    r(2, 4, 2, 1, S);
    r(12, 4, 2, 1, S);
  } else {
    r(3, 9, 1, 3, C);
    r(12, 9, 1, 3, C);
    r(3, 12, 1, 1, S);
    r(12, 12, 1, 1, S);
  }
  // Cabeça.
  r(4, 2, 8, 6, S);
  r(5, 1, 6, 1, S);
  r(5, 8, 6, 0, S);
  if (dir === 1) {
    // De costas: só cabelo.
    r(4, 1, 8, 6, Hc);
    r(5, 0, 6, 1, Hc);
    if (look.style === 1 || look.female) r(4, 7, 8, 2, Hc);
  } else {
    r(4, 1, 8, 2, Hc);
    r(5, 0, 6, 1, Hc);
    if (side) {
      r(4, 2, 3, 4, Hc);
      r(10, 4, 1, 1, '#1c1712');
      r(11, 5, 1, 1, shade(S, 0.85));
      if (look.style === 1 || look.female) r(4, 6, 3, 3, Hc);
    } else {
      r(4, 3, 1, 2, Hc);
      r(11, 3, 1, 2, Hc);
      r(6, 4, 1, 1, '#1c1712');
      r(9, 4, 1, 1, '#1c1712');
      r(7, 6, 2, 1, shade(S, 0.8));
      if (look.style === 1 || look.female) {
        r(3, 3, 1, 5, Hc);
        r(12, 3, 1, 5, Hc);
      }
    }
    if (look.style === 2 && !look.female) r(5, 0, 6, 1, shade(Hc, 1.3));
    if (look.beard) {
      if (side) r(8, 6, 4, 2, Hc);
      else r(5, 6, 6, 2, Hc);
    }
  }
  outline(c);
  pawnCache.set(key, c);
  return c;
}

// =====================================================================
// Ícones de itens (8x8)
// =====================================================================

const ICONS: Record<string, { rows: string[]; pal: Record<string, string> }> = {
  ervas: { rows: ['........', '..G..G..', '.GLG.GL.', '..GGGG..', '...GG.G.', '...B....', '...B....', '........'], pal: { G: '#3e8a3a', L: '#7cc46a', B: '#6a4a2a' } },
  remedio: { rows: ['...OO...', '...CC...', '..OOOO..', '.OGGGGO.', '.OGWGGO.', '.OGGGGO.', '..OOOO..', '........'], pal: { O: '#2a3a2a', C: '#a8743a', G: '#5fae6a', W: '#d8f4dc' } },
  movel: { rows: ['........', '.OOOOOO.', '.OWWWWO.', '.OOOOOO.', '.OWWWWO.', '.OOOOOO.', '.O....O.', '........'], pal: { O: '#3a2614', W: '#b08050' } },
  vela: { rows: ['...Y....', '...F....', '..OWO...', '..OWO...', '..OWO...', '..OWO...', '.OOOOO..', '........'], pal: { Y: '#f2c94a', F: '#e0702c', O: '#5a4a3a', W: '#f4f0e6' } },
  agua: { rows: ['...O....', '..OBO...', '.OBBBO..', 'OBBWBBO.', 'OBBBWBO.', 'OBBBBBO.', '.OOOOO..', '........'], pal: { O: '#1a2a4a', B: '#4f8fd8', W: '#cfe6ff' } },
  pao: { rows: ['........', '..OOOO..', '.OTTTTO.', 'OTLTLTTO', 'OTTTTTTO', 'ODDDDDDO', '.OOOOOO.', '........'], pal: { O: '#4a2e14', T: '#cf9a52', L: '#ecc98a', D: '#a8733a' } },
  carne: { rows: ['........', '..OOOO..', '.ORRRRO.', 'ORrRRRWO', 'ORRRRRWO', '.ORRRWO.', '..OOOO..', '........'], pal: { O: '#4a1414', R: '#b8404a', r: '#e07a80', W: '#efe3d0' } },
  tora: { rows: ['........', '.OOOOOO.', 'OBBBBBRO', 'OBbBBBRO', 'OBBBBBRO', '.OOOOOO.', '........', '........'], pal: { O: '#2e1d10', B: '#7a5230', b: '#94673e', R: '#c9a26b' } },
  carvao: { rows: ['........', '...OO...', '..OKKO..', '.OKkKKO.', 'OKKKKkKO', 'OKKKKKKO', '.OOOOOO.', '........'], pal: { O: '#101010', K: '#2e2e30', k: '#5a5a60' } },
  trigo: { rows: ['..Y.Y...', '.YYYYY..', '..YYY.Y.', '..GYG.YY', '...G.GY.', '...GG...', '...G....', '........'], pal: { Y: '#e3c34d', G: '#8a9a3a' } },
  cevada: { rows: ['.Y...Y..', '.YY.YY..', '..YYY...', '...G.Y..', '...G.YY.', '...GG...', '...G....', '........'], pal: { Y: '#c8a83a', G: '#7a8a32' } },
  farinha: { rows: ['...OO...', '..OYYO..', '..OBBO..', '.OBBBBO.', 'OBBLBBBO', 'OBBBBBBO', '.OOOOOO.', '........'], pal: { O: '#4a3a24', Y: '#8a6a3a', B: '#e8e0cc', L: '#ffffff' } },
  sabao: { rows: ['........', '........', '.OOOOOO.', 'OLLLLLLO', 'OPPPPPPO', 'ODDDDDDO', '.OOOOOO.', '........'], pal: { O: '#4a3a5a', L: '#ead8f6', P: '#c7a6e0', D: '#9a7ab4' } },
  cerveja: { rows: ['.WWWW...', 'OWWWWO..', 'OAAAAOO.', 'OAAAAO.O', 'OAAAAO.O', 'OAAAAOO.', '.OOOO...', '........'], pal: { O: '#3a2614', W: '#fff8e8', A: '#d89a2a' } },
  la: { rows: ['........', '..WW.W..', '.WWWWWW.', 'WWwWWWWW', 'WWWWwWW.', '.WWWWWW.', '..W.WW..', '........'], pal: { W: '#f2efe6', w: '#c8c2b4' } },
  tecido: { rows: ['........', '.OOOOOO.', 'OPPPPPPO', 'OPpPpPpO', 'OPPPPPPO', 'OpPpPpPO', '.OOOOOO.', '........'], pal: { O: '#4a2a3a', P: '#d67fb0', p: '#e8a8cc' } },
  roupa: { rows: ['........', '.OO..OO.', 'OCCOOCCO', 'OCCCCCCO', '.OCCCCO.', '.OCCCCO.', '.OOOOOO.', '........'], pal: { O: '#2a1a3a', C: '#9b4fb3' } },
  ferro: { rows: ['........', '........', '..OOOOO.', '.OLLLLO.', 'OMMMMMO.', 'ODDDDO..', 'OOOOO...', '........'], pal: { O: '#1e2024', L: '#c0c6d0', M: '#8a909a', D: '#5a6070' } },
  minerio: { rows: ['........', '...OO...', '..OGRO..', '.OGGGRO.', 'OGRGGGGO', 'OGGGRGGO', '.OOOOOO.', '........'], pal: { O: '#2a2a28', G: '#7c7c76', R: '#c26a3a' } },
  pedra: { rows: ['........', '...OO...', '..OGGO..', '.OGgGGO.', 'OGGGGgGO', 'OGgGGGGO', '.OOOOOO.', '........'], pal: { O: '#3a3a36', G: '#a39a8a', g: '#cfc7b6' } },
  areia: { rows: ['........', '........', '...SS...', '..SsSS..', '.SSSSsS.', 'SSsSSSSS', '........', '........'], pal: { S: '#d6bf8a', s: '#b8a070' } },
  vidro: { rows: ['........', '.OOOOOO.', '.OGGWGO.', '.OGWGGO.', '.OWGGGO.', '.OGGGGO.', '.OOOOOO.', '........'], pal: { O: '#2a4a5a', G: '#8fd3e3', W: '#e8fbff' } },
  oculos: { rows: ['........', '........', 'OOO..OOO', 'OGOOOOGO', 'OGO..OGO', 'OOO..OOO', '........', '........'], pal: { O: '#2a2a2a', G: '#8fd3e3' } },
  tabua: { rows: ['........', 'OOOOOOOO', 'OBBBBBBO', 'OOOOOOOO', 'OBBBBBBO', 'OOOOOOOO', '........', '........'], pal: { O: '#4a3018', B: '#c99a5a' } },
  cabo: { rows: ['......OO', '.....OBO', '....OBO.', '...OBO..', '..OBO...', '.OBO....', 'OBO.....', 'OO......'], pal: { O: '#3a2614', B: '#a07a48' } },
  armacao: { rows: ['........', '........', 'BBB..BBB', 'B.BBBB.B', 'B.B..B.B', 'BBB..BBB', '........', '........'], pal: { B: '#8a5a2a' } },
  gordura: { rows: ['........', '..OOOO..', '.OWWWWO.', '.OYYYYO.', '.OYYYYO.', '.OYYYYO.', '..OOOO..', '........'], pal: { O: '#5a4a2a', W: '#fff8d8', Y: '#e8d890' } },
  cinza: { rows: ['........', '........', '...GG...', '..GgGG..', '.GGGgGG.', 'GGgGGGGG', '........', '........'], pal: { G: '#8a8a88', g: '#b8b8b4' } },
  caca: { rows: ['........', '.O...O..', '.OB.OB..', '..OBBO..', '.OBBBBO.', 'OBBWBBBO', '.OOOOOO.', '........'], pal: { O: '#3a2614', B: '#9a7048', W: '#e8dcc8' } },
  machado: { rows: ['.MMM....', 'MMMMO...', 'MMMOBO..', '.M.OBO..', '...OBO..', '...OBO..', '...OBO..', '....O...'], pal: { M: '#9aa0a8', O: '#2a1c10', B: '#8a5a2a' } },
  foice: { rows: ['..MMMM..', '.M....M.', '......M.', '.....OB.', '....OBO.', '...OBO..', '..OBO...', '..OO....'], pal: { M: '#b0b6be', O: '#2a1c10', B: '#8a5a2a' } },
  picareta: { rows: ['.MMMMMM.', 'M..OB..M', '...OBO..', '...OBO..', '...OBO..', '...OBO..', '...OBO..', '....O...'], pal: { M: '#8a909a', O: '#2a1c10', B: '#8a5a2a' } },
  martelo: { rows: ['.MMMMM..', '.MMMMM..', '...OB...', '...OB...', '...OB...', '...OB...', '...OB...', '...OO...'], pal: { M: '#6a707a', O: '#2a1c10', B: '#8a5a2a' } },
  faca: { rows: ['......M.', '.....MM.', '....MM..', '...MM...', '..OM....', '.OBO....', 'OBO.....', 'OO......'], pal: { M: '#c8ced6', O: '#2a1c10', B: '#6a4a2a' } },
};

const iconCache = new Map<string, HTMLCanvasElement>();

export function itemIcon(item: string): HTMLCanvasElement {
  const hit = iconCache.get(item);
  if (hit) return hit;
  const [c, g] = canvas(8, 8);
  const def = ICONS[item];
  if (def) sprite(g, def.rows, def.pal, 0, 0);
  else {
    rect(g, 1, 1, 6, 6, '#2a2a2a');
    rect(g, 2, 2, 4, 4, '#9a9a9a');
  }
  iconCache.set(item, c);
  return c;
}

/** Ícone como URL de imagem, para usar em HTML (<img>). */
const urlCache = new Map<string, string>();
export function itemIconUrl(item: string): string {
  let u = urlCache.get(item);
  if (!u) {
    u = itemIcon(item).toDataURL();
    urlCache.set(item, u);
  }
  return u;
}

/** Retrato (boneco de frente) como URL de imagem. */
export function portraitUrl(look: Look): string {
  return pawnSprite(look, 0, 0).toDataURL();
}

export { css, hex };
