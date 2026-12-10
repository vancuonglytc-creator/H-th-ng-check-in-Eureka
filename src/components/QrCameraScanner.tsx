import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ImagePlus, RefreshCw, Search, VideoOff } from 'lucide-react';

interface QrCameraScannerProps {
  onCodeDetected: (code: string) => void;
  cooldownMs?: number;
  placeholder?: string;
  submitLabel?: string;
  helperText?: string;
}

interface CameraOption {
  deviceId: string;
  label: string;
}

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function createNativeBarcodeDetector(): NativeBarcodeDetector | null {
  if (typeof window === 'undefined' || isIOSDevice()) return null;
  const Win = window as unknown as {
    BarcodeDetector?: new (opts: { formats: string[] }) => NativeBarcodeDetector;
  };
  if (typeof Win.BarcodeDetector !== 'function') return null;
  try {
    return new Win.BarcodeDetector({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

function decodeCanvasWithJsQR(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): string | null {
  try {
    const decodeFn =
      typeof jsQR === 'function'
        ? jsQR
        : (jsQR as unknown as { default?: typeof jsQR }).default;
    if (typeof decodeFn !== 'function') return null;
    const imgData = ctx.getImageData(0, 0, width, height);
    const result = decodeFn(imgData.data, width, height, {
      inversionAttempts: 'attemptBoth',
    });
    const text = result?.data ? String(result.data).trim() : '';
    return text || null;
  } catch {
    return null;
  }
}

async function decodeImageFileWithJsQR(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không tải được ảnh'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return null;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    // Try full image at 1200px, then 720px, then center 70% crop at 1000px
    const passes: Array<{ maxDim: number; cropRatio: number }> = [
      { maxDim: 1200, cropRatio: 1 },
      { maxDim: 720, cropRatio: 1 },
      { maxDim: 1000, cropRatio: 0.7 },
    ];

    const detector = createNativeBarcodeDetector();

    for (const pass of passes) {
      const srcW = Math.round(natW * pass.cropRatio);
      const srcH = Math.round(natH * pass.cropRatio);
      const srcX = Math.round((natW - srcW) / 2);
      const srcY = Math.round((natH - srcH) / 2);

      const scale = Math.min(1, pass.maxDim / Math.max(srcW, srcH));
      const dstW = Math.max(1, Math.round(srcW * scale));
      const dstH = Math.max(1, Math.round(srcH * scale));

      canvas.width = dstW;
      canvas.height = dstH;
      ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, dstW, dstH);

      if (detector) {
        try {
          const hits = await detector.detect(canvas);
          const raw = hits?.[0]?.rawValue ? String(hits[0].rawValue).trim() : '';
          if (raw) return raw;
        } catch {
          // Fallback to jsQR
        }
      }

      const decoded = decodeCanvasWithJsQR(ctx, dstW, dstH);
      if (decoded) return decoded;
    }

    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const QrCameraScanner: React.FC<QrCameraScannerProps> = ({
  onCodeDetected,
  cooldownMs = 2400,
  placeholder = 'Nhập mã thẻ (VD: E28001)...',
  submitLabel = 'Tra cứu',
  helperText = 'Đưa mã QR vào khung camera — hỗ trợ iPhone (iOS), Android và Webcam.',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const sessionTokenRef = useRef<number>(0);
  const detectorRef = useRef<NativeBarcodeDetector | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const lastCodeRef = useRef<string>('');
  const lastTimeRef = useRef<number>(0);
  const onCodeDetectedRef = useRef(onCodeDetected);

  const [cameras, setCameras] = useState<CameraOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string>('');
  const [fileScanNotice, setFileScanNotice] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [showCameraPicker, setShowCameraPicker] = useState<boolean>(false);

  useEffect(() => {
    onCodeDetectedRef.current = onCodeDetected;
  }, [onCodeDetected]);

  const stopCamera = () => {
    sessionTokenRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        // Ignore
      }
      video.srcObject = null;
    }
  };

  const emitCode = (raw: string) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    const now = Date.now();
    if (clean === lastCodeRef.current && now - lastTimeRef.current < cooldownMs) {
      return;
    }
    lastCodeRef.current = clean;
    lastTimeRef.current = now;
    setFileScanNotice('');
    onCodeDetectedRef.current(clean);
  };

  const refreshCameraList = async (activeTrack?: MediaStreamTrack) => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all
        .filter((d) => d.kind === 'videoinput' && d.deviceId)
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }));
      setCameras(videoInputs);

      const activeId = activeTrack?.getSettings?.().deviceId;
      if (activeId) {
        setSelectedCameraId(activeId);
      }
    } catch {
      // Optional enumeration failure
    }
  };

  const applyOptionalTrackTuning = async (track: MediaStreamTrack) => {
    try {
      if (typeof track.getCapabilities !== 'function') return;
      const caps = track.getCapabilities() as MediaTrackCapabilities & {
        focusMode?: string[];
      };
      if (caps.focusMode && caps.focusMode.includes('continuous')) {
        await track.applyConstraints({
          advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
        });
      }
    } catch {
      // Ignore unsupported constraints
    }
  };

  const startScanLoop = (token: number) => {
    if (!canvasRef.current) {
      canvasRef.current = document.createElement('canvas');
    }
    if (!detectorRef.current) {
      detectorRef.current = createNativeBarcodeDetector();
    }

    let frameTick = 0;

    const tick = async () => {
      if (sessionTokenRef.current !== token) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (
        video &&
        canvas &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        let found: string | null = null;

        // 1) Fast hardware-accelerated BarcodeDetector on supported Android/Desktop Chromium
        if (detectorRef.current) {
          try {
            const hits = await detectorRef.current.detect(video);
            if (hits && hits.length > 0 && hits[0].rawValue) {
              found = String(hits[0].rawValue).trim();
            }
          } catch {
            // Disable broken native detector and rely cleanly on jsQR
            detectorRef.current = null;
          }
        }

        // 2) Universal pure-JS jsQR decoder (works on iOS Safari, iOS Chrome, Firefox, Android, Desktop)
        if (!found && sessionTokenRef.current === token) {
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            const vw = video.videoWidth;
            const vh = video.videoHeight;

            // Alternate between full-frame scan and center 65% sharp crop (helps small/distant QR on 4K sensors)
            const useCenterCrop = frameTick % 3 === 2;
            const srcW = useCenterCrop ? Math.round(vw * 0.65) : vw;
            const srcH = useCenterCrop ? Math.round(vh * 0.65) : vh;
            const srcX = Math.round((vw - srcW) / 2);
            const srcY = Math.round((vh - srcH) / 2);

            const maxDim = 640;
            const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
            const dstW = Math.max(1, Math.round(srcW * scale));
            const dstH = Math.max(1, Math.round(srcH * scale));

            if (canvas.width !== dstW || canvas.height !== dstH) {
              canvas.width = dstW;
              canvas.height = dstH;
            }
            ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, dstW, dstH);
            found = decodeCanvasWithJsQR(ctx, dstW, dstH);
          }
        }

        frameTick += 1;

        if (found && sessionTokenRef.current === token) {
          emitCode(found);
        }
      }

      if (sessionTokenRef.current === token) {
        timerRef.current = window.setTimeout(() => {
          void tick();
        }, 110);
      }
    };

    timerRef.current = window.setTimeout(() => {
      void tick();
    }, 150);
  };

  const startCamera = async (explicitDeviceId = '') => {
    stopCamera();
    const token = sessionTokenRef.current;

    setCameraState('starting');
    setCameraError('');

    const ios = isIOSDevice();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraState('error');
      setCameraError(
        ios
          ? 'Trình duyệt trên iPhone không hỗ trợ camera trực tiếp. Hãy mở đường link bằng Safari hoặc bấm nút "Chụp QR" bên dưới.'
          : 'Trình duyệt chưa hỗ trợ truy cập camera trực tiếp (cần HTTPS). Bạn có thể bấm "Chụp QR" hoặc nhập mã thẻ.'
      );
      return;
    }

    const constraintAttempts: MediaStreamConstraints[] = explicitDeviceId
      ? [
          {
            video: {
              deviceId: { exact: explicitDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          },
          { video: { deviceId: { exact: explicitDeviceId } }, audio: false },
          { video: true, audio: false },
        ]
      : [
          {
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          },
          { video: { facingMode: 'environment' }, audio: false },
          { video: true, audio: false },
        ];

    let stream: MediaStream | null = null;
    let lastErr: unknown = null;

    for (const constraints of constraintAttempts) {
      if (sessionTokenRef.current !== token) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        break;
      } catch (err) {
        lastErr = err;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          break;
        }
      }
    }

    if (sessionTokenRef.current !== token) {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      return;
    }

    if (!stream) {
      setCameraState('error');
      const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || '');
      const errName = lastErr instanceof DOMException ? lastErr.name : '';
      if (errName === 'NotAllowedError' || /NotAllowedError|Permission/i.test(rawMsg)) {
        setCameraError(
          ios
            ? 'iPhone chưa cấp quyền Camera cho trình duyệt. Vào Cài đặt → Safari → Camera → Cho phép, hoặc bấm "Chụp QR" bên dưới.'
            : 'Bạn chưa cấp quyền truy cập Camera. Vui lòng cho phép quyền Camera rồi bấm Thử lại.'
        );
      } else {
        setCameraError(
          ios
            ? 'Không mở được camera trực tiếp trên iPhone (nếu mở trong Zalo/Messenger, hãy mở bằng Safari hoặc dùng nút "Chụp QR").'
            : rawMsg || 'Không thể khởi động camera. Bạn có thể bấm "Chụp QR" hoặc nhập mã thẻ.'
        );
      }
      return;
    }

    streamRef.current = stream;
    const video = videoRef.current;

    if (!video) {
      stopCamera();
      return;
    }

    // Critical attributes for iOS Safari / Chrome / WKWebView inline video playback
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.muted = true;
    video.autoplay = true;
    video.srcObject = stream;

    try {
      await new Promise<void>((resolve) => {
        if (video.readyState >= 2) {
          resolve();
          return;
        }
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          video.removeEventListener('loadedmetadata', finish);
          video.removeEventListener('canplay', finish);
          resolve();
        };
        video.addEventListener('loadedmetadata', finish, { once: true });
        video.addEventListener('canplay', finish, { once: true });
        window.setTimeout(finish, 1800);
      });

      if (sessionTokenRef.current !== token) return;
      await video.play().catch(() => {});
    } catch {
      // Proceed to loop — Safari sometimes starts playback automatically via autoplay+muted
    }

    if (sessionTokenRef.current !== token) return;

    setCameraState('active');
    const track = stream.getVideoTracks()[0];
    if (track) {
      void applyOptionalTrackTuning(track);
      void refreshCameraList(track);
    }

    startScanLoop(token);
  };

  useEffect(() => {
    void startCamera('');
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    setFileScanNotice('');
    onCodeDetected(cleaned);
    setManualCode('');
  };

  const handleCameraChange = async (nextId: string) => {
    setSelectedCameraId(nextId);
    await startCamera(nextId);
  };

  const handleRestart = async () => {
    await startCamera(selectedCameraId);
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFileScanNotice('Đang đọc mã QR từ ảnh...');
    try {
      const decoded = await decodeImageFileWithJsQR(file);
      if (decoded) {
        setFileScanNotice('');
        onCodeDetectedRef.current(decoded);
      } else {
        setFileScanNotice('Không nhận diện được mã QR trong ảnh. Hãy chụp gần và rõ nét hơn.');
      }
    } catch {
      setFileScanNotice('Không đọc được ảnh vừa chụp. Vui lòng thử lại.');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handlePhotoFileChange(e)}
        className="hidden"
      />

      {/* Live WebRTC Camera Viewport */}
      <div className="relative overflow-hidden rounded-xl bg-slate-950 aspect-[4/3] sm:aspect-square max-h-[250px] sm:max-h-[340px] mx-auto w-full flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="w-full h-full object-cover"
        />

        {/* Visual framing guide corners (decoding scans both full frame and center crop) */}
        {cameraState === 'active' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="relative w-44 h-44 sm:w-52 sm:h-52">
              <span className="absolute top-0 left-0 w-6 h-6 border-t-3 border-l-3 border-white/90 rounded-tl-lg" />
              <span className="absolute top-0 right-0 w-6 h-6 border-t-3 border-r-3 border-white/90 rounded-tr-lg" />
              <span className="absolute bottom-0 left-0 w-6 h-6 border-b-3 border-l-3 border-white/90 rounded-bl-lg" />
              <span className="absolute bottom-0 right-0 w-6 h-6 border-b-3 border-r-3 border-white/90 rounded-br-lg" />
            </div>
          </div>
        )}

        {cameraState === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/85 text-white px-5 text-center">
            <Camera className="w-7 h-7 text-sky-400 mb-2" />
            <p className="text-xs sm:text-sm font-medium">Đang mở camera quét QR...</p>
            <p className="text-[11px] text-slate-400 mt-1">
              Vui lòng chọn “Cho phép” nếu thiết bị hỏi quyền camera.
            </p>
          </div>
        )}

        {cameraState === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-white px-4 text-center">
            <VideoOff className="w-8 h-8 text-amber-400 mb-2" />
            <p className="text-sm font-semibold">Không mở được camera trực tiếp</p>
            <p className="text-xs text-slate-300 mt-1 max-w-xs leading-relaxed">
              {cameraError}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Thử lại
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                Chụp QR
              </button>
            </div>
          </div>
        )}
      </div>

      {fileScanNotice && (
        <div className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
          {fileScanNotice}
        </div>
      )}

      {/* Compact Utility Bar: Photo QR Fallback + Camera Switcher + Restart */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <p className="leading-snug text-[11px] sm:text-xs flex-1 min-w-[140px]">{helperText}</p>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 text-slate-700 hover:text-[#0B3D78] font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            title="Chụp ảnh thẻ QR bằng camera gốc"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            Chụp QR
          </button>
          {cameras.length > 1 && (
            <button
              type="button"
              onClick={() => setShowCameraPicker((prev) => !prev)}
              className="text-slate-600 hover:text-[#0B3D78] font-medium px-2 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              {showCameraPicker ? 'Ẩn cam' : 'Đổi cam'}
            </button>
          )}
          <button
            type="button"
            onClick={handleRestart}
            title="Khởi động lại camera"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showCameraPicker && cameras.length > 1 && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-100">
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Chọn camera (Camera sau / Trước / Webcam rời):
          </label>
          <select
            value={selectedCameraId}
            onChange={(e) => void handleCameraChange(e.target.value)}
            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B3D78]/20 focus:border-[#0B3D78]"
          >
            <option value="">Tự động (Camera sau 1x)</option>
            {cameras.map((cam, index) => (
              <option key={cam.deviceId} value={cam.deviceId}>
                {cam.label || `Camera ${index + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Manual Card Code Fallback */}
      <form onSubmit={handleManualSubmit} className="mt-2.5 pt-2.5 border-t border-slate-100 flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={placeholder}
            className="w-full pl-9 pr-3 py-2 min-h-[42px] text-sm font-mono font-semibold uppercase tracking-wide border border-slate-200 rounded-xl bg-slate-50 text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B3D78]/20 focus:border-[#0B3D78] transition-colors"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 min-h-[42px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {submitLabel}
        </button>
      </form>
    </div>
  );
};
