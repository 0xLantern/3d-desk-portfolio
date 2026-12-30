import { PROFILE, PROJECTS, AI_TOOLS, AI_LAB, SITE, BOOK_URL } from '../content.js';
import { drawAdsChart } from '../chart.js';
import { MOTD, runCommand } from './terminal.js';

const PATHS = {
  welcome: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  projects: '<path d="M4 7h16v12H4zM9 7V5h6v2"/>',
  lab: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>',
  terminal: '<path d="M4 5h16v14H4zM7 10l3 2-3 2M12 15h5"/>',
  ads: '<path d="M4 19V5M4 19h16M8 15l3-4 3 2 5-6"/>',
  reviews: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  mail: '<path d="M3 6h18v12H3zM3 7l9 6 9-6"/>',
};
export const icon = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[id]}</svg>`;
const link = (url, text, cls = 'btn') => `<a class="${cls}" href="${url}" target="_blank" rel="noopener">${text}</a>`;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const DESKTOP = ['welcome', 'projects', 'lab', 'terminal', 'ads', 'reviews', 'mail'];

// Each app: label (desktop icon), title (window), w (preferred width), render(body, os).
export const APPS = {
  welcome: {
    label: 'Read me', title: 'Welcome', w: 560,
    render(el, os) {
      el.innerHTML = `
        <p class="eyebrow">Hi, I'm Xerxes</p>
        <h2 class="big">${PROFILE.tagline}</h2>
        <p>Full stack developer and digital marketer in Dubai. ${PROFILE.summary}</p>
        <ul class="ticks">${PROJECTS.slice(0, 3).map((p) => `<li><b>${p.name}</b>: ${p.role}</li>`).join('')}</ul>
        <div class="row">${link(BOOK_URL, 'Book a free 60-minute audit', 'btn primary')}<button class="btn" type="button" data-open="projects">See projects</button></div>
        <p class="hint">Or close this window and poke around the desktop.</p>`;
      el.querySelector('[data-open]').addEventListener('click', () => os.openApp('projects'));
    },
  },

  projects: {
    label: 'Projects', title: 'Projects', w: 640,
    render(el) {
      el.innerHTML = `
        <p>Built for the way a business actually runs.</p>
        <div class="cards">${PROJECTS.map((p) => `
          <article class="pcard">
            <h3>${p.name}</h3>
            <p>${p.role}</p>
            ${p.note ? `<p class="muted">${p.note}</p>` : ''}
            <p class="tags">${p.work.map((w) => `<span>${w}</span>`).join('')}</p>
          </article>`).join('')}
        </div>
        <div class="row">${link(`${SITE}/projects`, 'All projects and case studies →')}</div>`;
    },
  },

  lab: {
    label: 'AI Lab', title: 'AI Lab', w: 560,
    render(el) {
      el.innerHTML = `
        <p>37 live AI tools built around UAE workflows. No sign-up. A few favourites:</p>
        <ul class="tools">${AI_TOOLS.map((t) => `<li><h3>${t.name}</h3><p>${t.what}</p>${link(t.href, 'Try it →', 'textlink')}</li>`).join('')}</ul>
        <div class="row">${link(AI_LAB, 'Open the AI Lab', 'btn primary')}</div>`;
    },
  },

  terminal: {
    label: 'Terminal', title: 'Terminal', w: 560,
    render(el, os) {
      el.classList.add('term');
      el.innerHTML = `<div class="term-out" role="log" aria-live="polite"></div>
        <form class="term-line"><span aria-hidden="true">$</span><input autocomplete="off" spellcheck="false" aria-label="Terminal command"></form>`;
      const out = el.querySelector('.term-out');
      const input = el.querySelector('input');
      const print = (lines, cls) => {
        for (const line of lines) {
          const d = document.createElement('div');
          if (cls) d.className = cls;
          d.textContent = line; // user input is echoed: never innerHTML here
          out.append(d);
        }
        out.scrollTop = out.scrollHeight;
      };
      print(MOTD);
      el.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const value = input.value;
        input.value = '';
        print([`$ ${value}`], 'term-cmd');
        const r = runCommand(value);
        if (r.action === 'clear') out.textContent = '';
        print(r.lines);
        if (r.action === 'book') os.book();
        if (r.action?.startsWith('open:')) os.openApp(r.action.slice(5));
      });
      el.addEventListener('click', () => input.focus());
      setTimeout(() => input.focus(), 0);
    },
  },

  ads: {
    label: 'Ads', title: 'Ads Dashboard', w: 580,
    render(el) {
      el.innerHTML = `
        <canvas width="1040" height="440" aria-label="Sample chart of weekly leads"></canvas>
        <p class="muted">Sample data, for illustration only.</p>
        <ul class="ticks">
          <li>Google Ads and call tracking, e.g. Wellington Cash for Cars, New Zealand</li>
          <li>Service pages built for search and wired to WhatsApp quote requests</li>
          <li>${PROFILE.training}</li>
        </ul>
        <div class="row">${link(`${SITE}/services`, 'Services and prices →')}</div>`;
      const c = el.querySelector('canvas');
      const x = c.getContext('2d');
      const draw = (ms) => {
        if (!c.isConnected) return;
        drawAdsChart(x, c.width, c.height, ms / 1000);
        if (!reduced()) requestAnimationFrame(draw);
      };
      requestAnimationFrame(draw);
    },
  },

  reviews: {
    label: 'Reviews', title: 'Reviews', w: 420,
    render(el) {
      el.innerHTML = `
        <p class="stars" aria-label="5 out of 5 stars">★★★★★</p>
        <h2 class="big">5.0 on Google</h2>
        <p>From 6 public reviews. ${PROFILE.clients}.</p>
        <div class="row">${link(`${SITE}/testimonials`, 'Read the reviews →')}</div>`;
    },
  },

  mail: {
    label: 'Mail', title: 'Get in touch', w: 460,
    render(el) {
      el.innerHTML = `
        <h2 class="big">Let's talk</h2>
        <p>Tell me what you need. I reply within one working day, or book a free 60-minute audit.</p>
        <div class="row">${link(BOOK_URL, 'Book a free audit', 'btn primary')}</div>
        <p class="muted">Email <a class="textlink" href="mailto:${PROFILE.email}">${PROFILE.email}</a> · ${link(PROFILE.linkedin, 'LinkedIn', 'textlink')}</p>`;
    },
  },
};
