// 파일명: experiment.ts
// 경로: studio/kit/experiment.ts
// 목적: 화면에서 날개를 뒤집어 본 순서와 별등의 전류 조건을 계산함
// 작성자: AI전략팀
// 작성일: 2026-12-29
// 수정일: 2026-12-29

export type Rotation = 'cw' | 'ccw';
type Light = 'day' | 'night';
export type CircuitControl = 'wire' | 'switch' | 'sensor' | 'sky' | 'reset';
export type Circuit = Readonly<{ wire: boolean; switch: boolean; sensor: Light; sky: Light }>;

/** 첫 비행은 시계 방향을 기준으로 삼고 날개를 뒤집을 때마다 반대 방향으로 돌림 */
export function trialFlight(previous: Rotation | undefined, reverse: boolean): Rotation {
  if (previous !== undefined && previous !== 'cw' && previous !== 'ccw') throw new Error('회전 방향 오류');
  if (typeof reverse !== 'boolean') throw new Error('날개 방향 오류');
  const direction = previous ?? 'cw';
  if (!reverse) return direction;
  return direction === 'cw' ? 'ccw' : 'cw';
}

export const initialCircuit: Circuit = Object.freeze({
  wire: false, switch: false, sensor: 'night', sky: 'day',
});

function validLight(value: unknown): value is Light {
  return value === 'day' || value === 'night';
}

function check(circuit: Circuit) {
  if (!circuit || typeof circuit.wire !== 'boolean' || typeof circuit.switch !== 'boolean' ||
      !validLight(circuit.sensor) || !validLight(circuit.sky)) throw new Error('전기 길 상태 오류');
}

/** 전선을 잇거나 스위치를 누르거나 센서 또는 하늘을 바꿔 한 번에 한 조건만 바꿈 */
export function changeCircuit(state: Circuit, control: CircuitControl): Circuit {
  if (control === 'reset') return initialCircuit;
  check(state);
  if (control === 'wire' || control === 'switch') {
    return Object.freeze({ ...state, [control]: !state[control] });
  }
  if (control === 'sensor' || control === 'sky') {
    return Object.freeze({ ...state, [control]: state[control] === 'night' ? 'day' : 'night' });
  }
  throw new Error('알 수 없는 전기 길 조작');
}

/** 직렬로 이은 세 부분 중 한 곳만 열려도 전류가 흐르지 않는 이상적인 스위치 모형임 */
export function observeCircuit(state: Circuit) {
  check(state);
  const sensing = state.sensor === state.sky;
  const gap = !state.wire ? 'wire' : !state.switch ? 'switch' : !sensing ? 'sensor' : undefined;
  return Object.freeze({ sensing, gap, lit: gap === undefined });
}
