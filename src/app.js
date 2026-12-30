import * as THREE from 'three';
import { loadRoom } from './room.js';
import { SPOTS } from './content.js';
import { TIERS, nextTier } from './quality.js';
import { createCard } from './card.js';
import { createOS } from './os/os.js';

const FLY_MS = 1100;
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

export async function startRoom({ startTier, fallback, openOS = false }) {
  const root = document.documentElement;
  const stage = document.getElementById('stage');
  const canvas = document.getElementById('scene');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;

  const loaderText = document.querySelector('.loader');
  const room = await loadRoom((p) => { loaderText.textContent = `Setting up the desk… ${Math.round(p * 100)}%`; });
  // Two home views: the baked camera for wide screens, a step back for portrait phones so the desk and
  // the Burj both fit. Baked light does not depend on the camera, so any pose looks right.
  const WIDE = room.home;
  const TALL = { pos: new THREE.Vector3(0.7, 1.5, 3.4), look: new THREE.Vector3(0.7, 1.35, -1.7), fov: 80 };
  const HOME = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: WIDE.fov };
  let mode = 'room'; // room | flying | os
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  let tween = null;
  // Lighting is baked in Blender: no lights, shadows, tone mapping or bloom here.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.NoToneMapping;
  const camera = new THREE.PerspectiveCamera(HOME.fov, 1, 0.05, 40);

  let tier = Math.min(Math.max(startTier, 0), TIERS.length - 1);
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const v = camera.aspect < 0.85 ? TALL : WIDE;
    HOME.pos.copy(v.pos); HOME.look.copy(v.look); HOME.fov = v.fov;
    if (mode === 'room' && !tween) { cam.pos.copy(HOME.pos); cam.look.copy(HOME.look); }
    if (mode !== 'os') camera.fov = HOME.fov;
    camera.updateProjectionMatrix();
  }
  function applyTier() {
    const T = TIERS[tier];
    const pr = Math.min(devicePixelRatio, T.maxDpr);
    renderer.setPixelRatio(pr);
    resize();
  }
  applyTier();
  addEventListener('resize', resize);

  // Camera: home view with mouse parallax, or a fly-in to the monitor.
  const par = { x: 0, y: 0 };
  function flyTo(to, done, ms = FLY_MS) {
    if (reduced) { cam.pos.copy(to.pos); cam.look.copy(to.look); done(); return; }
    tween = { from: { pos: cam.pos.clone(), look: cam.look.clone() }, to, t0: performance.now(), done, ms };
  }
  function monitorPose() {
    const { center, normal, size: [w, h] } = room.screen;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max((h * 0.54) / tan, (w * 0.54) / (tan * camera.aspect)); // fit the screen with a thin margin
    return { pos: center.clone().addScaledVector(normal, d), look: center.clone() };
  }

  const card = createCard(document.getElementById('card'), { onBlind: room.setBlind });
  const os = createOS(document.getElementById('os'), { onExit: leaveOS });

  function enterOS() {
    if (mode !== 'room') return;
    card.hide();
    setHover(null);
    cam.pos.copy(camera.position); // keep the parallax offset so the flight starts where we are
    par.x = par.y = 0;
    mode = 'flying';
    root.classList.add('in-os');
    flyTo(monitorPose(), () => { mode = 'os'; os.open(); });
  }
  function leaveOS() {
    os.close();
    mode = 'flying';
    flyTo(HOME, () => { mode = 'room'; root.classList.remove('in-os'); });
  }
  function activate(id) {
    if (SPOTS[id].action === 'os') enterOS();
    else card.show(id);
  }

  // Markers: one focusable button per hotspot, pinned to its 3D anchor.
  const markerLayer = document.getElementById('markers');
  const markers = Object.keys(room.anchors).map((id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'marker';
    b.innerHTML = `<span class="marker-dot"></span><span class="marker-label">${SPOTS[id].title}</span>`;
    b.addEventListener('click', () => activate(id));
    markerLayer.append(b);
    return { b, p: room.anchors[id] };
  });
  const tmp = new THREE.Vector3();
  function placeMarkers() {
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const m of markers) {
      tmp.copy(m.p).project(camera);
      const on = tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05;
      m.b.style.visibility = on ? '' : 'hidden';
      if (on) m.b.style.transform = `translate(${((tmp.x + 1) / 2) * w}px, ${((1 - tmp.y) / 2) * h}px)`;
    }
  }

  // Picking: the first visible thing under the pointer, walked up to its hotspot.
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pointer = { x: 0, y: 0, in: false, moved: false };
  const label = document.getElementById('hover-label');
  let hover = null;
  function pickAt(nx, ny) {
    ndc.set(nx, -ny);
    ray.setFromCamera(ndc, camera);
    return room.pick(ray.ray);
  }
  function toNdc(e) {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1];
  }
  function setHover(id) {
    if (id === hover) return;
    hover = id;
    canvas.style.cursor = id ? 'pointer' : '';
    label.hidden = !id;
    label.textContent = id ? SPOTS[id].title : '';
  }
  canvas.addEventListener('pointermove', (e) => {
    [pointer.x, pointer.y] = toNdc(e);
    pointer.in = pointer.moved = true;
    label.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 14}px)`;
  });
  canvas.addEventListener('pointerleave', () => { pointer.in = false; setHover(null); });
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || mode !== 'room') return;
    const dragged = Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6;
    down = null;
    if (dragged) return;
    const id = pickAt(...toNdc(e));
    if (id) activate(id);
    else card.hide();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode === 'room') card.hide(); });

  // Adaptive quality: measure fps in 2 s windows, step down when slow, text mode as a last resort.
  // A frame gap over 900 ms means the browser throttled us (hidden pane, background tab), not a slow GPU.
  const perf = { frames: 0, t0: 0, last: 0, warm: performance.now() + 2500, fps: 0, slow: 0 };
  document.addEventListener('visibilitychange', () => { perf.warm = performance.now() + 1000; });
  function sample(now) {
    const gap = now - perf.last;
    perf.last = now;
    if (mode !== 'room' || now < perf.warm || gap > 900) { perf.frames = 0; perf.t0 = now; return; }
    perf.frames++;
    const elapsed = now - perf.t0;
    if (elapsed < 2000) return;
    perf.fps = (perf.frames * 1000) / elapsed;
    perf.frames = 0;
    perf.t0 = now;
    const next = nextTier(tier, perf.fps);
    perf.slow = next === 'fallback' ? perf.slow + 1 : 0;
    if (perf.slow >= 2) { renderer.setAnimationLoop(null); renderer.dispose(); fallback('too-slow'); return; }
    if (next === 'fallback') return;
    if (next !== tier) { tier = next; applyTier(); perf.warm = now + 1500; }
  }

  let first = true;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const t = now / 1000;
    if (tween) {
      const k = Math.min(1, (now - tween.t0) / tween.ms);
      const e = ease(k);
      cam.pos.lerpVectors(tween.from.pos, tween.to.pos, e);
      cam.look.lerpVectors(tween.from.look, tween.to.look, e);
      if (k === 1) { const done = tween.done; tween = null; done(); }
    }
    if (mode === 'os') return; // the OS covers the screen: no GPU work while it is open

    camera.position.copy(cam.pos);
    if (mode === 'room' && !reduced) {
      par.x += ((pointer.in ? pointer.x : 0) - par.x) * 0.05;
      par.y += ((pointer.in ? pointer.y : 0) - par.y) * 0.05;
      camera.position.x += par.x * 0.12 + Math.sin(t * 0.2) * 0.015; // small: the camera sits near the wall
      camera.position.y -= par.y * 0.06;
    }
    camera.lookAt(cam.look);

    room.update(t);
    if (mode === 'room') {
      if (pointer.moved && !coarse) { pointer.moved = false; setHover(pickAt(pointer.x, pointer.y)); }
      placeMarkers();
    }
    renderer.render(room.scene, camera);

    if (first) {
      first = false;
      root.classList.remove('loading');
      // Intro: glide in from the doorway, like walking into the room.
      cam.pos.set(HOME.pos.x + 0.7, HOME.pos.y + 0.35, Math.min(HOME.pos.z + 1.8, 3.55));
      mode = 'flying';
      flyTo(HOME, () => { mode = 'room'; if (openOS) enterOS(); }, 2200);
    }
    sample(now);
  });

  // Debug handle: current quality tier and fps.
  window.__room = { get tier() { return TIERS[tier].name; }, get fps() { return Math.round(perf.fps); }, enterOS, leaveOS };
}
