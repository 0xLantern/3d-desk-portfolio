// Every word on the room comes from here. Facts are taken from portfolio.xerxesduane.com;
// keep the two in step when the portfolio changes.

export const SITE = 'https://portfolio.xerxesduane.com';
export const AI_LAB = 'https://www.xerxesduane.com/ai-lab';
export const BOOK_URL = `${SITE}/contact`;

export const PROFILE = {
  name: 'Xerxes Duane',
  role: 'full stack developer and digital marketing specialist',
  tagline: 'Build it. Get it found.',
  location: 'Dubai, UAE (GMT+4)',
  summary: 'Web and mobile apps, websites and integrations, plus the search and ads that bring enquiries.',
  years: '7+ years',
  clients: '50+ clients in the UAE, the Philippines and New Zealand',
  rating: 'Rated 5.0 on Google from 6 public reviews',
  degree: 'BS Information Technology, 2017',
  training: 'Ultimate 2025 Google Ads Training, AdVenture Media',
  email: 'hi@xerxesduane.com',
  linkedin: 'https://www.linkedin.com/in/xerxesduane',
  github: 'https://github.com/0xLantern',
  stack: ['MongoDB', 'Express', 'React', 'Node.js', 'n8n', 'Zapier', 'Cloudflare Workers', 'GitHub', 'Google Workspace'],
};

export const PROJECTS = [
  { name: 'We Aspire', role: 'AI automation for an education and training company in Dubai', work: ['Google Gemini', 'n8n', 'QuickBooks'],
    note: 'Enquiries feed a Gemini-powered workflow that answers, registers and invoices.' },
  { name: 'Blocktec Philippines', role: 'Odoo ERP for a construction-materials company', work: ['Odoo Enterprise', 'Inventory', 'Purchasing'] },
  { name: 'Wellington Cash for Cars', role: 'Google Ads for a New Zealand automotive business', work: ['Google Ads', 'Call tracking'] },
  { name: 'GCN', role: 'WordPress development for a global ministry network', work: ['WordPress plugins', 'REST API'],
    note: 'Add-listing forms reworked for seven post types.' },
];

export const AI_TOOLS = [
  { name: 'Voice receptionist', what: 'Speak in Arabic or English and it transcribes you, replies and talks back.', href: `${AI_LAB}#voice` },
  { name: 'Receipt reader', what: 'Reads a photo of a receipt into a clean expense line with 5% VAT.', href: `${AI_LAB}#vision-receipt` },
  { name: 'WhatsApp lead messages', what: 'Writes a personal WhatsApp opener for each lead in a list, then answers and qualifies replies.', href: `${AI_LAB}#whatsapp` },
];

// Clickable things in the room. Order = keyboard (Tab) order of the markers.
// links: [text, path on SITE or full URL]
export const SPOTS = {
  monitor: { title: 'My computer', kicker: 'Open XD OS', action: 'os' },
  book: {
    title: 'Grab a coffee with me', kicker: 'Free audit',
    body: 'Tell me about your business and I will look at your website, search and ads for free, then tell you what I would fix first.',
    links: [['Book a free audit', BOOK_URL]],
  },
  ads: {
    title: 'Get it found', kicker: 'Search and ads',
    body: 'A site only pays off when people find it. I run the Google Ads and the search work that bring enquiries.',
    points: ['Google Ads and call tracking for Wellington Cash for Cars, New Zealand', PROFILE.training, 'Service pages built for search and wired to WhatsApp quote requests'],
    links: [['Services and prices', '/services']],
  },
  phone: {
    title: 'WhatsApp, handled', kicker: 'AI on WhatsApp',
    body: AI_TOOLS[2].what,
    points: ['WhatsApp lead messages', 'WhatsApp night assistant'],
    links: [['Try it in the AI Lab', AI_TOOLS[2].href]],
  },
  voice: {
    title: 'Voice receptionist', kicker: 'AI that picks up',
    body: AI_TOOLS[0].what,
    links: [['Talk to it', AI_TOOLS[0].href]],
  },
  automation: {
    title: 'Systems that run themselves', kicker: 'Integrations and automation',
    body: 'I connect the tools a business already uses, so the busywork happens on its own.',
    points: [`We Aspire: ${PROJECTS[0].note}`, 'Blocktec Philippines: Odoo ERP for inventory and purchasing'],
    links: [['See the projects', '/projects']],
  },
  stack: {
    title: 'Daily drivers', kicker: 'The stack',
    body: 'I work across the interface, API, database and deployment.',
    points: [PROFILE.stack.join(' · ')],
    links: [['About me', '/about']],
  },
  credentials: {
    title: 'On the wall', kicker: 'Credentials',
    points: [PROFILE.degree, PROFILE.training],
    links: [['About me', '/about']],
  },
  reviews: {
    title: '5.0 on Google', kicker: 'What clients say',
    points: [PROFILE.rating, PROFILE.clients],
    links: [['Read the reviews', '/testimonials']],
  },
  window: {
    title: 'Dubai, GMT+4', kicker: 'The view',
    body: `Working from Dubai for clients in the UAE and abroad: ${PROFILE.years} building for small and mid-sized businesses.`,
    blind: true,
  },
};

export const href = (path) => (path.startsWith('http') ? path : `${SITE}${path}`);
