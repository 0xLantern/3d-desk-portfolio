import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextTier, TIERS, MIN_FPS, FALLBACK_FPS } from '../src/quality.js';
import { runCommand } from '../src/os/terminal.js';

test('quality holds when fast, steps down when slow, falls back only at the bottom', () => {
  const last = TIERS.length - 1;
  assert.equal(nextTier(0, 60), 0);
  assert.equal(nextTier(0, MIN_FPS - 1), 1);
  assert.equal(nextTier(last, MIN_FPS - 1), last);
  assert.equal(nextTier(last, FALLBACK_FPS - 1), 'fallback');
  assert.equal(nextTier(1, FALLBACK_FPS - 1), 2); // never jumps straight to text mode
});

test('terminal commands', () => {
  assert.ok(runCommand('help').lines.some((l) => l.startsWith('book')));
  assert.equal(runCommand('  BOOK ').action, 'book');
  assert.equal(runCommand('clear').action, 'clear');
  assert.equal(runCommand('projects').action, 'open:projects');
  assert.deepEqual(runCommand('').lines, []);
  assert.match(runCommand('rm -rf /').lines[0], /command not found: rm -rf \//);
});
