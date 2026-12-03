/** Interface: liga o worker da simulação ao mapa, aos painéis e ao log. Nunca altera o estado do mundo. */
import { defaultGameData } from '../engine/data/bundle';
import { isBlocked, type EconomyRow } from '../engine/economy';
import type { SimEvent, SimState } from '../engine/types';
import { eventImportance, formatEvent, formatTime } from '../text/format';
import type { FromWorker, Speed, ToWorker } from '../worker/protocol';
import { MapView } from './map';
import { civLink, economyPanel, esc, personBody, personHeader, peopleList } from './panels';

const data = defaultGameData();
const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
const send = (msg: ToWorker) => worker.postMessage(msg);

const map = new MapView($('#map'), data);
let state: SimState | undefined;
let economy: EconomyRow[] = [];
let speed: Speed = 0;
let lastSpeed: Speed = 1;
let selected: number | undefined;
const events: SimEvent[] = [];
const MAX_LOG = 1500;
let panelsDirty = true;
let headerKey = '';
let currentTab = 'pessoa';

// ---------- Worker ----------

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const msg = e.data;
  if (msg.type === 'world') {
    map.setWorld(msg);
    events.length = 0;
    $('#log').innerHTML = '';
    selected = undefined;
    headerKey = '';
    return;
  }
  const first = !state;
  const prevSettlement = state?.settlements[0]?.id;
  state = msg.state;
  economy = msg.economy;
  speed = msg.speed;
  map.onSnapshot(state);
  const s = state.settlements[0]!;
  if (first || prevSettlement === undefined) map.centerOn(s.x + 0.5, s.y + 0.5);
  for (const ev of msg.events) appendEvent(ev);
  if (events.length > MAX_LOG) events.splice(0, events.length - MAX_LOG);
  panelsDirty = true;
};

function startWorld(seed: string): void {
  state = undefined;
  ($('#seed-input') as HTMLInputElement).value = seed;
  try {
    const url = new URL(location.href);
    url.searchParams.set('seed', seed);
    history.replaceState(null, '', url);
  } catch {
    // Em alguns visualizadores (ex.: página incorporada) a URL não pode ser alterada.
  }
  send({ type: 'init', seed });
}

function setSpeed(s: Speed): void {
  if (s > 0) lastSpeed = s;
  send({ type: 'speed', speed: s });
}

// ---------- Log ----------

const name = (id: number) => state?.civs.find((c) => c.id === id)?.name ?? '?';

function eventHtml(ev: SimEvent): string {
  const text = esc(formatEvent(data, ev, name));
  // Transforma nomes em links clicáveis.
  let html = text;
  for (const id of ev.actors) {
    const civ = state?.civs.find((c) => c.id === id);
    if (civ) html = html.replace(esc(civ.name), civLink(civ));
  }
  return `<span class="t">${esc(formatTime(data, ev.tick))}</span>${html}`;
}

function passesFilter(ev: SimEvent): boolean {
  const level = Number(($('#log-level') as HTMLSelectElement).value);
  if (eventImportance(data, ev) < level) return false;
  if (($('#log-only-selected') as HTMLInputElement).checked) return selected !== undefined && ev.actors.includes(selected);
  return true;
}

let stickLog = true;
$('#log').addEventListener('scroll', () => {
  const log = $('#log');
  stickLog = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
});

function appendEvent(ev: SimEvent): void {
  events.push(ev);
  if (!passesFilter(ev)) return;
  const log = $('#log');
  const atBottom = stickLog;
  const li = document.createElement('li');
  li.className = `imp${eventImportance(data, ev)}`;
  li.innerHTML = eventHtml(ev);
  log.appendChild(li);
  while (log.children.length > 400) log.removeChild(log.firstChild!);
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function rebuildLog(): void {
  const log = $('#log');
  log.innerHTML = events
    .filter(passesFilter)
    .slice(-400)
    .map((ev) => `<li class="imp${eventImportance(data, ev)}">${eventHtml(ev)}</li>`)
    .join('');
  log.scrollTop = log.scrollHeight;
}

// ---------- Painéis ----------

function select(id: number | undefined): void {
  selected = id;
  map.selected = id;
  headerKey = '';
  panelsDirty = true;
  if (id !== undefined) showTab('pessoa');
  if (($('#log-only-selected') as HTMLInputElement).checked) rebuildLog();
}

function showTab(tab: string): void {
  currentTab = tab;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.tab === tab));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${tab}`));
  panelsDirty = true;
}

function renderTopbar(): void {
  if (!state) return;
  const s = state.settlements[0]!;
  $('#village-name').textContent = `· ${s.name}`;
  $('#clock').textContent = formatTime(data, state.tick);
  document.querySelectorAll<HTMLButtonElement>('.speed button').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.speed) === speed);
  });
  const alive = state.civs.filter((c) => c.alive).length;
  const food = Object.keys(s.stock).reduce((a, k) => a + s.stock[k]! * (data.item.get(k)?.nutricao ?? 0), 0);
  const fuel = Object.keys(s.stock).reduce((a, k) => a + s.stock[k]! * (data.item.get(k)?.combustivel ?? 0), 0);
  const foodDays = food / Math.max(1, alive);
  const short = economy.filter(isBlocked).length;
  $('#summary').innerHTML = `
    <span>Pessoas <b>${alive}</b></span>
    <span class="${foodDays < 2 ? 'warn' : ''}" title="Dias de comida no armazém">Comida <b>${foodDays.toFixed(1)} dias</b></span>
    <span title="Valor de queima no armazém">Lenha <b>${Math.round(fuel)}</b></span>
    <span class="${short > 0 ? 'warn' : ''}" title="Itens em falta que ninguém consegue produzir (falta insumo ou ninguém tem o ofício)">Cadeias travadas <b>${short}</b></span>`;
}

function renderPanels(): void {
  if (!state) return;
  if (currentTab === 'pessoa') {
    const el = $('#tab-pessoa');
    const civ = selected !== undefined ? state.civs.find((c) => c.id === selected) : undefined;
    if (!civ) {
      el.innerHTML = '<p class="empty">Clique numa pessoa no mapa, num nome no log ou na aba Gente.</p>';
      headerKey = '';
      return;
    }
    const key = `${civ.id}:${civ.profession}:${civ.alive}`;
    const sel = document.getElementById('prof-select');
    if (key !== headerKey && document.activeElement !== sel) {
      el.innerHTML = `<div id="person-head">${personHeader(data, civ)}</div><div id="person-body"></div>`;
      headerKey = key;
    }
    const body = document.getElementById('person-body');
    if (body) body.innerHTML = personBody(data, state, civ);
  } else if (currentTab === 'economia') {
    $('#tab-economia').innerHTML = economyPanel(data, state, economy);
  } else if (currentTab === 'gente') {
    const el = $('#tab-gente');
    if (!el.querySelector('input')) {
      el.innerHTML = '<input id="people-filter" placeholder="Filtrar por nome, ofício ou traço…" /><div id="people-list"></div>';
      el.querySelector('input')!.addEventListener('input', () => (panelsDirty = true));
    }
    const filter = (el.querySelector('input') as HTMLInputElement).value;
    $('#people-list').innerHTML = peopleList(data, state, filter);
  }
}

// ---------- Entrada ----------

document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const link = t.closest<HTMLElement>('[data-civ]');
  if (link) {
    const id = Number(link.dataset.civ);
    select(id);
    const civ = state?.civs.find((c) => c.id === id);
    if (civ) map.centerOn(civ.x, civ.y);
    if (map.cam.zoom < 10) map.cam.zoom = 14;
  }
  const tab = t.closest<HTMLElement>('.tabs button');
  if (tab?.dataset.tab) showTab(tab.dataset.tab);
  const sp = t.closest<HTMLElement>('.speed button');
  if (sp) setSpeed(Number(sp.dataset.speed) as Speed);
});

document.addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'prof-select' && selected !== undefined) {
    send({ type: 'command', cmd: { type: 'setProfession', civ: selected, profession: (t as HTMLSelectElement).value } });
    (t as HTMLSelectElement).blur();
    headerKey = '';
  }
  if (t.id === 'log-level' || t.id === 'log-only-selected') rebuildLog();
});

$('#seed-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = ($('#seed-input') as HTMLInputElement).value.trim();
  startWorld(v || randomSeed());
});

document.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    setSpeed(speed === 0 ? lastSpeed : 0);
  } else if (e.key === '1') setSpeed(1);
  else if (e.key === '2') setSpeed(2);
  else if (e.key === '3') setSpeed(5);
  else if (e.key.toLowerCase() === 'c' && state) {
    const s = state.settlements[0]!;
    map.centerOn(s.x + 0.5, s.y + 0.5);
  } else if (e.key === 'Escape') select(undefined);
});

// Mapa: arrastar, zoom e clique.
const canvas = map.canvas;
let drag: { x: number; y: number; camX: number; camY: number; moved: boolean } | undefined;
canvas.addEventListener('mousedown', (e) => {
  drag = { x: e.clientX, y: e.clientY, camX: map.cam.x, camY: map.cam.y, moved: false };
});
window.addEventListener('mousemove', (e) => {
  $('#tile-info').textContent = e.target === canvas ? map.tileName(e.clientX, e.clientY) : '';
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) {
    drag.moved = true;
    canvas.classList.add('dragging');
  }
  map.cam.x = drag.camX - dx / map.cam.zoom;
  map.cam.y = drag.camY - dy / map.cam.zoom;
});
window.addEventListener('mouseup', (e) => {
  if (drag && !drag.moved && state && e.target === canvas) select(map.pickCiv(state, e.clientX, e.clientY));
  drag = undefined;
  canvas.classList.remove('dragging');
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  map.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.15 : 1 / 1.15);
}, { passive: false });

// ---------- Laço de desenho ----------

window.addEventListener('resize', () => map.resize());
map.resize();

let lastPanel = 0;
function frame(now: number): void {
  map.draw(state);
  if (panelsDirty && now - lastPanel > 250) {
    renderTopbar();
    renderPanels();
    panelsDirty = false;
    lastPanel = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function randomSeed(): string {
  return String(Math.floor(Math.random() * 1e6));
}

function initialSeed(): string {
  try {
    return new URL(location.href).searchParams.get('seed') ?? randomSeed();
  } catch {
    return randomSeed();
  }
}

startWorld(initialSeed());
