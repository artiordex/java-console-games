// 어느 갈림길에서 어떤 모습이 될지, 쪽마다 아이가 고른다.
import type { Member } from './family.js';
import { previewPortraits, stageLabel } from './growth.js';
import type { TaleLook } from './my-tale.js';

const options: readonly (TaleLook | undefined)[] = [undefined, 'baby', 'bud', 'snack', 'hug', 'play'];

export function lookControl(hero: Member, look?: TaleLook) {
  const label = look ? stageLabel(hero, look) : '지금 모습';
  return `<button class="look-control" data-make="looks" aria-label="주인공 모습 고르기, ${label}">
    <svg viewBox="0 0 40 36" fill="none" stroke="#673e35" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
      <path d="M17 32Q27 21 19 10" stroke="#477441" stroke-width="3"/>
      <path d="M19 14Q4 16 3 2Q18 1 19 14Z" fill="#a3d863" stroke="#44734d"/>
      <path d="M21 17Q22 4 37 5Q36 19 21 17Z" fill="#6fc997" stroke="#44734d"/>
      <path d="M10 17L13 22L19 23L15 28L16 34L10 31L4 34L5 28L1 23L7 22Z" fill="#ffcc48"/>
      <path d="M32 22L34 26L38 28L34 30L32 34L30 30L26 28L30 26Z" fill="#f89663"/>
    </svg>모습</button>`;
}

export function chooseLook(hero: Member, selected?: TaleLook) {
  const portrait = previewPortraits('look-ink');
  return `<div class="my-heading"><h2 tabindex="-1">어떤 모습일까?</h2>
    <button data-make="edit">돌아가기</button></div>
    <div class="look-trial"><p>이 쪽에서만 바뀌어.</p>
      <button data-make="try-care" aria-haspopup="dialog">다르게 키워 보기</button></div>
    <div class="my-looks" role="group" aria-label="이 쪽의 주인공 모습">${options.map(look => {
      const key = look ?? 'now';
      const label = look ? stageLabel(hero, look) : '지금 모습';
      return `<button data-make="choose-look" data-look="${key}" aria-pressed="${look === selected}">
        ${portrait(hero, 'look-' + key, look)}<span>${label}</span></button>`;
    }).join('')}</div>`;
}
