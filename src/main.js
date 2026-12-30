import './style.css';

// Gate: decide 3D or text before three.js downloads. The text page (main#cv) is always in the HTML.
const q = new URLSearchParams(location.search);
const root = document.documentElement;

function fallback(reason) {
  root.classList.add('no3d');
  root.classList.remove('loading');
  console.info('[room] text mode:', reason);
}

function gpuName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return null;
  }
}

const gpu = q.has('lite') ? null : gpuName();
if (gpu === null) fallback(q.has('lite') ? 'lite' : 'no-webgl2');
else if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) fallback('software-gpu');
else {
  // ?q=0..3 forces a quality tier for testing.
  const coarse = matchMedia('(pointer: coarse)').matches;
  const guess = coarse ? 2 : navigator.hardwareConcurrency <= 4 ? 1 : 0;
  const startTier = q.has('q') ? Number(q.get('q')) || 0 : guess;
  import('./app.js')
    .then((m) => m.startRoom({ startTier, fallback, openOS: q.has('os') }))
    .catch((e) => fallback(e.message));
}
