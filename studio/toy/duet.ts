// 동화의 두 배우는 눌렀을 때 같이 움직이거나 서로 자리를 바꾼다.
import { orange } from './art.js';
import { inkArt } from './paint.js';
import { companionInk, motions, speechAt } from './my-tale.js';
import type { Companion, MyTale, TalePage } from './my-tale.js';
import type { Member } from './family.js';
import { friendName, portraitOf, stageLabel } from './growth.js';

const stamp = `<svg viewBox="0 0 52 42" fill="none" stroke="#724127" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
 <path fill="#ffc75d" d="M5 16Q1 12 5 8Q8 5 12 9Q22 4 28 11Q34 9 35 16L31 21Q36 38 15 37Q-1 34 5 16Z"/>
 <path fill="#ffb7bb" d="M27 20Q19 5 25 3Q30 1 34 14L38 14Q43 1 48 5Q52 9 44 20Q56 37 35 39Q16 38 27 20Z"/>
 <path d="M11 21v2m9-2v2m-7 4q3 3 5 0m14-2v2m8-2v2m-6 4q2 2 4 0"/>
</svg>`;

export function castControl(page: TalePage): string {
  return `<button class="cast-control" data-make="cast" aria-label="${page.duet ? '이 쪽의 짝꿍 고치기' : '이 쪽에 짝꿍 부르기'}">${stamp} 짝꿍</button>`;
}

function drawingOf(companion: Companion, prefix: string) {
  const ink = companionInk(companion);
  return ink.length ? inkArt(ink) : orange.replace(/(id="|url\(#)(rind|wobble)/g, `$1${prefix}-$2`);
}

export function actorLabel(hero: Member, page: TalePage, companion = false) {
  const look = page.look ? stageLabel(hero, page.look) + ' 모습, ' : '';
  if (page.reply) {
    const next = companion ? '주인공' : '짝꿍';
    return look + next + (page.taps ? ` 말과 다음 동작 보기, 모두 ${page.taps.length}칸` : ' 말 보기');
  }
  if (page.taps) {
    const action = page.duet === 'flip' ? '그림 바꾸고' : page.duet === 'meet' ? '둘이 함께' : friendName(hero);
    return look + `${action} 다음 동작 보기, 모두 ${page.taps.length}칸`;
  }
  return look + (page.duet === 'flip' ? '그림 바꿔 보기' : page.duet === 'meet' ? '둘이 함께 놀기' :
    `${friendName(hero)}의 동작 다시 보기, ${motions[page.motion]}`);
}

// 두 대사 중 긴 쪽의 자리를 남겨 둬서 손가락 아래의 친구가 밀리지 않게 한다.
export function showSpeech(panel: HTMLElement, hero: Member, page: TalePage, answer = false) {
  const actor = panel.querySelector<HTMLButtonElement>('.my-actor')!;
  const bubble = panel.querySelector<HTMLElement>('.my-bubble')!;
  const wrap = bubble.parentElement!;
  const { speaker, text } = speechAt(page, answer ? 1 : 0);
  const companion = speaker === 'companion';
  bubble.dataset.speaker = speaker;
  bubble.textContent = text;
  if (page.reply) {
    wrap.className = 'my-dialogue';
    wrap.dataset.waiting = companion ? page.line : page.reply;
    actor.dataset.speaker = speaker;
  } else {
    wrap.className = 'my-monologue';
    delete wrap.dataset.waiting;
    delete actor.dataset.speaker;
  }
  wrap.scrollTop = bubble.scrollTop = 0;
  if (actor.dataset.duet === 'flip') actor.setAttribute('aria-pressed', String(companion));
  actor.setAttribute('aria-label', actorLabel(hero, page, companion));
}

export function stageActors(hero: Member, page: TalePage, companion: Companion | undefined, prefix: string) {
  const mode = page.duet;
  const label = actorLabel(hero, page);
  return `<button type="button" class="my-actor" data-make="act" aria-label="${label}" data-look="${page.look ?? 'now'}"
      ${mode ? `data-duet="${mode}"` : ''} ${mode === 'flip' ? 'aria-pressed="false"' : ''}>
    <span>${portraitOf(hero, prefix, page.look)}</span>
    ${mode && companion ? `<span class="cast-drawing">${drawingOf(companion, prefix + '-pair')}</span>` : ''}
    ${mode === 'flip' ? '<b aria-hidden="true">↻</b>' : ''}
  </button>`;
}

export function chooseDuet(tale: MyTale, p: TalePage, replacement: boolean, canPick: boolean) {
  const count = tale.pages.filter(page => page.duet).length;
  if (replacement) return `<h2 tabindex="-1">짝꿍을 바꿀까?</h2>
    <p>이 그림이 나오는 ${count}곳이 함께 바뀌어. 책장에 꽂은 동화는 그대로야.</p>
    <button data-make="keep-pair" class="go">그대로 둘래</button>
    <button data-make="replace-pair">짝꿍 그림 바꾸기</button>`;
  return `<h2 tabindex="-1">어떻게 만날까?</h2>
    <p>짝꿍은 그림만 데려와. 친구첩에서 고쳐도 이 책 속 그림은 그대로야.</p>
    <button data-make="meet" aria-pressed="${p.duet === 'meet'}">둘이 나란히 서기</button>
    <button data-make="flip" aria-pressed="${p.duet === 'flip'}">누르면 변신하기</button>
    ${p.duet ? `<button data-make="solo">이 쪽에서 짝꿍${p.reply ? '과 대답' : ''} 빼기</button>` : ''}
    <div class="cast-choices">
      ${canPick ? '<button data-make="pick-pair">다른 짝꿍 고르기</button>' : ''}
      <button data-make="edit">돌아가기</button>
    </div>`;
}
