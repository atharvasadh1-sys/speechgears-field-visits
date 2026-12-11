import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, X } from 'lucide-react';

/**
 * Live in-app camera. There is intentionally NO file/gallery input anywhere
 * in the app – the only way to get a photo is to capture a live frame here.
 */
export default function CameraCapture({ onCapture, onError, onCancel, busy }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facing, setFacing] = useState('environment');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      setReady(false);
      setError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        const msg = 'Camera is not available. Open the app over https:// in Chrome or Safari.';
        setError(msg); onError?.('camera_unsupported', msg); return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const v = videoRef.current;
        v.srcObject = stream;
        await v.play().catch(() => {});
      } catch (e) {
        const denied = e?.name === 'NotAllowedError' || e?.name === 'SecurityError';
        const msg = denied
          ? 'Camera permission was denied. Allow camera access for this site in your browser settings, then tap "Retry".'
          : `Could not start the camera (${e?.name || e?.message}).`;
        setError(msg);
        onError?.(denied ? 'camera_denied' : 'camera_error', msg);
      }
    }
    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing, attempt]);

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    onCapture(c);
  };

  return (
    <div className="overflow-hidden rounded-xl bg-black">
      <div className="relative aspect-[3/4] w-full sm:aspect-video">
        <video ref={videoRef} playsInline muted autoPlay onLoadedData={() => setReady(true)}
          className="absolute inset-0 h-full w-full object-cover" />
        {!ready && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-white/80">Starting camera…</div>
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
            <p>{error}</p>
            <button className="btn-teal" onClick={() => setAttempt((n) => n + 1)}><RefreshCw className="h-4 w-4" /> Retry</button>
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm font-medium text-white">
            Locking GPS & stamping photo…
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 bg-navy-900 px-4 py-3">
        <button onClick={onCancel} className="rounded-full p-2.5 text-white/80 hover:bg-white/10" aria-label="Close camera">
          <X className="h-6 w-6" />
        </button>
        <button onClick={capture} disabled={!ready || busy}
          className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-teal-500 text-white shadow-lg active:scale-95 disabled:opacity-40"
          aria-label="Capture photo">
          <Camera className="h-7 w-7" />
        </button>
        <button onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
          className="rounded-full p-2.5 text-white/80 hover:bg-white/10" aria-label="Switch camera">
          <RefreshCw className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
}
