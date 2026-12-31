// 파일명: draft.ts
// 경로: studio/book/draft.ts
// 목적: 미완성 원고를 편집기에 안전하게 복원할 수 있는 자료로 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import type { Choice, Page } from '../gamebook.js';
import type { Volume } from './catalog.js';
import { scenes } from './model.js';

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function object(value: unknown, label: string): Record<string, unknown> {
  requireCondition(value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null),
    `${label} 형식을 확인해 주세요.`);
  return value as Record<string, unknown>;
}

function text(value: unknown, max: number, label: string): string {
  requireCondition(typeof value === 'string' && value.length <= max, `${label}을 확인해 주세요.`);
  return value;
}

function identifier(value: unknown, label: string): string {
  const name = text(value, 80, label);
  requireCondition(name === name.trim() && /^[a-z0-9][a-z0-9._-]*$/i.test(name), `${label}을 확인해 주세요.`);
  return name;
}

function number(value: unknown, label: string): number {
  requireCondition(typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 999,
    `${label}은 1~999 사이의 정수여야 합니다.`);
  return value;
}

function items(value: unknown, min: number, max: number, label: string): unknown[] {
  requireCondition(Array.isArray(value) && value.length >= min && value.length <= max &&
    Array.from({ length: value.length }, (_, i) => Object.hasOwn(value, i)).every(Boolean),
    `${label} 형식을 확인해 주세요.`);
  return value;
}

function choice(value: unknown): Choice {
  const data = object(value, '선택지');
  const result: Choice = { label: text(data.label, 300, '선택 문구'), to: number(data.to, '이동할 쪽') };
  for (const key of ['set', 'requires', 'gain'] as const) {
    if (Object.hasOwn(data, key)) result[key] = text(data[key], 80, '조건 이름');
  }
  if (Object.hasOwn(data, 'need')) {
    const need = object(data.need, '필요 수치');
    requireCondition(typeof need.min === 'number' && Number.isFinite(need.min), '필요 수치를 확인해 주세요.');
    result.need = { name: text(need.name, 80, '필요 수치 이름'), min: need.min };
  }
  return result;
}

export function restoreDraft(value: unknown): Volume {
  const data = object(value, '원고');
  const source = object(data.book, '게임북');
  const supplied = Object.hasOwn(data, 'images') ? object(data.images, '삽화') : {};
  const images: Volume['images'] = {};
  let imageSize = 0, bodySize = 0;
  const pages: Page[] = items(source.pages, 1, 999, '쪽 목록').map(value => {
    const p = object(value, '쪽');
    const page = number(p.page, '쪽수');
    const scene = identifier(p.scene, '삽화 이름');
    if (!Object.hasOwn(scenes, scene) && !Object.hasOwn(images, scene)) {
      const image = supplied[scene];
      requireCondition(/^art-[a-z0-9-]+$/.test(scene) && typeof image === 'string' &&
        Object.hasOwn(supplied, scene) && image.length <= 3_000_000 && image === image.trim() &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image), `${page}쪽 삽화를 다시 골라 주세요.`);
      imageSize += image.length;
      requireCondition(imageSize <= 3_000_000, '사용한 삽화의 전체 용량이 너무 큽니다.');
      images[scene] = image;
    }
    const paragraphs = items(p.paragraphs, 0, 512, '본문').map(line => text(line, 1_000_000, '본문'));
    bodySize += paragraphs.reduce((total, line) => total + line.length, 0);
    requireCondition(bodySize <= 1_000_000, '원고의 전체 본문이 너무 깁니다.');
    const result: Page = { page, scene, title: text(p.title, 120, '장면 제목'), paragraphs,
      choices: items(p.choices, 0, 32, '선택지').map(choice) };
    if (Object.hasOwn(p, 'ending')) result.ending = text(p.ending, 500, '결말');
    return result;
  });
  const start = number(source.start, '시작 쪽');
  const numbers = new Set(pages.map(p => p.page));
  requireCondition(numbers.size === pages.length, '쪽수가 중복됩니다.');
  requireCondition(numbers.has(start), '시작 쪽이 없습니다.');
  // 연결 관계나 조건의 도달 가능성은 원고가 완성되어 발행할 때 검사함
  return {
    title: text(data.title, 60, '책 제목'), genre: text(data.genre, 18, '장르'),
    author: text(data.author, 32, '지은이'), images,
    book: { id: identifier(source.id, '게임북 이름'), version: identifier(source.version, '판본'), start, pages },
  };
}
