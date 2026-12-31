// 파일명: explorer-reader.ts
// 경로: studio/book/explorer-reader.ts
// 목적: 방에서 데려온 친구와 네 권의 공개 동화를 읽고 고른 길을 재생함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import { playDance, rememberDiscovery, returnHome, type Explorer } from '../explorer.js';
import { replay, type Choice } from '../gamebook.js';
import { originals, type Volume } from './catalog.js';
import { starOutcome, starTrip } from './explorer-book.js';
import { choiceIcon, itemIcon, shootingStar } from './explorer-pictures.js';
import { icon } from './print.js';
import { actions, dialog, escape as e, inside, picture, popup, root } from './ui.js';

type Reading = { volume: Volume; route: number[]; endings: Set<number> };
type Outcome = NonNullable<ReturnType<typeof starOutcome>>;

function outcomeStrip({ helper, used, ending }: Outcome) {
  return `<span class="trip-path" role="img" aria-label="${helper}, ${used}, ${ending}">
    ${itemIcon(helper)}${icon('arrow')}${itemIcon(used)}${icon('arrow')}<b>${ending}</b>
  </span>`;
}

function endingPicture({ route }: Outcome) {
  const last = route.at(-1)!;
  return `<span class="trip-result" aria-hidden="true">${shootingStar(last)}
    ${last === 7 ? itemIcon('등대') : ''}</span>`;
}

// 원작의 단서는 주울 때와 사용할 때 같은 그림으로, 나머지는 갈 곳의 풍경으로 보여 줌
function illustration(volume: Volume, choice: Choice) {
  if (volume === starTrip) return choiceIcon(choice.to, choice.set ?? choice.requires);
  const item = itemIcon(choice.set ?? choice.requires ?? choice.gain ?? choice.need?.name ?? '');
  const scene = volume.book.pages.find(p => p.page === choice.to)!.scene;
  return `<span class="trip-place" data-scene="${scene}" aria-hidden="true">${item || picture(volume, scene)}</span>`;
}

/** 탐험을 열어 둔 동안만 책마다 읽던 쪽을 기억하고, 방에는 발견 여부만 전함 */
export function openBookTrip(explorer: Explorer) {
  const books: Reading[] = [starTrip, ...originals].map(volume => ({ volume, route: [], endings: new Set() }));
  const paths = new Map<string, Outcome>();

  function showPaths(current: Reading) {
    const active = current.route.join();
    popup('내가 고른 길', `<div class="trip-paths">${[...paths].map(([path, outcome]) =>
      `<button type="button" data-book-path="${path}" ${path === active ? 'aria-current="page"' : ''}>
        ${outcomeStrip(outcome)}${endingPicture(outcome)}</button>`).join('')}</div>`, 'trip-shelf');
    actions('[data-book-path]', button => {
      const path = paths.get(button.dataset.bookPath!);
      if (!dialog.open || !path) return;
      dialog.close();
      turn(current, [...path.route]);
    }, inside);
    (inside.querySelector<HTMLButtonElement>('[aria-current]') ?? inside.querySelector('button'))?.focus();
  }

  function shelf(current: Reading) {
    popup('같이 읽을 책', `<div class="trip-books">${books.map(reading => {
      const { volume } = reading;
      const { page } = replay(volume.book, reading.route);
      return `<button type="button" data-book-open="${volume.book.id}" ${reading === current ? 'aria-current="page"' : ''}>
        <span class="trip-cover" data-scene="${page.scene}" aria-hidden="true">${picture(volume, page.scene)}
          ${volume === starTrip ? shootingStar(1) : ''}</span>
        <span>${e(volume.title)}</span><small>${reading === current ? '읽는 중' : reading.route.length ? '이어 읽기' : '첫 장 읽기'}</small>
      </button>`;
    }).join('')}</div>`, 'trip-shelf');
    actions('[data-book-open]', button => {
      const reading = books.find(item => item.volume.book.id === button.dataset.bookOpen);
      if (!dialog.open || !reading) return;
      dialog.close();
      turn(reading, reading.route);
    }, inside);
    inside.querySelector<HTMLButtonElement>('[aria-current]')!.focus();
  }

  function turn(reading: Reading, route: number[]) {
    const { volume, endings } = reading;
    const { book } = volume;
    const { page, flags, stats, available } = replay(book, route);
    const starred = volume === starTrip;
    const outcome = starred && page.ending ? starOutcome(route) : undefined;
    if (outcome) paths.set(route.join(), outcome);
    reading.route = route;
    if (page.ending) endings.add(page.page);
    const clues = [...flags, ...stats.map(s => `${s.name} ${s.value}`)];
    const total = book.pages.filter(p => p.ending).length;
    const count = `찾은 결말 ${endings.size} / ${total}`;
    const keepsakes = starred ? '' : [...flags, ...stats.map(s => s.name)].map(itemIcon).join('');
    // 작은 화면에서 긴 글을 다 내리지 않아도 본문의 선택과 같은 길을 고를 수 있음
    const props = starred && !route.length ? '' : available.map(choice =>
      `<button type="button" data-book-prop="${choice.to}" aria-label="그림에서 ${e(choice.label)}">
        ${illustration(volume, choice)}</button>`).join('');
    document.title = volume.title + ' · LUDUS';
    root.className = 'reader book-trip';
    root.dataset.book = book.id;
    root.dataset.page = String(page.page);
    root.innerHTML = `<header class="trip-bar">
      <button type="button" data-explorer-home>${icon('back')}내 방</button>
      <strong>${e(volume.title)}</strong>
      <button type="button" data-book-shelf aria-haspopup="dialog">${icon('book')}다른 책</button>
    </header>
    <div class="spread">
      <div class="picture" data-scene="${page.scene}">${picture(volume, page.scene)}
        ${starred ? shootingStar(page.page) : ''}
        <button class="trip-friend" type="button" aria-pressed="false">
          <img data-explorer-friend draggable="false" alt="">
          <span class="trip-name"></span>
          ${keepsakes ? `<span class="trip-keepsakes">${keepsakes}</span>` : ''}
        </button>
        ${starred ? props : `<div class="trip-shortcuts" role="group" aria-label="그림으로 길 고르기">
          ${props || `<button type="button" data-book-again>${icon('restart')}다시</button>`}</div>`}
        <span class="trip-reaction" role="status"></span>
      </div>
      <article class="paper turn">
        <div class="trip-story">
          <div class="trip-meta">${page.page}쪽
            ${clues.length && !page.ending ? `<span>${clues.map(e).join(' · ')}</span>` : ''}
          </div>
          <h1 tabindex="-1" id="title">${e(page.title)}</h1>
          ${page.paragraphs.map(line => `<p>${e(line)}</p>`).join('')}
        </div>
        ${page.ending ? `<div data-book-ending="${page.page}">
          ${outcome ? outcomeStrip(outcome) : `<strong>${icon('tick')}${e(page.ending)}</strong>`}
          <button type="button" class="primary" data-book-restart>${icon('restart')}다시 해 보기</button>
          <p role="status"></p>
        </div>` :
          `<div class="trip-choices">${available.map(choice =>
            `<button type="button" data-book-choice="${choice.to}">
              ${illustration(volume, choice)}
              <span>${e(choice.label)}</span>${starred ? '' : icon('arrow')}
            </button>`).join('')}</div>`}
        <footer>${route.length ? `<button type="button" data-book-back>${icon('back')}앞쪽</button>` : ''}
          ${starred && paths.size ? `<button type="button" data-book-paths aria-haspopup="dialog">${icon('book')}${count}</button>`
            : `<span>${count}</span>`}</footer>
      </article>
    </div>`;
    const actor = root.querySelector<HTMLButtonElement>('.trip-friend')!;
    const face = actor.querySelector('img')!;
    const reaction = root.querySelector<HTMLElement>('.trip-reaction')!;
    if (starred) root.querySelector('.picture > svg')!.setAttribute('aria-hidden', 'true');
    actor.querySelector('.trip-name')!.textContent = explorer.name;
    actor.setAttribute('aria-label', explorer.name + ' 춤추기');
    face.onerror = () => {
      actor.hidden = true;
      reaction.textContent = '그림을 못 읽었어. 방에서 다시 만나자!';
    };
    face.src = explorer.image;
    actor.onclick = () => {
      const dancing = actor.getAttribute('aria-pressed') !== 'true';
      actor.setAttribute('aria-pressed', String(dancing));
      reaction.textContent = !dancing ? '' : page.ending ? '해냈어!' :
        clues.length ? clues.join(' · ') + '!' : '같이 가자!';
      playDance(face, explorer);
    };
    actions('[data-explorer-home]', () => returnHome(explorer));
    actions('[data-book-shelf]', () => shelf(reading));
    actions('[data-book-paths]', () => showPaths(reading));
    actions('[data-book-back]', () => turn(reading, route.slice(0, -1)));
    actions('[data-book-restart], [data-book-again]', () => turn(reading, []));
    actions('[data-book-choice], [data-book-prop]', button => {
      const next = available.find(choice => choice.to === Number(button.dataset.bookChoice ?? button.dataset.bookProp));
      if (next && root.contains(button)) turn(reading, [...route, next.to]);
    });
    if (page.ending) {
      playDance(face, explorer);
      if (!explorer.findings.includes('book') && !rememberDiscovery(explorer, 'book')) {
        root.querySelector('[data-book-ending] p')!.textContent = '방에 발견을 남기지 못했어. 계속 읽을 수 있어!';
      }
    }
    window.scrollTo(0, 0);
    root.querySelector<HTMLElement>('#title')!.focus({ preventScroll: true });
  }

  root.onkeydown = event => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (!(event.target instanceof HTMLButtonElement) || !event.target.hasAttribute('data-book-choice')) return;
    const choices = [...root.querySelectorAll<HTMLButtonElement>('[data-book-choice]')];
    const at = choices.indexOf(event.target);
    const next = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? at - 1 :
      ['ArrowRight', 'ArrowDown'].includes(event.key) ? at + 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    choices[next]?.focus();
  };
  turn(books[0]!, []);
}
