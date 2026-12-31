// 파일명: fork-picker.ts
// 경로: studio/toy/fork-picker.ts
// 목적: 두 장면의 장소와 모습, 몸짓을 미리 보고 함께 원고에 넣음
// 작성자: AI전략팀
// 작성일: 2026-12-27
// 수정일: 2026-12-29

import { protectConfirmation } from './confirm-tap.js';
import { handleDialogBack, returnFocus, watchBookFocus } from './dialog-focus.js';
import type { Member } from './family.js';
import { previewPortraits, stageLabel } from './growth.js';
import { landscape } from './illustration.js';
import { motions, places } from './my-tale.js';
import type { Motion, Place, TaleLook } from './my-tale.js';
import type { ForkChoice } from './tale-fork.js';
import { performMotion } from './tale-motion.js';
import { stamp } from './tale-stamp.js';
import { motionIcon } from './tap-editor.js';

type Side = 0 | 1;
type Scene = { place?: Place; look?: TaleLook | undefined; motion: Motion };
const looks: readonly (TaleLook | undefined)[] = [undefined, 'bud', 'snack', 'hug', 'play', 'baby'];
const locations = Object.keys(places) as Place[];
const moves = Object.keys(motions) as Motion[];

/** 두 장소를 고른 뒤 확인할 때만 양쪽 장면을 한 번에 전달함 */
export function openForkPicker(
  hero: Member, parent: number, opener: HTMLButtonElement, openingEvent: MouseEvent,
  apply: (first: ForkChoice, second: ForkChoice, event: MouseEvent) => void,
) {
  if (document.querySelector('dialog.tale-fork[open]')) return;
  const box = document.createElement('dialog');
  box.className = 'journey tale-fork';
  box.setAttribute('aria-labelledby', 'fork-heading');
  const scenes: [Scene, Scene] = [{ motion: 'hop' }, { motion: 'hop' }];
  let active: Side = 0;
  const number = (side: number) => parent * 2 + side;
  box.innerHTML = `<div class="fork-paper">
    <h2 id="fork-heading">${parent}쪽에서 두 갈래로</h2>
    <div class="fork-pages">${scenes.map((_, i) => `<div class="fork-side">
      <div class="fork-frame">
        <div class="fork-art" aria-hidden="true"></div>
        <button type="button" data-fork-side="${i}"><span></span></button>
      </div>
      <button type="button" data-fork-look="${i}"></button>
      <div class="fork-motions" role="group" aria-label="${number(i)}쪽 몸짓">
        ${moves.map(motion => `<button type="button" data-fork-motion="${motion}"
          aria-label="${number(i)}쪽 ${motions[motion]}">${motionIcon(motion)}<span>${motions[motion]}</span></button>`).join('')}
      </div>
    </div>`).join('')}</div>
    <p role="status" aria-live="polite"></p>
    <div class="my-places" role="group" aria-label="갈림길의 장소">
      ${locations.map(place => `<button type="button" data-fork-place="${place}">${stamp(place)}${places[place]}</button>`).join('')}
    </div>
    <footer><button type="button" data-fork-cancel>돌아가기</button>
      <button type="button" class="go" data-fork-apply disabled>두 쪽 넣기</button></footer>
  </div>`;
  const get = (selector: string) => box.querySelector<HTMLButtonElement>(selector)!;
  const palette = box.querySelector<HTMLElement>('.my-places')!;
  const cards = box.querySelectorAll<HTMLElement>('.fork-side');
  const confirm = get('[data-fork-apply]');
  const status = box.querySelector('p')!;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function stopPreview() {
    for (const actor of box.querySelectorAll('.fork-actor')) {
      for (const animation of actor.getAnimations()) animation.cancel();
    }
  }
  reduced.addEventListener('change', stopPreview);
  box.addEventListener('close', () => reduced.removeEventListener('change', stopPreview), { once: true });

  function render(redraw: boolean) {
    const portrait = previewPortraits('fork-ink');
    scenes.forEach(({ place, look, motion }, side) => {
      const card = cards[side]!;
      const page = get(`[data-fork-side="${side}"]`);
      const switcher = get(`[data-fork-look="${side}"]`);
      const title = `${number(side)}쪽 · ${place ? places[place] : '어디로?'}`;
      const label = look ? stageLabel(hero, look) : '지금 모습';
      if (redraw) {
        const prefix = 'fork-' + side;
        const art = `<span class="fork-actor">${portrait(hero, prefix, look)}</span>`;
        card.querySelector('.fork-art')!.innerHTML = place
          ? landscape(place, art, prefix) : `<div class="fork-sketch">${art}</div>`;
      }
      page.querySelector('span')!.textContent = title;
      page.setAttribute('aria-pressed', String(side === active));
      page.setAttribute('aria-label', `${title}, ${label}, 장소 고르기`);
      page.setAttribute('aria-description', `몸짓 ${motions[motion]}`);
      for (const button of card.querySelectorAll<HTMLButtonElement>('[data-fork-motion]')) {
        button.setAttribute('aria-pressed', String(button.dataset.forkMotion === motion));
      }
      switcher.textContent = '↻ ' + label;
      switcher.setAttribute('aria-label', `${number(side)}쪽 모습 바꾸기, ${label}`);
    });
    for (const button of palette.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.forkPlace === scenes[active].place));
    }
    confirm.disabled = !scenes.every(scene => scene.place);
    status.textContent = scenes[active].place
      ? '모습과 몸짓도 골라 봐'
      : `${number(active)}쪽의 장소를 골라 줘.`;
  }

  function close(event?: MouseEvent) {
    box.close();
    box.remove();
    if (opener.isConnected) {
      const book = opener.closest<HTMLElement>('.my-copy');
      if (book) protectConfirmation(book, event);
      returnFocus(opener);
    }
  }
  for (const side of [0, 1] as const) {
    get(`[data-fork-side="${side}"]`).onclick = () => {
      active = side;
      render(false);
    };
    get(`[data-fork-look="${side}"]`).onclick = () => {
      const scene = scenes[side];
      scene.look = looks[(looks.indexOf(scene.look) + 1) % looks.length];
      render(true);
    };
    for (const motion of moves) {
      const card = cards[side]!;
      const button = card.querySelector<HTMLButtonElement>(`[data-fork-motion="${motion}"]`)!;
      button.onclick = () => {
        scenes[side].motion = motion;
        render(false);
        performMotion(card.querySelector<HTMLElement>('.fork-actor')!, hero, motion);
      };
    }
  }
  for (const place of locations) {
    get(`[data-fork-place="${place}"]`).onclick = event => {
      scenes[active].place = place;
      const other = active === 0 ? 1 : 0;
      if (!scenes[other].place) {
        active = other;
        protectConfirmation(palette, event);
      }
      render(true);
    };
  }
  confirm.onclick = event => {
    if (!box.open || confirm.disabled || !opener.isConnected) return;
    const [a, b] = scenes;
    if (!a.place || !b.place) return;
    close(event);
    apply({ place: a.place, motion: a.motion, ...(a.look ? { look: a.look } : {}) },
      { place: b.place, motion: b.motion, ...(b.look ? { look: b.look } : {}) }, event);
  };
  get('[data-fork-cancel]').onclick = close;
  handleDialogBack(box, () => close());
  box.onkeydown = event => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault();
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const group = target.closest<HTMLElement>('.fork-motions, .my-places');
    if (!group) return;
    const buttons = [...group.querySelectorAll('button')];
    const columns = getComputedStyle(group).gridTemplateColumns.split(' ').length;
    const i = buttons.indexOf(target);
    const next = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 :
      event.key === 'ArrowUp' ? i - columns : event.key === 'ArrowDown' ? i + columns : i;
    if (next === i) return;
    event.preventDefault();
    buttons[next]?.focus();
  };
  render(true);
  document.body.append(box);
  protectConfirmation(box, openingEvent);
  // 다른 선택을 하면 창을 연 자리와 겹친 단추도 바로 쓸 수 있게 함
  box.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('button')) {
      protectConfirmation(box);
      if (!palette.contains(event.target)) protectConfirmation(palette);
    }
  });
  box.showModal();
  watchBookFocus(box, box);
  get('[data-fork-place]').focus({ preventScroll: true });
}
