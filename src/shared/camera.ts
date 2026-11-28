export type CameraFacingMode = 'environment' | 'user';

export interface CameraErrorInfo {
  title: string;
  message: string;
  canRetry: boolean;
}

export function selectNextCameraFacingMode(current: CameraFacingMode): CameraFacingMode {
  return current === 'environment' ? 'user' : 'environment';
}

export function computeCameraCaptureDimensions(
  videoWidth: number,
  videoHeight: number,
  maxEdge = 1600,
): { width: number; height: number } {
  const safeMax = Math.max(320, Math.floor(maxEdge));
  const w = Number.isFinite(videoWidth) && videoWidth > 0 ? Math.floor(videoWidth) : 1280;
  const h = Number.isFinite(videoHeight) && videoHeight > 0 ? Math.floor(videoHeight) : 720;

  const longest = Math.max(w, h);
  if (longest <= safeMax) {
    return { width: w, height: h };
  }
  const scale = safeMax / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

export function buildCapturedLicenceFilename(
  prefix = 'driving-licence',
  mimeType = 'image/jpeg',
  timestampMs: number = Date.now(),
): string {
  const safePrefix =
    prefix
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'driving-licence';
  const ext = mimeType === 'image/png' ? 'png' : 'jpg';
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
  return `${safePrefix}-${stamp}.${ext}`;
}

export function classifyCameraError(error: unknown, isSecureContext = true): CameraErrorInfo {
  if (!isSecureContext) {
    return {
      title: 'Camera Requires HTTPS',
      message:
        'Live browser camera capture requires a secure HTTPS or localhost connection. Use the photo picker below to take or upload a photo.',
      canRetry: false,
    };
  }

  const errObj = error as { name?: string; message?: string } | null | undefined;
  const name = (errObj?.name ?? '').toLowerCase();
  const msg = (errObj?.message ?? '').toLowerCase();

  if (
    name === 'notallowederror' ||
    name === 'permissiondeniederror' ||
    name === 'securityerror' ||
    msg.includes('permission') ||
    msg.includes('denied')
  ) {
    return {
      title: 'Camera Permission Blocked',
      message:
        'Camera access was denied in your browser settings. Allow camera permission and retry, or use the photo upload fallback below.',
      canRetry: true,
    };
  }

  if (
    name === 'notfounderror' ||
    name === 'devicesnotfounderror' ||
    msg.includes('not found') ||
    msg.includes('no video')
  ) {
    return {
      title: 'No Camera Device Detected',
      message:
        'No active webcam or device camera was found on this device. You can still upload a photo file directly below.',
      canRetry: true,
    };
  }

  if (name === 'notreadableerror' || name === 'trackstarterror' || msg.includes('in use')) {
    return {
      title: 'Camera Currently In Use',
      message:
        'Another application or browser tab is currently using the camera. Close it and click Retry Camera, or upload a photo file.',
      canRetry: true,
    };
  }

  if (name === 'notsupportederror' || msg.includes('mediadevices')) {
    return {
      title: 'Live Camera Unavailable',
      message:
        'This browser environment does not expose live camera streaming. Use the device photo capture button below to take or pick a photo.',
      canRetry: false,
    };
  }

  return {
    title: 'Unable to Start Camera',
    message:
      errObj?.message && errObj.message.trim().length > 0
        ? errObj.message
        : 'Could not start the camera stream. Retry or upload an image file below.',
    canRetry: true,
  };
}
