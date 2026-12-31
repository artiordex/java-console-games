// 파일명: verify.test.mjs
// 경로: tests/verify.test.mjs
// 목적: 공통 replay 검증의 사례 형식, 비교 및 오류 판정을 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import assert from "node:assert/strict";
import test from "node:test";
import {
  assertNativeResult,
  assertWasmRejection,
  compareBytes,
  compareExpected,
  firstDifference,
  validateSuite,
  verifyCases,
} from "../scripts/verify.mjs";

const positive = {
  name: "normal",
  request: { rules: "example-v1", seed: 3, strict: true, choices: [{ move: 1 }] },
  expected: { state: { score: 7 } },
};
const negative = { name: "invalid", request: { rules: "invalid" }, reject: true };
const input = JSON.stringify(positive.request);
const bytes = value => Buffer.from(JSON.stringify(value));

test("accepts named positive and negative cases and rejects malformed suites", () => {
  assert.doesNotThrow(() => validateSuite([positive, negative]));
  for (const suite of [
    {}, [], [negative], [positive, positive], [null], [{ ...positive, name: " " }],
    [{ ...positive, request: [] }], [{ ...positive, expected: [] }],
    [{ ...positive, expected: undefined }], [{ ...positive, reject: true }],
    [{ ...positive, reject: false }], [{ ...positive, request: { ...positive.request, strict: false } }],
    [{ ...positive, request: { ...positive.request, choices: "move" } }],
    [{ ...positive, request: { ...positive.request, seed: -1 } }],
    [{ ...positive, request: { ...positive.request, seed: 9007199254740992 } }],
    [{ ...positive, request: { ...positive.request, rules: "" } }],
  ]) {
    assert.throws(() => validateSuite(suite), assert.AssertionError);
  }
});

test("checks recursive object subsets and exact arrays including their lengths", () => {
  const expected = { world: [{ events: [{ tick: 1, score: 2 }] }] };
  const actual = { id: 9, world: [{ extra: 0, events: [{ tick: 1, score: 2, route: "A" }] }] };
  assert.doesNotThrow(() => compareExpected("expected", input, expected, actual));
  assert.throws(() => compareExpected("expected", input, expected, { world: [] }), /path=\$\.world\[0\].*array length/);
  assert.throws(() => compareExpected("expected", input, expected, {
    world: [{ events: [{ tick: 1, score: 2 }, { tick: 2, score: 3 }] }],
  }), /tick=2.*path=\$\.world\[0\]\.events\[1\].*array length/);
  assert.throws(() => compareExpected("expected", input, { missing: null }, {}), /path=\$\.missing.*actual=<missing>/);
  assert.throws(() => compareExpected("expected", input, { items: [1, 2] }, { items: [2, 1] }), /path=\$\.items\[0\]/);
  assert.equal(firstDifference({ own: 1 }, { own: 1, extra: 2 }).path, "$.extra");
  assert.equal(firstDifference({ constructor: 1 }, {}).path, "$.constructor");
});

test("reports the first differing tick and full nested path before a changed summary", () => {
  const reference = {
    score: 7,
    regions: [{ turns: [{ history: [{ tick: 8, position: [2, 3] }, { tick: 9, position: [4, 5] }] }] }],
  };
  const actual = {
    score: 9,
    regions: [{ turns: [{ history: [{ tick: 8, position: [2, 1] }, { tick: 9, position: [4, 9] }] }] }],
  };
  assert.deepEqual(firstDifference(reference, actual), {
    path: "$.regions[0].turns[0].history[0].position[1]",
    tick: { value: 8, path: "$.regions[0].turns[0].history[0]" },
    expected: 3,
    actual: 1,
  });
  assert.throws(() => compareBytes("adapter", input, bytes(reference), bytes(actual)), error => {
    assert.match(error.message, /adapter tick=8.*path=\$\.regions\[0\]\.turns\[0\]\.history\[0\]\.position\[1\]/);
    assert(error.message.includes(`request=${input}`));
    return true;
  });
  assert.throws(() => compareExpected("expected", input, { regions: [{ turns: [{ history: [{ position: [2, 3] }, {}] }] }] }, actual), /tick=8/);
});

test("checks byte equality even when JSON structure matches", () => {
  const ref = Buffer.from('{"a":1,"b":2}');
  assert.doesNotThrow(() => compareBytes("adapter", input, ref, Buffer.from(ref)));
  assert.throws(() => compareBytes("adapter", input, ref, Buffer.from('{"b":2,"a":1}')), /path=\$ serialization differs at byte=2/);
  assert.throws(() => compareBytes("adapter", input, ref, Buffer.from('{"a":1}')), /path=\$\.b.*actual=<missing>/);
  assert.throws(() => compareBytes("adapter", input, ref, Buffer.from([0xff])), /invalid UTF-8 JSON response/);
});

test("counts only explicit ABI rejections as negative successes", () => {
  const rejectWasm = message => () => { throw new Error(message); };
  assert.doesNotThrow(() => assertWasmRejection(rejectWasm("시뮬레이션 실패 (-1)"), input));
  for (const message of ["시뮬레이션 실패 (-4)", "시뮬레이션 실패 (-2)", "generic rejection", "trap (-1)"]) {
    assert.throws(() => assertWasmRejection(rejectWasm(message), input), assert.AssertionError);
  }
  assert.throws(() => assertWasmRejection(() => "{}", input), assert.AssertionError);
  for (const diagnostic of ["Native simulation (-1): request rejected.", "Native simulation rejected request"]) {
    const result = { status: 1, signal: null, stdout: Buffer.alloc(0), stderr: Buffer.from(diagnostic + "\n") };
    assert.doesNotThrow(() => assertNativeResult(result, true, diagnostic));
    for (const modified of [
      { ...result, status: 0 },
      { ...result, status: null, signal: "SIGSEGV" },
      { ...result, error: new Error("timeout") },
      { ...result, stderr: Buffer.from("Native simulation (-4): internal error") },
      { ...result, stdout: Buffer.from("{}").subarray() },
    ]) {
      assert.throws(() => assertNativeResult(modified, true, diagnostic));
    }
  }
});

test("runs positive and rejection cases twice per adapter and detects a divergent repeat", () => {
  let wasmCalls = 0;
  function wasm(json) {
    wasmCalls++;
    if (JSON.parse(json).rules === "invalid") throw new Error("시뮬레이션 실패 (-1)");
    return JSON.stringify({ state: { score: 7, extra: true } });
  }
  let nativeCalls = 0;
  const native = {
    name: "native",
    run(json, rejected) {
      nativeCalls++;
      if (rejected) assert.equal(JSON.parse(json).rules, "invalid");
      else return bytes({ state: { score: 7, extra: true } });
    },
  };
  const logs = [];
  verifyCases([positive, negative], wasm, [native], message => logs.push(message));
  assert.equal(wasmCalls, 4);
  assert.equal(nativeCalls, 4);
  assert.equal(logs.length, 3);
  let count = 0;
  assert.throws(() => verifyCases([positive], wasm, [{
    name: "native",
    run() {
      return bytes({ state: { score: ++count === 1 ? 7 : 6, extra: true } });
    },
  }], () => {}), /native repeat.*path=\$\.state\.score/);
});
