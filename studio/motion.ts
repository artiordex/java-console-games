// 파일명: motion.ts
// 경로: studio/motion.ts
// 목적: 운동 규칙의 요청과 리플레이 계약을 검사함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

export const MAX_TICKS = 64;
export const ACTIONS = ['left', 'coast', 'right'] as const;
export type Action = (typeof ACTIONS)[number];
export type Status = 'active' | 'arrived' | 'stuck';

export interface Params {
  length: number;
  start: number;
  target: number;
  velocity: number;
  maxSpeed: number;
  fuel: number;
}
export interface State {
  status: Status;
  position: number;
  velocity: number;
  fuel: number;
  moves: number;
  remaining: number | null;
  next: Action | null;
  allowed: Action[];
}
export interface Tick {
  tick: number;
  choice: Action;
  state: State;
}
export interface Replay {
  rules: 'motion-v1';
  seed: number;
  strict: true;
  initial: State;
  ticks: Tick[];
  finalState: State;
}
export interface Request {
  rules: 'motion-v1';
  seed: number;
  strict: true;
  params: Params;
  choices: Action[];
}

const PARAM_FIELDS = ['length', 'start', 'target', 'velocity', 'maxSpeed', 'fuel'];
const STATE_FIELDS = ['status', 'position', 'velocity', 'fuel', 'moves', 'remaining', 'next', 'allowed'];
const ACCELERATION: Record<Action, number> = { left: -1, coast: 0, right: 1 };
const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null &&
  typeof value === 'object' &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fields(
  value: unknown,
  expected: readonly string[],
  label: string,
): asserts value is Record<string, unknown> {
  requireCondition(isObject(value), label + '은(는) 객체여야 합니다.');
  requireCondition(
    Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key)),
    label + '의 필드를 확인하세요.',
  );
}

function integerIn(value: unknown, min: number, max: number, label: string): number {
  requireCondition(
    typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max,
    label + '은(는) ' + min + '~' + max + ' 사이의 정수여야 합니다.',
  );
  return value;
}

function isAction(value: unknown): value is Action {
  return ACTIONS.some((action) => action === value);
}

export function validateSeed(value: unknown): number {
  return integerIn(value, 0, 4294967295, '시드');
}

export function validateParams(value: unknown): Params {
  fields(value, PARAM_FIELDS, '실험 조건');
  const length = integerIn(value.length, 3, 31, '트랙 길이');
  const maxSpeed = integerIn(value.maxSpeed, 1, 4, '최대 속도');
  return {
    length,
    start: integerIn(value.start, 0, length - 1, '출발 위치'),
    target: integerIn(value.target, 0, length - 1, '목표 위치'),
    velocity: integerIn(value.velocity, -maxSpeed, maxSpeed, '초기 속도'),
    maxSpeed,
    fuel: integerIn(value.fuel, 0, 16, '초기 연료'),
  };
}

function actionList(value: unknown, maximum: number, label: string): Action[] {
  requireCondition(isArray(value) && value.length <= maximum, label + '은(는) 최대 ' + maximum + '개입니다.');
  const actions: Action[] = [];
  for (const action of value) {
    requireCondition(isAction(action), label + '의 행동을 확인하세요.');
    actions.push(action);
  }
  return actions;
}

export function makeRequest(params: unknown, choices: unknown, seed: unknown = 0): Request {
  return {
    rules: 'motion-v1',
    seed: validateSeed(seed),
    strict: true,
    params: validateParams(params),
    choices: actionList(choices, MAX_TICKS, '행동 순서'),
  };
}

export function validateRequest(value: unknown): Request {
  fields(value, ['rules', 'seed', 'strict', 'params', 'choices'], '운동 요청');
  requireCondition(
    value.rules === 'motion-v1' && value.strict === true,
    '운동 규칙과 엄격 검사 설정을 확인하세요.',
  );
  // seed가 명시된 요청에 undefined가 포함되어도 기본값으로 바꾸지 않음
  return makeRequest(value.params, value.choices, validateSeed(value.seed));
}

// 엔진의 BFS를 다시 실행하지 않고 한 틱의 물리적 제약과 응답의 불변식을 검사함
function transition(state: Pick<State, 'position' | 'velocity' | 'fuel'>, action: Action, params: Params) {
  const velocity = state.velocity + ACCELERATION[action];
  const position = state.position + velocity;
  const fuel = state.fuel - (action === 'coast' ? 0 : 1);
  if (position < 0 || position >= params.length || Math.abs(velocity) > params.maxSpeed || fuel < 0)
    return null;
  return { position, velocity, fuel };
}

function sameActions(a: Action[], b: Action[]): boolean {
  return a.length === b.length && a.every((action, index) => action === b[index]);
}

function parseState(value: unknown, params: Params, tick: number): State {
  fields(value, STATE_FIELDS, '운동 상태');
  requireCondition(
    value.status === 'active' || value.status === 'arrived' || value.status === 'stuck',
    '운동 상태의 종료 조건을 확인하세요.',
  );
  const status = value.status;
  const position = integerIn(value.position, 0, params.length - 1, '현재 위치');
  const velocity = integerIn(value.velocity, -params.maxSpeed, params.maxSpeed, '현재 속도');
  const fuel = integerIn(value.fuel, 0, params.fuel, '남은 연료');
  const moves = integerIn(value.moves, 0, MAX_TICKS, '이동 횟수');
  requireCondition(
    moves === tick && params.fuel - fuel <= moves,
    '운동 상태의 이동·연료 기록이 일치하지 않습니다.',
  );
  const allowed = actionList(value.allowed, ACTIONS.length, '가능한 행동');
  const isGoal = position === params.target && velocity === 0;
  requireCondition(
    (status === 'arrived') === isGoal,
    '목표 위치의 정지 여부와 종료 상태가 일치하지 않습니다.',
  );

  if (status === 'active') {
    const remaining = integerIn(value.remaining, 1, MAX_TICKS - moves, '남은 최소 이동');
    requireCondition(isAction(value.next), '다음 최소 경로 행동을 확인하세요.');
    const legal = ACTIONS.filter(
      (action) => transition({ position, velocity, fuel }, action, params) !== null,
    );
    requireCondition(
      allowed.includes(value.next) && sameActions(allowed, legal),
      '가능한 행동의 범위, 순서 또는 다음 최소 경로 행동이 올바르지 않습니다.',
    );
    return { status, position, velocity, fuel, moves, remaining, next: value.next, allowed };
  }
  const remaining = status === 'arrived' ? 0 : null;
  requireCondition(
    value.remaining === remaining && value.next === null && allowed.length === 0,
    '종료 상태에는 다음 행동이나 추가 이동이 없어야 합니다.',
  );
  return { status, position, velocity, fuel, moves, remaining, next: null, allowed };
}

function sameState(a: State, b: State): boolean {
  return (
    a.status === b.status &&
    a.position === b.position &&
    a.velocity === b.velocity &&
    a.fuel === b.fuel &&
    a.moves === b.moves &&
    a.remaining === b.remaining &&
    a.next === b.next &&
    sameActions(a.allowed, b.allowed)
  );
}

export function parseReplay(request: Request, raw: string): Replay {
  const input = validateRequest(request);
  const value: unknown = JSON.parse(raw);
  fields(value, ['rules', 'seed', 'strict', 'initial', 'ticks', 'finalState'], '운동 리플레이');
  requireCondition(
    value.rules === input.rules && value.seed === input.seed && value.strict === true,
    '요청과 리플레이의 규칙 또는 시드가 일치하지 않습니다.',
  );
  const params = input.params;
  const initial = parseState(value.initial, params, 0);
  requireCondition(
    initial.position === params.start && initial.velocity === params.velocity && initial.fuel === params.fuel,
    '리플레이 초기 상태가 실험 조건과 다릅니다.',
  );
  requireCondition(
    isArray(value.ticks) && value.ticks.length === input.choices.length,
    '리플레이 단계 수가 행동 순서와 다릅니다.',
  );
  const ticks: Tick[] = [];
  let previous = initial;
  for (const entry of value.ticks) {
    fields(entry, ['tick', 'choice', 'state'], '리플레이 단계');
    const tick = ticks.length + 1;
    const choice = input.choices[tick - 1];
    requireCondition(
      entry.tick === tick && entry.choice === choice,
      '리플레이 단계 또는 선택 순서가 다릅니다.',
    );
    requireCondition(
      previous.status === 'active' && previous.allowed.includes(choice),
      '이전 상태에서 실행할 수 없는 행동입니다.',
    );
    const state = parseState(entry.state, params, tick);
    const expected = transition(previous, choice, params);
    requireCondition(
      expected &&
        state.position === expected.position &&
        state.velocity === expected.velocity &&
        state.fuel === expected.fuel,
      '운동 상태가 가속, 이동 또는 연료 사용 규칙과 다릅니다.',
    );
    // 최단 경로의 첫 선택은 남은 거리를 한 단계 줄여야 하며, 다른 선택도 두 단계 이상 줄일 수 없음
    const remaining = previous.remaining;
    requireCondition(remaining !== null, '진행 상태의 남은 이동 수가 없습니다.');
    if (previous.next === choice) {
      requireCondition(state.remaining === remaining - 1, '최소 경로 행동 이후의 남은 이동 수가 다릅니다.');
    } else if (state.remaining !== null) {
      requireCondition(state.remaining >= remaining - 1, '남은 최소 이동 수의 변화가 올바르지 않습니다.');
    }
    ticks.push({ tick, choice, state });
    previous = state;
  }
  const finalState = parseState(value.finalState, params, input.choices.length);
  requireCondition(sameState(previous, finalState), '마지막 리플레이 단계와 최종 상태가 다릅니다.');
  return { rules: input.rules, seed: input.seed, strict: true, initial, ticks, finalState };
}
