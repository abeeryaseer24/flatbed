// Installing to the home screen. Chrome and Edge offer a prompt; elsewhere the steps are shown.
let offer = null;
const tell = () => dispatchEvent(new Event('installable'));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; tell(); });
addEventListener('appinstalled', () => { offer = null; tell(); });
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// True if installed, false if turned down, null if this browser has no prompt.
export async function prompt() { if (!offer) return null; const e = offer; offer = null; e.prompt(); return (await e.userChoice).outcome === 'accepted'; }
export function steps(name, ua = navigator.userAgent, touch = navigator.maxTouchPoints) {
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  if (/FBAN|FBAV|FB_IAB|Instagram|Messenger|; wv\)/.test(ua)) return [`Open this page in ${apple ? 'Safari' : 'Chrome'} first. The browser inside another app cannot install it.`, 'Look for “Open in browser” in the menu at the corner of the screen.', `Then tap Install ${name} again.`];
  if (apple) return ['Tap the Share button, the square with an arrow pointing up. If you do not see it, tap ••• first.', 'Scroll down and tap Add to Home Screen.', 'Tap Add.'];
  if (/Android/.test(ua)) return ['Tap the menu ⋮ at the top right of the browser.', 'Tap Add to Home screen, then Install.'];
  if (/Firefox/.test(ua)) return ['Firefox on a computer may not be able to install web apps.', 'Open this page in Chrome or Edge and choose Install there.'];
  if (/Macintosh/.test(ua) && !/Chrome/.test(ua)) return ['Open the File menu.', 'Choose Add to Dock.'];
  return ['Open the browser menu at the top right.', `Choose Install ${name}. In Chrome it can be under Cast, save and share; in Edge under Apps.`];
}
