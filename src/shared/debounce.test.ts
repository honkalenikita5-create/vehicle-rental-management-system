import test from 'node:test';
import assert from 'node:assert/strict';
import { debounce } from './debounce.ts';

test('debounce coalesces rapid calls and invokes once with the latest arguments', async () => {
  const calls: string[] = [];
  const fn = debounce((val: string) => {
    calls.push(val);
  }, 40);

  fn('p');
  fn('po');
  fn('pol');
  fn('polo');
  assert.equal(fn.pending(), true);
  assert.deepEqual(calls, []);

  await new Promise((resolve) => setTimeout(resolve, 65));
  assert.equal(fn.pending(), false);
  assert.deepEqual(calls, ['polo']);
});

test('debounce supports cancel and flush cleanly', () => {
  const calls: number[] = [];
  const fn = debounce((n: number) => {
    calls.push(n);
  }, 250);

  fn(100);
  fn(200);
  fn.cancel();
  assert.equal(fn.pending(), false);
  assert.deepEqual(calls, []);

  fn(300);
  fn(400);
  fn.flush();
  assert.equal(fn.pending(), false);
  assert.deepEqual(calls, [400]);
});
