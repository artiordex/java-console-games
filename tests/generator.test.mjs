// 파일명: generator.test.mjs
// 경로: tests/generator.test.mjs
// 목적: 시드 기반 학습 생성기의 결정성과 정답 및 미로 제약을 검증함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, subjects } from '../target/ts/studio/generator.js';
import { validateCourse } from '../target/ts/studio/course.js';

const keys = [
  'id',
  'subject',
  'level',
  'seed',
  'title',
  'prompt',
  'kind',
  'choices',
  'correct',
  'grid',
  'hints',
  'explanation',
  'feedback',
];
const seeds = [
  ...Array.from({ length: 512 }, (_, seed) => seed),
  0x7fffffff,
  0x80000000,
  0xfffffffe,
  0xffffffff,
];

function reachable(grid) {
  const rows = grid.length;
  const columns = grid[0].length;
  const startRow = grid.findIndex((row) => row.includes('S'));
  const startCol = grid[startRow].indexOf('S');
  const todo = [[startRow, startCol]];
  const seen = new Set([startRow * columns + startCol]);
  for (let index = 0; index < todo.length; index++) {
    const [row, col] = todo[index];
    if (grid[row][col] === 'G') return true;
    for (const [dr, dc] of [
      [-1, 0],
      [0, 1],
      [1, 0],
      [0, -1],
    ]) {
      const r = row + dr,
        c = col + dc;
      const location = r * columns + c;
      if (r >= 0 && r < rows && c >= 0 && c < columns && grid[r][c] !== '#' && !seen.has(location)) {
        seen.add(location);
        todo.push([r, c]);
      }
    }
  }
  return false;
}

const nums = (prompt) => [...prompt.matchAll(/\d+/g)].map((match) => Number(match[0]));
const answer = (content) => content.choices[content.correct];

function mathAnswer(level, prompt) {
  const [a, b, c] = nums(prompt);
  switch (level) {
    case 1:
      return a + b;
    case 2:
      return a * b;
    case 3:
      return a - a / c;
    case 4:
      return (c - b) / a;
    case 5:
      return Array.from({ length: c }, (_, day) => a + day * b).reduce((sum, pages) => sum + pages, 0);
  }
}

function physicsAnswer(level, prompt) {
  const [a, b, c, d] = nums(prompt);
  switch (level) {
    case 1:
      return a * b;
    case 2:
      return a / b;
    case 3:
      return a * b + c * d;
    case 4:
      return (a * b) / c;
    case 5:
      return (a * d * b) / c;
  }
}

const objects = { book: '책', cup: '컵', ball: '공', bag: '가방', box: '상자', door: '문', chair: '의자' };
const directions = {
  north: '북쪽',
  south: '남쪽',
  east: '동쪽',
  west: '서쪽',
  left: '왼쪽',
  right: '오른쪽',
};
const events = {
  'the bell rings': '벨이 울림',
  'the door opens': '문이 열림',
  'the timer stops': '타이머가 멈춤',
  'the robot moves': '로봇이 움직임',
  'the lamp turns on': '램프가 켜짐',
  'the game begins': '게임이 시작됨',
};
const landmarks = { tower: '탑', station: '역', tree: '나무' };

function languageAnswer(level, prompt) {
  if (level === 1) {
    const [, object, direction, place] = /^The (\w+) is to the (\w+) of the (\w+)\./.exec(prompt);
    return `${objects[object]} 위치는 ${objects[place]}의 ${directions[direction]}이다.`;
  }
  if (level === 2) {
    const [, steps, direction, turn] = /^Walk (\d+) steps (\w+), then turn (\w+)\./.exec(prompt);
    return `${directions[direction]}으로 ${steps}걸음 이동한 뒤 ${directions[turn]}으로 돈다.`;
  }
  if (level === 3) {
    const [, subject, time, order, other] = /^(\w+) arrived (\d+) minutes (\w+) (\w+)\./.exec(prompt);
    return `${subject}는 ${other}보다 ${time}분 ${order === 'before' ? '먼저' : '늦게'} 도착했다.`;
  }
  if (level === 4) {
    const [, order, first, second] = /^(\w+) (.*?), (.*?)\./.exec(prompt);
    return (order === 'After' ? [first, second] : [second, first]).map((event) => events[event]).join(' → ');
  }
  const [, state, direction, landmark] =
    /^If the gate is (\w+), turn (\w+) only after you reach the (\w+)\./.exec(prompt);
  return `문이 ${state === 'closed' ? '닫혀' : '열려'} 있으면 ${landmarks[landmark]}에 도착한 뒤 ${directions[direction]}으로 돈다.`;
}

function scienceAnswer(level, prompt) {
  const all = nums(prompt);
  if (level === 1) {
    const [a, b] = all;
    return `이번 관찰에서 ${a > b ? 'A가 B보다' : 'B가 A보다'} 높았다.`;
  }
  if (level === 2) {
    const [, variable] = /대한 (.*?)의 영향을/.exec(prompt);
    return `${variable}만 다르게 하고 나머지 조건을 같게 한다.`;
  }
  if (level === 3) {
    const [, a1, a2, a3, b1, b2, b3] = all;
    const diff = (b1 + b2 + b3 - a1 - a2 - a3) / 3;
    return `A의 평균 작동 시간이 B보다 ${diff}초 짧다.`;
  }
  if (level === 4) return '두 조건이 함께 바뀌어 이 자료만으로 온도만의 영향을 분리할 수 없다.';
  const [baseline, a, b, both] = all;
  const expected = a + b - baseline;
  return `둘을 함께 적용한 실제 점수는 가설의 예측보다 ${both - expected}점 높다.`;
}

const answers = {
  math: mathAnswer,
  physics: physicsAnswer,
  language: languageAnswer,
  science: scienceAnswer,
};

test('validates subjects, levels and uint32 seeds', () => {
  assert.deepEqual(subjects, {
    logic: '논리',
    language: '외국어',
    math: '수학',
    physics: '물리',
    science: '과학',
  });
  for (const parameters of [
    ['invalid', 1, 0],
    ['toString', 1, 0],
    [null, 1, 0],
    ['math', '1', 0],
    ['math', 0, 0],
    ['math', 6, 0],
    ['math', 1.5, 0],
    ['math', 1, -1],
    ['math', 1, 0x100000000],
    ['math', 1, 1.5],
    ['math', 1, '0'],
    ['math', 1, NaN],
    ['math', 1, Infinity],
  ])
    assert.throws(() => generate(...parameters), RangeError);
  assert.equal(generate('math', 1, -0).seed, 0);
});

test('every sample is independent, deterministic, unique-keyed and pedagogically valid', () => {
  const ids = new Set();
  for (const subject of Object.keys(subjects)) {
    for (let level = 1; level <= 5; level++) {
      const positions = new Set();
      const prompts = new Set();
      const boards = new Set();
      for (const seed of seeds) {
        const generated = generate(subject, level, seed);
        const experiment = level === 4 && ['physics', 'science'].includes(subject);
        assert.deepEqual(Object.keys(generated), experiment ? [...keys, 'trials'] : keys);
        validateCourse({ version: 'course-v1', title: '생성 검사', lessons: [generated] });
        if (experiment && subject === 'physics') {
          const [d1, f1, d2] = nums(generated.prompt);
          const sides = new Set();
          for (const { label, result } of generated.trials) {
            const [force] = nums(label);
            const side = force * d2 < f1 * d1 ? '왼쪽' : '오른쪽';
            sides.add(side);
            assert.notEqual(force * d2, f1 * d1);
            assert(result.startsWith(side));
            assert.deepEqual(nums(result), [force * d2]);
          }
          assert.equal(sides.size, 2);
        } else if (experiment) {
          const [a, b] = generated.trials.map((t) => nums(t.result));
          assert.deepEqual(b, [a[0] + 3, a[1] + 2, a[2] + 2]);
        }
        assert.equal(Object.getPrototypeOf(generated), Object.prototype);
        assert.deepEqual([generated.subject, generated.level, generated.seed], [subject, level, seed]);
        assert.match(generated.id, /^[A-Za-z0-9_-]+$/);
        assert(!ids.has(generated.id));
        ids.add(generated.id);
        assert.deepEqual(generated, generate(subject, level, seed));
        assert.equal(JSON.stringify(generated), JSON.stringify(generate(subject, level, seed)));
        for (const text of [generated.title, generated.prompt, generated.explanation, ...generated.hints]) {
          assert.equal(typeof text, 'string');
          assert(text.trim());
        }
        assert.equal(generated.hints.length, 2);
        prompts.add(generated.prompt);
        if (subject === 'logic') {
          assert.equal(generated.kind, 'grid');
          assert.deepEqual(generated.choices, []);
          assert.deepEqual(generated.feedback, []);
          assert.equal(generated.correct, 0);
          const grid = generated.grid;
          assert.equal(grid.length, level + 3);
          const width = grid[0].length;
          assert(width >= 3 && width <= 10);
          assert(grid.every((row) => row.length === width && /^[.#SG]+$/.test(row)));
          assert.equal(grid.join('').match(/S/g)?.length, 1);
          assert.equal(grid.join('').match(/G/g)?.length, 1);
          assert(grid.join('').includes('#'));
          assert(reachable(grid), `unreachable: ${generated.id}`);
          boards.add(grid.join('\n'));
        } else {
          assert.equal(generated.kind, 'quiz');
          assert.deepEqual(generated.grid, []);
          assert.equal(generated.choices.length, 4);
          assert.equal(new Set(generated.choices).size, 4, generated.id);
          assert(generated.choices.every((choice) => typeof choice === 'string' && choice.trim()));
          assert(Number.isInteger(generated.correct) && generated.correct >= 0 && generated.correct < 4);
          assert.equal(generated.feedback.length, 4);
          assert.equal(new Set(generated.feedback).size, 4);
          assert(generated.feedback.every((item) => typeof item === 'string' && item.trim()));
          assert.match(generated.feedback[generated.correct], /^정답이에요/);
          assert.equal(answer(generated), String(answers[subject](level, generated.prompt)), generated.id);
          positions.add(generated.correct);
        }
      }
      if (subject === 'logic') assert(boards.size > 20, `${subject} level ${level} lacks grid variation`);
      else {
        assert.equal(positions.size, 4, `${subject} level ${level} lacks choice shuffling`);
        assert(prompts.size > 10, `${subject} level ${level} lacks prompt variation`);
      }
    }
  }
  assert.equal(ids.size, seeds.length * 5 * 5);
});

test('caller edits do not affect a new generated exercise', () => {
  const draft = generate('logic', 5, 123);
  const expected = generate('logic', 5, 123);
  draft.grid[0] = '';
  draft.hints.push('custom');
  assert.deepEqual(generate('logic', 5, 123), expected);
  const quiz = generate('language', 3, 456);
  const expectedQuiz = generate('language', 3, 456);
  quiz.choices[0] = 'custom';
  quiz.feedback.pop();
  assert.deepEqual(generate('language', 3, 456), expectedQuiz);
});
