// Quality steps, best first. The room only ever steps down (stepping back up makes it flicker
// between tiers). Lighting is baked, so resolution is the only thing left to trade.
export const TIERS = [
  { name: 'high', maxDpr: 2 },
  { name: 'mid', maxDpr: 1.5 },
  { name: 'low', maxDpr: 1 },
  { name: 'lowest', maxDpr: 0.75 },
];

export const MIN_FPS = 40;
export const FALLBACK_FPS = 12;

/** Next tier for a measured frame rate, or 'fallback' when even the lowest tier is unusable. */
export function nextTier(tier, fps, max = TIERS.length - 1) {
  if (fps >= MIN_FPS) return tier;
  if (tier < max) return tier + 1;
  return fps < FALLBACK_FPS ? 'fallback' : tier;
}
