// 파일명: explorer.ts
// 경로: studio/explorer.ts
// 목적: 한 친구의 현재 모습과 몸짓만 같은 탭의 탐험 화면에 전달함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

const tripKey = 'ludus.explorer.v1';
const visitKey = 'ludus.toy.visit.v1';
const routes = { kit: ['rotor', 'circuit'], learn: ['english', 'number'], book: ['book'] } as const;
export type Destination = keyof typeof routes;
export type Discovery = typeof routes[Destination][number] | 'jump';
export type Traveler = Readonly<{ id: number; origin: string }>;
type Pose = Readonly<{ x: number; y: number; angle: number }>;
type Portrait = Readonly<{ name: string; image: string; dance: readonly Pose[] }>;
type Ticket = Traveler & Portrait & Readonly<{ version: 1; stamp: string; area: Destination; topic?: Discovery }>;
export type Explorer = Portrait & Readonly<{ findings: readonly Discovery[]; topic: Discovery | undefined }>;

const all: readonly Discovery[] = [...Object.values(routes).flat(), 'jump'];
const stamp = /^[0-9a-f]{32}$/;
const prefix = 'data:image/png;base64,';
const side = 320;
const active = new WeakMap<Explorer, Ticket>();

function validSlot(who: Traveler) {
  return Number.isInteger(who.id) && who.id >= 0 && who.id <= 100 &&
    typeof who.origin === 'string' && (!who.origin || stamp.test(who.origin));
}

// 일부 브라우저는 압축 본문이 깨져도 그림의 원래 크기를 보고함
// PNG에 들어 있는 청크별 CRC로 전송 중 생긴 오류를 확인함
const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function checksum(bytes: string, start: number, end: number) {
  let state = 0xffffffff;
  for (let i = start; i < end; i++) state = (state >>> 8) ^ crcTable[(state ^ bytes.charCodeAt(i)) & 255]!;
  return (~state) >>> 0;
}

// 브라우저 캔버스가 만든 한 장만 허용함. 외부 주소와 SVG, 큰 그림과 애니메이션은 받지 않음
function still(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 600000 || !value.startsWith(prefix)) return false;
  const encoded = value.slice(prefix.length);
  if (encoded.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) return false;
  const raw = atob(encoded);
  const word = (i: number) => raw.charCodeAt(i) * 16777216 + raw.charCodeAt(i + 1) * 65536 +
    raw.charCodeAt(i + 2) * 256 + raw.charCodeAt(i + 3);
  if (!raw.startsWith('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR') || word(16) !== side || word(20) !== side) return false;
  let data = false;
  for (let i = 8; i + 12 <= raw.length;) {
    const kind = raw.slice(i + 4, i + 8);
    const size = word(i);
    const end = i + 8 + size;
    if (end + 4 > raw.length || checksum(raw, i + 4, end) !== word(end)) return false;
    if (i > 8 && ['acTL', 'fcTL', 'fdAT', 'IHDR'].includes(kind)) return false;
    if (kind === 'IDAT' && size) data = true;
    if (kind === 'IEND') return data && size === 0 && i + 12 === raw.length;
    i = end + 4;
  }
  return false;
}

function motion(values: unknown): values is readonly Pose[] {
  const inside = (n: number, max: number) => Number.isFinite(n) && Math.abs(n) <= max && Math.round(n * 100) / 100 === n;
  return Array.isArray(values) && values.length >= 1 && values.length <= 201 &&
    values.every((p, i) => p && typeof p === 'object' && Object.keys(p).sort().join() === 'angle,x,y' &&
      inside(p.x, 1024) && inside(p.y, 462) && inside(p.angle, 360) &&
      (i !== 0 || (!p.x && !p.y && !p.angle)));
}

export function readTicket(raw: string | null): Ticket | undefined {
  if (!raw || raw.length > 616000) return;
  try {
    const t = JSON.parse(raw);
    const fields = 'area,dance,id,image,name,origin,stamp,' + (t && Object.hasOwn(t, 'topic') ? 'topic,' : '') + 'version';
    if (t && t.version === 1 && Object.keys(t).sort().join() === fields &&
        typeof t.stamp === 'string' && stamp.test(t.stamp) && validSlot(t) &&
        typeof t.area === 'string' && Object.hasOwn(routes, t.area) &&
        (t.topic === undefined || routes[t.area as Destination].some(code => code === t.topic)) &&
        typeof t.name === 'string' && [...t.name].length <= 8 && t.name === t.name.normalize('NFC') &&
        /^[\p{L}\p{N}]+(?: [\p{L}\p{N}]+)*$/u.test(t.name) && motion(t.dance) && still(t.image)) return t;
  } catch { /* 깨진 임시 표로 화면을 열지 않음 */ }
  return undefined;
}

function owner() {
  try { return location.hash !== '#visit' && sessionStorage.getItem(visitKey) !== '1'; }
  catch { return false; }
}

function findingKey(who: Traveler) {
  // 기본 친구는 지우거나 바꿀 수 없고 첫 저장 전후로만 원본 식별자가 바뀜
  return 'ludus.findings.v1:' + who.id + ':' + (who.id === 0 ? '' : who.origin);
}

// 한 창에서만 유효함. 친구 자리를 다시 쓰면 새 원본 식별자가 붙음
export function discoveries(who: Traveler): readonly Discovery[] | undefined {
  if (!validSlot(who) || !owner()) return;
  try {
    const raw = sessionStorage.getItem(findingKey(who));
    if (raw === null) return [];
    if (raw.length > 96) return;
    const items = JSON.parse(raw);
    if (Array.isArray(items) && items.length <= all.length && new Set(items).size === items.length &&
        items.every(item => all.includes(item))) return Object.freeze(items);
  } catch { /* 알 수 없는 기록은 그대로 둠 */ }
  return undefined;
}

function record(who: Traveler, code: Discovery) {
  const items = discoveries(who);
  if (!items || !all.includes(code)) return false;
  if (items.includes(code)) return true;
  try {
    const key = findingKey(who);
    const next = JSON.stringify([...items, code]);
    sessionStorage.setItem(key, next);
    return sessionStorage.getItem(key) === next;
  } catch { return false; }
}

export function rememberJump(who: Traveler) {
  return location.pathname === '/toy/' && record(who, 'jump');
}

export function depart(who: Traveler, portrait: Portrait, area: Destination, topic?: Discovery) {
  if (!owner() || location.pathname !== '/toy/') return false;
  try {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    const raw = JSON.stringify({ version: 1, stamp: nonce, area, topic, id: who.id, origin: who.origin,
      name: portrait.name, image: portrait.image, dance: portrait.dance });
    if (!readTicket(raw)) return false;
    sessionStorage.setItem(tripKey, raw);
    if (sessionStorage.getItem(tripKey) !== raw) return false;
    location.assign('/' + area + '/#explore');
    return true;
  } catch { return false; }
}

// 방으로 돌아오면 임시 얼굴과 춤은 지우고 도착할 친구 자리만 돌려줌
export function arrive(guest: boolean): (Traveler & { area: Destination }) | undefined {
  try {
    const t = !guest && owner() ? readTicket(sessionStorage.getItem(tripKey)) : undefined;
    sessionStorage.removeItem(tripKey);
    if (t) return { id: t.id, origin: t.origin, area: t.area };
  } catch { /* 탭 보관함을 쓸 수 없어도 방은 열 수 있음 */ }
  return undefined;
}

function currentTicket() {
  if (!owner()) return;
  try { return readTicket(sessionStorage.getItem(tripKey)); }
  catch { return; }
}

function validHere(ticket: Ticket) {
  if (location.pathname !== '/' + ticket.area + '/' || location.hash !== '#explore') return false;
  const now = currentTicket();
  return now?.stamp === ticket.stamp && now.area === ticket.area &&
    now.id === ticket.id && now.origin === ticket.origin;
}

function goHome(requestMap: boolean) {
  document.documentElement.hidden = true;
  location.replace('/toy/' + (!owner() ? '#visit' : requestMap ? '#explore' : ''));
}

export function getExplorer(area: Destination): Explorer | undefined {
  if (location.hash !== '#explore') return;
  const t = currentTicket();
  if (!t || t.area !== area || location.pathname !== '/' + area + '/') {
    goHome(true);
    return;
  }
  const explorer = Object.freeze({
    name: t.name, image: t.image, dance: t.dance, topic: t.topic, get findings() { return discoveries(t) ?? []; },
  });
  active.set(explorer, t);
  // 표시 중 실제 디코더가 손상된 그림을 감지하면 다른 친구로 바꾸지 않고 지도로 복귀함
  window.addEventListener('error', event => {
    if (event.target instanceof HTMLImageElement && event.target.matches('[data-explorer-friend]') &&
        event.target.src === t.image) goHome(true);
  }, true);
  window.addEventListener('pagehide', e => { if (e.persisted) document.documentElement.hidden = true; });
  window.addEventListener('pageshow', e => {
    if (!e.persisted) return;
    if (validHere(t)) document.documentElement.hidden = false;
    else goHome(false);
  });
  return explorer;
}

export function rememberDiscovery(explorer: Explorer, code: Discovery): boolean {
  const t = active.get(explorer);
  return !!t && (routes[t.area] as readonly Discovery[]).includes(code) && validHere(t) && record(t, code);
}

export function returnHome(explorer: Explorer) {
  const t = active.get(explorer);
  if (t) goHome(validHere(t));
}

// 몸짓의 원래 순서와 40 ms 간격을 보존하고 각 장면에 맞춰 폭만 줄임
export function playDance(element: HTMLElement, explorer: Explorer) {
  element.getAnimations().forEach(animation => animation.cancel());
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const poses = explorer.dance;
  const reach = poses.reduce((r, f) => Math.max(r, Math.abs(f.x), Math.abs(f.y)), 140);
  const frames = poses.map(f => ({
    transform: 'translate(' + 25 * f.x / reach + '%,' + 22 * f.y / reach + '%) rotate(' + f.angle + 'deg)',
  }));
  if (frames.length > 1) element.animate(frames, {duration: (frames.length - 1) * 40});
  else element.animate([{ transform:'none' }, { transform:'translateY(-18%)' }, { transform:'none' }], {duration: 520});
}
