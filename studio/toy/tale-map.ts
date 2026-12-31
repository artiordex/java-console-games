// 고정 쪽수 동화의 갈래 깊이, 결말 행과 키보드 이웃을 계산한다.
import { readTale } from './my-tale.js';
import type { MyTale } from './my-tale.js';

export type MapNode = Readonly<{
  no: number;
  depth: number;
  row: number;
  route: readonly number[];
  ending: boolean;
}>;

export type TaleMap = Readonly<{
  rows: number;
  nodes: readonly MapNode[];
}>;

const knownMaps = new WeakSet<TaleMap>();

/** Build a deterministic, immutable map for every validated fixed-page tale. */
export function taleMap(taleInput: MyTale): { readonly rows: number; readonly nodes: readonly MapNode[] } {
  const tale = readTale(taleInput);
  const pages = new Map(tale.pages.map(page => [page.no, page]));
  const nodes: MapNode[] = [];
  let nextEndingRow = 0;

  function visit(no: number, depth: number, route: readonly number[]): MapNode {
    const children = [no * 2, no * 2 + 1].filter(child => pages.has(child));
    const childNodes = children.map(child => visit(child, depth + 1, [...route, child]));
    const ending = childNodes.length === 0;
    const row = ending
      ? nextEndingRow++
      : childNodes.length === 1
        ? childNodes[0]!.row
        : (childNodes[0]!.row + childNodes[1]!.row) / 2;
    const node: MapNode = Object.freeze({
      no, depth, row, route: Object.freeze([...route]), ending,
    });
    nodes.push(node);
    return node;
  }

  visit(1, 0, []);
  nodes.sort((left, right) => left.no - right.no);
  const result: TaleMap = Object.freeze({ rows: nextEndingRow, nodes: Object.freeze(nodes) });
  knownMaps.add(result);
  return result;
}

/** Resolve a keyboard neighbor, keeping focus on the same page at an edge. */
export function mapTarget(map: ReturnType<typeof taleMap>, no: number, key: string): number {
  if (!map || typeof map !== 'object' || !knownMaps.has(map)) {
    throw new Error('이야기 지도를 확인해 줘.');
  }
  if (!Number.isInteger(no)) throw new Error('쪽수를 확인해 줘.');
  const current = map.nodes.find(node => node.no === no);
  if (!current) throw new Error('이 쪽은 이야기 지도에 없어.');

  switch (key) {
    case 'Home':
      return 1;
    case 'End': {
      const endings = map.nodes.filter(node => node.ending);
      const last = endings.reduce((chosen, node) => node.row > chosen.row ? node : chosen);
      return last.no;
    }
    case 'ArrowLeft':
      return no === 1 ? no : Math.floor(no / 2);
    case 'ArrowRight': {
      const first = map.nodes.find(node => node.no === no * 2) ??
        map.nodes.find(node => node.no === no * 2 + 1);
      return first?.no ?? no;
    }
    case 'ArrowUp':
    case 'ArrowDown': {
      const candidates = map.nodes.filter(node => node.depth === current.depth && node.no !== no &&
        (key === 'ArrowUp' ? node.row < current.row : node.row > current.row));
      if (!candidates.length) return no;
      candidates.sort((left, right) => key === 'ArrowUp'
        ? right.row - left.row || right.no - left.no
        : left.row - right.row || left.no - right.no);
      return candidates[0]!.no;
    }
    default:
      throw new Error('화살표 키를 확인해 줘.');
  }
}
