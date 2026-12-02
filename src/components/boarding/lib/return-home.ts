// The two wordmarks are in different route trees. Take the second snapshot
// after the home masthead mounts, including when the router serves cached HTML.
export function returnHome(navigate: () => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!document.startViewTransition || reduced.matches) {
    return false;
  }
  const html = document.documentElement;
  if (html.hasAttribute('data-atlas-return')) {
    return true;
  }
  html.dataset.atlasReturn = '';
  const life = new AbortController();
  const { signal } = life;
  let superseded = false;
  const transition = document.startViewTransition(async () => {
    if (superseded) {
      return;
    }
    navigate();
    if (
      signal.aborted ||
      document.querySelector('[data-bendd-wordmark="home"]')
    ) {
      return;
    }
    await new Promise<void>(done => {
      const observer = new MutationObserver(() => {
        if (document.querySelector('[data-bendd-wordmark="home"]')) {
          finish();
        }
      });
      function finish() {
        observer.disconnect();
        signal.removeEventListener('abort', finish);
        done();
      }
      observer.observe(document.body, { childList: true, subtree: true });
      signal.addEventListener('abort', finish, { once: true });
    });
  });
  function skip() {
    transition.skipTransition();
    life.abort();
  }
  function interrupt() {
    superseded = true;
    skip();
  }
  const deadline = window.setTimeout(skip, 650);
  void transition.updateCallbackDone.then(
    () => window.clearTimeout(deadline),
    skip
  );
  void transition.ready.catch(() => {});
  function cleanup() {
    window.clearTimeout(deadline);
    life.abort();
    delete html.dataset.atlasReturn;
  }
  void transition.finished.then(cleanup, cleanup);
  window.addEventListener('popstate', interrupt, { signal });
  window.addEventListener('pagehide', interrupt, { signal });
  document.addEventListener(
    'pointerdown',
    event => {
      if (
        event.target instanceof Element &&
        event.target
          .closest('a')
          ?.querySelector('[data-bendd-wordmark="atlas"]')
      ) {
        return;
      }
      interrupt();
    },
    { signal, capture: true }
  );
  document.addEventListener('keydown', interrupt, { signal });
  reduced.addEventListener('change', skip, { signal });
  return true;
}
