import { SPOTS, href } from './content.js';

// The info card that opens when a thing in the room is clicked. Text is our own static content.
export function createCard(el, { onBlind }) {
  let blind = 0;

  function show(id) {
    const s = SPOTS[id];
    el.setAttribute('aria-label', s.title);
    el.innerHTML = `
      <button class="card-x" type="button" aria-label="Close">×</button>
      <p class="eyebrow">${s.kicker}</p>
      <h2>${s.title}</h2>
      ${s.body ? `<p>${s.body}</p>` : ''}
      ${s.points ? `<ul>${s.points.map((p) => `<li>${p}</li>`).join('')}</ul>` : ''}
      ${s.blind ? `<label class="blind">Lower the blind <input type="range" min="0" max="1" step="0.01" value="${blind}"></label>` : ''}
      ${s.links ? `<p class="card-links">${s.links.map(([t, h]) => `<a href="${href(h)}" target="_blank" rel="noopener">${t} →</a>`).join('')}</p>` : ''}`;
    el.hidden = false;
    el.querySelector('.card-x').addEventListener('click', hide);
    el.querySelector('input')?.addEventListener('input', (e) => {
      blind = Number(e.target.value);
      onBlind(blind);
    });
    el.querySelector('.card-x').focus({ preventScroll: true });
  }

  function hide() {
    el.hidden = true;
  }

  return { show, hide, get open() { return !el.hidden; } };
}
