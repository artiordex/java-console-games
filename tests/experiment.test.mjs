// 파일명: experiment.test.mjs
// 경로: tests/experiment.test.mjs
// 목적: 실험 SVG에 실제 관찰된 값만 표시되고 수정된 문항은 제외되는지 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { experiment } from '../target/ts/studio/author/experiment.js';
import { generate } from '../target/ts/studio/generator.js';

const course = JSON.parse(readFileSync(new URL('../games/learning/course.json', import.meta.url), 'utf8'));
const lever = course.lessons.find(item => item.subject === 'physics' && item.level === 4);
const plants = course.lessons.find(item => item.subject === 'science' && item.level === 4);

function assertSvg(svg, type) {
  assert.match(svg, /^<svg /);
  assert.match(svg, /viewBox="0 0 500 145"/);
  assert.match(svg, new RegExp(`data-experiment="${type}"`));
  assert.match(svg, /#171a26/);
  assert.match(svg, /<\/svg>$/);
  assert.doesNotMatch(svg, /<script|<iframe|<img|NaN|undefined/);
}

function card(svg, name) {
  const match = new RegExp(`<g data-plant="${name}"[\\s\\S]*?<g[\\s\\S]*?<\\/g>[\\s\\S]*?<\\/g>`).exec(svg);
  assert(match, `missing plant ${name}`);
  return match[0];
}

test('lever shows only the last observed force and corresponding tilt', () => {
  const blank = experiment(lever, []);
  assertSvg(blank, 'lever');
  assert.match(blank, /data-tilt="none"/);
  assert.match(blank, /\? N/);
  assert.doesNotMatch(blank, /48 N·m|80 N·m|16 N/);
  const left = experiment(lever, [2, 1]);
  assertSvg(left, 'lever');
  assert.match(left, /data-tilt="left"/);
  assert.match(left, />12 N</);
  assert.match(left, />48 N·m</);
  assert.doesNotMatch(left, />20 N<|80 N·m|16 N/);
  const right = experiment(lever, [1, 2]);
  assert.match(right, /data-tilt="right"/);
  assert.match(right, />20 N</);
  assert.match(right, />80 N·m</);
  assert.doesNotMatch(right, />12 N<|48 N·m|16 N/);
  assert.doesNotMatch(right, /rotate\(/);
});

test('plant diagram does not reveal either group before it is observed', () => {
  const blank = experiment(plants, []);
  assertSvg(blank, 'plants');
  for (const name of ['A', 'B']) {
    const view = card(blank, name);
    assert.match(view, /data-observed="false"/);
    assert.match(view, /\? cm/);
    assert.doesNotMatch(view, /22°C|25°C|>4 cm<|>6 cm<|조명 4시간|조명 6시간/);
  }
  const firstB = experiment(plants, [1]);
  const hiddenA = card(firstB, 'A');
  const visibleB = card(firstB, 'B');
  assert.match(hiddenA, /data-observed="false"/);
  assert.doesNotMatch(hiddenA, /22°C|>4 cm<|조명 4시간/);
  assert.match(visibleB, /data-observed="true"/);
  assert.match(visibleB, />6 cm</);
  assert.match(visibleB, /25°C|조명 6시간/);
  assert.match(visibleB, /최근 관찰/);
  const both = experiment(plants, [1, 0]);
  const a = card(both, 'A');
  const b = card(both, 'B');
  assert.match(a, />4 cm</);
  assert.match(a, /22°C/);
  assert.match(a, /조명 4시간/);
  assert.match(a, /최근 관찰/);
  assert.match(b, />6 cm</);
  assert.match(b, /관찰 완료/);
  assert.doesNotMatch(b, /최근 관찰/);
});

test('renders generated recipes across seeds and excludes edited or unsupported content', () => {
  for (const subject of ['physics', 'science']) {
    for (const seed of [0, 1, 2, ...Array.from({ length: 100 }, (_, i) => i + 9), 0x80000000, 0xffffffff]) {
      const item = generate(subject, 4, seed);
      const type = subject === 'physics' ? 'lever' : 'plants';
      assertSvg(experiment(item, []), type);
      for (let i = 0; i < item.trials.length; i++) assertSvg(experiment(item, [i]), type);
      assertSvg(experiment(item, item.trials.map((_, i) => i)), type);
      assert.equal(experiment({ ...item, id: item.id + '-copy' }, []), experiment(item, []));
    }
  }
  for (const item of [
    generate('math', 4, 1), generate('science', 3, 0), generate('physics', 5, 0),
    { ...lever, prompt: lever.prompt.replace('8 m', '9 m') },
    { ...lever, correct: 0 },
    { ...lever, title: '<script>alert(1)</script>' },
    { ...lever, trials: [{ ...lever.trials[0], result: '임의 결과' }, ...lever.trials.slice(1)] },
    { ...plants, trials: [...plants.trials].reverse() },
    { ...plants, trials: [{ ...plants.trials[0], result: plants.trials[0].result.replace('4 cm', '9 cm') }, plants.trials[1]] },
  ]) assert.equal(experiment(item, [0]), '');
});

test('rejects invalid observation indexes without rendering partial results', () => {
  for (const observed of [[-1], [3], [0, 0], [1, 0, 1], [0.5], ['0'], [NaN], Array(1), null]) {
    assert.equal(experiment(lever, observed), '');
  }
  assert.equal(experiment(plants, [2]), '');
});
