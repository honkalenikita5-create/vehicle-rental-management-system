import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveHmrStatus } from './hmrStatus.ts';

test('reports HMR disabled in production build even if import.meta.hot is false', () => {
  const result = resolveHmrStatus({
    isDev: false,
    disableHmrEnv: 'false',
    hasImportMetaHot: false,
  });
  assert.equal(result.enabled, false);
  assert.equal(result.reason, 'production_build');
  assert.match(result.message, /DISABLED/);
});

test('reports HMR disabled when DISABLE_HMR=true in environment', () => {
  const result = resolveHmrStatus({
    isDev: true,
    disableHmrEnv: 'true',
    hasImportMetaHot: true,
  });
  assert.equal(result.enabled, false);
  assert.equal(result.reason, 'disabled_by_env');
  assert.equal(result.message, '[PRUVO] HMR is DISABLED (DISABLE_HMR=true)');
});

test('reports HMR enabled when dev mode, DISABLE_HMR=false, and import.meta.hot active', () => {
  const result = resolveHmrStatus({
    isDev: true,
    disableHmrEnv: 'false',
    hasImportMetaHot: true,
  });
  assert.equal(result.enabled, true);
  assert.equal(result.reason, 'active');
  assert.equal(
    result.message,
    '[PRUVO] HMR is ENABLED (DISABLE_HMR=false, import.meta.hot active)',
  );
});

test('reports HMR disabled when import.meta.hot is unavailable despite env flag', () => {
  const result = resolveHmrStatus({
    isDev: true,
    disableHmrEnv: undefined,
    hasImportMetaHot: false,
  });
  assert.equal(result.enabled, false);
  assert.equal(result.reason, 'unavailable');
  assert.match(result.message, /unavailable/);
});
