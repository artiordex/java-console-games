// 열린 탭에서 연결만 기다린다. 쓰기를 시작한 뒤에는 실제 커밋 결과만 따른다.
const OPEN_WAIT_MS = 12_000;

export class OpenInterrupted extends Error {}

export function openToyDatabase(
  factory: IDBFactory, name: string, version: number, upgrade: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, version);
    let waiting = true;
    let timer: number | undefined;
    const page = globalThis.document;

    function stop() {
      waiting = false;
      clearTimeout(timer);
      page?.removeEventListener('visibilitychange', watch);
    }
    function fail(error: unknown) {
      if (!waiting) return;
      stop();
      reject(error);
    }
    function watch() {
      clearTimeout(timer);
      if (!page?.hidden && waiting) {
        timer = setTimeout(() => {
          if (!page?.hidden) fail(new OpenInterrupted('저장소가 응답하지 않아요. 다시 열어 주세요.'));
        }, OPEN_WAIT_MS);
      }
    }

    page?.addEventListener('visibilitychange', watch);
    watch();
    request.onblocked = () => fail(new OpenInterrupted('다른 창에서 이전 저장소를 열고 있어요.'));
    request.onerror = () => fail(request.error ?? new Error('저장소를 열 수 없어요.'));
    request.onupgradeneeded = () => {
      if (!waiting) return request.transaction?.abort();
      try {
        upgrade(request.result);
      } catch (error) {
        fail(error);
        request.transaction?.abort();
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // IDBOpenDBRequest cannot be cancelled. Never hand a late result to a writer.
      if (!waiting) return db.close();
      stop();
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
