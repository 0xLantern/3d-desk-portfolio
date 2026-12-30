import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { drawAdsChart } from './chart.js';

// Everything under public/room/ comes from blender/build_room.py (see its docstring).
const BASE = '/room/';
const GROUPS = ['shell', 'props', 'leaves'];

function canvasTexture(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false; // glTF UVs start top-left
  t.anisotropy = 4;
  return { c, x: c.getContext('2d'), t };
}

const ICON_COLORS = ['#e0703a', '#7fb0ff', '#4a6a5a', '#ffb36b', '#ffd85a', '#c8606a'];
function drawDesktop({ c, x, t }, time) {
  const W = c.width, H = c.height;
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#3a2230'); g.addColorStop(1, '#c8684a');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(20,12,14,.55)'; x.fillRect(0, 0, W, 36);
  x.fillStyle = '#f6efe4'; x.font = '600 18px system-ui, sans-serif'; x.fillText('XD OS', 16, 24);
  ['Projects', 'AI Lab', 'Terminal', 'Ads', 'Reviews', 'Mail'].forEach((label, i) => {
    const y = 60 + i * 80;
    x.fillStyle = ICON_COLORS[i]; x.beginPath(); x.roundRect(30, y, 46, 46, 12); x.fill();
    x.fillStyle = '#f6efe4'; x.font = '14px system-ui, sans-serif'; x.fillText(label, 24, y + 64);
  });
  x.fillStyle = 'rgba(246,239,228,.96)'; x.beginPath(); x.roundRect(300, 110, 540, 300, 14); x.fill();
  x.fillStyle = '#1b1412'; x.font = '700 40px system-ui, sans-serif'; x.fillText('Build it. Get it found.', 336, 200);
  x.fillStyle = '#5a4a44'; x.font = '20px system-ui, sans-serif'; x.fillText('Xerxes Duane · full stack + digital marketing', 336, 240);
  x.fillStyle = '#e0703a'; x.beginPath(); x.roundRect(336, 300, 250, 52, 26); x.fill();
  x.fillStyle = '#fff'; x.font = '600 20px system-ui, sans-serif'; x.fillText('Book a free audit', 372, 333);
  x.fillStyle = `rgba(255,179,107,${0.6 + 0.4 * Math.sin(time * 3)})`;
  x.beginPath(); x.roundRect(W / 2 - 110, H - 64, 220, 42, 21); x.fill();
  x.fillStyle = '#1b1412'; x.font = '600 18px system-ui, sans-serif'; x.textAlign = 'center';
  x.fillText('Click to open', W / 2, H - 37); x.textAlign = 'left';
  t.needsUpdate = true;
}

function drawPhone({ c, x, t }) {
  const W = c.width, H = c.height;
  x.fillStyle = '#0b141a'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#1f2c33'; x.fillRect(0, 0, W, 60);
  [[0.1, 90, 0.6, '#1f2c33'], [0.3, 180, 0.62, '#005c4b'], [0.1, 280, 0.5, '#1f2c33'], [0.3, 360, 0.62, '#005c4b']].forEach(([fx, y, fw, col]) => {
    x.fillStyle = col; x.beginPath(); x.roundRect(W * fx, y, W * fw, 64, 14); x.fill();
  });
  t.needsUpdate = true;
}

// Baked lightmaps already hold final display colours (Blender's AgX view applied), so they are drawn
// as-is: no lights, no tone mapping. k blends day (blind open) into night (blind closed).
const VERT = `
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix;
attribute vec3 position;
attribute vec2 uv, uv1;
varying vec2 vUv, vUv1;
void main() { vUv = uv; vUv1 = uv1; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
precision highp float;
uniform sampler2D day, night, mask;
uniform float k, useMask;
varying vec2 vUv, vUv1;
void main() {
  if (useMask > 0.5 && texture2D(mask, vUv).g < 0.5) discard;
  gl_FragColor = vec4(mix(texture2D(day, vUv1).rgb, texture2D(night, vUv1).rgb, k), 1.0);
}`;

// Window view: dusk photo fading to the night photo as the blind closes.
const VIEW_FRAG = `
precision highp float;
uniform sampler2D day, night;
uniform float k;
varying vec2 vUv, vUv1;
// The night photo's Burj sits higher and more central: shift it so it lines up with the day one.
void main() { gl_FragColor = vec4(mix(texture2D(day, vUv).rgb, texture2D(night, vUv - vec2(0.17, 0.2)).rgb * 0.85, k), 1.0); }`;

// Soft round blob for glows and dust.
function blob(stops) {
  const { c, x, t } = canvasTexture(128, 128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([at, col]) => g.addColorStop(at, col));
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  return t;
}

export async function loadRoom(onProgress) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_, loaded, total) => onProgress?.(loaded / total);
  const texLoader = new THREE.TextureLoader(manager);
  const tex = async (file, srgb = false) => {
    const t = await texLoader.loadAsync(BASE + file);
    t.flipY = false;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [gltf, meta, mask, photo, ...dayMaps] = await Promise.all([
    new GLTFLoader(manager).setDRACOLoader(new DRACOLoader().setDecoderPath('/draco/')).loadAsync(BASE + 'room.glb'),
    fetch(BASE + 'meta.json').then((r) => r.json()),
    tex('leaves_mask.png'),
    tex('burj.jpg'),
    ...GROUPS.map((g) => tex(`${g}_day.webp`)),
  ]);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0b10);
  scene.add(gltf.scene);
  const node = (name) => gltf.scene.getObjectByName(name);
  const paint = (name, material) => node(name)?.traverse((o) => { if (o.isMesh) o.material = material; });

  const k = { value: 0 };
  GROUPS.forEach((g, i) => paint(g, new THREE.RawShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { day: { value: dayMaps[i] }, night: { value: dayMaps[i] }, mask: { value: mask }, k, useMask: { value: g === 'leaves' ? 1 : 0 } },
    side: g === 'leaves' ? THREE.DoubleSide : THREE.FrontSide,
  })));
  const viewMat = new THREE.RawShaderMaterial({ vertexShader: VERT, fragmentShader: VIEW_FRAG, uniforms: { day: { value: photo }, night: { value: photo }, k } });
  paint('view', viewMat);
  // Night bakes and photo (~1 MB) load only once the blind first moves; until then night = day.
  let nightLoad = null;
  const loadNight = () => (nightLoad ??= Promise.all([tex('burj_night.jpg'), ...GROUPS.map((g) => tex(`${g}_night.webp`))]).then(([photoN, ...maps]) => {
    viewMat.uniforms.night.value = photoN;
    GROUPS.forEach((g, i) => node(g)?.traverse((o) => { if (o.isMesh) o.material.uniforms.night.value = maps[i]; }));
  }));

  // Live screens and LEDs.
  const main = canvasTexture(1024, 578), side = canvasTexture(512, 290), phone = canvasTexture(256, 558);
  drawPhone(phone);
  paint('screen_main', new THREE.MeshBasicMaterial({ map: main.t, side: THREE.DoubleSide }));
  paint('screen_side', new THREE.MeshBasicMaterial({ map: side.t, side: THREE.DoubleSide }));
  paint('screen_phone', new THREE.MeshBasicMaterial({ map: phone.t, side: THREE.DoubleSide }));
  const leds = [0, 1, 2, 3].map((i) => node(`led_${i}`)).filter(Boolean);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x8dffb0 });
  leds.forEach((l) => l.traverse((o) => { if (o.isMesh) o.material = ledMat; }));

  // Blind: drawn live; its shade is in the night bake.
  const W = meta.window;
  const wmin = new THREE.Vector3(...W.min), wmax = new THREE.Vector3(...W.max);
  const slatMat = new THREE.MeshBasicMaterial({ color: 0xd9cbb9 });
  const slatGeo = new THREE.BoxGeometry(wmax.x - wmin.x, 0.004, 0.06);
  const slats = Array.from({ length: W.slats }, (_, i) => {
    const s = new THREE.Mesh(slatGeo, slatMat);
    s.position.set((wmin.x + wmax.x) / 2, wmax.y - (i * (wmax.y - wmin.y)) / W.slats, wmin.z);
    s.rotation.x = 0.21;
    s.visible = false;
    scene.add(s);
    return s;
  });

  // Small live touches on top of the bake.
  const add = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
  // Screen glow on the wall behind the monitors (the back wall's face is at z = -2).
  const glowMat = new THREE.MeshBasicMaterial({ map: blob([[0, 'rgba(150,175,255,0.55)'], [1, 'rgba(150,175,255,0)']]), ...add });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.0), glowMat);
  glow.position.set(-0.2, 1.08, -1.985);
  scene.add(glow);
  // A faint sheen on the window glass.
  const sheen = canvasTexture(256, 256);
  const sg = sheen.x.createLinearGradient(0, 0, 256, 256);
  [[0, 0], [0.42, 0], [0.5, 0.16], [0.58, 0], [0.7, 0], [0.74, 0.08], [0.78, 0], [1, 0]].forEach(([at, a]) => sg.addColorStop(at, `rgba(255,255,255,${a})`));
  sheen.x.fillStyle = sg;
  sheen.x.fillRect(0, 0, 256, 256);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(wmax.x - wmin.x, wmax.y - wmin.y), new THREE.MeshBasicMaterial({ map: sheen.t, ...add }));
  glass.position.set((wmin.x + wmax.x) / 2, (wmin.y + wmax.y) / 2, wmin.z - 0.1);
  scene.add(glass);
  // Dust drifting in the light from the window; it fades out at night.
  const DUST = 260;
  const dustPos = new Float32Array(DUST * 3);
  const seed = Array.from({ length: DUST }, () => [Math.random(), Math.random(), Math.random(), Math.random() * 6.28]);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ size: 0.012, map: blob([[0, 'rgba(255,225,190,1)'], [1, 'rgba(255,225,190,0)']]), color: 0xffd8b0, opacity: 0.7, ...add });
  scene.add(new THREE.Points(dustGeo, dustMat));

  // Hotspots: the boxes Blender measured around each clickable thing.
  const spots = Object.entries(meta.spots).map(([id, b]) => ({ id, box: new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max)) }));
  const anchors = Object.fromEntries(spots.map(({ id, box }) => {
    const c = box.getCenter(new THREE.Vector3());
    if (id === 'window') c.x = box.min.x + 0.6; // the opening's centre sits off-screen right
    else c.y = box.max.y + 0.04;
    return [id, c];
  }));

  // Main screen centre and facing, for the fly-in.
  let screenMesh;
  node('screen_main').traverse((o) => { if (o.isMesh) screenMesh = o; });
  screenMesh.updateWorldMatrix(true, false);
  const pos = screenMesh.geometry.attributes.position;
  const [a, b, c] = [0, 1, 2].map((i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(screenMesh.matrixWorld));
  const center = new THREE.Box3().setFromObject(screenMesh).getCenter(new THREE.Vector3());
  const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  if (normal.dot(new THREE.Vector3(...meta.camera.pos).sub(center)) < 0) normal.negate();

  const hit = new THREE.Vector3();
  let mainAt = -99, sideAt = -99;

  return {
    scene,
    anchors,
    home: { pos: new THREE.Vector3(...meta.camera.pos), look: new THREE.Vector3(...meta.camera.look), fov: meta.camera.fov },
    screen: { center, normal, size: meta.screens.main },

    /** Nearest hotspot box the ray enters, or null. */
    pick(ray) {
      let best = null, bestD = Infinity;
      for (const s of spots) {
        if (!ray.intersectBox(s.box, hit)) continue;
        const d = hit.distanceTo(ray.origin);
        if (d < bestD) { bestD = d; best = s.id; }
      }
      return best;
    },

    update(time) {
      leds.forEach((l, i) => (l.visible = Math.sin(time * (2 + i * 1.3) + i) > -0.3));
      seed.forEach(([a, b, c, ph], i) => {
        dustPos[i * 3] = 0.3 + a * 2.4 + Math.sin(time * 0.13 + ph) * 0.08;
        dustPos[i * 3 + 1] = 0.4 + ((b * 2.1 + time * 0.012) % 2.1);
        dustPos[i * 3 + 2] = -1.9 + c * 2.6 + Math.cos(time * 0.11 + ph) * 0.08;
      });
      dustGeo.attributes.position.needsUpdate = true;
      glowMat.opacity = 0.75 + 0.1 * Math.sin(time * 1.7);
      if (time - mainAt > 0.1) { mainAt = time; drawDesktop(main, time); }
      if (time - sideAt > 0.05) { sideAt = time; drawAdsChart(side.x, side.c.width, side.c.height, time); side.t.needsUpdate = true; }
    },

    // 0 = open, 1 = closed: slats drop in and the lighting fades from the day bake to the night bake.
    setBlind(v) {
      if (v > 0) loadNight();
      k.value = v;
      const n = Math.round(v * slats.length);
      slats.forEach((s, i) => (s.visible = i < n));
      slatMat.color.setHex(0xd9cbb9).lerp(new THREE.Color(0x5a4c42), v);
      dustMat.opacity = 0.7 * (1 - v);
      glowMat.color.setScalar(1 + 0.8 * v); // screens light the wall more once the room is dark
    },
  };
}
