// '빌려주기'는 같은 탭의 실수 방지용이다. 주소만으로는 이전 방문 기록을 구별할 수 없다.
const marker = 'ludus.toy.visit.v1';
const fragment = '#visit';

function marked() {
  try { return sessionStorage.getItem(marker) === '1'; }
  catch { return false; }
}

function setAddress(borrowed: boolean) {
  history.replaceState(null, '', location.pathname + location.search + (borrowed ? fragment : ''));
}

export function beginVisit() {
  try {
    sessionStorage.setItem(marker, '1');
    if (!marked()) return false;
    setAddress(true);
    return true;
  } catch {
    // Don't switch a saved room to a temporary room if we cannot protect Back.
    try { sessionStorage.removeItem(marker); } catch { /* storage disabled */ }
    return false;
  }
}

export function returnToOwner() {
  try {
    sessionStorage.removeItem(marker);
    setAddress(false);
    location.reload();
    return true;
  } catch { return false; }
}

export function openVisit() {
  const borrowed = location.hash === fragment || marked();
  if (borrowed) {
    // Also accept old #visit URLs when the browser has no session storage.
    if (!marked()) {
      try { sessionStorage.setItem(marker, '1'); } catch { /* keep the URL */ }
    }
    if (location.hash !== fragment) setAddress(true);
  }
  // A restored document can already contain an open book, including its title
  // and drawings. Conceal it before freezing, then check the current tab again.
  window.addEventListener('pagehide', event => {
    if (event.persisted) document.documentElement.hidden = true;
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    if (marked() || location.hash === fragment) {
      // Do not resume a previous child's borrowed drawing either.
      if (location.hash !== fragment) setAddress(true);
      location.reload();
    } else {
      document.documentElement.hidden = false;
    }
  });
  return borrowed;
}
