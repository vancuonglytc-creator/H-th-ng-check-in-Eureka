import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Html5Qrcode,
  Html5QrcodeSupportedFormats,
  type CameraDevice,
} from 'html5-qrcode';
import { Camera, ImagePlus, RefreshCw, Search, VideoOff } from 'lucide-react';

interface QrCameraScannerProps {
  onCodeDetected: (code: string) => void;
  cooldownMs?: number;
  placeholder?: string;
  submitLabel?: string;
  helperText?: string;
}

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function supportsNativeBarcodeDetector(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window && !isIOSDevice();
}

function pickDefault1xCamera(devices: CameraDevice[]): string | null {
  if (!devices || devices.length === 0) return null;

  const backCams = devices.filter((d) =>
    /back|rear|environment|sau/i.test(d.label || '')
  );

  if (backCams.length > 0) {
    const standard1x = backCams.find(
      (d) => !/ultra|wide|0\.5|0,5|tele|macro|depth|dual|triple/i.test(d.label || '')
    );
    return (standard1x || backCams[0]).id;
  }

  const externalCam = devices.find((d) =>
    /usb|external|logitech|c920|c922|brio|hd pro|webcam/i.test(d.label || '')
  );
  return (externalCam || devices[0]).id;
}

export const QrCameraScanner: React.FC<QrCameraScannerProps> = ({
  onCodeDetected,
  cooldownMs = 2400,
  placeholder = 'Nhập mã thẻ (VD: E28001)...',
  submitLabel = 'Tra cứu',
  helperText = 'Đưa mã QR vào khung camera — hỗ trợ iPhone (iOS), Android và Webcam.',
}) => {
  const reactId = useId().replace(/:/g, '');
  const readerId = `qr-reader-${reactId}`;
  const fileReaderId = `qr-file-reader-${reactId}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastCodeRef = useRef<string>('');
  const lastTimeRef = useRef<number>(0);
  const onCodeDetectedRef = useRef(onCodeDetected);

  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string>('');
  const [fileScanNotice, setFileScanNotice] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [showCameraPicker, setShowCameraPicker] = useState<boolean>(false);

  useEffect(() => {
    onCodeDetectedRef.current = onCodeDetected;
  }, [onCodeDetected]);

  const configureLiveVideoElement = async () => {
    try {
      const container = document.getElementById(readerId);
      const videoElem = container?.querySelector('video');
      if (!videoElem) return;

      // Essential for iOS Safari / WKWebView inline playback
      videoElem.setAttribute('playsinline', 'true');
      videoElem.setAttribute('webkit-playsinline', 'true');
      videoElem.setAttribute('muted', 'true');
      videoElem.setAttribute('autoplay', 'true');
      videoElem.muted = true;
      void videoElem.play().catch(() => {});

      if (!videoElem.srcObject) return;
      const stream = videoElem.srcObject as MediaStream;
      const track = stream.getVideoTracks()[0];
      if (!track || typeof track.getCapabilities !== 'function') return;

      const caps = track.getCapabilities() as MediaTrackCapabilities & {
        zoom?: { min: number; max: number; step?: number };
        focusMode?: string[];
      };

      const advanced: Record<string, unknown>[] = [];
      if (caps.focusMode && caps.focusMode.includes('continuous')) {
        advanced.push({ focusMode: 'continuous' });
      }
      if (!isIOSDevice() && caps.zoom) {
        const targetZoom = Math.min(Math.max(1.0, caps.zoom.min), caps.zoom.max);
        advanced.push({ zoom: targetZoom });
      }
      if (advanced.length > 0) {
        await track.applyConstraints({
          advanced: advanced as MediaTrackConstraintSet[],
        });
      }
    } catch {
      // Optional camera constraints not supported on this device/browser
    }
  };

  const stopScannerSafe = async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    scannerRef.current = null;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore stop errors
    }
    try {
      instance.clear();
    } catch {
      // Ignore clear errors
    }
  };

  const createQrInstance = (): Html5Qrcode => {
    try {
      return new Html5Qrcode(readerId, {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: supportsNativeBarcodeDetector(),
        },
      });
    } catch {
      return new Html5Qrcode(readerId, false);
    }
  };

  const startScannerWith = async (
    cameraIdOrConfig: string | MediaTrackConstraints,
    isExplicitSelection = false
  ) => {
    setCameraState('starting');
    setCameraError('');
    await stopScannerSafe();

    const container = document.getElementById(readerId);
    if (!container) return;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraState('error');
      setCameraError(
        isIOSDevice()
          ? 'Trình duyệt hiện tại trên iPhone không hỗ trợ camera trực tiếp. Hãy mở đường link bằng Safari hoặc bấm nút "Chụp ảnh QR" bên dưới.'
          : 'Trình duyệt chưa hỗ trợ truy cập camera trực tiếp (cần HTTPS). Bạn có thể bấm "Chụp ảnh QR" hoặc nhập mã thẻ.'
      );
      return;
    }

    const ios = isIOSDevice();
    const fps = ios ? 12 : 18;

    const handleSuccess = (decodedText: string) => {
      const clean = String(decodedText || '').trim();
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

    // Build ordered attempts for maximum cross-platform reliability (iOS, Android, USB Webcams)
    type StartScanCfg = Parameters<Html5Qrcode['start']>[1];
    const attempts: Array<{
      target: string | MediaTrackConstraints;
      cfg: StartScanCfg;
    }> = [];

    // NOTE: Omitting `qrbox` scans the full 100% video frame, eliminating iOS Safari
    // object-fit:cover & portrait orientation crop-coordinate mismatches.
    if (typeof cameraIdOrConfig === 'string') {
      attempts.push({
        target: cameraIdOrConfig,
        cfg: { fps, disableFlip: false },
      });
      if (!isExplicitSelection) {
        attempts.push({
          target: { facingMode: 'environment' },
          cfg: {
            fps,
            disableFlip: false,
            videoConstraints: {
              facingMode: 'environment',
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
        });
        attempts.push({
          target: { facingMode: 'environment' },
          cfg: { fps, disableFlip: false },
        });
        attempts.push({
          target: { facingMode: 'user' },
          cfg: { fps, disableFlip: false },
        });
      }
    } else {
      attempts.push({
        target: cameraIdOrConfig,
        cfg: {
          fps,
          disableFlip: false,
          videoConstraints: {
            ...cameraIdOrConfig,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
      });
      attempts.push({
        target: cameraIdOrConfig,
        cfg: { fps, disableFlip: false },
      });
      if (!isExplicitSelection) {
        attempts.push({
          target: { facingMode: 'user' },
          cfg: { fps, disableFlip: false },
        });
      }
    }

    let lastErr: unknown = null;

    for (const attempt of attempts) {
      const qr = createQrInstance();
      scannerRef.current = qr;
      try {
        await qr.start(attempt.target, attempt.cfg, handleSuccess, undefined);
        setCameraState('active');
        window.setTimeout(() => {
          void configureLiveVideoElement();
        }, 250);
        return;
      } catch (err) {
        lastErr = err;
        await stopScannerSafe();
      }
    }

    setCameraState('error');
    const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || '');
    if (/NotAllowedError|Permission/i.test(rawMsg)) {
      setCameraError(
        ios
          ? 'iPhone chưa cấp quyền Camera cho trình duyệt. Vào Cài đặt → Safari → Camera → Cho phép, hoặc bấm "Chụp ảnh QR" bên dưới.'
          : 'Bạn chưa cấp quyền truy cập Camera. Vui lòng cho phép quyền Camera rồi bấm Thử bật lại.'
      );
    } else {
      setCameraError(
        ios
          ? 'Không mở được camera trực tiếp trên iPhone (nếu mở qua Zalo/Messenger, hãy mở bằng Safari hoặc dùng nút "Chụp ảnh QR" bên dưới).'
          : rawMsg || 'Không thể khởi động camera. Bạn có thể bấm "Chụp ảnh QR" hoặc nhập mã thẻ.'
      );
    }
  };

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      // On iOS Safari/Chrome/WebKit, ALWAYS start directly with { facingMode: 'environment' }
      // instead of calling getCameras() first (which often fails or picks wrong lens on iPhone).
      if (isIOSDevice()) {
        await startScannerWith({ facingMode: 'environment' }, false);
        if (cancelled) return;
        try {
          const devicesAfter = await Html5Qrcode.getCameras();
          if (!cancelled && devicesAfter.length > 0) {
            setCameras(devicesAfter);
          }
        } catch {
          // Ignore camera list error on iOS
        }
        return;
      }

      // On Android & Desktop: enumerate cameras to auto-pick rear 1x or external USB webcam
      try {
        const devices = await Html5Qrcode.getCameras();
        if (cancelled) return;
        setCameras(devices);
        const preferredId = pickDefault1xCamera(devices);
        if (preferredId) {
          setSelectedCameraId(preferredId);
          await startScannerWith(preferredId, false);
        } else {
          await startScannerWith({ facingMode: 'environment' }, false);
        }
      } catch {
        if (cancelled) return;
        await startScannerWith({ facingMode: 'environment' }, false);
        try {
          const devicesAfter = await Html5Qrcode.getCameras();
          if (!cancelled && devicesAfter.length > 0) {
            setCameras(devicesAfter);
            const preferredId = pickDefault1xCamera(devicesAfter);
            if (preferredId) setSelectedCameraId(preferredId);
          }
        } catch {
          // Ignore
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      void stopScannerSafe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readerId]);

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
    if (!nextId) {
      await startScannerWith({ facingMode: 'environment' }, false);
    } else {
      await startScannerWith(nextId, true);
    }
  };

  const handleRestart = async () => {
    if (selectedCameraId && !isIOSDevice()) {
      await startScannerWith(selectedCameraId, false);
    } else {
      await startScannerWith({ facingMode: 'environment' }, false);
    }
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFileScanNotice('Đang đọc mã QR từ ảnh...');
    let helperQr: Html5Qrcode | null = null;
    try {
      helperQr = new Html5Qrcode(fileReaderId, false);
      const decoded = await helperQr.scanFile(file, false);
      const clean = String(decoded || '').trim();
      if (clean) {
        setFileScanNotice('');
        onCodeDetectedRef.current(clean);
      } else {
        setFileScanNotice('Không đọc được mã QR trong ảnh. Vui lòng chụp rõ và gần hơn.');
      }
    } catch {
      setFileScanNotice('Không nhận diện được mã QR trong ảnh. Hãy chụp rõ nét mã QR trên thẻ.');
    } finally {
      try {
        helperQr?.clear();
      } catch {
        // Ignore
      }
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4">
      {/* Hidden container for photo QR decoding */}
      <div id={fileReaderId} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handlePhotoFileChange(e)}
        className="hidden"
      />

      {/* Camera Viewport */}
      <div className="relative overflow-hidden rounded-xl bg-slate-950 aspect-[4/3] sm:aspect-square max-h-[240px] sm:max-h-[340px] mx-auto w-full flex items-center justify-center">
        <div id={readerId} className="qr-reader-container w-full h-full" />

        {/* Subtle full-frame visual guide corners (does not restrict full-frame decoding) */}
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
                Chụp ảnh QR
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
            title="Chụp ảnh thẻ QR bằng camera gốc (dùng khi trình duyệt chặn camera)"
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
              <option key={cam.id} value={cam.id}>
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
