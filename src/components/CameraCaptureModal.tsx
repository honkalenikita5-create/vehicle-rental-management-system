import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import { readFileAsBase64 } from '../lib/api.ts';
import {
  buildCapturedLicenceFilename,
  classifyCameraError,
  computeCameraCaptureDimensions,
  selectNextCameraFacingMode,
  type CameraErrorInfo,
  type CameraFacingMode,
} from '../shared/camera.ts';

export interface CameraCaptureResult {
  file: File;
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png';
  fileName: string;
}

interface CameraCaptureModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  filePrefix?: string;
  onClose: () => void;
  onConfirm: (result: CameraCaptureResult) => void;
}

export function CameraCaptureModal({
  open,
  title = 'Capture Driving Licence Photo',
  subtitle = 'Place your driving licence flat inside the frame in bright light with all text readable.',
  filePrefix = 'driving-licence',
  onClose,
  onConfirm,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<CameraFacingMode>('environment');
  const [starting, setStarting] = useState(false);
  const [streamReady, setStreamReady] = useState(false);
  const [cameraError, setCameraError] = useState<CameraErrorInfo | null>(null);
  const [captured, setCaptured] = useState<CameraCaptureResult | null>(null);
  const [capturing, setCapturing] = useState(false);

  const stopCameraStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamReady(false);
  }, []);

  const startCameraStream = useCallback(
    async (mode: CameraFacingMode) => {
      stopCameraStream();
      setCameraError(null);

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setCameraError(classifyCameraError(null, false));
        return;
      }

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraError(classifyCameraError({ name: 'NotSupportedError' }, true));
        return;
      }

      setStarting(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback without strict facingMode/resolution constraints for desktop webcams
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setStreamReady(true);
      } catch (err) {
        setCameraError(classifyCameraError(err, true));
      } finally {
        setStarting(false);
      }
    },
    [stopCameraStream],
  );

  useEffect(() => {
    if (!open) {
      stopCameraStream();
      setCaptured(null);
      setCameraError(null);
      return;
    }
    if (!captured) {
      void startCameraStream(facingMode);
    }
    return () => {
      stopCameraStream();
    };
  }, [open, facingMode, captured, startCameraStream, stopCameraStream]);

  if (!open) return null;

  const handleCapturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !streamReady) return;

    setCapturing(true);
    try {
      const { width, height } = computeCameraCaptureDimensions(
        video.videoWidth,
        video.videoHeight,
        1600,
      );
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize camera capture canvas.');
      }
      ctx.drawImage(video, 0, 0, width, height);

      const mimeType: 'image/jpeg' = 'image/jpeg';
      const dataUrl = canvas.toDataURL(mimeType, 0.92);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode captured photo.'))),
          mimeType,
          0.92,
        );
      });

      const fileName = buildCapturedLicenceFilename(filePrefix, mimeType);
      const file = new File([blob], fileName, { type: mimeType });

      stopCameraStream();
      setCaptured({ file, dataUrl, mimeType, fileName });
    } catch (err) {
      setCameraError(classifyCameraError(err, true));
    } finally {
      setCapturing(false);
    }
  };

  const handleRetake = () => {
    setCaptured(null);
    setCameraError(null);
  };

  const handleFallbackFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const rawMime = file.type.toLowerCase();
    const mimeType: 'image/jpeg' | 'image/png' =
      rawMime === 'image/png' ? 'image/png' : 'image/jpeg';

    try {
      const dataUrl = await readFileAsBase64(file);
      stopCameraStream();
      setCaptured({
        file,
        dataUrl,
        mimeType,
        fileName: file.name || buildCapturedLicenceFilename(filePrefix, mimeType),
      });
      setCameraError(null);
    } catch (err) {
      setCameraError(classifyCameraError(err, true));
    }
  };

  const handleConfirmCapture = () => {
    if (!captured) return;
    stopCameraStream();
    onConfirm(captured);
    onClose();
  };

  const handleClose = () => {
    stopCameraStream();
    setCaptured(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-capture-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h3 id="camera-capture-title" className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Camera className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>{title}</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close camera capture"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport / Captured Review */}
        <div className="p-5 space-y-4">
          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/jpeg,image/png,image/*"
            capture="environment"
            onChange={(e) => {
              void handleFallbackFilePick(e);
            }}
            className="sr-only"
          />

          {captured ? (
            <div className="space-y-3">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950 flex items-center justify-center max-h-[380px]">
                <img
                  src={captured.dataUrl}
                  alt="Captured driving licence preview"
                  className="w-full max-h-[380px] object-contain"
                />
              </div>
              <p className="text-xs text-slate-600 text-center">
                Verify that your photo, name, licence number, and validity dates are sharp and glare-free before confirming.
              </p>
            </div>
          ) : cameraError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-amber-950">{cameraError.title}</p>
                  <p className="text-xs text-amber-900 leading-relaxed">{cameraError.message}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {cameraError.canRetry && (
                  <button
                    type="button"
                    onClick={() => {
                      void startCameraStream(facingMode);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Retry Camera
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Take / Choose Photo File
                </button>
              </div>
            </div>
          ) : (
            <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-[16/10] flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              {/* Card Alignment Guide Overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
              >
                <div className="w-full max-w-md aspect-[1.586/1] border-2 border-dashed border-white/80 rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.38)] flex items-end justify-center pb-2.5">
                  <span className="px-2.5 py-0.5 text-[11px] font-medium bg-slate-950/75 text-white rounded">
                    Align Driving Licence within frame
                  </span>
                </div>
              </div>

              {starting && (
                <div className="absolute inset-0 bg-slate-950/70 flex items-center justify-center text-xs font-medium text-white">
                  Starting device camera...
                </div>
              )}
            </div>
          )}

          {/* Footer Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {captured ? (
              <>
                <button
                  type="button"
                  onClick={handleRetake}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retake Photo
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCapture}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Use Captured Photo
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={starting}
                    onClick={() => setFacingMode((m) => selectNextCameraFacingMode(m))}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <SwitchCamera className="w-3.5 h-3.5" aria-hidden="true" />
                    Switch Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => fallbackInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    Device Photo
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!streamReady || capturing || starting}
                    onClick={() => {
                      void handleCapturePhoto();
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    {capturing ? 'Capturing...' : 'Capture Photo'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
