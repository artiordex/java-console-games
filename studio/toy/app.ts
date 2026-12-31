// studio/toy/app.ts · 직접 그린 인형과 손짓으로 노는 두 방
import {
  dancePath, danceFrom,
  MIN_X, MAX_X, MIN_Y, MAX_Y, ROOM_WIDTH, ROOM_HEIGHT,
  MAX_DANCE_MS, MAX_SAMPLES, TICK_MS,
} from './model.js';
import type { Frame, Point, Sample } from './model.js';
import { change, createFamily, current, growth, groupOf, LIMIT } from './family.js';
import type { Care, Family, FamilyAction, Member } from './family.js';
import { mountSavePanel } from './save-panel.js';
import { visitingFamily, visitingTale } from './rescue.js';
import { beginVisit, openVisit, returnToOwner } from './visit.js';
import { arrive } from '../explorer.js';
import { openAtlas } from './atlas.js';
import { compass } from './atlas-art.js';
import { openJourney } from './journey.js';
import { openTaleShelf } from './tale-shelf.js';
import { emptyStory } from './my-tale.js';
import { openTrailMaker } from './trail-maker.js';
import { openTrailDraft } from './trail-draft.js';
import type { CustomTrail } from './custom-trail.js';
import { openStepEditor } from './step-editor.js';
import type { Move } from './adventure.js';
import { protectConfirmation } from './confirm-tap.js';
import { sketchOf, forms } from './evolution.js';
import { chooseCompanion, choosePattern, openAlbum } from './album.js';
import type { AlbumIntent } from './album.js';
import { actions, careWords, dress, symbols, trailMark, stageLabel, friendName } from './growth.js';
import { roomArt } from './rooms.js';
import { openPaint } from './paint.js';
import { readPaintDraft } from './paint-draft.js';
import { title, icon, blanket } from './art.js';
import { bindLeaf } from './leaf.js';
import { switchSound, effect } from './sound.js';

function node(id: string) {
  return document.getElementById(id)!;
}
const button = (id: string) => node(id) as HTMLButtonElement;
const stage = node('stage');
const friend = button('friend');
const pals = node('pals');
const others = new Map<number, HTMLButtonElement>();
const turn = button('turn');
const words = node('words');
const covers = node('covers');
const help = node('help') as HTMLDialogElement;
const narrow = matchMedia('(max-aspect-ratio: 4/5)');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const poly = document.querySelectorAll<SVGPolylineElement>('#path polyline');

function labels() {
  document.querySelector('h1')!.innerHTML = title;
  button('guide').innerHTML = icon('guide');
  button('sound').innerHTML = icon('off');
  document.querySelector('#help .close')!.innerHTML = icon('close');
  const names = {
    draw: '친구 그리기', dance: '춤추기', hide: '숨바꼭질',
    keep: '기억해', again: '한 번 더', move: '옮기기만', finish: '그만 찾기',
  } as const;
  for (const key of Object.keys(names) as (keyof typeof names)[]) {
    button(key).innerHTML = icon(key) + '<span>' + names[key] + '</span>';
  }
  button('steps').innerHTML = icon('steps') + '<span>춤 만들기</span>';
  button('steps').hidden = false;
  button('revise').innerHTML = icon('steps') + '<span>고치기</span>';
  button('journey').innerHTML = icon('leaf') + '<span>내 책</span>';
  button('explore').innerHTML = compass + '<span>탐험</span>';
  button('care').innerHTML = symbols.care + '<span>돌보기</span>';
  for (const tool of document.querySelectorAll<HTMLButtonElement>('[data-care]')) {
    const kind = tool.dataset.care as Care;
    tool.innerHTML = symbols[kind] + '<span>' + actions[kind] + '</span>';
    tool.onclick = () => careFor(kind);
  }
  button('cancel-care').innerHTML = icon('close');
  const signs = [icon('draw'), symbols.care, icon('keep'), icon('leaf'), icon('hide')];
  document.querySelectorAll('#howto li').forEach((item, index) => {
    item.insertAdjacentHTML('afterbegin', signs[index]!);
  });
}

// A borrowed tab opens an empty, temporary room on reload without reading the owner's storage.
let guest = openVisit();
const homecoming = arrive(guest);
const shelf = await mountSavePanel(createFamily(), guest, () => family, restored => {
  discardPreview();
  displayFamily(restored);
  drawFriend();
  burst(state.position);
  friend.focus({ preventScroll: true });
}, () => !hiding && !preview && !turning && !dragging);
let family: Family = shelf.initial;
let state = current(family);
let removed: Family | undefined;
let caring = false;
function selected(): Member {
  return family.friends.find(member => member.id === family.active)!;
}
function siblings() {
  return family.active === 0 ? [] : family.friends.filter(member =>
    member.id && member.id !== family.active && groupOf(member.id) === groupOf(family.active));
}
let turning = false;
let hiding = false;
let preview: { frames: Frame[]; origin: Point; steps?: readonly Move[] } | undefined;
let dragging: {
  id: number;
  start: Point;
  origin: Point;
  width: number;
  height: number;
  samples: Sample[];
  moving: boolean;
} | undefined;

function displayFamily(next: Family, undo?: Family) {
  family = next;
  state = current(next);
  removed = undo;
  node('undo-bar').hidden = !removed;
  protectCorner();
}
function replaceFamily(next: Family, undo?: Family, consume = false) {
  if (family === next) return shelf.last();
  const previous = family;
  displayFamily(next, undo);
  return guest || shelf.readOnly ? Promise.resolve(false) : shelf.save(next, consume ? { workingBeforeUndo: previous } : {});
}
function commit(...steps: FamilyAction[]) {
  if (guest && steps.some(step => ['add','select','remove','draw','name','tale','clear-tale','trail'].includes(step.type))) {
    return Promise.resolve(false);
  }
  return replaceFamily(steps.reduce(change, family));
}
function protectCorner() {
  const onRight = state.room === 'bedroom';
  // Prefer a clear corner even if several drawings were moved to the edge.
  const nearby = [selected(), ...siblings()].filter(({ position }) =>
    (onRight ? ROOM_WIDTH - position.x : position.x) < 270);
  const slots = [596, 330, 156];
  const gap = (slot: number) => Math.min(...nearby.map(m => Math.abs(m.position.y - slot)));
  const best = slots.find(slot => gap(slot) > 128) ?? slots.sort((a, b) => gap(b) - gap(a))[0]!;
  turn.style.bottom = best === 596 ? '' : (100 * (1 - best / ROOM_HEIGHT)) + '%';
}
function screen(element: HTMLElement, point: Point) {
  element.style.left = (point.x / ROOM_WIDTH * 100) + '%';
  element.style.top = (point.y / ROOM_HEIGHT * 100) + '%';
}
function drawFriend() {
  const count = family.friends.length - 1;
  button('album').innerHTML = symbols.album + '<span>친구첩</span><b>' + count + '/' + LIMIT + '</b>';
  button('album').setAttribute('aria-label', `친구첩, ${LIMIT}자리 중 ${count}마리`);
  button('draw').querySelector('span')!.textContent = count === LIMIT ? '친구 고치기' : '친구 그리기';
  button('dance').querySelector('span')!.textContent = siblings().length ? '다 같이 춤' : '춤추기';
  stage.classList.toggle('group', siblings().length > 0);
  button('journey').setAttribute('aria-label', `내 책, ${friendName(selected())}의 모험`);
  if (!guest && !shelf.readOnly) button('explore').setAttribute('aria-label', `탐험 지도, 오늘의 친구 ${friendName(selected())}`);
  dress(friend, selected());
  pose(state.position);
  pals.replaceChildren();
  others.clear();
  for (const member of siblings()) {
    const actor = document.createElement('button');
    actor.className = 'actor';
    dress(actor, member);
    screen(actor, member.position);
    actor.addEventListener('pointerdown', e => grab(e, member.id));
    actor.addEventListener('click', e => {
      if (e.detail === 0 && !hiding && !turning && !dragging) {
        choose(member.id);
        dance();
      }
    });
    others.set(member.id, actor);
    pals.append(actor);
  }
  protectCorner();
}
function choose(id: number) {
  discardPreview();
  commit({ type: 'select', id });
  drawFriend();
  friend.focus({ preventScroll: true });
}
function pose(point: Point, angle = 0) {
  screen(friend, point);
  friend.style.setProperty('--tilt', angle + 'deg');
}
function renderRoom() {
  const outside = state.room === 'garden';
  node('scene').innerHTML = roomArt(state.room, 'open');
  node('room').textContent = outside ? '마당' : '내 방';
  stage.dataset.room = state.room;
  protectCorner();
  const destination = outside ? '내 방' : '마당';
  turn.innerHTML = icon('turn') + '<span>' + destination + '</span>';
  turn.setAttribute('aria-label', '책장을 넘겨 ' + destination + '으로');
  pose(state.position);
}

let wordsTimer = 0;
function placeWords() {
  if (words.hidden || !stage.clientWidth) return;
  const { x, y } = state.position;
  const inset = (words.offsetWidth / 2 + 9) / stage.clientWidth * ROOM_WIDTH;
  const need = words.offsetHeight + friend.offsetHeight * .64 + 10;
  const above = y * stage.clientHeight / ROOM_HEIGHT;
  words.classList.toggle('below', above < need && above < stage.clientHeight / 2);
  screen(words, { x: Math.max(inset, Math.min(ROOM_WIDTH - inset, x)), y });
  const tail = (x / ROOM_WIDTH * stage.clientWidth - words.offsetLeft) + words.offsetWidth / 2;
  words.style.setProperty('--tail', Math.max(15, Math.min(80, tail * 100 / words.offsetWidth)) + '%');
}
const balloon = new ResizeObserver(() => {
  placeWords();
  if (!dragging) return;
  const rect = stage.getBoundingClientRect();
  if (Math.abs(rect.width - dragging.width) > 1 || Math.abs(rect.height - dragging.height) > 1) {
    cancelDrag();
  }
});
balloon.observe(stage);
balloon.observe(words);
function say(message: string, ms = 0) {
  window.clearTimeout(wordsTimer);
  words.hidden = !message;
  if (!message) return;
  words.textContent = message;
  placeWords();
  if (ms) wordsTimer = window.setTimeout(() => { words.hidden = true; }, ms);
}
function displayTools() {
  node('tools').hidden = hiding || !!preview || caring;
  node('nurture').hidden = !caring;
  button('care').setAttribute('aria-expanded', String(caring));
  button('album').disabled = hiding || !!preview;
  button('journey').disabled = hiding || !!preview;
  button('explore').disabled = hiding || !!preview;
  // An arrow sequence is defined from this friend's current position.
  // Keep it intact until the child chooses to remember it or stop editing.
  pals.hidden = hiding || !!preview?.steps;
  node('peek').hidden = !hiding;
  node('memory').hidden = !preview || hiding;
  button('revise').hidden = !preview?.steps;
  button('move').querySelector('span')!.textContent = preview?.steps ? '그만두기' : '옮기기만';
  button('again').querySelector('span')!.textContent = reduce.matches ? '춤 보기' : '한 번 더';
  turn.hidden = hiding || !!preview?.steps;
}
function trail(points: readonly Point[]) {
  const coords = points.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');
  for (const line of poly) line.setAttribute('points', coords);
}

// Only the choreography uses ticks. Particles, speech and sounds are immediate feedback.
function burst(point: Point, water = false) {
  effect(water ? 'splash' : 'bubble');
  if (reduce.matches) return;
  const splash = document.createElement('div');
  splash.className = water ? 'burst splash' : 'burst';
  screen(splash, point);
  for (let i = 0; i < 8; i++) {
    const bit = document.createElement('i');
    bit.style.setProperty('--dir', ((water ? -75 : 0) + i * (water ? 21 : 45)) + 'deg');
    bit.style.setProperty('--r', (i % 2 ? 1 : .75).toString());
    splash.append(bit);
  }
  node('effects').append(splash);
  setTimeout(() => splash.remove(), 720);
}
function landing(point: Point) {
  // The art is center-cropped on a tall screen. Use painted-space coordinates for hit tests.
  const x = narrow.matches ? 600 + (point.x - 600) * .65 : point.x;
  const y = point.y + (narrow.matches ? 51 : 71);
  if (state.room === 'garden' && ((x - 855) / 208) ** 2 + ((y - 490) / 92) ** 2 <= 1) {
    burst({ x: point.x, y }, true);
  } else {
    burst(point);
  }
}
let loop = 0;
let trailTimer = 0;
function footprint(actor: HTMLButtonElement, point: Point, tick: number) {
  const trait = actor.dataset.trait as Care | '';
  if (!trait || reduce.matches || tick % 7 !== 0) return;
  const mark = trailMark(trait, tick);
  screen(mark, point);
  node('effects').append(mark);
}
reduce.addEventListener('change', () => {
  node('effects').replaceChildren();
  if (preview) displayTools();
  if (reduce.matches && loop) {
    stopDance();
    if (preview) trail(dancePath(preview.frames, preview.origin));
    landing(state.position);
    say(preview ? '이 춤, 기억할까?' : '춤을 췄어!', preview ? 0 : 3000);
  }
});
function stopDance() {
  cancelAnimationFrame(loop);
  clearTimeout(trailTimer);
  if (!dragging) trail([]);
  loop = 0;
  friend.classList.remove('dancing');
  for (const member of siblings()) {
    const actor = others.get(member.id);
    if (actor) {
      actor.classList.remove('dancing');
      actor.style.removeProperty('--tilt');
      screen(actor, member.position);
    }
  }
  pose(state.position);
}

function dance(frames = state.dance, origin = state.position, request: 'auto' | 'again' | 'group' = 'auto') {
  if (turning || hiding || dragging) return;
  caring = false;
  displayTools();
  say('');
  stopDance();
  const path = dancePath(frames, origin);
  // Show a still path by default. The dedicated play buttons let a child
  // deliberately replay the exact steps, with decorative motion still off.
  if (reduce.matches && request === 'auto') {
    trail(path);
    if (!preview) trailTimer = window.setTimeout(() => trail([]), 3000);
    landing(state.position);
    say(preview ? '이 춤, 기억할까?' : '춤을 췄어!', preview ? 0 : 3000);
    return;
  }
  effect('bubble');
  friend.classList.add('dancing');
  const group = request === 'group' ? siblings().map(m => ({
    actor: others.get(m.id)!, path: dancePath(m.dance, m.position),
  })) : [];
  for (const { actor } of group) actor.classList.add('dancing');
  const ticks = Math.max(path.length, ...group.map(m => m.path.length));
  const at = (points: readonly Frame[], tick: number) =>
    points[points.length < ticks ? tick % points.length : Math.min(tick, points.length - 1)]!;
  const started = performance.now();
  let lastTick = -1;
  function play(now: number) {
    const tick = Math.max(0, Math.floor((now - started) / TICK_MS));
    if (tick <= ticks + 2) {
      if (lastTick !== tick) {
        const frame = at(path, tick);
        footprint(friend, frame, tick);
        for (const { actor, path: steps } of group) {
          const part = at(steps, tick);
          screen(actor, part);
          footprint(actor, part, tick);
          actor.style.setProperty('--tilt', part.angle + 'deg');
        }
        pose(frame, frame.angle);
        lastTick = tick;
      }
      loop = requestAnimationFrame(play);
    } else {
      stopDance();
      if (preview && reduce.matches) trail(path);
      landing(state.position);
      if (preview) say('이 춤, 기억할까?');
    }
  }
  loop = requestAnimationFrame(play);
}
function discardPreview() {
  stopDance();
  caring = false;
  preview = undefined;
  displayTools();
  trail([]);
  say('');
}

function pointAt(event: MouseEvent): Point {
  const rect = stage.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * ROOM_WIDTH / rect.width,
    y: (event.clientY - rect.top) * ROOM_HEIGHT / rect.height,
  };
}
function move(point: Point) {
  if (preview?.steps) return;
  discardPreview();
  commit({ type: 'move', position: point });
  pose(state.position);
  landing(state.position);
}

function grab(event: PointerEvent, id: number) {
  if (turning || hiding || dragging || preview?.steps || !event.isPrimary || event.button !== 0) return;
  if (family.active !== id) choose(id);
  else discardPreview();
  const rect = stage.getBoundingClientRect();
  friend.setPointerCapture(event.pointerId);
  dragging = {
    id: event.pointerId, start: pointAt(event), origin: state.position,
    width: rect.width, height: rect.height,
    samples: [{ ...state.position, ms: 0 }], moving: false,
  };
}
friend.addEventListener('pointerdown', event => grab(event, family.active));
document.addEventListener('pointerdown', event => {
  if (dragging && event.pointerId !== dragging.id) cancelDrag();
}, true);
function follow(event: PointerEvent) {
  if (!dragging || dragging.id !== event.pointerId) return;
  const rect = stage.getBoundingClientRect();
  if (Math.abs(rect.width - dragging.width) > 1 || Math.abs(rect.height - dragging.height) > 1) {
    cancelDrag();
    return;
  }
  const at = pointAt(event);
  const dx = at.x - dragging.start.x;
  const dy = at.y - dragging.start.y;
  if (!dragging.moving) {
    if (Math.hypot(dx, dy) < 10) return;
    dragging.moving = true;
    dragging.samples[0]!.ms = event.timeStamp;
    friend.classList.add('held');
  }
  const { samples, origin } = dragging;
  const last = samples[samples.length - 1]!;
  const x = Math.max(MIN_X, Math.min(MAX_X, origin.x + dx));
  const y = Math.max(MIN_Y, Math.min(MAX_Y, origin.y + dy));
  const ms = Math.max(last.ms, event.timeStamp);
  if (samples.length >= MAX_SAMPLES) samples.pop();
  samples.push({ x, y, ms });
  pose({ x, y }, Math.max(-18, Math.min(18, (x - last.x) * .6)));
  if (samples.length % 2 === 0) trail(samples.slice(-160));
}
friend.addEventListener('pointermove', follow);
friend.addEventListener('pointerup', (event) => {
  if (!dragging || dragging.id !== event.pointerId) return;
  follow(event);
  if (!dragging || dragging.id !== event.pointerId) return;
  const { origin, samples, moving } = dragging;
  dragging = undefined;
  friend.classList.remove('held');
  trail([]);
  if (!moving) {
    dance();
    return;
  }
  const end = samples[samples.length - 1]!;
  commit({ type: 'move', position: { x: end.x, y: end.y } });
  // Keep a quick flick visible, even on devices that dispatch only two pointer events.
  const duration = end.ms - samples[0]!.ms;
  if (duration < 260) {
    samples.forEach((sample, index) => {
      sample.ms = 260 * index / (samples.length - 1);
    });
  }
  const frames = danceFrom(samples);
  if (!frames.some(frame => frame.x || frame.y)) {
    pose(state.position);
    return;
  }
  preview = { frames, origin };
  displayTools();
  dance(frames, origin);
  if (duration > MAX_DANCE_MS) say('처음 8초를 따라 할게!', 2000);
});
function cancelDrag() {
  if (!dragging) return;
  dragging = undefined;
  friend.classList.remove('held');
  trail([]);
  discardPreview();
}
function drop(event: PointerEvent) {
  if (event.pointerId !== dragging?.id) return;
  cancelDrag();
}
friend.addEventListener('lostpointercapture', drop);
friend.addEventListener('pointercancel', drop);
friend.addEventListener('click', event => {
  if (preview?.steps) dance(preview.frames, preview.origin);
  else if (event.detail === 0) dance();
});
friend.addEventListener('keydown', event => {
  if (turning || hiding || dragging) return;
  if (event.key === 'Enter' && event.shiftKey) {
    event.preventDefault();
    if (!event.repeat) stepEditor();
    return;
  }
  const shift: Record<string, [number, number]> = {
    ArrowDown: [0, 30], ArrowUp: [0, -30], ArrowLeft: [-30, 0], ArrowRight: [30, 0],
  };
  const delta = shift[event.key];
  if (!delta) return;
  event.preventDefault();
  move({ x: state.position.x + delta[0], y: state.position.y + delta[1] });
});
let tappedPaper = false;
stage.addEventListener('pointerdown', event => { tappedPaper = event.target === stage; }, true);
stage.addEventListener('click', event => {
  if (!tappedPaper || event.target !== stage || hiding || turning || dragging) return;
  move(pointAt(event));
});

button('keep').onclick = event => {
  if (!preview || turning || dragging) return;
  protectConfirmation(node('tools'), event);
  const saved = commit({ type: 'teach', dance: preview.frames }, { type: 'move', position: preview.origin });
  discardPreview();
  friend.focus();
  burst(state.position);
  if (guest || shelf.readOnly) say('지금 노는 동안만 기억할게!', 3000);
  else void saved.then(ok => {
    if (!ok) {
      const retry = button('retry-save');
      if (document.activeElement === friend && !retry.hidden) retry.focus();
      return;
    }
    if (ok && shelf.last() === saved && !caring && !preview && !hiding && !turning && !dragging) {
      say('기억했어! 나를 톡 눌러 봐.', 3500);
    }
  });
};
button('again').onclick = () => {
  if (preview) dance(preview.frames, preview.origin, 'again');
};
button('move').onclick = event => {
  if (!preview || turning || dragging) return;
  protectConfirmation(node('tools'), event);
  discardPreview();
  friend.focus();
  landing(state.position);
};
function stepEditor(opener: HTMLElement = friend, event?: MouseEvent) {
  if (turning || hiding || dragging || (preview && !preview.steps)) return;
  const editing = preview?.steps;
  help.close();
  if (preview) {
    stopDance();
    trail(dancePath(preview.frames, preview.origin));
    say('이 춤, 기억할까?');
  } else discardPreview();
  openStepEditor(selected(), (frames, steps) => {
    preview = { frames, origin: state.position, steps };
    dance(frames, state.position);
    button('keep').focus();
  }, opener, editing, event);
}
button('compose').onclick = event => stepEditor(friend, event);
button('steps').onclick = event => stepEditor(button('steps'), event);
button('revise').onclick = event => { if (preview?.steps) stepEditor(button('revise'), event); };

function paint(id?: number, openingEvent?: MouseEvent, exploring = false) {
  if (guest || shelf.readOnly) return;
  const member = family.friends.find(m => m.id === id);
  openPaint(member?.ink ?? [], async (ink, asNew, saved) => {
    if (guest) return false;
    const next = member && !asNew
      ? change(change(family, { type: 'select', id: member.id }), { type: 'draw', ink })
      : change(family, { type: 'add', ink });
    // Only publish the new slot after the durable transaction. A failed retry
    // can never allocate a second friend or erase the old illustration.
    if (!await shelf.save(next, { retryPaint: () => paint(id, undefined, exploring) })) {
      shelf.rescueEdits(next, saved);
      return false;
    }
    displayFamily(next);
    drawFriend();
    burst(state.position);
    const form = forms[sketchOf(selected()).form];
    say(`${form.hint}이야! 같이 탐험할까?`, 4400);
    return true;
  }, id, family.friends.length > LIMIT, id === undefined ? '' : shelf.origin(id),
    id === undefined && family.friends.length > 1 && family.friends.length <= LIMIT
      ? place => choosePattern(family, place) : undefined,
    member ? shelf.previousDrawing(member) : undefined, openingEvent, exploring ? takeTrip : undefined);
}
function showAlbum(exploring = false) {
  openAlbum(family, (intent, event) => albumChoice(intent, event, exploring), shelf.readOnly ? undefined :
    id => shelf.save(change(family, { type: 'remove', id }), { deferred: true }));
}

// Failed edits stay in the editor. The next visit, or a later save of the
// room, must never treat a discarded map as already saved.
async function saveTrail(trail: CustomTrail, onResolved: () => void) {
  if (guest || shelf.readOnly) return false;
  const next = change(family, { type: 'trail', trail });
  if (!await shelf.save(next, { deferred: true })) {
    shelf.rescueEdits(next, onResolved);
    return false;
  }
  displayFamily(next);
  return true;
}
function albumChoice(intent: AlbumIntent, event?: MouseEvent, exploring = false) {
  if (guest) return;
  if (intent.type === 'add') {
    paint(undefined, event, exploring);
  } else if (intent.type === 'edit') {
    paint(intent.id, event, exploring);
  } else if (intent.type === 'remove') {
    // The saved slot identity distinguishes a later replacement from undo.
    displayFamily(change(family, { type: 'remove', id: intent.id }), family);
    drawFriend();
    button('undo-remove').focus({ preventScroll: true });
  } else {
    choose(intent.id);
    if (exploring) takeTrip(event);
    else say('같이 놀자!', 1400);
  }
}
button('undo-remove').onclick = () => {
  if (guest || !removed || turning || dragging) return;
  if (hiding) reveal(false);
  discardPreview();
  void replaceFamily(removed, undefined, true);
  drawFriend();
  burst(state.position);
  button('album').focus({ preventScroll: true });
};
button('draw').onclick = event => {
  if (guest || turning || dragging || hiding) return;
  discardPreview();
  if (family.friends.length - 1 >= LIMIT) showAlbum();
  else paint(undefined, event);
};
button('album').onclick = () => {
  if (guest || turning || dragging || hiding || preview) return;
  discardPreview();
  showAlbum();
};
function takeTrip(event?: MouseEvent, returning?: typeof homecoming) {
  if (guest || turning || dragging || hiding || preview || shelf.readOnly || document.querySelector('dialog[open]')) return;
  const member = selected();
  const pending = shelf.pendingSave();
  if (pending) {
    void pending.then(ok => { if (ok && member === selected()) takeTrip(event, returning); });
    return;
  }
  if (!shelf.available()) {
    shelf.report();
    return;
  }
  discardPreview();
  const ready = () => !guest && member === selected() && shelf.available() && !turning && !dragging && !preview && !hiding;
  openAtlas(member, { id: member.id, origin: shelf.origin(member.id) }, button('explore'), {
    ready,
    canDraw: family.friends.length <= LIMIT,
    open(where, story) {
      if (!ready()) return;
      if (where === 'draw') return paint(undefined, undefined, true);
      if (where === 'album') return showAlbum(true);
      if (story && (!member.tale || emptyStory(member.tale))) void commit({ type: 'tale', tale: story });
      button('journey').click();
      button('journey-tab-' + where).click();
    },
  }, event, returning?.area);
}
button('explore').onclick = takeTrip;
button('journey').onclick = () => {
  if (turning || dragging || hiding || preview) return;
  discardPreview();
  const readOnly = guest || shelf.readOnly;
  openJourney(selected(), name => {
    commit({ type: 'name', name });
    drawFriend();
    return selected();
  }, () => button('care').click(), progress => {
    void commit({ type: 'progress', progress });
    return selected();
  }, readOnly, shelf.pendingSave, readOnly ? undefined : tale => {
    void commit(tale ? { type: 'tale', tale } : { type: 'clear-tale' });
    return selected();
  }, readOnly && !selected().trail ? undefined : (opener, saved) =>
    openTrailMaker(selected(), selected().trail, readOnly ? undefined : async (trail, onResolved) => {
      if (!await saveTrail(trail, onResolved)) return false;
      saved(selected());
      return true;
    }, opener, undefined, readOnly ? undefined :
      openTrailDraft(() => window.sessionStorage, selected().id, shelf.origin(selected().id))),
    readOnly || family.friends.length < 2 ? undefined :
    picked => chooseCompanion(family, picked));
};
button('dance').onclick = () => dance(state.dance, state.position, 'group');
friend.addEventListener('animationend', event => {
  if (event.animationName === 'bigger') friend.classList.remove('grew');
});

function careFor(kind: Care) {
  if (!caring || turning || dragging || hiding) return;
  const last = selected();
  const previous = growth(last.care).stage;
  discardPreview();
  commit({ type: 'care', kind });
  const member = selected();
  const next = growth(member.care).stage;
  if (next !== previous) dress(friend, member);
  if (kind === 'play') dance();
  else if (!reduce.matches) {
    friend.animate([
      { scale: '1' }, { scale: kind === 'hug' ? '1.12' : '.92' }, { scale: '1' },
    ], { duration: 400, iterations: 2 });
  }
  const treat = document.createElement('div');
  treat.className = 'treat';
  treat.innerHTML = symbols[kind];
  screen(treat, state.position);
  node('effects').append(treat);
  setTimeout(() => treat.remove(), 1000);
  burst(state.position);
  if (next > previous && !reduce.matches) {
    friend.classList.remove('grew');
    requestAnimationFrame(() => friend.classList.add('grew'));
  }
  const repeat = last.care.at(-1) === kind && previous < 2;
  say(repeat ? '이번엔 다른 걸 해 볼까?' : careWords(member, kind, previous), 3000);
  button('care').focus({ preventScroll: true });
}
button('care').onclick = () => {
  if (turning || dragging || hiding || preview) return;
  discardPreview();
  caring = true;
  displayTools();
  const member = selected();
  const { trait } = growth(member.care);
  const last = member.care.at(-1);
  say(trait ? `${stageLabel(member)} 친구랑 놀자!` : last ? '또 뭘 해 볼까?' : '함께 놀면 쑥쑥 자라!');
  const marks = document.createElement('span');
  marks.className = 'seeds';
  marks.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 5; ++i) {
    const mark = document.createElement('i');
    const kind = member.care[i];
    if (kind) mark.innerHTML = symbols[kind];
    marks.append(mark);
  }
  words.append(marks);
  document.querySelector<HTMLButtonElement>('[data-care]')!.focus({ preventScroll: true });
};
button('cancel-care').onclick = () => {
  discardPreview();
  button('care').focus({ preventScroll: true });
};

let rounds = 0;
function reveal(found: boolean) {
  hiding = false;
  covers.hidden = true;
  covers.replaceChildren();
  friend.disabled = false;
  displayTools();
  pose(state.position);
  if (found) {
    landing(state.position);
    say('까꿍!', 2500);
  } else {
    say('');
  }
  button('hide').focus({ preventScroll: true });
}

button('hide').onclick = () => {
  if (turning || dragging || hiding) return;
  discardPreview();
  hiding = true;
  displayTools();
  covers.hidden = false;
  const spot = (Math.floor(state.position.x / 400) + ++rounds + state.dance.length) % 3;
  const prompt = document.querySelector('#peek strong')!;
  prompt.textContent = '어디 숨었을까?';
  const choices = ['빨간', '초록', '파란'];
  friend.disabled = true;
  pose({ x: 222 + spot * 378, y: 434 });
  choices.forEach((label, index) => {
    const cover = document.createElement('button');
    screen(cover, { x: 222 + index * 378, y: 396 });
    cover.innerHTML = blanket(index);
    cover.setAttribute('aria-label', label + ' 이불 들추기');
    cover.onclick = () => {
      if (spot === index) {
        reveal(true);
      } else {
        effect('paper');
        cover.classList.add('lifted');
        cover.disabled = true;
        prompt.textContent = '여긴 비었네!';
        covers.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true });
      }
    };
    covers.append(cover);
  });
  effect('paper');
  covers.querySelector('button')?.focus({ preventScroll: true });
};
button('finish').onclick = () => reveal(false);

bindLeaf({
  stage, turn, friend, flip: node('flip'),
  start() {
    if (hiding || turning || dragging || preview?.steps) return;
    stopDance();
    caring = false;
    displayTools();
    say('');
    turning = true;
    return state;
  },
  finish(turned) {
    turning = false;
    if (!turned) {
      say(preview ? '이 춤, 기억할까?' : '여기 있지!', preview ? 0 : 1500);
      return;
    }
    discardPreview();
    commit({ type: 'turn' });
    renderRoom();
    for (const m of siblings()) screen(others.get(m.id)!, m.position);
    effect('paper');
    say('까꿍! 나를 톡 눌러 봐.', 2900);
  },
});

button('sound').onclick = () => {
  const enabled = switchSound();
  button('sound').setAttribute('aria-pressed', String(enabled));
  button('sound').innerHTML = icon(enabled ? 'on' : 'off');
};
button('guide').onclick = () => {
  if (turning || dragging) return;
  stopDance();
  button('compose').disabled = hiding || !!preview;
  button('lend').disabled = !shelf.available() || hiding || !!preview;
  const story = selected().tale;
  node('share-tale').hidden = guest || shelf.readOnly || !story || emptyStory(story);
  button('lend-tale').disabled = button('lend').disabled;
  button('lend-trail').hidden = guest || shelf.readOnly || !selected().trail;
  button('lend-trail').disabled = button('lend').disabled;
  button('restore-last').disabled = !shelf.available() || hiding || !!preview;
  const drafts = node('orphan-drafts');
  drafts.replaceChildren();
  if (!guest && !shelf.readOnly && !hiding && !preview) {
    const occupied = new Set(family.friends.map(member => member.id));
    for (let id = 1; id <= LIMIT; ++id) {
      if (occupied.has(id)) continue;
      try {
        if (readPaintDraft(window.sessionStorage, id, []).type !== 'detached') continue;
      } catch { break; }
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = `${id}번에 그리던 그림 열기`;
      edit.onclick = event => {
        help.close();
        discardPreview();
        paint(id, event);
      };
      drafts.append(edit);
    }
  }
  help.showModal();
};
// A held Enter follows focus into a newly opened screen. For example,
// previewing a dance must not also press “기억해” and replace the saved one.
document.addEventListener('keydown', event => {
  if (event.repeat && !event.isComposing && event.keyCode !== 229 &&
      (event.key === 'Escape' || (event.key === 'Enter' && event.target instanceof HTMLButtonElement))) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if (hiding) reveal(false);
  else if (caring) button('cancel-care').click();
  else if (!turning && !dragging) {
    const memoryHadFocus = node('memory').contains(document.activeElement);
    discardPreview();
    if (memoryHadFocus) friend.focus();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (loop) stopDance();
  cancelDrag();
});
function visitorTools() {
  node('visitor').hidden = !guest;
  node('album').hidden = guest;
  for (const id of ['draw', 'owner-tools', 'explore']) node(id).hidden = guest || shelf.readOnly;
  if (guest || shelf.readOnly) button('explore').removeAttribute('aria-label');
  // The finished stories live independently from the editable friend album.
  if (shelf.readOnly && !guest) node('owner-tools').before(button('open-tales'));
  button('open-tales').hidden = guest;
  document.body.classList.toggle('visiting', guest);
  if (guest || shelf.readOnly) {
    node('guide-book').textContent = '‘내 책’을 열어 봐. 함께 별을 찾고 길을 만들어 봐. 지금 놀이는 이 창에서만 이어져.';
    node('guide-save').hidden = node('howto').querySelector('li')!.hidden = true;
  }
  if (guest) {
    // Hidden owner controls and temporary marks must not describe another
    // drawing or reveal a care history when lending an older edition.
    node('orphan-drafts').replaceChildren();
    node('share-tale').hidden = button('lend-trail').hidden = true;
    words.replaceChildren();
    node('effects').replaceChildren();
    rounds = 0;
  }
}
function canLend() {
  return !guest && !turning && !dragging && !hiding && !preview && !shelf.readOnly && shelf.available();
}
function lend(event: MouseEvent, shared?: 'tale' | 'trail') {
  if (!canLend() || (shared && !selected()[shared])) return;
  if (shared === 'tale' && emptyStory(selected().tale!)) return;
  startVisit(visitingFamily(family, shared), shared, event);
}
function lendEdition(hero: Member, dismiss: () => void, event: MouseEvent) {
  if (!help.open || !canLend() || !hero.tale) return false;
  return startVisit(visitingTale(hero), 'tale', event, dismiss);
}
function startVisit(
  copy: Family, shared: 'tale' | 'trail' | undefined, event: MouseEvent, dismiss?: () => void,
) {
  if (!beginVisit()) {
    node('lend-error').hidden = false;
    return false;
  }
  node('lend-error').hidden = true;
  if (!shelf.visit()) return false;
  guest = true;
  arrive(true);
  dismiss?.();
  help.close();
  discardPreview();
  displayFamily(copy);
  renderRoom();
  visitorTools();
  drawFriend();
  friend.focus({ preventScroll: true });
  if (shared) {
    button('journey').click();
    button(shared === 'tale' ? 'journey-tab-mine' : 'journey-tab-path').click();
    if (shared === 'trail') document.querySelector<HTMLButtonElement>('.journey [data-do=custom]')?.click();
    // A second touch on the handoff button belongs to the parent. Let the
    // reader reuse that spot once they have made a different choice.
    // A custom trail opens in its own modal above the book.
    const reading = document.activeElement?.closest('dialog');
    if (reading && event.detail) {
      protectConfirmation(reading, event);
      reading.addEventListener('click', function firstChoice(choice) {
        if (!(choice.target instanceof Element && choice.target.closest('button:enabled'))) return;
        protectConfirmation(reading);
        reading.removeEventListener('click', firstChoice, true);
      }, true);
    }
  } else say('우리 둘이 같이 놀자!', 2500);
  return true;
}
button('lend').onclick = event => lend(event);
button('lend-tale').onclick = event => lend(event, 'tale');
button('lend-trail').onclick = event => lend(event, 'trail');
button('open-tales').onclick = () => {
  if (!guest) openTaleShelf('manage', help.open && canLend() ? lendEdition : undefined);
};
button('return-owner').onclick = event => {
  if (!guest || turning || dragging) return;
  protectConfirmation(button('owner-book'), event);
  (node('return-dialog') as HTMLDialogElement).showModal();
};
button('owner-book').onclick = () => {
  if (!guest) return;
  node('return-error').hidden = returnToOwner();
};
labels();
visitorTools();
node('opening').hidden = true;
const main = document.querySelector('main')!;
main.hidden = main.inert = false;
renderRoom();
drawFriend();
displayTools();
say('나를 잡고 움직여 봐!');
function openMapLink(returning?: typeof homecoming) {
  if (guest || (!returning && location.hash !== '#explore')) return;
  if (location.hash === '#explore') history.replaceState(null, '', location.pathname + location.search);
  if (!returning || (returning.id === family.active && returning.origin === shelf.origin(family.active))) {
    takeTrip(undefined, returning);
  } else say('친구첩이 바뀌었어. 같이 갈 친구를 다시 골라 줘.', 5000);
}
openMapLink(homecoming);
window.addEventListener('hashchange', () => openMapLink());
window.addEventListener('pageshow', event => {
  if (event.persisted && document.querySelector('.atlas[open]')) location.reload();
});
