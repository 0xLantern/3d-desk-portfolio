import { PROFILE, PROJECTS } from '../content.js';

export const MOTD = ['XD OS terminal. Type help to see what I can do.'];

const COMMANDS = {
  help: 'list commands',
  whoami: 'who I am',
  skills: 'what I work with',
  experience: 'what I have done',
  projects: 'open my projects',
  contact: 'how to reach me',
  book: 'book a free 60-minute audit',
  clear: 'clear the screen',
};

/** Pure: input line -> { lines, action? }. action is 'clear' | 'book' | 'open:<app>'. */
export function runCommand(raw) {
  const input = raw.trim();
  switch (input.toLowerCase()) {
    case '':
      return { lines: [] };
    case 'help':
      return { lines: Object.entries(COMMANDS).map(([c, d]) => `${c.padEnd(12)}${d}`) };
    case 'whoami':
      return { lines: [`${PROFILE.name}, ${PROFILE.role}`, PROFILE.location, PROFILE.summary] };
    case 'skills':
      return { lines: PROFILE.stack.map((s) => `- ${s}`) };
    case 'experience':
      return {
        lines: [
          `${PROFILE.years} building for small and mid-sized businesses`,
          PROFILE.clients,
          ...PROJECTS.map((p) => `- ${p.name}: ${p.role}`),
          PROFILE.degree,
          PROFILE.training,
        ],
      };
    case 'projects':
      return { lines: ['Opening Projects...'], action: 'open:projects' };
    case 'contact':
      return { lines: [`Email     ${PROFILE.email}`, `LinkedIn  ${PROFILE.linkedin}`, `GitHub    ${PROFILE.github}`] };
    case 'book':
    case 'hire xerxes':
    case 'sudo hire xerxes':
      return { lines: ['Opening the audit form...'], action: 'book' };
    case 'clear':
      return { lines: [], action: 'clear' };
    default:
      return { lines: [`command not found: ${input}`, 'Type help to see what I can do.'] };
  }
}
