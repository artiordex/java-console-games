// 파일명: atlas.ts
// 경로: studio/toy/atlas.ts
// 목적: 직접 그린 한 친구로 탐험하고 찾아낸 그림으로 내 동화를 시작함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import { depart, discoveries, rememberJump } from '../explorer.js';
import type { Traveler, Discovery } from '../explorer.js';
import { compass, island, sea, skiff, souvenir } from './atlas-art.js';
import { icon } from './art.js';
import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack, restoreDialogFocus, returnFocus } from './dialog-focus.js';
import { makeFieldStory, notes } from './field-notes.js';
import type { Member } from './family.js';
import { portraitOf, friendName } from './growth.js';
import { landscape } from './illustration.js';
import { emptyStory } from './my-tale.js';
import type { MyTale } from './my-tale.js';
import { moonHop } from './moon-hop.js';
import { performMotion } from './tale-motion.js';
import { effect } from './sound.js';

const destinations = { book: '게임북', kit: '과학 숲', learn: '말과 수', jump: '달 점프' };
type Island = keyof typeof destinations;
type Tool = 'draw' | 'album' | 'path' | 'mine';
type Actions = {
  ready: () => boolean;
  canDraw: boolean;
  open: (where: Tool, tale?: MyTale) => void;
};
const pages = Object.keys(notes) as Discovery[];

// 비공개 원본 선 대신 다 자란 모습까지 합친 투명 그림 한 장만 들고 감
async function snapshot(portrait: string) {
  const frame = document.createElement('template');
  frame.innerHTML = portrait;
  const drawing = frame.content.querySelector('svg')!;
  drawing.setAttribute('height', '320');
  drawing.setAttribute('width', '320');
  const blob = new Blob([new XMLSerializer().serializeToString(drawing)], { type: 'image/svg+xml' });
  const href = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = href;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(href);
  }
}

export function openAtlas(
  hero: Member, who: Traveler, opener: HTMLButtonElement, actions: Actions, opening?: MouseEvent,
  returning?: Island,
) {
  const dialog = document.createElement('dialog');
  const showAlbum = hero.id !== 0 || !actions.canDraw;
  dialog.className = 'atlas';
  dialog.setAttribute('aria-labelledby', 'atlas-title');
  dialog.innerHTML = `<header>
    <button class="atlas-switch">${showAlbum ? '친구첩' : '그리기'}</button>
    <button data-atlas-back hidden>지도</button>
    <h2 id="atlas-title"></h2>
    <button data-atlas-close aria-label="내 방으로">${icon('close')}</button>
  </header><div class="atlas-content"></div><p class="atlas-error" role="alert" hidden></p>`;
  const find = <T extends HTMLElement = HTMLElement>(key: string) => dialog.querySelector<T>(key)!;
  const content = find('.atlas-content');
  const heading = find('#atlas-title');
  const back = find('[data-atlas-back]');
  const error = find('.atlas-error');
  const name = friendName(hero);
  const face = portraitOf(hero, 'atlas-friend');
  let focusOn = `[data-stop=${returning ?? 'book'}]`;
  let cleanup: (() => void) | undefined;
  let page: Discovery | undefined;
  let pair: Discovery | undefined;
  let making = false;
  let leaving: object | undefined;

  function cancelDeparture() {
    leaving = undefined;
    dialog.removeAttribute('aria-busy');
  }

  function reset(title: string, sub: boolean) {
    cancelDeparture();
    cleanup?.();
    cleanup = undefined;
    page = undefined;
    pair = undefined;
    making = false;
    dialog.scrollTop = 0;
    back.hidden = !sub;
    find('.atlas-switch').hidden = sub;
    back.textContent = '지도';
    heading.innerHTML = sub ? title : compass + title;
    error.hidden = true;
    content.replaceChildren();
  }
  function close() {
    cancelDeparture();
    cleanup?.();
    cleanup = undefined;
    dialog.close();
    dialog.remove();
    restoreDialogFocus(opener);
  }
  function map() {
    reset('탐험 지도', false);
    const marks = discoveries(who);
    content.innerHTML = `<div class="atlas-water">
      ${sea()}
      ${(Object.keys(destinations) as Island[]).map(key => {
        const stamps = marks?.filter(code => notes[code].at === key) ?? [];
        const count = stamps.length ? ', 찾은 그림 ' + stamps.length + '개' : '';
        return `<button data-stop="${key}" aria-label="${destinations[key]}${count}">${island(key)}
          <b>${destinations[key]}</b><i>${stamps.map(code => souvenir[code]).join('')}</i></button>`;
      }).join('')}
      <button class="atlas-boat" aria-label="${name}의 춤 보기">
        <span>${name}</span><i>${face}</i>${skiff}
      </button>
    </div>
    <div class="atlas-pockets">
      <button data-notes>${icon('leaf')}<span>탐험 수첩</span>${marks ? `<b>${marks.length}/6</b>` : ''}
        <i>${(marks ?? []).map(code => souvenir[code]).join('')}</i>
      </button>
      <button data-tool="path">${icon('steps')}길 찾기</button>
      <button data-tool="mine">${icon('draw')}내 동화</button>
    </div>`;
    find('.atlas-boat').onclick = () => performMotion(find('.atlas-boat i'), hero, 'dance');
    if (dialog.open) returnFocus(find(focusOn));
    else find(focusOn).setAttribute('autofocus', '');
  }
  function tell(message: string) {
    error.textContent = message;
    error.hidden = false;
    error.scrollIntoView({ block: 'nearest' });
  }
  async function explore(key: Island, event: MouseEvent) {
    if (leaving || !Object.hasOwn(destinations, key)) return;
    if (key === 'jump') {
      reset('달 점프', true);
      cleanup = moonHop(content, face, name, () => rememberJump(who));
      protectConfirmation(content, event);
      returnFocus(find('[data-world=earth]'));
      return;
    }
    const request = {};
    leaving = request;
    dialog.setAttribute('aria-busy', 'true');
    try {
      const image = await snapshot(face);
      if (!dialog.open || leaving !== request) return;
      if (actions.ready() && depart(who, { name, image, dance: hero.dance }, key, page)) return;
    } catch { /* 그림 변환에 실패하면 방을 떠나지 않음 */ }
    if (leaving !== request) return;
    cancelDeparture();
    tell('이 창에서 친구를 데려갈 수 없어. 내 방의 그림은 그대로야. 달 점프는 여기서 해 볼 수 있어.');
  }
  function notebook(code: Discovery, preview: boolean, event?: MouseEvent, other?: Discovery) {
    reset(preview ? '동화 미리 보기' : '탐험 수첩', true);
    const marks = discoveries(who);
    const found = marks?.includes(code);
    const note = notes[code];
    page = code;
    pair = other;
    making = preview;
    if (preview) back.textContent = '수첩';
    const fresh = !hero.tale || emptyStory(hero.tale);
    const label = !found ? destinations[note.at] + ' 가기' : fresh ? '동화로 만들기' : '쓰던 동화 열기';
    const first = preview ? makeFieldStory(code, other) : undefined;
    const others = (marks ?? []).filter(item => item !== code);
    const extra = others.length ? `<div class="note-combine"><span>그림 하나 더?</span>
      <div class="note-tabs" role="group" aria-label="두 번째 그림 고르기">
      ${others.map(item => `<button data-pair="${item}" aria-pressed="${other === item}"
        aria-label="${notes[item].title} ${other === item ? '빼기' : '더하기'}">${souvenir[item]}</button>`).join('')}
      </div></div>` : '';
    content.innerHTML = `<div class="atlas-note">
      <div class="note-scene">${landscape(first?.pages[0]?.place ?? note.first[0], face, 'atlas-notes')}
        <i>${souvenir[code]}</i>${other ? '<i>' + souvenir[other] + '</i>' : ''}
      </div>
      <div class="note-words">
        <h3>${first?.title ?? (found ? note.title : destinations[note.at])}</h3>
        <p role="status">${first?.pages[0]?.line ?? (found ? note.found : note.prompt)}</p>
        ${first ? `<div class="note-ways">${first.pages.slice(1,3).map(({ no, sign, line }) =>
          `<p><b>${no}쪽 · ${sign}</b> ${other ? '' : line}</p>`).join('')}</div>
          <button class="atlas-go" data-tool="mine" data-start>이 동화로 시작</button>` :
          `<button class="atlas-go" ${!found ? `data-stop="${note.at}"` : fresh ? 'data-make-story' : 'data-tool="mine"'}>${label}</button>`}
      </div>
    </div>
    ${preview ? `${extra}<p class="note-hint" role="status">${other ? '일곱 쪽, 결말은 네 가지야!' : '세 쪽, 결말은 두 가지야!'} 내 동화에서 고쳐 봐.</p>` :
      `<div class="note-tabs" role="group" aria-label="수첩의 그림">
      ${pages.map(item => `<button data-note="${item}" data-found="${!!marks?.includes(item)}"
        aria-label="${notes[item].title}, ${marks?.includes(item) ? '찾은 그림' : '찾는 방법'}"
        aria-pressed="${item === code}">${souvenir[item]}</button>`).join('')}
      </div><p class="note-hint">${marks ? name + '의 수첩은 이 창에서만 이어져.' : '이 창은 찾은 그림을 기억할 수 없어.'}</p>`}`;
    protectConfirmation(find('.atlas-go'), event);
    returnFocus(find(preview ? '[data-atlas-back]' : `[data-note="${code}"]`));
  }
  function stepBack() {
    if (making && page) {
      notebook(page, false);
      returnFocus(find('[data-make-story]'));
    } else if (!back.hidden) map();
    else close();
  }
  find('[data-atlas-close]').onclick = close;
  function goToTool(tool: Tool, event: MouseEvent, tale?: MyTale) {
    close();
    actions.open(tool, tale);
    const next = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (next) protectConfirmation(next, event);
  }
  find('.atlas-switch').onclick = event => {
    if (leaving || !actions.ready()) return;
    goToTool(showAlbum ? 'album' : 'draw', event);
  };
  back.onclick = stepBack;
  content.onclick = event => {
    const btn = event.target instanceof Element ? event.target.closest('button') : null;
    if (!btn || leaving) return;
    const d = btn.dataset;
    if (d.stop) {
      if (!page) focusOn = `[data-stop="${d.stop}"]`;
      void explore(d.stop as Island, event);
    } else if (btn.hasAttribute('data-notes')) {
      focusOn = '[data-notes]';
      notebook(discoveries(who)?.at(-1) ?? 'book', false, event);
    } else if (d.note) {
      notebook(d.note as Discovery, false, event);
    } else if (btn.hasAttribute('data-make-story') && page && discoveries(who)?.includes(page)) {
      notebook(page, true, event);
    } else if (d.pair && making && page) {
      const item = d.pair as Discovery;
      const marks = discoveries(who);
      if (item === page || !marks?.includes(page) || !marks.includes(item)) return;
      notebook(page, true, event, pair === item ? undefined : item);
      returnFocus(find(`[data-pair="${item}"]`));
    } else if (d.tool && actions.ready()) {
      if (btn.hasAttribute('data-start')) {
        const marks = discoveries(who);
        if (!page || !making || !marks?.includes(page) || (pair && !marks.includes(pair))) {
          return tell('수첩의 그림이 바뀌었어. 지도를 다시 열어 줘.');
        }
        goToTool('mine', event, makeFieldStory(page, pair));
      } else goToTool(d.tool as Tool, event);
    }
  };
  handleDialogBack(dialog, stepBack);
  map();
  document.body.append(dialog);
  dialog.showModal();
  protectConfirmation(dialog, opening);
  effect('paper');
}
