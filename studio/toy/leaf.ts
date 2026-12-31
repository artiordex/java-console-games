// studio/toy/leaf.ts · 실제 장의 앞뒷면처럼 접히는 한 장
import type { ToyState } from './model.js';
import { ROOM_WIDTH, ROOM_HEIGHT } from './model.js';
import { roomArt } from './rooms.js';

type Binding = {
  stage: HTMLElement;
  turn: HTMLButtonElement;
  friend: HTMLButtonElement;
  flip: HTMLElement;
  start: () => ToyState | undefined;
  finish: (turned: boolean) => void;
};

export function bindLeaf({ stage, turn, friend, flip, start, finish }: Binding): void {
  let drag: { id: number; anchor: number; width: number; direction: 1 | -1 } | null = null;
  let fraction = 0;
  let before: ToyState | undefined;

  function show(progress: number) {
    if (!before) return;
    fraction = Math.max(0, Math.min(1, progress));
    const direction = flip.classList.contains('reverse') ? 1 : -1;
    flip.style.setProperty('--angle', (direction * 180 * fraction) + 'deg');
    flip.style.setProperty('--shade', String(.27 * Math.sin(Math.PI * fraction)));
    stage.style.setProperty('--peek', String(Math.max(0, 1 - fraction * 4)));
    // The sticker slides to the outer edge, rides the leaf and exits at the same
    // height on the back. Project it with the same 1.6-spread camera as #flip.
    const a = fraction * Math.PI;
    const slide = Math.min(1, fraction * 4, (1 - fraction) * 4);
    const reach = slide * slide * (3 - 2 * slide);
    const x = before.position.x / ROOM_WIDTH - .5;
    const y = before.position.y / ROOM_HEIGHT - .5;
    const radius = x * (1 - reach) - direction * .34 * reach;
    const scale = 1 / (1 + direction * radius * Math.sin(a) / 1.6);
    const yaw = direction * 180 * (fraction > .5 ? fraction - 1 : fraction);
    friend.style.left = (50 + 100 * radius * Math.cos(a) * scale) + '%';
    friend.style.top = (50 + 100 * y * scale) + '%';
    friend.style.transform = `translate(-50%, -50%) perspective(160cqw) rotateY(${yaw}deg) scale(${scale})`;
  }

  function begin(): 1 | -1 | undefined {
    if (before) return;
    before = start();
    if (!before) return;
    const room = before.room;
    const next = room === 'bedroom' ? 'garden' : 'bedroom';
    flip.classList.toggle('reverse', room === 'garden');
    // Only the moving half turns. The other half of the new spread is under it.
    flip.innerHTML = `
      <div class="under half"><div class="picture">${roomArt(next, 'under')}</div></div>
      <div class="leaf">
        <div class="front half"><div class="picture">${roomArt(room, 'front')}</div></div>
        <div class="back half"><div class="picture">${roomArt(next, 'back')}</div></div>
      </div>`;
    show(0);
    stage.classList.add('turning');
    flip.hidden = false;
    return room === 'bedroom' ? -1 : 1;
  }

  function settle(commit: boolean) {
    const origin = fraction;
    const delta = Number(commit) - origin;
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420 * Math.abs(delta);
    const t0 = performance.now();
    function frame(now: number) {
      const t = duration > 0 ? Math.max(0, Math.min(1, (now - t0) / duration)) : 1;
      show(origin + delta * t * t * (3 - 2 * t));
      if (t < 1) {
        requestAnimationFrame(frame);
        return;
      }
      flip.hidden = true;
      flip.replaceChildren();
      stage.classList.remove('turning');
      stage.style.removeProperty('--peek');
      friend.style.removeProperty('transform');
      before = undefined;
      finish(commit);
    }
    requestAnimationFrame(frame);
  }

  turn.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    const direction = begin();
    if (!direction) return;
    turn.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, anchor: event.clientX, width: stage.getBoundingClientRect().width, direction };
  });
  function pull(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    show((event.clientX - drag.anchor) * drag.direction / drag.width);
  }
  turn.addEventListener('pointermove', pull);
  turn.addEventListener('pointerup', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    pull(event);
    const tap = Math.abs(event.clientX - drag.anchor) <= 5;
    drag = null;
    settle(tap || fraction >= .28);
  });
  function cancel(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    settle(false);
  }
  turn.addEventListener('pointercancel', cancel);
  turn.addEventListener('lostpointercapture', cancel);
  turn.addEventListener('click', (event) => {
    // Pointer input already commits on release. Keyboard and assistive clicks have no pointer gesture.
    if (!event.detail && begin()) settle(true);
  });
}
