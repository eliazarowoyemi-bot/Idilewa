import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SPRINGS,
  clamp,
  easeOutCubic,
  prefersReducedMotion,
  staggerDelays,
  stepSpring,
} from '../src/motion.js';

function settle(config, { steps = 600, dt = 1 / 60, from = 0, to = 1 } = {}) {
  let state = { value: from, velocity: 0 };
  let peak = from;
  for (let i = 0; i < steps; i += 1) {
    state = stepSpring(state, to, dt, config);
    peak = Math.max(peak, state.value);
    assert.ok(Number.isFinite(state.value), 'spring value must stay finite');
    assert.ok(Number.isFinite(state.velocity), 'spring velocity must stay finite');
  }
  return { state, peak };
}

test('every named spring is a real, tuned configuration', () => {
  assert.deepEqual(Object.keys(SPRINGS).sort(), ['bouncy', 'gentle', 'snappy', 'tactile']);
  for (const [name, config] of Object.entries(SPRINGS)) {
    assert.ok(config.k > 0, `${name} needs stiffness`);
    assert.ok(config.c > 0, `${name} needs damping`);
  }
  assert.ok(SPRINGS.tactile.k > SPRINGS.gentle.k, 'tactile must be snappier than gentle');
});

test('springs settle on target without overshooting into NaN', () => {
  for (const config of Object.values(SPRINGS)) {
    const { state } = settle(config);
    assert.ok(Math.abs(state.value - 1) < 0.01, 'spring settles on target');
    assert.ok(Math.abs(state.velocity) < 0.1, 'spring comes to rest');
  }
});

test('gentle springs do not overshoot, bouncy springs do', () => {
  const gentle = settle(SPRINGS.gentle);
  assert.ok(gentle.peak <= 1.0001, 'gentle stays inside the target');
  const bouncy = settle(SPRINGS.bouncy);
  assert.ok(bouncy.peak > 1.02, 'bouncy overshoots on purpose');
});

test('the integrator is stable at a clamped frame time', () => {
  const dt = 1 / 30;
  let state = { value: 0, velocity: 0 };
  for (let i = 0; i < 400; i += 1) state = stepSpring(state, 1, dt, SPRINGS.tactile);
  assert.ok(Math.abs(state.value - 1) < 0.02);
});

test('reduced motion is read from the environment, never guessed', () => {
  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: true }) }), true);
  assert.equal(prefersReducedMotion({ matchMedia: () => ({ matches: false }) }), false);
  assert.equal(prefersReducedMotion({}), false);
  assert.equal(prefersReducedMotion(undefined), false);
});

test('stagger offsets are monotonic and evenly spaced', () => {
  assert.deepEqual(staggerDelays(4, 55), [0, 55, 110, 165]);
  assert.deepEqual(staggerDelays(0), []);
});

test('easing and clamping behave at the boundaries', () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5, 'ease-out front-loads progress');
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
});
