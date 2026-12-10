import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Html5Qrcode,
  Html5QrcodeSupportedFormats,
  type CameraDevice,
} from 'html5-qrcode';
import { Camera, RefreshCw, Search, VideoOff } from 'lucide-react';

interface QrCameraScannerProps {
  onCodeDetected: (code: string) => void;
  cooldownMs?: number;
  placeholder?: string;
  submitLabel?: string;
  helperText?: string;
}

function pickDefault1xCamera(devices: CameraDevice[]): string | null {
  if (!devices || devices.length === 0) return null;

  // Prefer rear / back cameras on mobile phones
  const backCams = devices.filter((d) =>
    /back|rear|environment|sau/i.test(d.label || '')
  );

  if (backCams.length > 0) {
    // Pick standard 1x narrow/main rear lens (exclude ultra-wide, 0.5x, tele, macro, depth)
    const standard1x = backCams.find(
      (d) => !/ultra|wide|0\.5|0,5|tele|macro|depth|dual|triple/i.test(d.label || '')
    );
    return (standard1x || backCams[0]).id;
  }

  // On desktop/laptop: prefer external USB webcam if present, otherwise default webcam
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
  helperText = 'Đưa mã QR trên thẻ vào khung vuông — hệ thống tự động nhận diện bằng camera mặc định 1x.',
}) => {
  const reactId = useId().replace(/:/g, '');
  const readerId = `qr-reader-${reactId}`;

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastCodeRef = useRef<string>('');
  const lastTimeRef = useRef<number>(0);
  const onCodeDetectedRef = useRef(onCodeDetected);

  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string>('');
  const [manualCode, setManualCode] = useState<string>('');
  const [showCameraPicker, setShowCameraPicker] = useState<boolean>(false);

  useEffect(() => {
    onCodeDetectedRef.current = onCodeDetected;
  }, [onCodeDetected]);

  const enforceZoom1x = async () => {
    try {
      const container = document.getElementById(readerId);
      const videoElem = container?.querySelector('video');
      if (!videoElem || !videoElem.srcObject) return;
      const stream = videoElem.srcObject as MediaStream;
      const track = stream.getVideoTracks()[0];
      if (!track || typeof track.getCapabilities !== 'function') return;
      const caps = track.getCapabilities() as MediaTrackCapabilities & {
        zoom?: { min: number; max: number; step?: number };
      };
      if (caps.zoom) {
        const targetZoom = Math.min(Math.max(1.0, caps.zoom.min), caps.zoom.max);
        await track.applyConstraints({
          advanced: [{ zoom: targetZoom } as MediaTrackConstraintSet],
        });
      }
    } catch {
      // Zoom constraint not supported by this browser/camera
    }
  };

  const stopScannerSafe = async () => {
    const instance = scannerRef.current;
    if (!instance) return;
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

  const startScannerWith = async (cameraIdOrConfig: string | MediaTrackConstraints) => {
    setCameraState('starting');
    setCameraError('');
    await stopScannerSafe();

    const container = document.getElementById(readerId);
    if (!container) return;

    const qr = new Html5Qrcode(readerId, {
      verbose: false,
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      experimentalFeatures: {
        useBarCodeDetectorIfSupported: true,
      },
    });
    scannerRef.current = qr;

    const config = {
      fps: 20,
      qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
        const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
        const size = Math.max(140, Math.min(240, Math.floor(minEdge * 0.78)));
        return { width: size, height: size };
      },
    };

    const handleSuccess = (decodedText: string) => {
      const clean = String(decodedText || '').trim();
      if (!clean) return;
      const now = Date.now();
      if (clean === lastCodeRef.current && now - lastTimeRef.current < cooldownMs) {
        return;
      }
      lastCodeRef.current = clean;
      lastTimeRef.current = now;
      onCodeDetectedRef.current(clean);
    };

    try {
      await qr.start(cameraIdOrConfig, config, handleSuccess, undefined);
      setCameraState('active');
      window.setTimeout(() => {
        void enforceZoom1x();
      }, 350);
    } catch (err) {
      // Fallback to generic environment or user camera if exact ID failed
      if (typeof cameraIdOrConfig === 'string') {
        try {
          await qr.start({ facingMode: 'environment' }, config, handleSuccess, undefined);
          setCameraState('active');
          window.setTimeout(() => {
            void enforceZoom1x();
          }, 350);
          return;
        } catch {
          try {
            await qr.start({ facingMode: 'user' }, config, handleSuccess, undefined);
            setCameraState('active');
            return;
          } catch (fallbackErr) {
            setCameraState('error');
            setCameraError(
              fallbackErr instanceof Error
                ? fallbackErr.message
                : 'Không thể khởi động camera. Vui lòng cấp quyền truy cập camera hoặc nhập mã thẻ thủ công.'
            );
            return;
          }
        }
      }
      setCameraState('error');
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Không thể khởi động camera. Vui lòng kiểm tra quyền truy cập camera.'
      );
    }
  };

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      try {
        const devices = await Html5Qrcode.getCameras();
        if (cancelled) return;
        setCameras(devices);
        const preferredId = pickDefault1xCamera(devices);
        if (preferredId) {
          setSelectedCameraId(preferredId);
          await startScannerWith(preferredId);
        } else {
          await startScannerWith({ facingMode: 'environment' });
        }
      } catch {
        if (cancelled) return;
        // Try starting directly with facingMode environment to trigger permission prompt
        await startScannerWith({ facingMode: 'environment' });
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
    onCodeDetected(cleaned);
    setManualCode('');
  };

  const handleCameraChange = async (nextId: string) => {
    setSelectedCameraId(nextId);
    await startScannerWith(nextId || { facingMode: 'environment' });
  };

  const handleRestart = async () => {
    await startScannerWith(selectedCameraId || { facingMode: 'environment' });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4">
      {/* Camera Viewport */}
      <div className="relative overflow-hidden rounded-xl bg-slate-950 aspect-[4/3] sm:aspect-square max-h-[220px] sm:max-h-[340px] mx-auto w-full flex items-center justify-center">
        <div id={readerId} className="qr-reader-container w-full h-full" />

        {cameraState === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/85 text-white px-6 text-center">
            <Camera className="w-8 h-8 text-sky-400 mb-3" />
            <p className="text-sm font-medium">Đang mở camera mặc định (góc 1x)...</p>
            <p className="text-xs text-slate-400 mt-1">
              Vui lòng cho phép trình duyệt truy cập camera nếu có hộp thoại xác nhận.
            </p>
          </div>
        )}

        {cameraState === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-white px-6 text-center">
            <VideoOff className="w-9 h-9 text-amber-400 mb-3" />
            <p className="text-sm font-semibold">Không kết nối được camera</p>
            <p className="text-xs text-slate-300 mt-1.5 max-w-xs leading-relaxed">
              {cameraError ||
                'Thiết bị chưa có camera hoặc chưa cấp quyền. Bạn có thể thử bật lại hoặc nhập mã thẻ bên dưới.'}
            </p>
            <button
              type="button"
              onClick={handleRestart}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors min-h-[44px] whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Thử bật lại camera
            </button>
          </div>
        )}
      </div>

      {/* Subtle Helper + Optional Camera Switcher */}
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-500">
        <p className="leading-snug">{helperText}</p>
        <div className="flex items-center gap-2 shrink-0">
          {cameras.length > 1 && (
            <button
              type="button"
              onClick={() => setShowCameraPicker((prev) => !prev)}
              className="text-slate-600 hover:text-[#0B3D78] font-medium px-2 py-1.5 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              {showCameraPicker ? 'Ẩn chọn cam' : 'Đổi camera'}
            </button>
          )}
          <button
            type="button"
            onClick={handleRestart}
            title="Khởi động lại camera"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showCameraPicker && cameras.length > 1 && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-100">
          <label className="block text-xs font-medium text-slate-600 mb-1.5">
            Chọn nguồn camera khác (Camera rời / Webcam):
          </label>
          <select
            value={selectedCameraId}
            onChange={(e) => void handleCameraChange(e.target.value)}
            className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0B3D78]/20 focus:border-[#0B3D78]"
          >
            {cameras.map((cam, index) => (
              <option key={cam.id} value={cam.id}>
                {cam.label || `Camera ${index + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Manual Card Code Fallback */}
      <form onSubmit={handleManualSubmit} className="mt-3 pt-3 border-t border-slate-100 flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={placeholder}
            className="w-full pl-10 pr-3.5 py-2.5 min-h-[44px] text-sm font-mono font-semibold uppercase tracking-wide border border-slate-200 rounded-xl bg-slate-50 text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B3D78]/20 focus:border-[#0B3D78] transition-colors"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {submitLabel}
        </button>
      </form>
    </div>
  );
};
