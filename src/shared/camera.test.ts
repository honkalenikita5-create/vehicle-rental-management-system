import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCapturedLicenceFilename,
  classifyCameraError,
  computeCameraCaptureDimensions,
  selectNextCameraFacingMode,
} from './camera.ts';

test('computeCameraCaptureDimensions preserves aspect ratio and scales down above maxEdge', () => {
  assert.deepEqual(computeCameraCaptureDimensions(1280, 720, 1600), {
    width: 1280,
    height: 720,
  });
  assert.deepEqual(computeCameraCaptureDimensions(3200, 1800, 1600), {
    width: 1600,
    height: 900,
  });
  assert.deepEqual(computeCameraCaptureDimensions(1800, 2400, 1600), {
    width: 1200,
    height: 1600,
  });
  assert.deepEqual(computeCameraCaptureDimensions(0, -10, 1600), {
    width: 1280,
    height: 720,
  });
});

test('buildCapturedLicenceFilename generates clean deterministic filenames', () => {
  const ts = Date.UTC(2026, 10, 24, 5, 42, 9);
  assert.equal(
    buildCapturedLicenceFilename('DL Front Side', 'image/jpeg', ts),
    'dl-front-side-20261124-054209.jpg',
  );
  assert.equal(
    buildCapturedLicenceFilename('driving-licence', 'image/png', ts),
    'driving-licence-20261124-054209.png',
  );
});

test('selectNextCameraFacingMode toggles environment and user cleanly', () => {
  assert.equal(selectNextCameraFacingMode('environment'), 'user');
  assert.equal(selectNextCameraFacingMode('user'), 'environment');
});

test('classifyCameraError maps permission, missing hardware, busy, and insecure context errors', () => {
  assert.equal(classifyCameraError(null, false).title, 'Camera Requires HTTPS');
  assert.equal(
    classifyCameraError({ name: 'NotAllowedError' }, true).title,
    'Camera Permission Blocked',
  );
  assert.equal(
    classifyCameraError({ name: 'NotFoundError' }, true).title,
    'No Camera Device Detected',
  );
  assert.equal(
    classifyCameraError({ name: 'NotReadableError' }, true).title,
    'Camera Currently In Use',
  );
  assert.equal(
    classifyCameraError({ name: 'NotSupportedError' }, true).canRetry,
    false,
  );
});
