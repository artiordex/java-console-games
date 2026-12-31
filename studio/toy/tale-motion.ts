// 한 번에 한 동작만 재생한다. 누를 때마다 직전 연기를 멈추고 첫 틱에서 시작한다.
import { TICK_MS } from './model.js';
import type { Motion } from './my-tale.js';
import type { Member } from './family.js';

export function performMotion(actor: HTMLElement, hero: Member, motion: Motion) {
  for (const animation of actor.getAnimations()) animation.cancel();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || motion === 'rest') return;
  if (motion === 'dance') {
    const reach = hero.dance.reduce((max, frame) => Math.max(max, Math.abs(frame.x), Math.abs(frame.y)), 140);
    const frames = hero.dance.map(f => ({
      transform: `translate(${25 * f.x / reach}%,${22 * f.y / reach}%) rotate(${f.angle}deg)`,
    }));
    actor.animate(frames, { duration: (frames.length - 1) * TICK_MS });
  } else if (motion === 'spin') {
    actor.animate([{ transform:'rotate(0)' }, { transform:'rotate(360deg)' }],
      { duration: 20 * TICK_MS, easing: 'ease-in-out' });
  } else {
    actor.animate([
      { transform:'translateY(0)' }, { transform:'translateY(-22%) rotate(-6deg)' },
      { transform:'translateY(0)' }, { transform:'translateY(-10%) rotate(4deg)' }, { transform:'translateY(0)' },
    ], { duration: 20 * TICK_MS, easing: 'ease-out' });
  }
}
