// Heavy image work, off the main thread.
import { detect } from './detect.js';
import { flatten, enhance } from './process.js';

onmessage = ({ data: { id, op, img, quad, rot, filter, fine } }) => {
  try {
    if (op === 'detect') postMessage({ id, ok: detect(img, { fine }) });
    else { const out = enhance(flatten(img, quad, { rot }), filter); postMessage({ id, ok: out }, [out.data.buffer]); }
  } catch (e) { postMessage({ id, error: String(e) }); }
};
