// Keeps the app exactly as tall as the part of the screen iOS really draws.
//
// On iOS 26 an app opened from the Home Screen gets a viewport one status bar shorter than the
// screen, for as long as its page is shorter than the screen (WebKit bug 301108). Anything fixed
// below that line is not drawn and can't be tapped, which cut the tab bar off. index.html makes the
// page itself as tall as the screen, so iOS hands over the full height, and --app-h then follows
// what the viewport says. Never size the app past innerHeight: too short leaves an empty strip,
// too tall loses the buttons.
const root = document.documentElement;
const ios = (navigator as unknown as { standalone?: boolean }).standalone === true;
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

function fit() {
  root.style.setProperty('--app-h', `${innerHeight}px`);
}

/** Closing the keyboard can leave the whole page pushed up, so touches land beside what they aim at. */
function settle() {
  if (typing()) return;
  if (scrollX || scrollY) scrollTo(0, 0);
  fit();
}

export function fitScreen() {
  fit();
  addEventListener('resize', fit);
  addEventListener('orientationchange', () => setTimeout(settle, 300));
  addEventListener('pageshow', settle);
  addEventListener('scroll', settle, { passive: true });
  document.addEventListener('focusout', () => setTimeout(settle, 120));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) settle(); });
  window.visualViewport?.addEventListener('resize', () => setTimeout(settle, 60));
  // The full height arrives a few frames after launch, not always with a resize event.
  for (const ms of [50, 150, 400, 1000, 2500]) setTimeout(fit, ms);
  // No status-bar inset reported: ask for the screen height outright.
  if (ios) setTimeout(() => { const tall = Math.max(screen.width, screen.height); if (innerHeight > innerWidth && innerHeight < tall - 1) { root.style.minHeight = `${tall}px`; setTimeout(settle, 100); setTimeout(settle, 600); } }, 700);
}
