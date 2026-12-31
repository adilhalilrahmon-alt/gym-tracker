// An app on the Home Screen can stay open for days. When it comes back to the front, look for a
// newer build and load it, unless something is open or being typed. Data lives in storage, so a
// reload loses nothing.
const built = () => document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src') ?? '';
let looked = 0;

async function look() {
  if (document.hidden || Date.now() - looked < 60_000) return;
  looked = Date.now();
  try {
    const res = await fetch('./index.html', { cache: 'no-store' });
    if (!res.ok) return;
    const src = /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(await res.text())?.[1];
    const busy = document.querySelector('.overlay, .sheet-bg') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');
    if (src && built() && src !== built() && !busy && sessionStorage.getItem('fresh') !== src) { sessionStorage.setItem('fresh', src); location.reload(); } // once for each build
  } catch { /* offline: next time */ }
}

export function keepFresh() {
  if (!import.meta.env.PROD || location.protocol !== 'https:') return;
  navigator.serviceWorker?.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  document.addEventListener('visibilitychange', () => void look());
  addEventListener('pageshow', () => void look());
}
