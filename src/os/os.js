import { APPS, DESKTOP, icon } from './apps.js';
import { BOOK_URL } from '../content.js';

const dubaiTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' });
const small = () => matchMedia('(max-width: 700px)').matches;

// XD OS: a desktop with draggable windows, shown over the room once the camera reaches the monitor.
export function createOS(root, { onExit }) {
  root.innerHTML = `
    <div class="os-bar">
      <span class="os-logo">XD OS</span>
      <span class="os-clock" title="Time in Dubai"></span>
      <button class="os-exit" type="button">← Back to the room</button>
    </div>
    <div class="os-desk">
      <ul class="os-icons"></ul>
      <div class="os-wins"></div>
    </div>`;
  const icons = root.querySelector('.os-icons');
  const wins = root.querySelector('.os-wins');
  const clock = root.querySelector('.os-clock');
  const open = new Map();
  let z = 10, cascade = 0, timer = 0;

  const api = { openApp, book: () => window.open(BOOK_URL, '_blank', 'noopener') };

  for (const id of DESKTOP) {
    const li = document.createElement('li');
    li.innerHTML = `<button type="button" class="os-icon os-icon-${id}">${icon(id)}<span>${APPS[id].label}</span></button>`;
    li.firstElementChild.addEventListener('click', () => openApp(id));
    icons.append(li);
  }
  root.querySelector('.os-exit').addEventListener('click', () => onExit());

  function focusWin(w) {
    w.style.zIndex = ++z;
    for (const other of open.values()) other.classList.toggle('active', other === w);
  }

  function openApp(id) {
    if (open.has(id)) return focusWin(open.get(id));
    const app = APPS[id];
    const w = document.createElement('section');
    w.className = 'win';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-label', app.title);
    w.innerHTML = `
      <header class="win-bar"><span>${app.title}</span><button class="win-x" type="button" aria-label="Close ${app.title}">×</button></header>
      <div class="win-body"></div>`;
    w.style.width = `min(${app.w}px, calc(100% - 24px))`;
    wins.append(w);
    const off = (cascade++ % 6) * 28;
    w.style.left = `${Math.max(12, (wins.clientWidth - w.offsetWidth) / 2 + off)}px`;
    w.style.top = `${Math.max(12, 30 + off)}px`;
    open.set(id, w);
    w.querySelector('.win-x').addEventListener('click', () => closeApp(id));
    w.addEventListener('pointerdown', () => focusWin(w));
    drag(w);
    app.render(w.querySelector('.win-body'), api);
    focusWin(w);
  }

  function closeApp(id) {
    open.get(id)?.remove();
    open.delete(id);
  }

  function drag(w) {
    const bar = w.querySelector('.win-bar');
    let start = null;
    bar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || small()) return;
      start = { x: e.clientX, y: e.clientY, left: w.offsetLeft, top: w.offsetTop };
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', (e) => {
      if (!start) return;
      const maxL = wins.clientWidth - 80, maxT = wins.clientHeight - 40;
      w.style.left = `${Math.min(maxL, Math.max(-w.offsetWidth + 80, start.left + e.clientX - start.x))}px`;
      w.style.top = `${Math.min(maxT, Math.max(0, start.top + e.clientY - start.y))}px`;
    });
    bar.addEventListener('pointerup', () => { start = null; });
  }

  function onKey(e) {
    if (e.key !== 'Escape') return;
    // Close the window on top; with none left, leave the OS.
    const top = [...open.entries()].sort((a, b) => b[1].style.zIndex - a[1].style.zIndex)[0];
    if (top) closeApp(top[0]);
    else onExit();
  }

  return {
    open() {
      root.hidden = false;
      requestAnimationFrame(() => root.classList.add('on'));
      const tick = () => { clock.textContent = `Dubai ${dubaiTime.format(new Date())}`; };
      tick();
      timer = setInterval(tick, 15000);
      addEventListener('keydown', onKey);
      if (!open.size) openApp('welcome');
      root.querySelector('.os-exit').focus({ preventScroll: true });
    },
    close() {
      root.classList.remove('on');
      clearInterval(timer);
      removeEventListener('keydown', onKey);
      setTimeout(() => { if (!root.classList.contains('on')) root.hidden = true; }, 250);
    },
  };
}
