// Live camera: outlines the sheet, takes the photo, and can shoot by itself once the sheet holds still.
import { h, round, tool, toast, icon } from './ui.js';
import { detectIn, draw, canvas, toJpeg } from './imaging.js';

// Where the frame for a card sits in a picture: [x, y, width, height].
export const frameIn = (w, h, ratio) => { const gw = Math.min(w * 0.84, h * 0.7 * ratio), gh = gw / ratio; return [(w - gw) / 2, (h - gh) / 2, gw, gh]; };
const dist = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));

// onshot(blob) stores a photo and resolves to a thumbnail URL and a page count.
// kind: doc, book, card or qr. qr calls onframe(imageData) instead of taking photos.
export function cameraScreen({ onshot, onfiles, ondone, onframe, count = 0, kind = 'doc', strip = '', ask = '', extra = '', ratio = 0 }) {
  const video = h('video', { playsInline: true, muted: true, autoplay: true, 'aria-label': 'Camera view' });
  const ns = 'http://www.w3.org/2000/svg', overlay = document.createElementNS(ns, 'svg'), poly = document.createElementNS(ns, 'polygon');
  overlay.setAttribute('aria-hidden', 'true'); overlay.append(poly);
  const flash = h('div', { class: 'flash' }), hint = h('p', { class: 'hint', role: 'status' }, 'Starting the camera');
  const guide = document.createElementNS(ns, 'rect'); if (ratio) { guide.setAttribute('class', 'guide'); overlay.append(guide); }
  const stage = h('div', { class: 'stage' }, video, overlay, flash, hint);
  const stack = h('button', { type: 'button', class: 'stack', hidden: true, onclick: ondone, 'aria-label': 'Finish scanning' });
  const shutter = h('button', { type: 'button', class: 'shutter', 'aria-label': 'Take photo', disabled: true, onclick: () => shoot() });
  const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { if (picker.files.length) onfiles([...picker.files]); picker.value = ''; } });
  const native = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: () => { if (native.files.length) store(native.files[0]); native.value = ''; } });
  let auto = kind === 'doc' && localStorage.getItem('auto') === '1', torch = false, track = null, stream = null, live = true, busy = false, last = null, steadySince = 0, taken = null;
  const autoBtn = tool('auto', 'Auto', () => { auto = !auto; localStorage.setItem('auto', auto ? '1' : '0'); autoBtn.setAttribute('aria-pressed', auto); toast(auto ? 'Takes the photo when the page holds still.' : 'Automatic photos are off.'); }, { 'aria-pressed': String(auto) });
  const torchBtn = tool('torch', 'Light', async () => { try { await track.applyConstraints({ advanced: [{ torch: !torch }] }); torch = !torch; torchBtn.setAttribute('aria-pressed', torch); } catch { toast('The light is not available.'); } }, { hidden: true, 'aria-pressed': 'false' });
  const el = h('main', { class: 'camera' }, h('header', { class: 'bar' }, round('close', 'Close camera', ondone), h('span', { class: 'gap' }), torchBtn, kind === 'doc' ? autoBtn : ''), stage, strip,
    h('footer', { class: 'shoot' }, tool('photos', 'Photos', () => picker.click()), kind === 'qr' ? '' : shutter, extra || stack), picker, native);

  const showCount = url => { stack.hidden = !count; stack.replaceChildren(url ? h('img', { src: url, alt: '' }) : icon('next'), h('span', {}, `Done (${count})`)); };
  showCount();
  async function store(blob) {
    try { const r = await onshot(blob); if (!r) return; count = r.count; showCount(r.url); } catch { toast('That photo could not be opened. Take it again.'); }
  }
  async function shoot() {
    if (busy || !live) return;
    busy = true; shutter.disabled = true; flash.classList.remove('on'); void flash.offsetWidth; flash.classList.add('on'); taken = last;
    try { await store(await still()); } finally { busy = false; shutter.disabled = false; steadySince = 0; }
  }
  async function still() { // the photo sensor gives more detail than the video frame, where supported
    if (window.ImageCapture && track) {
      try { return await Promise.race([new ImageCapture(track).takePhoto(), new Promise((_, no) => setTimeout(no, 3000))]); } catch { /* use the frame */ }
    }
    return toJpeg(draw(video), 0.94);
  }
  const small = canvas(1, 1), ctx = small.getContext('2d', { willReadFrequently: true });
  async function watch() {
    if (!live) return;
    if (video.videoWidth && !busy && !document.hidden) {
      const W = video.videoWidth, H = video.videoHeight, s = 300 / Math.max(W, H), w = Math.round(W * s), hh = Math.round(H * s);
      if (small.width !== w || small.height !== hh) { small.width = w; small.height = hh; overlay.setAttribute('viewBox', `0 0 ${w} ${hh}`); overlay.setAttribute('preserveAspectRatio', 'xMidYMid meet'); if (ratio) { const [x, y, gw, gh] = frameIn(w, hh, ratio); Object.entries({ x, y, width: gw, height: gh, rx: gw * 0.04 }).forEach(([k, v]) => guide.setAttribute(k, v)); } }
      ctx.drawImage(video, 0, 0, w, hh);
      if (onframe) { const s = Math.min(1, 900 / Math.max(W, H)), k = canvas(W * s, H * s), kx = k.getContext('2d'); kx.drawImage(video, 0, 0, k.width, k.height); hint.textContent = ask; await onframe(kx.getImageData(0, 0, k.width, k.height)); setTimeout(watch, 160); return; }
      const r = await detectIn(ctx.getImageData(0, 0, w, hh)).catch(() => null); if (!live) return;
      const q = r && r.quad, now = performance.now(), limit = Math.max(w, hh) * 0.02;
      if (!q || !last || dist(q, last) > limit) steadySince = now;
      if (taken && (!q || dist(q, taken) > limit * 5)) taken = null; // a different page, or the same one moved
      last = q; poly.setAttribute('points', q ? q.map(p => p.join()).join(' ') : ''); overlay.classList.toggle('steady', !!q && now - steadySince > 500);
      hint.textContent = ask || (q ? '' : 'Point the camera at a page'); hint.hidden = !ask && !!q;
      if (auto && q && !taken && !busy && now - steadySince > 1100) shoot();
    }
    setTimeout(watch, 120);
  }
  async function start() {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      if (!live) { stream.getTracks().forEach(t => t.stop()); return; }
      video.srcObject = stream; [track] = stream.getVideoTracks(); await video.play().catch(() => {});
      torchBtn.hidden = !track.getCapabilities?.().torch; shutter.disabled = false; watch();
    } catch (e) {
      if (!live) return;
      const denied = e.name === 'NotAllowedError';
      hint.hidden = true; autoBtn.hidden = true;
      stage.append(h('div', { class: 'nocam' }, h('p', {}, denied ? 'Flatbed is not allowed to use the camera. Allow it in your browser’s settings for this site, or take the photo with your camera app.' : 'No camera was found here. Take the photo with your camera app or choose one you already have.'),
        h('button', { type: 'button', class: 'main', onclick: () => native.click() }, 'Open camera app')));
    }
  }
  start();
  return { el, stop() { live = false; stream?.getTracks().forEach(t => t.stop()); } };
}
