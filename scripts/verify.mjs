// 파일명: verify.mjs
// 경로: scripts/verify.mjs
// 목적: 게임별 검증 사례를 사용해 WASM과 네이티브 어댑터의 전체 replay를 대조함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { delimiter, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const decoder = new TextDecoder("utf-8", { fatal: true });

export function validateSuite(cases) {
  assert(Array.isArray(cases) && cases.length > 0, "cases must be a nonempty array");
  const names = new Set();
  let positives = 0;
  for (const [index, test] of cases.entries()) {
    assert(isObject(test), `case[${index}] must be an object`);
    assert(typeof test.name === "string" && test.name.trim(), `case[${index}] must have a name`);
    const label = `case ${JSON.stringify(test.name)}`;
    assert(!names.has(test.name), `${label} has a duplicate name`);
    names.add(test.name);
    assert(isObject(test.request), `${label} request must be an object`);
    if (test.reject === true) {
      assert(!Object.hasOwn(test, "expected"), `${label} cannot specify expected for rejection`);
      continue;
    }
    assert(!Object.hasOwn(test, "reject"), `${label} reject must be true when specified`);
    assert(isObject(test.expected), `${label} expected must be an object`);
    const { rules, seed, strict, choices } = test.request;
    assert(typeof rules === "string" && rules.trim(), `${label} rules must be a nonempty string`);
    assert(Number.isSafeInteger(seed) && seed >= 0, `${label} seed must be a nonnegative safe integer`);
    assert(strict === true, `${label} strict must be true`);
    assert(Array.isArray(choices), `${label} choices must be an array`);
    positives++;
  }
  assert(positives > 0, "cases must contain at least one positive case");
}

function propertyPath(path, key) {
  if (/^[a-zA-Z_$][a-zA-Z_$0-9]*$/.test(key)) return `${path}.${key}`;
  return `${path}[${JSON.stringify(key)}]`;
}

function tickContext(expected, actual, path, inherited) {
  for (const value of [expected, actual]) {
    if (isObject(value) && Object.hasOwn(value, "tick") && Number.isFinite(value.tick)) {
      return { value: value.tick, path };
    }
  }
  return inherited;
}

// Follow array order and retain the first mismatch within a tick, even if a
// summary field appeared earlier in the response object.
function* differences(expected, actual, subset, path = "$", inheritedTick) {
  const tick = tickContext(expected, actual, path, inheritedTick);
  if (Array.isArray(expected) && Array.isArray(actual)) {
    const commonLength = Math.min(expected.length, actual.length);
    for (let i = 0; i < commonLength; i++) {
      yield* differences(expected[i], actual[i], subset, `${path}[${i}]`, tick);
    }
    if (expected.length !== actual.length) {
      const childPath = `${path}[${commonLength}]`;
      yield {
        path: childPath,
        tick: tickContext(expected[commonLength], actual[commonLength], childPath, tick),
        reason: `array length expected=${expected.length} actual=${actual.length}`,
        expected: expected[commonLength],
        actual: actual[commonLength],
      };
    }
    return;
  }
  if (isObject(expected) && isObject(actual)) {
    const keys = new Set(Object.keys(expected));
    if (!subset) for (const key of Object.keys(actual)) keys.add(key);
    for (const key of keys) {
      const childPath = propertyPath(path, key);
      const left = Object.hasOwn(expected, key) ? expected[key] : undefined;
      const right = Object.hasOwn(actual, key) ? actual[key] : undefined;
      yield* differences(left, right, subset, childPath, tick);
    }
    return;
  }
  if (expected !== actual) yield { path, tick, expected, actual };
}

export function firstDifference(expected, actual, { subset = false } = {}) {
  let first;
  for (const difference of differences(expected, actual, subset)) {
    first ??= difference;
    if (difference.tick) return difference;
  }
  return first;
}

function show(value) {
  return value === undefined ? "<missing>" : JSON.stringify(value);
}

function failDifference(label, input, difference) {
  const { path, tick, reason, expected, actual } = difference;
  const tickLabel = tick ? ` tick=${tick.value} at ${tick.path}` : "";
  assert.fail(`${label}${tickLabel} path=${path}${reason ? ` ${reason}` : ""}` +
    ` expected=${show(expected)} actual=${show(actual)} request=${input}`);
}

export function compareExpected(label, input, expected, actual) {
  const difference = firstDifference(expected, actual, { subset: true });
  if (difference) failDifference(label, input, difference);
}

function parseResponse(label, input, bytes) {
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch (error) {
    throw new Error(`${label} invalid UTF-8 JSON response request=${input}: ${error.message}`, { cause: error });
  }
}

export function compareBytes(label, input, reference, response) {
  if (reference.equals(response)) return;
  const expected = parseResponse(label, input, reference);
  const actual = parseResponse(label, input, response);
  const difference = firstDifference(expected, actual);
  if (difference) failDifference(label, input, difference);
  let byte = 0;
  while (byte < reference.length && byte < response.length && reference[byte] === response[byte]) byte++;
  assert.fail(`${label} path=$ serialization differs at byte=${byte} request=${input}`);
}

export function assertWasmRejection(run, input) {
  assert.throws(() => run(input), { message: /^시뮬레이션 실패 \(-1\)$/ });
}

export function assertNativeResult(result, rejected, rejectedMessage) {
  if (result.error) throw result.error;
  assert.equal(result.signal, null, `probe terminated by signal ${result.signal}`);
  const stderr = result.stderr.toString("utf8").trim();
  assert.equal(result.status, rejected ? 1 : 0, `probe exit=${result.status} stderr=${stderr}`);
  if (rejected) {
    assert.equal(result.stdout.length, 0, "rejected request produced output");
    assert.equal(stderr, rejectedMessage, `unexpected rejection diagnostic: ${stderr}`);
  }
  return result.stdout;
}

function probe(command, args, rejectedMessage, env = process.env) {
  return (input, rejected) => assertNativeResult(spawnSync(command, args, {
    input,
    timeout: 10000,
    env,
  }), rejected, rejectedMessage);
}

function call(adapter, label, input, rejected) {
  try {
    return adapter.run(input, rejected);
  } catch (error) {
    throw new Error(`${label} request=${input}: ${error.message}`, { cause: error });
  }
}

export function verifyCases(cases, wasm, nativeAdapters = [], log = console.log) {
  validateSuite(cases);
  const wasmAdapter = {
    name: "WASM",
    run(input, rejected) {
      if (rejected) return assertWasmRejection(wasm, input);
      return Buffer.from(wasm(input), "utf8");
    },
  };
  const adapters = [wasmAdapter, ...nativeAdapters];
  for (const test of cases) {
    const input = JSON.stringify(test.request);
    const label = JSON.stringify(test.name);
    if (test.reject) {
      for (const adapter of adapters) {
        call(adapter, `${label} ${adapter.name}`, input, true);
        call(adapter, `${label} ${adapter.name} repeat`, input, true);
      }
    } else {
      const reference = call(wasmAdapter, `${label} WASM`, input, false);
      compareExpected(`${label} WASM`, input, test.expected, parseResponse(`${label} WASM`, input, reference));
      for (const adapter of adapters) {
        if (adapter !== wasmAdapter) {
          compareBytes(`${label} ${adapter.name}`, input, reference,
            call(adapter, `${label} ${adapter.name}`, input, false));
        }
        compareBytes(`${label} ${adapter.name} repeat`, input, reference,
          call(adapter, `${label} ${adapter.name} repeat`, input, false));
      }
    }
    log(`${label} ${test.reject ? "rejected" : "matched"} (${adapters.map(adapter => adapter.name).join(", ")})`);
  }
  log(`Verified ${cases.length} cases`);
}

export async function main(args) {
  assert(args.length === 2 || args.length === 6,
    "Usage: node scripts/verify.mjs <webDir> <cases.json> [<csharpDll> <cppProbe> <unityLibDir> <unrealLib>]");
  const [webDir, casesFile, csharp, cpp, unityLibDir, unrealLib] = args.map(path => resolve(path));
  const cases = JSON.parse(await readFile(casesFile, "utf8"));
  validateSuite(cases);
  const { createSimulation } = await import(pathToFileURL(resolve(webDir, "simulation.mjs")).href);
  const wasm = await createSimulation(await readFile(resolve(webDir, "toolkit_simulation.wasm")));
  const adapters = [];
  if (csharp) {
    const env = {
      ...process.env,
      LD_LIBRARY_PATH: [unityLibDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(delimiter),
    };
    adapters.push(
      { name: "Unity C#", run: probe("dotnet", [csharp], "Native simulation (-1): request rejected.", env) },
      { name: "Unreal C++", run: probe(cpp, [unrealLib], "Native simulation rejected request") },
    );
  }
  verifyCases(cases, wasm, adapters);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
