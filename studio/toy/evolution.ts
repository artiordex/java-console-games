// 낙서의 색과 생김새로 정하는 성장 경로. 그림이나 돌봄 기록에 파생 값을 쓰지 않는다.
import { analyzeInk } from './sketch.js';
import type { Form, Sketch } from './sketch.js';
import type { Care, Member } from './family.js';
import type { TaleLook } from './my-tale.js';
import { growth } from './family.js';
import { inkPaths } from './paint.js';

export const FORM_RULE = 'ink-growth-v1';
export const forms = {
  round: { hint: '동글동글한 모양', bud: '방울귀', part: '방울', magic: '방울에 별빛을 담아 둥실 띄웠어.' },
  wide:  { hint: '옆으로 긴 모양', bud: '꼬마지느러미', part: '지느러미', magic: '지느러미로 첨벙! 물길을 열었어.' },
  tall:  { hint: '위로 긴 모양', bud: '꼬마잎', part: '잎새', magic: '잎새를 쭉 뻗어 별에게 다리를 놓아 줬어.' },
  spike: { hint: '뾰족뾰족한 모양', bud: '꼬마별', part: '별뿔', magic: '반짝이는 뿔로 밤하늘에 길을 그렸어.' },
} as const;
const endings = { snack: '꽃', hug: '솜', play: '무지개' };
export const traits: Record<Care, string> = { snack: '해바라기', hug: '구름솜', play: '나비날개' };

// The family model freezes each drawing and gives edits a new ink array.
// Different ages in the book, the album and the room share this analysis.
const sketches = new WeakMap<Member['ink'], Sketch>();
export function sketchOf({ ink }: Member): Sketch {
  if (!Object.isFrozen(ink)) return analyzeInk(ink);
  const known = sketches.get(ink);
  if (known) return known;
  const result = Object.freeze(analyzeInk(ink));
  sketches.set(ink, result);
  return result;
}

export function friendName(who: Pick<Member, 'id' | 'name'>): string {
  return who.id === 0 ? '귤이' : who.name ?? `친구 ${who.id}`;
}

// 동화에서만 빌려 쓰는 모습이다. 실제 돌봄 순서는 만들거나 고치지 않는다.
export function displayGrowth(who: Member, look?: TaleLook): ReturnType<typeof growth> {
  if (!look) return growth(who.care);
  if (look === 'baby') return { stage: 0, trait: null };
  if (look === 'bud') return { stage: 1, trait: null };
  return { stage: 2, trait: look };
}

export function stageLabel(who: Member, look?: TaleLook): string {
  const { stage, trait } = displayGrowth(who, look);
  if (!stage) return '아기';
  if (!who.id) return trait ? traits[trait] : '새싹';
  const form = forms[sketchOf(who).form];
  return trait ? endings[trait] + form.part : form.bud;
}

// Only preview outcomes reachable by continuing this friend's actual care history.
// At most 3 * 2^4 possible histories, in a fixed tie order.
export function futures(who: Member): Member[] {
  const found = new Map<Care, Member>();
  function visit(candidate: Member) {
    const { trait } = growth(candidate.care);
    if (trait) {
      if (!found.has(trait)) found.set(trait, candidate);
      return;
    }
    for (const kind of ['snack', 'hug', 'play'] as const) {
      if (kind !== candidate.care.at(-1)) visit({ ...candidate, care: [...candidate.care, kind] });
    }
  }
  visit(who);
  return [...found.values()];
}

// Attach the new parts around the drawing's actual bounding box.
// The original pen paths are drawn last, even for a single dot or an open line.
function parts(form: Form, s: Sketch, trait: Care | null, rx: number, ry: number): string {
  const main = s.color, detail = s.accent;
  const tint = trait === 'hug' ? '#ffc3d8' : trait === 'play' ? '#91dedf' : '#ffdc77';
  const trim = trait === 'snack' ? '#ea8950' : trait === 'hug' ? '#d97999' : '#467c9b';
  const size = trait ? 1 : .76;
  const pair = (shape: string, x: number, y: number, rot = 0) =>
    [1, -1].map(sign => `<g transform="translate(${60 + sign*x} ${60+y}) scale(${sign*size} ${size}) rotate(${rot})">${shape}</g>`).join('');
  const jewel = trait === 'snack' ? `<g fill="${tint}">
    ${[0,72,144,216,288].map(a=>`<ellipse cy="-5" ry="5" rx="3.8" transform="rotate(${a})"/>`).join('')}
    <circle r="4.2" fill="${trim}"/></g>` : trait === 'hug' ?
    `<path fill="${tint}" d="M0 8C-20-4-6-14 0-5C8-15 18-3 0 8Z"/>` :
    `<path d="M0-10L3-3L10 0L3 3L0 10L-3 3L-10 0L-3-3Z" fill="#fff299"/>`;
  const sparkle = trait ? `<g transform="translate(0 -19)" stroke-width="1.7">${jewel}</g>` :
    '<path d="M-4-18l1-2" stroke="#fffcf3" stroke-width="4"/>';
  let shape: string;
  switch (form) {
    case 'round':
      shape = pair(`
        <path d="M-7 8Q-18-17-9-28C2-40 18-28 14-12Q13-3 7 7Z" fill="${main}"/>
        <path d="M-4 5Q-11-7-3-15Q7-16 8-6L4 5Z" fill="${detail}" stroke="#fff2d9" stroke-width="2"/>
        ${sparkle}`, trait ? rx*.62 : rx*.8, -ry*(trait ? .66 : .82), trait ? 29 : 35);
      if (trait) shape += pair(`<circle r="8" fill="${tint}"/><circle cx="-3" cy="-3" r="2.2" fill="#fff" stroke="none"/>`, rx+.8, ry*.5);
      break;
    case 'wide':
      shape = pair(`<path d="M0 5C-17-6-17-27-12-33Q-6-34 1-22Q9-30 17-27Q21-10 6 6Z" fill="${main}"/>
        <path d="M-2 0L-8-18M3 0L11-13" stroke="#fff6cd" stroke-width="3.7"/>${sparkle}`, rx*.49, -ry*.65, 20);
      if (trait) shape += pair(`<path d="M-9-5Q-21-32 0-24Q21-32 9-5Q0 6-9-5Z" fill="${tint}"/>
        <path d="M0 0V-16" stroke="${trim}"/>`, rx*.54, ry*.77, 147);
      break;
    case 'tall':
      shape = pair(`<path d="M-3 6Q-19-14 4-37Q28-9-3 6Z" fill="${main}"/>
        <path d="M-2 6L4-24M0-5L-5-15M0-5L9-12" stroke="#fff5dc" stroke-width="2.8"/>${sparkle}`, rx*.78, -ry*.08, 54);
      if (trait) shape += pair(`<path d="M-4 3Q-19-18 1-28Q15-12-4 3Z" fill="${tint}"/><path d="M-3 1L0-19" stroke="${trim}"/>`, rx*.77, ry*.42, 111);
      break;
    case 'spike':
      shape = pair(`<path d="M-10 5L-15-18L-6-12L0-39L9-16L16-21L10 4Z" fill="${main}"/>
        <path d="M-6-3L1-12L8-4" stroke="#fff4cf" stroke-width="3"/>${sparkle}`, rx*.55, -ry*(trait ? .48 : .62), 32);
      if (trait) shape += pair(`<path d="M-8 4L-10-15L-4-13L2-26L8-6L17-11L8 7Z" fill="${tint}"/>`, rx*.78, ry*.36, 120);
      break;
  }
  return `<g class="shape" stroke="#634232" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" fill="none">${shape}</g>`;
}

export function grownInk(s: Sketch, who: Member, trait: Care | null, paths = inkPaths): string {
  const w = s.right - s.left, h = s.bottom - s.top;
  const span = Math.max(w, h);
  const scale = (trait ? 78 : 90) / span;
  const x = 60 - (s.left + w/2) * scale, y = 60 - (s.top + h/2) * scale;
  return `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
    ${parts(s.form, s, trait, w*scale/2, h*scale/2)}
    <g transform="translate(${x} ${y}) scale(${scale})">${paths(who.ink, span*.035)}</g>
  </svg>`;
}
