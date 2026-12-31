// 파일명: learn-explorer.ts
// 경로: studio/author/learn-explorer.ts
// 목적: 숲속 연못의 영어 길 찾기와 도토리 수 놀이를 학습 규칙에 연결함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

import { makeRequest, parseReplay, type Direction, type LearningRequest, type Lesson } from '../course.js';
import { analyzeGrid } from '../grid-analysis.js';
import type { Simulation } from '../../web/simulation.js';

export type Topic = 'english' | 'number';
export const directions: Readonly<Record<Direction, string>> = {
  left: '왼쪽으로', up: '위로', down: '아래로', right: '오른쪽으로',
};

// 0부터 행 우선으로 센 아홉 자리 중 7번은 바위임
export const ROCK = 7;
export const START = 4;
export const words = [
  { key: 'apple', name: '사과', cell: 1 },
  { key: 'flower', name: '꽃', cell: 2 },
  { key: 'fish', name: '물고기', cell: 8 },
  { key: 'leaf', name: '나뭇잎', cell: 6 },
] as const;
export const counts = [
  { amount: 2, sequence: [] },
  { amount: 5, sequence: [] },
  { amount: 4, sequence: [1, 2, 3] },
  { amount: 6, sequence: [2, 4] },
] as const;

function grid(start: number, end: number): string[] {
  for (const cell of [start, end]) {
    if (!Number.isInteger(cell) || cell < 0 || cell > 8 || cell === ROCK || start === end) {
      throw new Error('건널 수 있는 돌을 골라 줘');
    }
  }
  const cells = Array.from({ length: 9 }, (_, i) =>
    i === start ? 'S' : i === end ? 'G' : i === ROCK ? '#' : '.');
  return [0, 3, 6].map(i => cells.slice(i, i + 3).join(''));
}

/** 멀리 있는 그림을 눌러도 최단 경로에서 한 칸만 움직임 */
export function firstStep(start: number, end: number): Direction {
  const { path } = analyzeGrid(grid(start, end));
  const next = path[1]!;
  const delta = next.y * 3 + next.x - start;
  return delta === -3 ? 'up' : delta === 1 ? 'right' : delta === 3 ? 'down' : 'left';
}

/** 각 걸음의 출발 칸과 목표를 요청에 담아 직전 행동 없이도 재생할 수 있게 함 */
export function stepRequest(index: number, start: number, direction: Direction): LearningRequest {
  if (!Number.isInteger(index) || index < 0 || index >= words.length ||
      typeof direction !== 'string' || !Object.hasOwn(directions, direction)) {
    throw new Error('찾을 그림과 방향을 골라 줘');
  }
  const word = words[index];
  return makeRequest({
    id: 'pond-' + word.key, seed: index, level: 1, subject: 'language', kind: 'grid',
    title: word.name, prompt: word.key, hints: ['그림을 눌러 봐', '화살표를 따라가 봐'],
    explanation: word.key + ' · ' + word.name,
    grid: grid(start, word.cell), choices: [], correct: 0, feedback: [],
  }, [direction]);
}

/** 수를 바꾸며 놀 때는 답을 보내지 않고, 직접 보낸 도토리 수만 한 번 판정함 */
export function basketRequest(index: number, amount: number): LearningRequest {
  if (!Number.isInteger(index) || index < 0 || index >= counts.length ||
      !Number.isInteger(amount) || amount < 1 || amount > 6) {
    throw new Error('도토리를 한 개부터 여섯 개까지 담아 줘');
  }
  const count = counts[index];
  const choices = ['1', '2', '3', '4', '5', '6'];
  const prompt = count.sequence.length ? [...count.sequence, '?'].join(' ') : '도토리 '.repeat(count.amount);
  const basket: Lesson = {
    id: 'acorns-' + index, seed: index, level: 1, subject: 'math', kind: 'quiz',
    title: '도토리 모으기', prompt, hints: ['도토리를 세어 봐', '하나씩 늘려 봐'],
    explanation: '도토리 ' + count.amount + '개', correct: count.amount - 1, grid: [], choices,
    feedback: choices.map(choice => '도토리 ' + choice + '개'),
  };
  return makeRequest(basket, [String(amount - 1)]);
}

/** 학습자의 저장소에 기록하지 않고 고정된 한 틱의 결과만 화면에 전달함 */
export function playStep(run: Simulation, request: LearningRequest) {
  return parseReplay(request, run(JSON.stringify(request))).finalState;
}
