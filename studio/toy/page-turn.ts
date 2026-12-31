// 그림을 밀거나 접힌 모서리를 눌러도, 원래 쪽수 버튼과 같은 길을 따른다.
import { bindPageGesture } from './page-gesture.js';

type Turn = 'forward' | 'back' | 'choose';
const labels = { forward: '다음 장 넘기기', back: '한 장 되넘기기', choose: '두 갈림길 살펴보기' };

function corner(turn: Turn, onTurn: (turn: Turn) => void) {
  const ear = document.createElement('button');
  ear.type = 'button';
  ear.className = 'page-ear';
  ear.dataset.leaf = turn;
  ear.setAttribute('aria-label', labels[turn]);
  const arrow = turn === 'choose' ? 'M4 12H8Q11 12 12 8T19 5M4 12H8Q11 12 12 16T19 19M16 2L20 5L16 8M16 16L20 19L16 22'
    : 'M4 12H20M13 5L20 12L13 19';
  ear.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24">
    <path d="${arrow}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`;
  ear.onclick = event => {
    event.stopPropagation();
    onTurn(turn);
  };
  return ear;
}

export function bindPageTurn(panel: HTMLElement, picture: HTMLElement) {
  const back = panel.querySelector<HTMLButtonElement>('[data-make=up]');
  const ways = panel.querySelectorAll<HTMLButtonElement>('.my-way[data-to]');
  if (!back && !ways.length) return;
  const heading = panel.querySelector<HTMLHeadingElement>('.my-heading h2')!;
  const onward = ways.length > 1 ? 'choose' : 'forward';
  function turn(direction: Turn) {
    if (!picture.isConnected || !panel.contains(picture)) return;
    if (direction === 'back') return back?.click();
    if (direction === 'forward' && ways.length === 1) return ways[0]!.click();
    if (ways.length === 2) {
      // A gesture can reveal the paths. Only an explicit choice enters one.
      ways[0]!.focus({ preventScroll: true });
      ways[0]!.parentElement!.scrollIntoView({ block: 'nearest' });
      ways[0]!.parentElement!.classList.add('await-choice');
    }
  }
  if (back) picture.append(corner('back', turn));
  if (ways.length) picture.append(corner(onward, turn));
  bindPageGesture(picture, !!back, ways.length, turn);
  heading.tabIndex = 0;
  heading.setAttribute('aria-keyshortcuts', [back && 'ArrowLeft', ways.length && 'ArrowRight'].filter(Boolean).join(' '));
  heading.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.shiftKey || event.metaKey || event.isComposing) return;
    const direction = event.key === 'ArrowRight' && ways.length ? onward :
      event.key === 'ArrowLeft' && back ? 'back' : undefined;
    if (!direction) return;
    event.preventDefault();
    if (!event.repeat) turn(direction);
  };
}
