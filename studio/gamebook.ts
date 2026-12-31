// 파일명: gamebook.ts
// 경로: studio/gamebook.ts
// 목적: 번호로 이동하는 동화의 분기와 조건을 검사하고 선택 순서를 재생함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

export type Choice = {
  label: string;
  to: number;
  set?: string;
  requires?: string;
  gain?: string;
  need?: { name: string; min: number };
};

export type Page = {
  page: number;
  title: string;
  paragraphs: string[];
  scene: string;
  choices: Choice[];
  ending?: string;
};

export type Book = {
  id: string;
  version: string;
  start: number;
  pages: Page[];
};

type Context = { page: Page; bits: bigint };
type Counter = { shift: bigint; max: number };

const MAX_PAGE = 999;
const MAX_CHOICES = 32;
const MAX_PARAGRAPHS = 32;
const MAX_CONDITION_FLAGS = 128;
const MAX_CONDITION_STATS = 128;
const MAX_STATES = 32768;
const COUNTER_WIDTH = BigInt(Math.ceil(Math.log2(MAX_PAGE)));
const COUNTER_MASK = (1n << COUNTER_WIDTH) - 1n;

function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fields(
  value: unknown,
  required: string[],
  optional: string[],
  label: string,
): Record<string, unknown> {
  requireCondition(
    value !== null &&
      typeof value === 'object' &&
      (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null),
    `${label}은(는) 객체여야 합니다.`,
  );
  const allowed = new Set([...required, ...optional]);
  requireCondition(
    required.every((key) => Object.hasOwn(value, key)) &&
      Reflect.ownKeys(value).every((key) => {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        return typeof key === 'string' && allowed.has(key) &&
          descriptor?.enumerable && 'value' in descriptor;
      }),
    `${label}의 필드를 확인하세요.`,
  );
  return value as Record<string, unknown>;
}

function array(value: unknown, min: number, max: number, label: string): unknown[] {
  requireCondition(
    Array.isArray(value) && value.length >= min && value.length <= max,
    `${label}은(는) ${min}~${max}개의 항목을 가진 배열이어야 합니다.`,
  );
  // 비어 있는 슬롯과 계산된 값은 직렬화 전후의 입력을 바꿀 수 있음
  const items: unknown[] = [];
  requireCondition(
    Reflect.ownKeys(value).length === value.length + 1,
    `${label}의 배열 항목을 확인하세요.`,
  );
  for (let index = 0; index < value.length; index++) {
    const item = Object.getOwnPropertyDescriptor(value, String(index));
    requireCondition(item?.enumerable && 'value' in item, `${label}의 배열 항목이 비어 있습니다.`);
    items.push(item.value);
  }
  return items;
}

function pageNumber(value: unknown, label: string): number {
  requireCondition(
    typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_PAGE,
    `${label}은(는) 1~${MAX_PAGE} 사이의 정수여야 합니다.`,
  );
  return value;
}

function token(value: unknown, label: string): string {
  requireCondition(
    typeof value === 'string' && value === value.trim() && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value),
    `${label}은(는) 영문, 숫자, 점, 밑줄, 하이픈으로 구성된 식별자여야 합니다.`,
  );
  return value;
}

function conditionName(value: unknown, label: string): string {
  requireCondition(
    typeof value === 'string' && value === value.trim() &&
      /^[\p{L}\p{N}][\p{L}\p{M}\p{N}._ -]{0,79}$/u.test(value),
    `${label}은(는) 글자, 숫자, 중간 공백, 점, 밑줄, 하이픈으로 구성된 이름이어야 합니다.`,
  );
  return value;
}

function plainText(value: unknown, limit: number, label: string): string {
  requireCondition(
    typeof value === 'string' && value.trim().length > 0 && value.length <= limit &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value),
    `${label}은(는) 비어 있지 않은 ${limit}자 이내의 텍스트여야 합니다.`,
  );
  return value;
}

function readChoice(value: unknown): Choice {
  const data = fields(value, ['label', 'to'], ['set', 'requires', 'gain', 'need'], '선택지');
  const choice: Choice = {
    label: plainText(data.label, 300, '선택지 문장'),
    to: pageNumber(data.to, '이동할 쪽수'),
  };
  if (Object.hasOwn(data, 'set')) choice.set = conditionName(data.set, '획득 조건');
  if (Object.hasOwn(data, 'requires')) choice.requires = conditionName(data.requires, '필요 조건');
  if (Object.hasOwn(data, 'gain')) choice.gain = conditionName(data.gain, '획득 수치');
  if (Object.hasOwn(data, 'need')) {
    const need = fields(data.need, ['name', 'min'], [], '필요 수치');
    requireCondition(
      typeof need.min === 'number' && Number.isInteger(need.min) &&
        need.min >= 1 && need.min < MAX_PAGE,
      `필요 수치는 1~${MAX_PAGE - 1} 사이의 정수여야 합니다.`,
    );
    choice.need = { name: conditionName(need.name, '필요 수치 이름'), min: need.min };
  }
  return choice;
}

function readPage(value: unknown): Page {
  const data = fields(
    value,
    ['page', 'title', 'paragraphs', 'scene', 'choices'],
    ['ending'],
    '이야기 페이지',
  );
  const number = pageNumber(data.page, '쪽수');
  const choices = array(data.choices, 0, MAX_CHOICES, `${number}쪽 선택지`).map(readChoice);
  const page: Page = {
    page: number,
    title: plainText(data.title, 120, `${number}쪽 제목`),
    paragraphs: array(data.paragraphs, 1, MAX_PARAGRAPHS, `${number}쪽 문단`).map(
      (paragraph) => plainText(paragraph, 4000, `${number}쪽 문단`),
    ),
    scene: token(data.scene, '그림 식별자'),
    choices,
  };
  requireCondition(
    new Set(choices.map((choice) => choice.to)).size === choices.length,
    `${number}쪽에서 같은 쪽수로 이동하는 선택지가 중복됩니다.`,
  );
  if (Object.hasOwn(data, 'ending')) {
    page.ending = plainText(data.ending, 500, `${number}쪽 결말`);
  }
  requireCondition(
    (page.ending !== undefined) === (page.choices.length === 0),
    `${number}쪽은 결말 또는 다음 선택지가 있어야 합니다.`,
  );
  return page;
}

function indexPages(book: Book): Map<number, Page> {
  const pages = new Map(book.pages.map((page) => [page.page, page]));
  requireCondition(pages.size === book.pages.length, '같은 쪽수가 중복됩니다.');
  requireCondition(pages.has(book.start), '시작 쪽을 찾을 수 없습니다.');
  return pages;
}

function validateGraph(pages: Map<number, Page>): void {
  const remaining = new Map([...pages.keys()].map((page) => [page, 0]));
  for (const page of pages.values()) {
    for (const choice of page.choices) {
      const count = remaining.get(choice.to);
      requireCondition(count !== undefined, `${page.page}쪽의 이동 대상 ${choice.to}쪽이 없습니다.`);
      remaining.set(choice.to, count + 1);
    }
  }
  const ready = [...remaining].filter(([, count]) => count === 0).map(([page]) => pages.get(page)!);
  for (let index = 0; index < ready.length; index++) {
    for (const choice of ready[index].choices) {
      const count = remaining.get(choice.to)! - 1;
      remaining.set(choice.to, count);
      if (count === 0) ready.push(pages.get(choice.to)!);
    }
  }
  requireCondition(ready.length === pages.size, '순환하는 이야기 분기가 있습니다.');
}

function readCounter(bits: bigint, counter: Counter): number {
  return Number((bits >> counter.shift) & COUNTER_MASK);
}

function validateConditions(start: number, pages: Map<number, Page>): void {
  const choices = [...pages.values()].flatMap((page) => page.choices);
  const grants = new Set(choices.flatMap((choice) => choice.set === undefined ? [] : [choice.set]));
  const gains = new Set(choices.flatMap((choice) => choice.gain === undefined ? [] : [choice.gain]));
  const conditions = new Map<string, bigint>();
  const thresholds = new Map<string, number>();
  for (const choice of choices) {
    if (choice.requires !== undefined && !conditions.has(choice.requires)) {
      requireCondition(grants.has(choice.requires), `획득할 수 없는 조건이 있습니다. (${choice.requires})`);
      requireCondition(conditions.size < MAX_CONDITION_FLAGS, '필요 조건의 수가 검증 한도를 초과합니다.');
      conditions.set(choice.requires, 1n << BigInt(conditions.size));
    }
    if (choice.need !== undefined) {
      const { name, min } = choice.need;
      requireCondition(gains.has(name), `획득할 수 없는 수치가 있습니다. (${name})`);
      thresholds.set(name, Math.max(thresholds.get(name) ?? 0, min));
      requireCondition(thresholds.size <= MAX_CONDITION_STATS, '필요 수치의 수가 검증 한도를 초과합니다.');
    }
  }
  // 조건 비트 뒤에 수치별 비트 구간을 배치함. 어느 경로도 MAX_PAGE - 1번을 넘게 이동할 수 없음
  const counters = new Map<string, Counter>();
  let shift = BigInt(conditions.size);
  for (const [name, max] of thresholds) {
    counters.set(name, { shift, max });
    shift += COUNTER_WIDTH;
  }

  // 다음 선택지에 영향을 주는 조건과 최댓값까지만 상태에 넣어 동일한 미래를 공유함
  const visited = new Map<number, Set<bigint>>();
  const queue: Context[] = [];
  const reachableChoices = new Set<Choice>();
  function enqueue(page: Page, bits: bigint): void {
    const contexts = visited.get(page.page) ?? new Set<bigint>();
    if (contexts.has(bits)) return;
    requireCondition(queue.length < MAX_STATES, '가능한 이야기 상태가 검증 한도를 초과합니다.');
    contexts.add(bits);
    visited.set(page.page, contexts);
    queue.push({ page, bits });
  }
  enqueue(pages.get(start)!, 0n);
  for (let index = 0; index < queue.length; index++) {
    const { page, bits } = queue[index];
    let available = 0;
    for (const choice of page.choices) {
      if (choice.requires !== undefined && (bits & conditions.get(choice.requires)!) === 0n) {
        continue;
      }
      if (choice.need !== undefined && readCounter(bits, counters.get(choice.need.name)!) < choice.need.min) {
        continue;
      }
      available++;
      reachableChoices.add(choice);
      const grant = choice.set === undefined ? 0n : (conditions.get(choice.set) ?? 0n);
      const counter = choice.gain === undefined ? undefined : counters.get(choice.gain);
      let next = bits | grant;
      if (counter !== undefined && readCounter(bits, counter) < counter.max) {
        next += 1n << counter.shift;
      }
      enqueue(pages.get(choice.to)!, next);
    }
    requireCondition(
      page.ending !== undefined || available > 0,
      `${page.page}쪽에서 결말에 닿지 못하는 선택 경로가 있습니다.`,
    );
  }
  requireCondition(visited.size === pages.size, '시작 쪽에서 도달할 수 없는 페이지가 있습니다.');
  requireCondition(
    reachableChoices.size === choices.length,
    '어떤 선택 순서로도 열리지 않는 선택지가 있습니다.',
  );
}

/** 모든 페이지와 조건부 선택을 검사하고 독립된 책 데이터를 반환함 */
export function validateBook(value: unknown): Book {
  const data = fields(value, ['id', 'version', 'start', 'pages'], [], '게임북');
  const book: Book = {
    id: token(data.id, '게임북 식별자'),
    version: token(data.version, '규칙 버전'),
    start: pageNumber(data.start, '시작 쪽'),
    pages: array(data.pages, 1, MAX_PAGE, '이야기 페이지').map(readPage),
  };
  const pages = indexPages(book);
  validateGraph(pages);
  validateConditions(book.start, pages);
  return book;
}

/** 시작 쪽부터 입력 순서대로 정확히 재생함. 경로의 목적지 번호만 입력받음 */
export function replay(
  book: Book,
  choices: readonly number[],
): { page: Page; flags: string[]; stats: { name: string; value: number }[]; path: number[]; available: Choice[] } {
  const checked = validateBook(book);
  const pages = indexPages(checked);
  const flags = new Set<string>();
  const stats = new Map<string, number>();
  const path = [checked.start];
  let page = pages.get(checked.start)!;
  const availableChoices = () => page.choices.filter(
    (choice) =>
      (choice.requires === undefined || flags.has(choice.requires)) &&
      (choice.need === undefined || (stats.get(choice.need.name) ?? 0) >= choice.need.min),
  );
  for (const value of array(choices, 0, checked.pages.length - 1, '선택 기록')) {
    const to = pageNumber(value, '선택 기록의 쪽수');
    const choice = availableChoices().find((candidate) => candidate.to === to);
    requireCondition(choice !== undefined, `${page.page}쪽에서 ${to}쪽으로 이동할 수 없습니다.`);
    if (choice.set !== undefined) flags.add(choice.set);
    if (choice.gain !== undefined) stats.set(choice.gain, (stats.get(choice.gain) ?? 0) + 1);
    page = pages.get(to)!;
    path.push(to);
  }
  return {
    page,
    flags: [...flags],
    stats: [...stats].map(([name, value]) => ({ name, value })),
    path,
    available: availableChoices(),
  };
}
