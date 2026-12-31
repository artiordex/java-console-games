// 파일명: generator.ts
// 경로: studio/generator.ts
// 목적: 시드 기반 학습 활동과 선택지, 피드백을 생성함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

import type { Lesson, Subject, Trial } from './course.js';

export const subjects = Object.freeze({
  logic: '논리',
  language: '외국어',
  math: '수학',
  physics: '물리',
  science: '과학',
});

// Mulberry32 with subject and level incorporated into the uint32 state.
interface Random {
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
}

type Activity = Omit<Lesson, 'id' | 'subject' | 'level' | 'seed'>;

function randomFor(subject: Subject, level: number, seed: number): Random {
  let state =
    (seed ^
      Math.imul(Object.keys(subjects).indexOf(subject) + 1, 0x9e3779b9) ^
      Math.imul(level, 0x85ebca6b)) >>>
    0;
  function int(min: number, max: number): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    x = (x ^ (x >>> 14)) >>> 0;
    return min + Math.floor((x / 4294967296) * (max - min + 1));
  }
  return { int, pick: <T>(items: readonly T[]) => items[int(0, items.length - 1)] };
}

function quiz(
  random: Random,
  title: string,
  prompt: string,
  answer: string | number,
  wrong: [string | number, string][],
  hints: string[],
  explanation: string,
  trials?: Trial[],
): Activity {
  const options = [
    { text: String(answer), correct: true, feedback: `정답이에요. ${explanation}` },
    ...wrong.map(([text, feedback]) => ({ text: String(text), correct: false, feedback })),
  ];
  for (let index = options.length - 1; index > 0; index--) {
    const other = random.int(0, index);
    [options[index], options[other]] = [options[other], options[index]];
  }
  return {
    title,
    prompt,
    kind: 'quiz',
    choices: options.map((option) => option.text),
    correct: options.findIndex((option) => option.correct),
    grid: [],
    hints,
    explanation,
    feedback: options.map((option) => option.feedback),
    ...(trials ? { trials } : {}),
  };
}

function logic(random: Random, level: number): Activity {
  const height = level + 3;
  const width = height + random.int(0, 1);
  const walls = 12 + 6 * level;
  const grid: string[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => (random.int(1, 100) <= walls ? '#' : '.')),
  );
  const sx = random.pick([0, width - 1]);
  const sy = random.pick([0, height - 1]);
  const gx = width - 1 - sx;
  const gy = height - 1 - sy;
  // Reserve a route between opposite corners, so random walls cannot block it.
  const route = new Set();
  let x = sx;
  let y = sy;
  while (x !== gx || y !== gy) {
    grid[y][x] = '.';
    route.add(y * width + x);
    if (x !== gx && (y === gy || random.int(0, 1) === 0)) x += Math.sign(gx - x);
    else y += Math.sign(gy - y);
  }
  route.add(gy * width + gx);
  grid[gy][gx] = '.';
  // Ensure there is an obstacle even in the rare wall-free board.
  if (!grid.some((row) => row.includes('#'))) {
    const candidates: [number, number][] = [];
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        if (!route.has(row * width + col)) candidates.push([row, col]);
      }
    }
    const [row, col] = random.pick(candidates);
    grid[row][col] = '#';
  }
  grid[sy][sx] = 'S';
  grid[gy][gx] = 'G';
  return {
    title: '연결된 길 찾기',
    prompt: '로봇을 깃발까지 이동하세요. 상하좌우로 한 칸씩 움직이고 벽은 통과할 수 없어요.',
    kind: 'grid',
    choices: [],
    correct: 0,
    grid: grid.map((row) => row.join('')),
    hints: [
      '로봇과 깃발의 위치를 먼저 확인하세요. 벽을 만나면 다른 이웃 칸을 살펴보세요.',
      '막다른 길에서 되돌아와 아직 방문하지 않은 칸을 탐색해 보세요.',
    ],
    explanation:
      '벽을 통과하지 않으면서 인접한 칸의 이동을 이어 깃발에 도착하면 성공입니다. 방문한 칸을 표시하면 이미 조사한 막다른 길의 반복을 줄일 수 있어요.',
    feedback: [],
  };
}

function language(random: Random, level: number): Activity {
  const { int, pick } = random;
  if (level === 1) {
    const [object, koObject] = pick([
      ['book', '책'],
      ['cup', '컵'],
      ['ball', '공'],
      ['bag', '가방'],
    ]);
    const [place, koPlace] = pick([
      ['box', '상자'],
      ['door', '문'],
      ['chair', '의자'],
    ]);
    const left = pick([true, false]);
    const dir = left ? '왼쪽' : '오른쪽';
    const opposite = left ? '오른쪽' : '왼쪽';
    const sentence = `The ${object} is to the ${left ? 'left' : 'right'} of the ${place}.`;
    return quiz(
      random,
      '영어 위치 표현',
      `${sentence} 문장의 위치 관계를 고르세요.`,
      `${koObject} 위치는 ${koPlace}의 ${dir}이다.`,
      [
        [`${koObject} 위치는 ${koPlace}의 ${opposite}이다.`, 'left와 right는 반대 방향을 나타내요.'],
        [`${koObject} 위치는 ${koPlace}의 앞이다.`, '앞은 in front of라는 표현으로 나타내요.'],
        [`${koObject} 위치는 ${koPlace}의 뒤이다.`, '뒤는 behind라는 표현으로 나타내요.'],
      ],
      ['to the left와 to the right는 서로 반대 방향입니다.', 'of 뒤에 나오는 물체가 위치의 기준입니다.'],
      `${left ? 'left' : 'right'}는 ${dir}이며 기준은 ${place}입니다.`,
    );
  }
  if (level === 2) {
    const steps = int(2, 9);
    const [direction, koDirection] = pick([
      ['north', '북쪽'],
      ['south', '남쪽'],
      ['east', '동쪽'],
      ['west', '서쪽'],
    ]);
    const turnsLeft = pick([true, false]);
    const turn = turnsLeft ? '왼쪽' : '오른쪽';
    const other = turnsLeft ? '오른쪽' : '왼쪽';
    return quiz(
      random,
      '영어 길 안내',
      `Walk ${steps} steps ${direction}, then turn ${turnsLeft ? 'left' : 'right'}. 안내와 일치하는 행동은?`,
      `${koDirection}으로 ${steps}걸음 이동한 뒤 ${turn}으로 돈다.`,
      [
        [`${koDirection}으로 ${steps}걸음 이동한 뒤 ${other}으로 돈다.`, 'turn 뒤의 방향을 확인하세요.'],
        [
          `${turn}으로 돈 뒤 ${koDirection}으로 ${steps}걸음 이동한다.`,
          'then은 앞의 행동을 먼저 하라는 의미입니다.',
        ],
        [
          `${koDirection}으로 ${steps + 1}걸음 이동한 뒤 ${turn}으로 돈다.`,
          'steps 앞에 나온 걸음 수를 그대로 따라야 합니다.',
        ],
      ],
      ['then은 다음 행동을 이어 줍니다.', `${direction}는 ${koDirection}을 뜻합니다.`],
      `먼저 ${koDirection}으로 ${steps}걸음 이동하고 다음에 ${turn}으로 도는 지시입니다.`,
    );
  }
  if (level === 3) {
    const minutes = int(2, 24);
    const nameA = pick(['Mina', 'Jin', 'Sora']);
    const nameB = pick(['Alex', 'Sam', 'Chris']);
    const before = pick([true, false]);
    const order = before ? '먼저' : '늦게';
    const other = before ? '늦게' : '먼저';
    return quiz(
      random,
      '영어 도착 시각',
      `${nameA} arrived ${minutes} minutes ${before ? 'before' : 'after'} ${nameB}. 무엇을 알 수 있나요?`,
      `${nameA}는 ${nameB}보다 ${minutes}분 ${order} 도착했다.`,
      [
        [
          `${nameA}는 ${nameB}보다 ${minutes}분 ${other} 도착했다.`,
          'before는 이전, after는 이후를 나타냅니다.',
        ],
        [`${nameA}와 ${nameB}는 동시에 도착했다.`, '두 사람의 도착에는 주어진 시간 차이가 있습니다.'],
        [
          `${nameA}는 ${nameB}보다 ${minutes + 1}분 ${order} 도착했다.`,
          '문장에 적힌 분 단위를 정확히 확인하세요.',
        ],
      ],
      ['arrived는 도착했다는 의미입니다.', 'before와 after 중 어떤 표현이 쓰였는지 확인하세요.'],
      `${before ? 'before' : 'after'}가 도착의 선후 관계를 정하고 ${minutes} minutes가 시간 차이를 나타냅니다.`,
    );
  }
  if (level === 4) {
    const [first, firstKo] = pick([
      ['the bell rings', '벨이 울림'],
      ['the door opens', '문이 열림'],
      ['the timer stops', '타이머가 멈춤'],
    ]);
    const [second, secondKo] = pick([
      ['the robot moves', '로봇이 움직임'],
      ['the lamp turns on', '램프가 켜짐'],
      ['the game begins', '게임이 시작됨'],
    ]);
    const after = pick([true, false]);
    const early = after ? firstKo : secondKo;
    const late = after ? secondKo : firstKo;
    return quiz(
      random,
      '영어 사건의 순서',
      `${after ? 'After' : 'Before'} ${first}, ${second}. 먼저 일어나는 사건과 나중 사건을 고르세요.`,
      `${early} → ${late}`,
      [
        [`${late} → ${early}`, '종속절이 문장의 앞에 있어도 before와 after에 따라 실제 순서가 달라져요.'],
        ['두 사건이 동시에 일어남', 'before와 after는 두 사건의 선후 관계를 나타냅니다.'],
        ['두 사건의 순서를 알 수 없음', '쉼표 앞의 접속사가 사건의 순서를 알려 줍니다.'],
      ],
      ['쉼표 앞과 뒤의 사건을 각각 찾아보세요.', 'After A, B는 A 다음 B이며 Before A, B는 B 다음 A입니다.'],
      `주어진 접속사에 따라 ${early}이 먼저이고 ${late}이 나중입니다.`,
    );
  }
  const [landmark, koLandmark] = pick([
    ['tower', '탑'],
    ['station', '역'],
    ['tree', '나무'],
  ]);
  const [direction, koDirection, opposite] = pick([
    ['east', '동쪽', '서쪽'],
    ['north', '북쪽', '남쪽'],
    ['west', '서쪽', '동쪽'],
  ]);
  const condition = pick([true, false]);
  const gate = condition ? '닫혀' : '열려';
  const otherGate = condition ? '열려' : '닫혀';
  return quiz(
    random,
    '영어 조건과 이동 시점',
    `If the gate is ${condition ? 'closed' : 'open'}, turn ${direction} only after you reach the ${landmark}. 주어진 조건을 모두 만족하는 설명은?`,
    `문이 ${gate} 있으면 ${koLandmark}에 도착한 뒤 ${koDirection}으로 돈다.`,
    [
      [
        `문이 ${otherGate} 있으면 ${koLandmark}에 도착한 뒤 ${koDirection}으로 돈다.`,
        'if절에 적힌 문의 상태를 그대로 해석하세요.',
      ],
      [
        `문이 ${gate} 있으면 ${koLandmark}에 도착하기 전에 ${koDirection}으로 돈다.`,
        'only after는 특정 사건이 일어난 뒤에만 행동하라는 뜻입니다.',
      ],
      [
        `문이 ${gate} 있으면 ${koLandmark}에 도착한 뒤 ${opposite}으로 돈다.`,
        'turn 뒤에 나온 방향 표현을 확인하세요.',
      ],
    ],
    [
      'if는 조건을 도입하고 only after는 행동 시점을 제한합니다.',
      '조건, 도착 시점, 이동 방향의 세 부분을 따로 읽어 보세요.',
    ],
    `문의 상태가 ${condition ? 'closed' : 'open'}일 때 ${koLandmark}에 도착한 뒤 ${koDirection}으로 돌라는 뜻입니다.`,
  );
}

function math(random: Random, level: number): Activity {
  const { int } = random;
  if (level === 1) {
    const a = int(3, 18),
      b = int(2, 12),
      sum = a + b;
    return quiz(
      random,
      '수량 합치기',
      `구슬 ${a}개에 ${b}개를 더 받았습니다. 모두 몇 개인가요?`,
      sum,
      [
        [sum - 1, '더 받은 구슬을 하나 빠뜨렸어요.'],
        [sum + 1, '더 받은 구슬을 하나 더 셌어요.'],
        [Math.abs(a - b), '두 묶음을 합쳐야 하므로 덧셈을 써요.'],
      ],
      ['처음 개수와 추가 개수를 확인하세요.', '두 수를 더하세요.'],
      `${a} + ${b} = ${sum}입니다.`,
    );
  }
  if (level === 2) {
    const a = int(4, 12),
      b = int(3, 8),
      total = a * b;
    return quiz(
      random,
      '같은 묶음의 개수',
      `상자 ${a}개에 연필이 각각 ${b}자루 들어 있습니다. 모두 몇 자루인가요?`,
      total,
      [
        [a + b, '상자 수와 한 상자의 연필 수를 곱해야 해요.'],
        [a * (b - 1), '한 상자마다 연필 한 자루가 빠졌어요.'],
        [a * (b + 1), '한 상자마다 연필 한 자루가 더 들어갔어요.'],
      ],
      ['모든 상자의 연필 수가 같습니다.', '상자 수 × 한 상자의 연필 수를 계산하세요.'],
      `${a} × ${b} = ${total}자루입니다.`,
    );
  }
  if (level === 3) {
    const d = int(3, 8),
      unit = int(3, 9),
      total = d * unit,
      remaining = total - unit;
    return quiz(
      random,
      '분수만큼 사용하기',
      `종이 ${total}장 중 1/${d}을 사용했습니다. 남은 종이는 몇 장인가요?`,
      remaining,
      [
        [unit, '사용한 종이의 수를 구했어요. 남은 수는 처음 수에서 사용량을 빼야 합니다.'],
        [total, '아직 사용한 종이를 빼지 않았어요.'],
        [remaining - 1, '사용한 양을 다시 계산하고 정확히 빼 보세요.'],
      ],
      [`종이를 ${d}묶음으로 똑같이 나눠 보세요.`, '한 묶음을 뺀 나머지 묶음의 장수를 계산하세요.'],
      `${total} ÷ ${d} = ${unit}장을 사용했으므로 ${total} - ${unit} = ${remaining}장 남았습니다.`,
    );
  }
  if (level === 4) {
    const count = int(3, 8),
      price = int(40, 90),
      offset = int(2, 9),
      fee = count * offset;
    const total = count * price + fee;
    return quiz(
      random,
      '단가 역산하기',
      `같은 가격의 공책 ${count}권과 배송료 ${fee}원을 합쳐 ${total}원을 냈습니다. 공책 한 권은 몇 원인가요?`,
      price,
      [
        [price + offset, '전체 비용을 먼저 나누면 배송료가 공책 가격에 포함돼요.'],
        [price - offset, '배송료를 전체 가격에서 한 번만 빼야 합니다.'],
        [count * price, '배송료를 뺀 공책 전체 가격입니다. 권수로 나누세요.'],
      ],
      ['전체 비용에서 배송료를 먼저 빼세요.', '남은 돈을 공책 권수로 나눠 한 권의 값을 구하세요.'],
      `(${total} - ${fee}) ÷ ${count} = ${price}원입니다.`,
    );
  }
  const start = int(5, 12),
    increase = int(1, 4),
    days = int(4, 9);
  const last = start + (days - 1) * increase,
    total = (days * (start + last)) / 2;
  return quiz(
    random,
    '등차수열의 합',
    `첫날 ${start}쪽을 읽고 매일 전날보다 ${increase}쪽씩 더 읽습니다. ${days}일 동안 모두 몇 쪽 읽나요?`,
    total,
    [
      [last, '마지막 날 하루의 분량만 계산했어요. 모든 날을 합해 보세요.'],
      [days * start, '매일 첫날과 같은 양을 읽는 것으로 계산했어요. 증가량을 반영하세요.'],
      [total + days * increase, '첫날부터 증가량을 더하면 전체가 한 단계씩 밀려 커져요.'],
    ],
    [
      '첫날부터 마지막 날까지 각각 읽는 분량을 적어 보세요.',
      '첫날 분량과 마지막 날 분량의 평균에 일수를 곱해 보세요.',
    ],
    `마지막 날은 ${last}쪽이므로 (${start} + ${last}) × ${days} ÷ 2 = ${total}쪽입니다.`,
  );
}

function physics(random: Random, level: number): Activity {
  const { int } = random;
  if (level === 1) {
    const speed = int(4, 9),
      time = int(3, 7),
      distance = speed * time;
    return quiz(
      random,
      '일정한 속력의 이동',
      `모형 자동차가 일정한 속력 ${speed} m/s로 ${time}초 동안 이동합니다. 이동 거리는 몇 m인가요?`,
      distance,
      [
        [speed + time, '속력과 시간의 단위가 다릅니다. 거리는 두 값을 곱해 계산하세요.'],
        [speed * (time - 1), '이동 시간을 한 초 적게 계산했어요.'],
        [speed * (time + 1), '이동 시간을 한 초 많게 계산했어요.'],
      ],
      ['1초마다 몇 m 이동하는지 확인하세요.', '거리(m) = 속력(m/s) × 시간(s)입니다.'],
      `${speed} × ${time} = ${distance} m입니다.`,
    );
  }
  if (level === 2) {
    const speed = int(8, 15),
      time = int(2, 6),
      distance = speed * time;
    return quiz(
      random,
      '평균 속력',
      `모형 차량이 ${distance} m를 ${time}초 동안 이동했습니다. 전체 구간의 평균 속력은 몇 m/s인가요?`,
      speed,
      [
        [distance, '전체 거리를 구했어요. 이동 시간으로 나누어 초당 이동 거리를 구하세요.'],
        [time, '이동 시간은 속력이 아니에요. 거리와 시간을 함께 사용하세요.'],
        [distance + time, '거리와 시간을 더하면 속력 단위가 되지 않아요.'],
      ],
      ['평균 속력은 전체 거리를 전체 시간으로 나눈 값입니다.', 'm를 초로 나누면 m/s가 됩니다.'],
      `${distance} ÷ ${time} = ${speed} m/s입니다.`,
    );
  }
  if (level === 3) {
    const v1 = int(2, 4),
      t1 = int(2, 3),
      v2 = int(6, 9),
      t2 = int(3, 5);
    const d1 = v1 * t1,
      d2 = v2 * t2;
    return quiz(
      random,
      '구간별 이동 거리',
      `로봇이 ${v1} m/s로 ${t1}초 이동한 뒤 같은 방향으로 ${v2} m/s로 ${t2}초 이동했습니다. 속력은 구간마다 일정합니다. 총 이동 거리는 몇 m인가요?`,
      d1 + d2,
      [
        [d1, '첫 구간의 거리만 계산했어요.'],
        [d2, '두 번째 구간의 거리만 계산했어요.'],
        [(v1 + v2) * (t1 + t2), '두 구간의 속력을 합쳐 전체 시간에 적용하면 거리를 과대 계산해요.'],
      ],
      ['각 구간의 속력과 해당 시간을 짝지으세요.', '각각의 이동 거리를 구하고 합하세요.'],
      `${v1} × ${t1} + ${v2} × ${t2} = ${d1 + d2} m입니다.`,
    );
  }
  if (level === 4) {
    const d2 = int(2, 4),
      ratio = int(2, 4),
      d1 = d2 * ratio,
      f1 = int(5, 12),
      f2 = f1 * ratio;
    return quiz(
      random,
      '지레의 평형',
      `수평 지레에서 마찰과 막대 무게를 무시합니다. 받침점에서 ${d1} m 떨어진 왼쪽에 아래로 ${f1} N의 힘을 가합니다. 오른쪽 ${d2} m 지점에서 평형을 이루려면 아래로 몇 N을 가해야 하나요?`,
      f2,
      [
        [f1, '거리가 다르면 같은 힘을 가해도 돌림힘의 크기가 달라집니다.'],
        [f1 * d1, '왼쪽 힘의 회전 효과를 구했어요. 오른쪽 거리로 나누세요.'],
        [f2 + d1, '거리와 힘의 수치를 합치면 힘의 단위가 되지 않아요.'],
      ],
      [
        '평형 조건은 왼쪽 힘×거리 = 오른쪽 힘×거리입니다.',
        '왼쪽 힘에 거리를 곱한 후 오른쪽 거리로 나누세요.',
      ],
      `${f1} × ${d1} ÷ ${d2} = ${f2} N입니다.`,
      [f1, f2 - 4, f2 + 4].map((force) => ({
        label: `오른쪽에 ${force} N`,
        result: `${force * d2 < f1 * d1 ? '왼쪽' : '오른쪽'}이 내려가요. 오른쪽 돌림힘은 ${force * d2} N·m입니다.`,
      })),
    );
  }
  const ratio = int(2, 4),
    mass = ratio * int(2, 6),
    height = ratio + 1,
    length = height * ratio;
  const weight = mass * 10,
    force = weight / ratio;
  return quiz(
    random,
    '경사면에서의 일',
    `질량 ${mass} kg인 모형 상자를 높이 ${height} m, 길이 ${length} m의 경사면을 따라 일정한 속력으로 올립니다. 마찰은 없고 중력가속도는 10 m/s²로 가정합니다. 경사면을 따라 필요한 힘은 몇 N인가요?`,
    force,
    [
      [weight, '상자의 무게를 구했어요. 경사면을 따라 필요한 힘은 이동 경로의 길이에 맞춰 계산해요.'],
      [weight * ratio, '경사면이 높이보다 길면 같은 일을 더 작은 힘으로 할 수 있어요.'],
      [weight * height, '중력에 대항한 일의 양(J)을 구했어요. 경사면 길이로 나누면 힘(N)이 됩니다.'],
    ],
    [
      '일의 양은 힘(N) × 이동 거리(m)입니다.',
      '이상적인 경사면에서 필요한 일은 질량 × 중력가속도 × 높이와 같습니다.',
    ],
    `${mass} × 10 × ${height} ÷ ${length} = ${force} N입니다.`,
  );
}

function science(random: Random, level: number): Activity {
  const { int, pick } = random;
  if (level === 1) {
    const heightA = int(4, 12),
      heightB = heightA + pick([-1, 1]) * int(1, 3);
    const taller = heightA > heightB ? 'A' : 'B';
    const shorter = taller === 'A' ? 'B' : 'A';
    return quiz(
      random,
      '관찰 결과 읽기',
      `가상 관찰에서 모형 식물 A의 높이는 ${heightA} cm, B의 높이는 ${heightB} cm였습니다. 관찰 기록에 맞는 문장은?`,
      `이번 관찰에서 ${taller}가 ${shorter}보다 높았다.`,
      [
        [`이번 관찰에서 ${shorter}가 ${taller}보다 높았다.`, '두 높이의 수치를 다시 비교해 보세요.'],
        ['두 모형 식물은 높이가 같았다.', '기록에서 두 높이는 서로 달라요.'],
        [
          `모형 식물 ${taller}는 모든 환경에서 항상 더 높다.`,
          '한 번의 관찰만으로 다른 모든 환경의 결과를 알 수 없어요.',
        ],
      ],
      ['두 높이의 단위가 같아요.', '이번에 실제 기록된 내용만 판단하세요.'],
      `두 기록을 비교하면 ${taller}의 높이가 더 큽니다.`,
    );
  }
  if (level === 2) {
    const target = pick(['물의 양', '하루 조명 시간', '주변 온도']);
    const other = target === '물의 양' ? '주변 온도' : '물의 양';
    const days = int(4, 14);
    return quiz(
      random,
      '공정한 비교 실험',
      `모형 식물을 ${days}일 동안 키워 성장에 대한 ${target}의 영향을 알아보려는 가상 실험입니다. 두 집단을 어떻게 비교할까요?`,
      `${target}만 다르게 하고 나머지 조건을 같게 한다.`,
      [
        [
          `${target}뿐 아니라 ${other}도 다르게 한다.`,
          '두 조건을 동시에 바꾸면 어느 조건의 영향인지 구분하기 어려워요.',
        ],
        [
          `${target}을 포함한 모든 조건을 같게 한다.`,
          '알아보려는 조건에 차이가 없으면 그 조건의 영향을 비교하기 어려워요.',
        ],
        [`${target}은 고정하고 ${other}만 다르게 한다.`, '관찰하려는 변수가 무엇인지 다시 확인하세요.'],
      ],
      [
        '바꾸고 싶은 조건을 한 가지 고르세요.',
        '나머지 조건을 통제하면 목표 조건의 영향을 비교할 수 있습니다.',
      ],
      `${target}만 바꾸면 두 집단의 차이를 목표 변수와 연결해 살펴볼 수 있어요.`,
    );
  }
  if (level === 3) {
    const a = int(4, 14),
      gap = int(3, 6),
      b = a + gap;
    const aTimes = [a - 1, a, a + 1],
      bTimes = [b - 1, b, b + 1];
    return quiz(
      random,
      '반복 실험의 평균',
      `가상 장치 A의 작동 시간을 3회 측정한 결과는 ${aTimes.join(', ')}초이고, 장치 B는 ${bTimes.join(', ')}초였습니다. 두 평균을 비교한 기록은?`,
      `A의 평균 작동 시간이 B보다 ${gap}초 짧다.`,
      [
        [
          `B의 평균 작동 시간이 A보다 ${gap}초 짧다.`,
          '각 집단의 평균을 비교할 때 큰 값과 작은 값의 방향을 확인하세요.',
        ],
        ['두 장치의 평균 작동 시간이 같다.', '각 장치의 기록을 합해 3으로 나누어 비교하세요.'],
        [
          `A의 평균 작동 시간이 B보다 ${gap * 3}초 짧다.`,
          '세 번의 시간 합계 차이입니다. 평균의 차이를 구하려면 3으로 나누세요.',
        ],
      ],
      ['각 장치의 세 번 기록을 각각 합하세요.', '합계를 3으로 나누고 두 평균의 차이를 비교하세요.'],
      `A의 평균은 ${a}초, B의 평균은 ${b}초이므로 A가 ${gap}초 짧습니다.`,
    );
  }
  if (level === 4) {
    const temp = int(18, 22),
      lighting = int(4, 6),
      growth = int(3, 6);
    return quiz(
      random,
      '변수가 함께 바뀐 실험',
      `가상 실험에서 ${int(10, 30)}일 동안 식물 A와 B가 자란 길이를 비교하세요. 두 집단의 차이가 온도 때문인지 판단할 수 있나요?`,
      '두 조건이 함께 바뀌어 이 자료만으로 온도만의 영향을 분리할 수 없다.',
      [
        [
          '높은 온도만이 더 큰 성장의 원인임이 확실하다.',
          '두 집단의 조명 시간도 달라서 온도만의 효과라고 단정할 수 없어요.',
        ],
        [
          '긴 조명 시간만이 더 큰 성장의 원인임이 확실하다.',
          '두 집단의 온도도 달라서 조명만의 효과라고 단정할 수 없어요.',
        ],
        [
          '두 집단 사이에 성장의 차이가 전혀 없다.',
          '측정된 성장량에는 실제로 차이가 있어요. 원인 판단과 성장량 비교를 구별하세요.',
        ],
      ],
      ['온도, 조명 시간, 성장량을 A와 B에서 각각 비교하세요.', '두 조건이 동시에 변했는지 확인하세요.'],
      '온도와 조명 시간이 모두 달라 독립적인 효과를 구분할 수 없습니다. 다른 조건을 동일하게 유지한 추가 실험이 필요해요.',
      [
        { label: '식물 A 관찰', result: `온도 ${temp}°C, 하루 조명 ${lighting}시간, 성장량 ${growth} cm` },
        {
          label: '식물 B 관찰',
          result: `온도 ${temp + 3}°C, 하루 조명 ${lighting + 2}시간, 성장량 ${growth + 2} cm`,
        },
      ],
    );
  }
  const baseline = int(10, 16),
    effectA = int(1, 3),
    effectB = int(2, 3),
    extra = int(4, 7);
  const additive = baseline + effectA + effectB;
  return quiz(
    random,
    '두 요인의 복합 효과',
    `가상 실험의 결과 점수는 기본 조건 ${baseline}, 요인 A만 적용 ${baseline + effectA}, B만 적용 ${baseline + effectB}, A와 B 모두 적용 ${additive + extra}입니다. 각 요인의 단독 증가량이 그대로 더해진다는 가설과 실제 결과를 비교하세요.`,
    `둘을 함께 적용한 실제 점수는 가설의 예측보다 ${extra}점 높다.`,
    [
      [
        `둘을 함께 적용한 실제 점수는 가설의 예측보다 ${extra}점 낮다.`,
        '실제 점수에서 가설이 예측한 점수를 빼고 부호를 확인하세요.',
      ],
      [
        '둘을 함께 적용한 실제 점수는 가설의 예측과 정확히 같다.',
        '각 요인의 증가량 합으로 예측한 점수와 실제 점수를 비교해 보세요.',
      ],
      [
        `둘을 함께 적용한 실제 점수는 가설의 예측보다 ${baseline + extra}점 높다.`,
        '증가량의 합만으로는 최종 점수가 되지 않아요. 가설의 예측값에 기본 점수도 더하세요.',
      ],
    ],
    [
      'A만, B만 적용한 점수에서 각각 기본 점수를 빼세요.',
      '두 증가량을 기본 점수에 한 번씩 더한 값이 가설의 예측입니다.',
    ],
    `가설의 예측은 ${baseline} + ${effectA} + ${effectB} = ${additive}점, 실제는 ${additive + extra}점이므로 ${extra}점 더 높습니다.`,
  );
}

const activities = { logic, language, math, physics, science };

export function generate(subject: Subject, level: number, seed: number): Lesson {
  if (typeof subject !== 'string' || !Object.hasOwn(subjects, subject))
    throw new RangeError('알 수 없는 학습 분야입니다.');
  if (!Number.isInteger(level) || level < 1 || level > 5)
    throw new RangeError('난이도는 1부터 5까지의 정수여야 합니다.');
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('시드는 0부터 4294967295까지의 정수여야 합니다.');
  seed >>>= 0;
  const activity = activities[subject](randomFor(subject, level, seed), level);
  return { id: `learn-v1-${subject}-${level}-${seed}`, subject, level, seed, ...activity };
}
