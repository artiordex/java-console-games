// 파일명: simulation.ts
// 경로: web/simulation.ts
// 목적: 웹과 Node 검증에서 동일한 시뮬레이션 ABI를 호출함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

const limit = 65536;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export type Simulation = (json: string) => string;

/** Load a local v1 cdylib and return a synchronous UTF-8 JSON runner. */
export async function loadSimulation(url: string | URL): Promise<Simulation> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`WASM 요청 실패 (${response.status})`);
  return createSimulation(await response.arrayBuffer());
}

export async function createSimulation(bytes: BufferSource): Promise<Simulation> {
  const { instance } = await WebAssembly.instantiate(bytes);
  const { memory, toolkit_simulation_buffers_v1, toolkit_simulation_run_v1 } = instance.exports;
  if (
    !(memory instanceof WebAssembly.Memory) ||
    typeof toolkit_simulation_buffers_v1 !== 'function' ||
    typeof toolkit_simulation_run_v1 !== 'function'
  ) {
    throw new TypeError('Toolkit simulation v1 내보내기가 없습니다.');
  }
  const input = toolkit_simulation_buffers_v1();
  const output = input + limit;
  return (json) => {
    if (typeof json !== 'string' || json.length > limit) throw new TypeError('잘못된 입력');
    const request = encoder.encode(json);
    if (!request.length || request.length > limit) throw new RangeError('요청 크기 초과 또는 빈 요청');
    new Uint8Array(memory.buffer, input, request.length).set(request);
    const n = toolkit_simulation_run_v1(input, request.length, output, limit);
    if (n < 1 || n > limit) throw Object.assign(new Error(`시뮬레이션 실패 (${n})`), { code: n });
    // A Rust allocation may grow memory and detach the previous JS buffer.
    return decoder.decode(new Uint8Array(memory.buffer, output, n));
  };
}
