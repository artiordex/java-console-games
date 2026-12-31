// 파일명: check-course.mjs
// 경로: scripts/check-course.mjs
// 목적: 학습 자료 구조와 문제별 정답 경로를 실제 WASM 규칙으로 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { validateCourse, makeRequest, parseReplay } from '../target/ts/studio/course.js';
import { createSimulation } from '../target/ts/web/simulation.js';

const [path, web, casesPath] = process.argv.slice(2);
const course = JSON.parse(await readFile(path, 'utf8'));
validateCourse(course);
assert(!casesPath || web, '검증 사례를 저장하려면 WASM 경로를 지정하세요.');
if (web) {
  const run = await createSimulation(await readFile(join(web, 'toolkit_simulation.wasm')));
  const cases = [];
  for (const lesson of course.lessons) {
    const actions = [];
    function play(inputs) {
      const request = makeRequest(lesson, inputs);
      const input = JSON.stringify(request);
      const output = run(input);
      assert.equal(run(input), output, lesson.id);
      return parseReplay(request, output).finalState;
    }
    const start = play(actions);
    if (lesson.kind === 'grid') {
      let state = start;
      for (let i = 0; i < start.optimal; ++i) {
        actions.push(state.next);
        state = play(actions);
      }
    } else {
      const observed = (lesson.trials ?? []).map((_, index) => index);
      actions.push(...observed.map((index) => 'try:' + index));
      if (observed.length) {
        const observationState = play(actions);
        assert.equal(observationState.status, 'active', lesson.id);
        assert.deepEqual(observationState.observed, observed, lesson.id);
      }
      for (let i = 0; i < lesson.choices.length; i++) {
        const state = play([...actions, String(i)]);
        assert.equal(state.status, i === lesson.correct ? 'correct' : 'wrong', lesson.id);
        if (observed.length) assert.deepEqual(state.observed, observed, lesson.id);
      }
      actions.push(String(lesson.correct));
    }
    const finalState = play(actions);
    assert.equal(finalState.status, 'correct', lesson.id);
    assert.equal(finalState.score, 100, lesson.id);
    cases.push({
      name: lesson.id,
      request: makeRequest(lesson, actions),
      expected: { finalState: { status: 'correct', score: 100 } },
    });
  }
  if (casesPath) await writeFile(casesPath, JSON.stringify(cases, null, 2) + '\n', 'utf8');
  console.log('Course replay OK · ' + course.lessons.length);
}
