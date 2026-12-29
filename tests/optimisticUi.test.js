import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPending, optimisticAction } from '../src/optimisticUi.js';

function fakeElement() {
  const classes = new Set(['btn']);
  return {
    textContent: 'Save',
    disabled: false,
    className: 'btn',
    attrs: Object.create(null),
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
    },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
}

test('applyPending paints the control before the request starts', () => {
  const element = fakeElement();
  const restore = applyPending(element, { label: 'Saving…' });
  assert.equal(element.textContent, 'Saving…');
  assert.equal(element.disabled, true);
  assert.equal(element.getAttribute('aria-busy'), 'true');
  assert.equal(element.classList.contains('is-pending'), true);
  restore();
  assert.equal(element.textContent, 'Save');
  assert.equal(element.disabled, false);
  assert.equal(element.getAttribute('aria-busy'), null);
  assert.equal(element.classList.contains('is-pending'), false);
});

test('optimisticAction restores the control on success', async () => {
  const element = fakeElement();
  const result = await optimisticAction(element, { label: 'Saving…' }, async () => 'saved');
  assert.equal(result, 'saved');
  assert.equal(element.textContent, 'Save');
  assert.equal(element.disabled, false);
});

test('optimisticAction restores the control and rethrows on failure', async () => {
  const element = fakeElement();
  await assert.rejects(
    optimisticAction(element, { label: 'Saving…' }, async () => { throw new Error('rejected'); }),
    /rejected/,
  );
  assert.equal(element.textContent, 'Save');
  assert.equal(element.disabled, false);
});

test('an absent element is a no-op', async () => {
  const restore = applyPending(null, { label: 'Saving…' });
  assert.doesNotThrow(restore);
  assert.equal(await optimisticAction(null, {}, async () => 7), 7);
});
