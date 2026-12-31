// 파일명: jump.ts
// 경로: studio/toy/jump.ts
// 목적: 같은 발판에서 지구와 달의 뛰는 높이와 거리를 정수 틱으로 비교함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

export type Push = Readonly<{
  world: 'earth' | 'moon';
  power: 1 | 2 | 3;
  tilt: 'low' | 'high';
}>;
export const jumpVersion = 'jump-1';
export const jumpTickMs = 10;
export type JumpLog = Readonly<{ version: typeof jumpVersion; choices: readonly Push[] }>;

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('발판과 힘, 뛰는 곳을 다시 골라 줘.');
}

function hasFields(value: unknown, keys: readonly string[]) {
  return !!value && typeof value === 'object' && Reflect.ownKeys(value).length === keys.length &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    keys.every(key => {
      const d = Object.getOwnPropertyDescriptor(value, key);
      return d?.enumerable && 'value' in d;
    });
}

function takePush(input: Push): Push {
  check(hasFields(input, ['power', 'tilt', 'world']));
  const { world, power, tilt } = input;
  check((world === 'earth' || world === 'moon') && [1, 2, 3].includes(power) && (tilt === 'low' || tilt === 'high'));
  return Object.freeze({ world, power, tilt });
}

// 공기 저항 없이 같은 높이에 착지함. 속력은 3:4:5 직각삼각형의 두 성분으로 나눔
// 시간 단위당 12틱, 거리 단위당 288눈금이므로 모든 위치와 착지 틱이 정수임
export function jump(input: Push) {
  const choice = takePush(input);
  const strength = choice.power + 1;
  const vx = strength * (choice.tilt === 'low' ? 4 : 3);
  const vy = strength * (choice.tilt === 'low' ? 3 : 4);
  const gravity = choice.world === 'earth' ? 6 : 1;
  const end = 24 * vy / gravity;
  const frames = Array.from({ length: end + 1 }, (_, t) => ({
    x: 24 * vx * t, y: (24 * vy - gravity * t) * t,
  }));
  return { choice, frames, top: frames[end / 2]!, land: frames[end]! };
}

// 마지막 두 번만 나란히 보는 실험임. 다른 조건을 바꿨다면 중력 비교로 세지 않음
export function replayJump(log: JumpLog) {
  check(hasFields(log, ['version', 'choices']) && log.version === jumpVersion && Array.isArray(log.choices));
  check(log.choices.length === 1 || log.choices.length === 2);
  check(Reflect.ownKeys(log.choices).length === log.choices.length + 1);
  for (let i = 0; i < log.choices.length; i++) {
    const d = Object.getOwnPropertyDescriptor(log.choices, i);
    check(d?.enumerable && 'value' in d);
  }
  const last = jump(log.choices[log.choices.length - 1]!);
  const prior = log.choices.length === 2 ? jump(log.choices[0]!) : undefined;
  const a = prior?.choice;
  const b = last.choice;
  const compared = !!a && a.world !== b.world && a.tilt === b.tilt && a.power === b.power;
  return { last, prior, compared };
}
