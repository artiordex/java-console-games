// 파일명: ui.ts
// 경로: studio/book/ui.ts
// 목적: 서재와 독서 및 편집에서 사용하는 그림, 안내, 대화상자를 관리함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import { icon } from './print.js';
import { illustration, type Scene } from './art.js';
import { plate, type Plate } from './plates.js';
import { scenes } from './model.js';
import type { Volume } from './catalog.js';

export const root = document.querySelector('main')!;
export const dialog = document.querySelector('dialog')!;
export const inside = document.querySelector<HTMLElement>('#inside')!;
const close = document.querySelector<HTMLButtonElement>('#close')!;
close.innerHTML = icon('close');
close.onclick = () => dialog.close();
dialog.onclose = () => { if (!dialog.open) inside.replaceChildren(); };

export function popup(title: string, content: string, size = '') {
  dialog.className = size;
  dialog.querySelector('h2')!.textContent = title;
  inside.innerHTML = content;
  dialog.showModal();
  dialog.scrollTop = 0;
}
let timer = 0;
export function notice(message: unknown) {
  const n = document.querySelector<HTMLElement>('#notice')!;
  n.textContent = message instanceof Error ? message.message : String(message);
  n.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => { n.hidden = true; }, 4400);
}
export function escape(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
export function actions(selector: string, fn: (button: HTMLButtonElement) => void, parent: ParentNode = root) {
  parent.querySelectorAll<HTMLButtonElement>(selector).forEach(btn => {
    btn.onclick = () => fn(btn);
  });
}

const mori: Partial<Record<string, Scene>> = {
  hill: 'hill', river: 'river', forest: 'forest', door: 'forest', post: 'forest', night: 'night',
  stars: 'night', home: 'home', cloud: 'cloud', baby: 'cloud',
};
let uid = 0;
export function picture(volume: Volume, name: string): string {
  const image = volume.images[name];
  if (typeof image === 'string') return `<img alt="직접 넣은 삽화" src="${escape(image)}">`;
  if (name === 'plain' || !Object.hasOwn(scenes, name)) {
    return `<div class="plain" aria-hidden="true">${icon('book')}</div>`;
  }
  const scene = mori[name];
  return scene ? illustration(scene, 'page' + ++uid) : plate(name as Plate);
}

export const signature = `<span class="signature"><svg viewBox="0 0 46 42" aria-hidden="true">
  <path fill="currentColor" d="M2 8l19 8v23L2 31zm42 0-19 8v23l19-8z"/>
  <path d="M8 4l12 7m18-7-12 7" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
  <path fill="#bf7933" d="M23 0l1.5 3L28 5l-3.5 1L23 10l-1.6-4L18 5l3.4-2z"/>
</svg>LUDUS</span>`;
