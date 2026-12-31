// studio/toy/growth.ts · 그림은 그대로 두고 그 뒤에 새 실루엣을 겹친다.
import { growth } from './family.js';
import type { Care, Member } from './family.js';
import { orange } from './art.js';
import { inkArt, inkPaths } from './paint.js';
import { displayGrowth, sketchOf, friendName, grownInk, stageLabel } from './evolution.js';
import type { TaleLook } from './my-tale.js';
export { friendName, stageLabel } from './evolution.js';

function sticker(content: string, view = '0 0 64 64') {
  return `<svg viewBox="${view}" aria-hidden="true" fill="none" stroke="#69422e" stroke-linecap="round" stroke-linejoin="round" stroke-width="3">${content}</svg>`;
}

export const symbols = {
  album: sticker(`
    <g transform="rotate(-8 32 32)">
      <rect x="10" y="6" width="44" height="52" rx="7" fill="#59b4a3"/>
      <rect x="16" y="6" width="40" height="47" rx="6" fill="#fff6d2"/>
      <path d="M6 17h12M6 30h12M6 43h12" stroke-width="4"/>
      <path d="M36 14l5 10 10 2-8 8 2 11-10-6-9 5 2-11-7-8 11-1Z" fill="#ffbd39" stroke-width="2.5"/>
    </g>`),
  care: sticker(`
    <path d="M31 37C-2 14 23-1 31 12 45-5 70 12 31 37Z" fill="#f67767"/>
    <path d="M6 33Q0 25 9 24Q13 25 19 35Q21 29 27 38L36 46L30 58L15 52Z" fill="#ffda95"/>
    <path d="M57 33Q65 23 55 24Q50 25 44 35Q42 29 36 38L28 46L34 58L49 52Z" fill="#ffda95"/>
    <path d="M19 35L24 42M44 35L39 42"/>`),
  snack: sticker(`
    <path d="M13 50Q7 35 14 22Q25 10 33 18Q44 11 52 22C65 44 44 62 34 55Q19 60 13 50Z" fill="#f5784d"/>
    <path d="M33 20Q35 11 28 6M34 16Q33 4 50 6Q48 17 34 16Z" fill="#97c769"/>
    <path d="M18 34q0-5 5-8" stroke="#fff0cf" stroke-width="5"/>`),
  hug: sticker(`
    <circle cx="15" cy="16" r="10" fill="#df9e6a"/><circle cx="49" cy="16" r="10" fill="#df9e6a"/>
    <path d="M10 33C10 4 54 5 54 33Q53 53 32 52Q9 49 10 33Z" fill="#f5bf83"/>
    <path d="M23 26v2M41 26v2M30 31l2 2 2-2" stroke-width="4"/>
    <path d="M32 57C1 42 22 30 32 41C44 28 61 44 32 57Z" fill="#f67386"/>
    <path d="M14 40q16 6 4 13-16-4-10-11M50 40q-16 6-4 13 16-4 10-11" fill="#f5bf83"/>`),
  play: sticker(`
    <circle cx="31" cy="32" r="24" fill="#fff5ce"/>
    <path d="M27 29Q27 16 44 12Q57 22 55 34Q42 26 27 29Z" fill="#ec7c66"/>
    <path d="M27 29Q19 34 19 52Q31 60 44 52Q36 34 27 29Z" fill="#79c9c0"/>
    <path d="M27 29Q22 11 15 14Q3 26 9 40Q9 31 27 29Z" fill="#f7c348"/>
    <ellipse cx="26" cy="29" rx="5" ry="6" fill="#fff5ce"/>`),
};

export const actions: Record<Care, string> = { snack: '간식 주기', hug: '안아 주기', play: '놀아 주기' };

function newShape(trait: Care | null) {
  const outline = 'stroke="#6c4c33" stroke-width="2.3"';
  if (!trait) return sticker(`
    <path d="M60 26Q56 13 60 5" stroke="#508450"/>
    <path d="M59 14Q45 17 43 3Q56 1 59 14Z" fill="#89cb65" stroke="#447b40"/>
    <path d="M60 11Q62-2 78 0Q74 14 60 11Z" fill="#b3de63" stroke="#447b40"/>`, '0 0 120 120');
  if (trait === 'snack') {
    const petals = Array.from({ length: 12 }, (_, i) =>
      `<ellipse cx="60" cy="18" rx="12.7" ry="19" fill="${i % 2 ? '#ffd452' : '#ffb72e'}" stroke="#d77a2f"
        stroke-width="2.2" transform="rotate(${30*i} 60 60)"/>`).join('');
    return sticker(`<g class="petals">${petals}<circle r="38" cx="60" cy="60" fill="#fff2b9" stroke="#f2ac44" stroke-width="2"/></g>`, '0 0 120 120');
  }
  if (trait === 'hug') return sticker(`
    <path d="M21 83C-2 87-6 57 10 52C-4 38 14 18 29 26C25 10 43 3 52 13C61-3 85 9 82 22C106 10 117 29 107 45C126 48 124 73 106 74C119 95 92 113 78 100C70 120 46 115 45 101C29 115 7 99 21 83Z" stroke="#8f6c87" stroke-width="2.4" fill="#ffe8f7"/>
    <path d="M14 59Q6 67 18 74M27 39Q16 36 15 46M90 33Q98 26 101 38M102 59Q114 61 105 69" stroke="#ecadd2" stroke-width="4"/>`, '0 0 120 120');
  const wing = `<path d="M49 58C-5-31-24 53 10 61C-20 91 22 120 49 67Z" ${outline} fill="#8ad4d2"/>
    <path d="M30 52C-8 39 7 13 30 52ZM30 70C7 70 5 95 30 70Z" fill="#fff0b1" stroke="#4b917e" stroke-width="2"/>
    <path d="M10 43l3 4M15 85l2 1" stroke="white" stroke-width="4"/>`;
  return sticker(`<g class="wing">${wing}</g><g transform="translate(120 0) scale(-1 1)"><g class="wing">${wing}</g></g>`, '0 0 120 120');
}

// Give each copy of the orange's SVG definitions its own namespace.
export function portraitOf(who: Member, prefix: string, look?: TaleLook, paths = inkPaths): string {
  const { stage, trait } = displayGrowth(who, look);
  if (who.id) return stage ? grownInk(sketchOf(who), who, trait, paths) : inkArt(who.ink, paths);
  const fruit = orange.replace(/(id="|url\(#)(rind|wobble)/g, `$1${prefix}-$2`);
  if (!stage) return fruit;
  return `<svg viewBox="0 0 120 120" aria-hidden="true">
    ${newShape(trait).replace('<svg ', '<svg width="120" height="120" ')}
    ${fruit.replace('<svg ', '<svg x="11" y="11" width="98" height="98" ')}
    </svg>`;
}

// 한 번에 열고 닫는 선택지 안에서만 같은 원화를 참조한다. 그림을 저장하거나
// 책장으로 복사할 때는 이 참조를 쓰지 않는다.
export function previewPortraits(id: 'look-ink' | 'stages-ink' | 'fork-ink' | 'my-tale-ways' | 'printed-tale-ways' | 'ending-ink') {
  let first: Parameters<typeof inkPaths> | undefined;
  const paths: typeof inkPaths = (ink, outline) => {
    if (!first) {
      first = [ink, outline];
      return `<g id="${id}">${inkPaths(ink, outline)}</g>`;
    }
    return ink === first[0] && outline === first[1] ? `<use href="#${id}"/>` : inkPaths(ink, outline);
  };
  return (who: Member, prefix: string, look?: TaleLook) => portraitOf(who, prefix, look, paths);
}

export function dress(actor: HTMLButtonElement, who: Member) {
  const { stage, trait } = growth(who.care);
  actor.dataset.id = String(who.id);
  actor.dataset.stage = String(stage);
  actor.dataset.trait = trait ?? '';
  actor.dataset.form = who.id ? sketchOf(who).form : 'orange';
  actor.setAttribute('aria-label', `${friendName(who)}, ${stageLabel(who)}`);
  actor.innerHTML = `<span>${portraitOf(who, 'actor-' + who.id)}</span>`;
}

export function careWords(who: Member, kind: Care, previous: number) {
  const { stage } = growth(who.care);
  if (stage > previous) return `${stageLabel(who)} 모습으로 자랐어!`;
  const response = { snack: '아삭아삭, 맛있어!', hug: '품이 참 따뜻해!', play: '우리 또 놀자!' };
  return response[kind];
}

// Each grown friend leaves a different, temporary trail when it dances.
const prints = {
  snack: sticker(`<g stroke="#d48136" stroke-width="2" fill="#ffdb56">
    ${[0,60,120,180,240,300].map(a => `<ellipse cx="32" cy="17" rx="9" ry="13" transform="rotate(${a} 32 32)"/>`).join('')}
    <circle cx="32" cy="32" r="9" fill="#c87533"/></g>`),
  hug: sticker(`<path d="M13 47C-4 44 4 24 16 26C17 6 45 5 46 24C63 21 68 45 51 47Z" stroke="#c388a3" fill="#fff0f7"/>
    <path d="M25 30v2M38 30v2M29 36q3 4 6 0"/>`),
  play: sticker(`<path d="M32 33C8-10-10 29 16 36C-4 49 25 65 32 38C39 65 68 49 48 36C74 29 56-10 32 33Z" stroke="#447a76" fill="#8ddad2"/>
    <path d="M32 43V26m0 3-6-9m6 9 6-9"/><path d="M15 22l5 4m29-4-5 4" stroke="#fff" stroke-width="5"/>`),
};

export function trailMark(trait: Care, tick: number): HTMLElement {
  const mark = document.createElement('i');
  mark.className = 'dance-print';
  mark.innerHTML = prints[trait];
  mark.style.setProperty('--side', tick % 2 ? '-1' : '1');
  mark.addEventListener('animationend', () => mark.remove(), { once: true });
  return mark;
}
