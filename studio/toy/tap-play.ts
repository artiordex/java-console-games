// 쪽을 펼치면 첫 동작으로 돌아간다. 읽는 중의 순서는 원고와 분리한다.
import type { Member } from './family.js';
import type { TalePage } from './my-tale.js';
import { motions, tapStep } from './my-tale.js';
import { motionIcon } from './tap-editor.js';
import { performMotion } from './tale-motion.js';

const next = new WeakMap<HTMLButtonElement, number>();

export function tapControls(page: TalePage, editable: boolean): string {
  const { taps } = page;
  if (!taps && !editable) return '';
  const controls = editable ? `<button data-make="taps" aria-haspopup="dialog">
    ${taps ? '순서 고치기' : '＋ 누르면 움직일 순서 만들기'}</button>` : '';
  if (!taps) return controls;
  return `<div class="tap-track">
    <strong role="status" aria-atomic="true">친구를 톡톡 눌러 봐!</strong>
    ${controls}
    <ol class="tap-cues" aria-label="누를 때마다 하는 동작">${taps.map(motion =>
      `<li>${motionIcon(motion)}${motions[motion]}</li>`).join('')}</ol>
  </div>`;
}

export function performPage(panel: HTMLElement, hero: Member, page: TalePage, event: 'open' | 'tap') {
  const actor = panel.querySelector<HTMLButtonElement>('.my-actor')!;
  const sequence = panel.querySelector<HTMLElement>('.tap-track');
  let motion = page.motion;
  let position = 0;
  if (sequence && page.taps) {
    const status = sequence.querySelector('strong')!;
    if (event === 'tap') {
      const step = tapStep(page, next.get(actor) ?? 0);
      motion = step.motion;
      position = step.index + 1;
      status.textContent = `${position} / ${step.length} · ${motions[motion]}`;
    } else {
      status.textContent = '친구를 톡톡 눌러 봐!';
    }
    next.set(actor, position % page.taps.length);
    const items = sequence.querySelectorAll('li');
    for (const item of items) item.removeAttribute('aria-current');
    if (position) items[position - 1]!.setAttribute('aria-current', 'step');
  }
  actor.dataset.step = String(position);
  actor.dataset.playing = motion;
  for (const drawing of actor.querySelectorAll<HTMLElement>(':scope > span')) {
    if (drawing.getClientRects().length) performMotion(drawing, hero, motion);
    else for (const animation of drawing.getAnimations()) animation.cancel();
  }
}
