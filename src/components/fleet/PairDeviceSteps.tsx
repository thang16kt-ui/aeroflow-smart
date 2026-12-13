import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Search,
  Wifi,
  WifiHigh,
  WifiLow,
} from 'lucide-react';
import { isValidWifiPassword, mdnsAddress, parsePairingCode, subnetHosts } from '../../services/pairing';
import { fetchBoardId } from '../../services/deviceTransport';

interface PairDeviceStepsProps {
  existingIds: string[];
  demoId: string;
  /** address = địa chỉ máy thật trong Wi-Fi nhà; không có = máy mẫu mô phỏng. */
  onPaired: (deviceId: string, address?: string) => void;
}

type Step = 'scan' | 'wifi' | 'joining';

type BarcodeDetectorCtor = new (opts: { formats: string[] }) => {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};

const STEP_INFO: Record<Step, { n: number; label: string }> = {
  scan: { n: 1, label: 'Quét mã QR trên máy' },
  wifi: { n: 2, label: 'Nhập Wi-Fi nhà bạn' },
  joining: { n: 2, label: 'Đang kết nối máy' },
};

const SCAN_BATCH = 32;
const FIND_ATTEMPTS = 3; // máy cần vài giây để vào Wi-Fi, nên tìm lại vài lần
const FIND_RETRY_MS = 5000;
// shortcut: trang web không gửi được Wi-Fi cho máy thật (cần app điện thoại dùng ESP-Touch/SmartConfig),
// nên 2 bước đầu khi kết nối là mô phỏng; bước tìm máy trong Wi-Fi nhà là thật.
/** Wi-Fi quanh nhà, do máy tính chạy ứng dụng dò thật (tools/wifi-scan.mjs). */
interface NearbyWifi {
  ssid: string;
  /** Độ mạnh sóng 0–100 */
  signal: number;
  locked: boolean;
  only5g: boolean;
}
type ScanError = '' | 'unsupported' | 'location_off' | 'failed';
const bars = (signal: number) => (signal >= 67 ? 3 : signal >= 34 ? 2 : 1);
const SIGNAL_ICON = { 3: Wifi, 2: WifiHigh, 1: WifiLow } as const;
const SIGNAL_TEXT = { 3: 'Sóng mạnh', 2: 'Sóng vừa', 1: 'Sóng yếu' } as const;
const SCAN_ERROR_TEXT: Record<Exclude<ScanError, ''>, string> = {
  location_off:
    'Máy tính cần bật Vị trí (Cài đặt Windows > Quyền riêng tư > Vị trí) mới dò được Wi-Fi. Bật xong bấm Dò lại.',
  unsupported: 'Máy đang chạy ứng dụng không dò được Wi-Fi. Chọn "Mạng khác..." để gõ tên.',
  failed: 'Chưa dò được Wi-Fi. Bấm Dò lại hoặc chọn "Mạng khác..." để gõ tên.',
};

const JOIN_STAGES = ['Gửi Wi-Fi cho máy', 'Máy đang vào Wi-Fi nhà', 'Tìm máy trong Wi-Fi nhà'];

export const StepBar: React.FC<{ n: number; label: string }> = ({ n, label }) => (
  <div>
    <div className="flex gap-1.5" aria-hidden="true">
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={`h-1.5 flex-1 rounded-full ${i <= n ? 'bg-sky-600' : 'bg-slate-200 dark:bg-slate-700'}`}
        />
      ))}
    </div>
    <p className="mt-2 text-xs font-bold text-slate-500 dark:text-slate-400">
      Bước {n}/3 · <span className="text-slate-900 dark:text-white">{label}</span>
    </p>
  </div>
);

const primaryBtn =
  'flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-45';
const secondaryBtn =
  'flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800';
const inputCls =
  'min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

export const PairDeviceSteps: React.FC<PairDeviceStepsProps> = ({ existingIds, demoId, onPaired }) => {
  const [step, setStep] = useState<Step>('scan');
  const [foundId, setFoundId] = useState('');
  const [typedCode, setTypedCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [selectedWifi, setSelectedWifi] = useState(''); // tên mạng, '__other' = gõ tay
  const [otherSsid, setOtherSsid] = useState('');
  const [scanningWifi, setScanningWifi] = useState(false);
  const [networks, setNetworks] = useState<NearbyWifi[]>([]);
  const [scanError, setScanError] = useState<ScanError>('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [joinStage, setJoinStage] = useState(0);
  const [findProgress, setFindProgress] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [manualAddress, setManualAddress] = useState('');

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timersRef = useRef<number[]>([]);
  const aliveRef = useRef(true);

  const canScanInApp =
    typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

  const later = (fn: () => void, ms: number) => {
    timersRef.current.push(window.setTimeout(fn, ms));
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOn(false);
  };

  useEffect(() => {
    aliveRef.current = true; // StrictMode gỡ rồi gắn lại component, nên phải bật lại ở đây
    return () => {
      aliveRef.current = false;
      timersRef.current.forEach((t) => window.clearTimeout(t));
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const acceptCode = (raw: string, demo = false) => {
    const id = parsePairingCode(raw);
    if (!id) {
      setCodeError('Mã này không phải của máy AeroFlow. Kiểm tra lại mã in dưới QR.');
      return;
    }
    stopCamera();
    setCodeError('');
    setFoundId(id);
    setIsDemo(demo);
    setStep('wifi');
    void scanWifi();
  };

  const startCamera = async () => {
    setCodeError('');
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      setCameraOn(true);
    } catch {
      setCodeError('Không mở được camera. Hãy cho phép dùng camera, hoặc gõ mã in dưới QR.');
    }
  };

  useEffect(() => {
    if (!cameraOn) return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    void video.play().catch(() => {});
    const Detector = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
    const detector = new Detector({ formats: ['qr_code'] });
    let busy = false;
    const id = window.setInterval(async () => {
      if (busy || video.readyState < 2) return;
      busy = true;
      try {
        const raw = (await detector.detect(video))[0]?.rawValue;
        if (raw) acceptCode(raw);
      } catch {
        // Bỏ qua khung hình không đọc được, thử lại ở lần sau.
      } finally {
        busy = false;
      }
    }, 300);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn]);

  const wait = (ms: number) => new Promise<void>((resolve) => later(resolve, ms));

  /** Tìm máy thật trong Wi-Fi nhà: gọi theo tên .local, không được thì dò mạng nhà. */
  const searchOnce = async (): Promise<string | null> => {
    const isMine = async (addr: string, timeoutMs: number) =>
      (await fetchBoardId(addr, timeoutMs)) === foundId ? addr : null;
    setFindProgress('Đang gọi máy theo tên...');
    let address = await isMine(mdnsAddress(foundId), 3000);
    const hosts = address ? [] : subnetHosts(window.location.hostname);
    for (let i = 0; i < hosts.length && !address && aliveRef.current; i += SCAN_BATCH) {
      setFindProgress(`Đang dò trong mạng nhà... ${Math.round((i / hosts.length) * 100)}%`);
      const found = await Promise.all(hosts.slice(i, i + SCAN_BATCH).map((h) => isMine(h, 1500)));
      address = found.find((a): a is string => !!a) ?? null;
    }
    return address;
  };

  const findDevice = async (manual?: string) => {
    setNotFound(false);
    setJoinStage(3);
    if (isDemo) {
      setFindProgress('Đang tìm máy mẫu...');
      later(() => onPaired(foundId), 1000);
      return;
    }
    let address: string | null = null;
    if (manual) {
      setFindProgress(`Đang hỏi máy ở ${manual}...`);
      address = (await fetchBoardId(manual, 3000)) === foundId ? manual : null;
    } else {
      for (let n = 0; n < FIND_ATTEMPTS && !address && aliveRef.current; n++) {
        if (n > 0) await wait(FIND_RETRY_MS);
        address = await searchOnce();
      }
    }
    if (!aliveRef.current) return;
    if (address) onPaired(foundId, address);
    else setNotFound(true);
  };

  const chosenWifi = networks.find((w) => w.ssid === selectedWifi);
  const ssid = selectedWifi === '__other' ? otherSsid.trim() : selectedWifi;
  const isOpen = !!chosenWifi && !chosenWifi.locked;
  const looks5g = selectedWifi === '__other' && /5\s*g(hz)?$/i.test(ssid);
  const canSend = ssid.length > 0 && !looks5g && isValidWifiPassword(password, isOpen);

  const scanWifi = async () => {
    setScanningWifi(true);
    setScanError('');
    try {
      const res = await fetch('/api/wifi-scan', { signal: AbortSignal.timeout(12000) });
      const body = (await res.json().catch(() => ({}))) as { networks?: unknown; error?: string };
      if (!aliveRef.current) return;
      if (res.ok && Array.isArray(body.networks)) {
        setNetworks(
          body.networks.filter(
            (n): n is NearbyWifi =>
              !!n && typeof n.ssid === 'string' && n.ssid.length > 0 && Number.isFinite(n.signal),
          ),
        );
      } else {
        setNetworks([]);
        setScanError(
          body.error === 'location_off'
            ? 'location_off'
            : res.status === 501 || res.status === 404
              ? 'unsupported'
              : 'failed',
        );
      }
    } catch {
      if (aliveRef.current) {
        setNetworks([]);
        setScanError('failed');
      }
    } finally {
      if (aliveRef.current) setScanningWifi(false);
    }
  };

  const sendWifi = () => {
    setPassword(''); // Mật khẩu chỉ gửi cho máy, không lưu trong ứng dụng.
    setSentTo(ssid);
    setNotFound(false);
    setJoinStage(1);
    setStep('joining');
    later(() => setJoinStage(2), 1500);
    later(() => void findDevice(), 3000);
  };

  const info = STEP_INFO[step];
  const isDuplicate = existingIds.includes(foundId);

  return (
    <div className="space-y-4">
      <StepBar n={info.n} label={info.label} />

      {step === 'scan' && (
        <div className="space-y-4">
          <div className="relative flex aspect-square max-h-72 w-full items-center justify-center overflow-hidden rounded-2xl bg-slate-900">
            {cameraOn ? (
              <>
                <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
                <span
                  className="pointer-events-none absolute inset-10 rounded-2xl border-4 border-white/80"
                  aria-hidden="true"
                />
                <span className="absolute bottom-3 rounded-lg bg-slate-950/70 px-3 py-1 text-xs font-bold text-white">
                  Đưa mã QR trên máy vào khung
                </span>
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 p-6 text-center text-slate-300">
                <QrCode className="h-14 w-14" aria-hidden="true" />
                <p className="text-sm font-semibold">Mã QR dán ở mặt dưới máy sủi</p>
              </div>
            )}
          </div>

          {cameraOn ? (
            <button type="button" onClick={stopCamera} className={`${secondaryBtn} w-full`}>
              Tắt camera
            </button>
          ) : canScanInApp ? (
            <button type="button" onClick={startCamera} className={primaryBtn}>
              <Camera className="h-5 w-5" aria-hidden="true" />
              Mở camera quét mã QR
            </button>
          ) : (
            <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              Trình duyệt này chưa quét QR được. Hãy gõ mã in ngay dưới mã QR.
            </p>
          )}

          <div>
            <label
              htmlFor="pair-code"
              className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              Hoặc gõ mã in dưới QR
            </label>
            <div className="flex gap-2">
              <input
                id="pair-code"
                type="text"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={80}
                value={typedCode}
                onChange={(e) => setTypedCode(e.target.value)}
                placeholder="VD: oxi-pump-03"
                aria-invalid={!!codeError}
                aria-describedby={codeError ? 'pair-code-error' : undefined}
                className={`${inputCls} min-w-0 flex-1 font-mono`}
              />
              <button
                type="button"
                disabled={!typedCode.trim()}
                onClick={() => acceptCode(typedCode)}
                className="min-h-[44px] shrink-0 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900"
              >
                Tiếp
              </button>
            </div>
            {codeError && (
              <p
                id="pair-code-error"
                role="alert"
                className="mt-1.5 flex items-start gap-1 text-xs font-semibold text-red-600 dark:text-red-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {codeError}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => acceptCode(`AEROFLOW:${demoId}`, true)}
            className="w-full text-center text-xs font-bold text-sky-700 underline underline-offset-2 dark:text-sky-400"
          >
            Chưa có máy? Dùng mã QR mẫu để thử
          </button>
        </div>
      )}

      {step === 'wifi' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-sky-600 text-white">
              <Wifi className="h-8 w-8" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-base font-extrabold text-slate-900 dark:text-white">
                Máy sủi oxi 2 vòi AeroFlow
              </p>
              <p className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                Mã máy: {foundId}
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Kết nối: Wi-Fi 2.4GHz{isDemo ? ' · máy mẫu' : ''}
              </p>
            </div>
          </div>

          {isDuplicate ? (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              Máy này đã có trong ứng dụng rồi.
            </p>
          ) : (
            <>
              <p className="rounded-xl bg-sky-50 p-3 text-xs text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
                Cắm điện cho máy, đợi <b>đèn nháy xanh nhanh</b>. Không nháy thì{' '}
                <b>giữ nút trên máy 5 giây</b>. Điện thoại cứ để ở Wi-Fi nhà như bình thường.
              </p>
              <fieldset>
                <div className="mb-1.5 flex items-center justify-between">
                  <legend className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Chọn Wi-Fi nhà
                  </legend>
                  <button
                    type="button"
                    onClick={() => void scanWifi()}
                    disabled={scanningWifi}
                    className="flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-bold text-sky-700 disabled:opacity-50 dark:text-sky-400"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${scanningWifi ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Dò lại
                  </button>
                </div>
                {scanningWifi ? (
                  <p className="flex items-center gap-2 rounded-xl border border-slate-200 p-4 text-sm font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Đang dò Wi-Fi xung quanh...
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                    {(scanError || networks.length === 0) && (
                      <p
                        role="status"
                        className="p-3 text-xs font-semibold text-amber-800 dark:text-amber-300"
                      >
                        {scanError ? SCAN_ERROR_TEXT[scanError] : 'Không thấy Wi-Fi nào. Bấm Dò lại.'}
                      </p>
                    )}
                    {networks.map((w) => {
                      const level = bars(w.signal);
                      const SignalIcon = SIGNAL_ICON[level];
                      const selected = selectedWifi === w.ssid;
                      return (
                        <label
                          key={w.ssid}
                          className={`flex min-h-[52px] items-center gap-3 px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-sky-500 ${
                            w.only5g
                              ? 'cursor-not-allowed opacity-45'
                              : selected
                                ? 'cursor-pointer bg-sky-50 dark:bg-sky-950/40'
                                : 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name="wifi"
                            value={w.ssid}
                            disabled={w.only5g}
                            checked={selected}
                            onChange={() => {
                              setSelectedWifi(w.ssid);
                              setPassword('');
                            }}
                            className="sr-only"
                          />
                          <SignalIcon
                            className={`h-5 w-5 shrink-0 ${selected ? 'text-sky-600' : 'text-slate-500 dark:text-slate-400'}`}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-slate-900 dark:text-white">
                              {w.ssid}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              {w.only5g
                                ? '5GHz · máy không dùng được'
                                : w.locked
                                  ? `${SIGNAL_TEXT[level]} · có mật khẩu`
                                  : `${SIGNAL_TEXT[level]} · không mật khẩu`}
                            </span>
                          </span>
                          {w.locked && (
                            <Lock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                          )}
                          {selected && <Check className="h-5 w-5 shrink-0 text-sky-600" aria-hidden="true" />}
                        </label>
                      );
                    })}
                    <label
                      className={`flex min-h-[52px] cursor-pointer items-center gap-3 px-3 py-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-sky-500 ${
                        selectedWifi === '__other'
                          ? 'bg-sky-50 dark:bg-sky-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <input
                        type="radio"
                        name="wifi"
                        checked={selectedWifi === '__other'}
                        onChange={() => {
                          setSelectedWifi('__other');
                          setPassword('');
                        }}
                        className="sr-only"
                      />
                      <span className="flex-1 text-sm font-bold text-sky-700 dark:text-sky-400">
                        Mạng khác...
                      </span>
                      {selectedWifi === '__other' && (
                        <Check className="h-5 w-5 text-sky-600" aria-hidden="true" />
                      )}
                    </label>
                  </div>
                )}
                <p className="mt-1 text-[11px] text-slate-400">
                  Wi-Fi quanh nhà, do máy tính đang chạy ứng dụng dò.
                </p>
              </fieldset>

              {selectedWifi === '__other' && (
                <div>
                  <label
                    htmlFor="wifi-name"
                    className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    Tên Wi-Fi
                  </label>
                  <input
                    id="wifi-name"
                    type="text"
                    maxLength={32}
                    autoCapitalize="none"
                    spellCheck={false}
                    value={otherSsid}
                    onChange={(e) => setOtherSsid(e.target.value)}
                    placeholder="VD: Wifi_Nha"
                    aria-invalid={looks5g}
                    aria-describedby="wifi-name-hint"
                    className={inputCls}
                  />
                  <p
                    id="wifi-name-hint"
                    className={`mt-1 text-[11px] ${looks5g ? 'font-bold text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}
                  >
                    {looks5g
                      ? 'Wi-Fi này có vẻ là 5GHz. Máy chỉ dùng được Wi-Fi 2.4GHz (tên không có đuôi "5G").'
                      : 'Dùng Wi-Fi 2.4GHz (thường là tên không có đuôi "5G").'}
                  </p>
                </div>
              )}

              {selectedWifi && !isOpen && (
                <div>
                  <label
                    htmlFor="wifi-password"
                    className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300"
                  >
                    Mật khẩu {selectedWifi === '__other' ? 'Wi-Fi' : `"${selectedWifi}"`}
                  </label>
                  <div className="relative">
                    <input
                      id="wifi-password"
                      type={showPassword ? 'text' : 'password'}
                      maxLength={63}
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={`${inputCls} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-slate-500"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Ít nhất 8 ký tự. Mật khẩu chỉ gửi cho máy, ứng dụng không lưu lại.
                  </p>
                </div>
              )}

              <button type="button" disabled={!canSend} onClick={sendWifi} className={primaryBtn}>
                <Wifi className="h-5 w-5" aria-hidden="true" />
                Kết nối máy
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setStep('scan');
              setTypedCode('');
            }}
            className={`${secondaryBtn} w-full`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quét mã khác
          </button>
        </div>
      )}

      {step === 'joining' && (
        <div className="space-y-4" aria-live="polite">
          {!notFound && (
            <div>
              <div className="flex items-baseline justify-between text-xs font-bold">
                <span className="text-slate-600 dark:text-slate-300">Để máy cắm điện, đừng tắt ứng dụng</span>
                <span className="tabular-nums text-sky-700 dark:text-sky-300">
                  {Math.round(((joinStage - 1) / JOIN_STAGES.length) * 100)}%
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-sky-600 transition-all duration-700"
                  style={{ width: `${((joinStage - 1) / JOIN_STAGES.length) * 100}%` }}
                />
              </div>
            </div>
          )}
          <ol className="space-y-3">
            {JOIN_STAGES.map((text, i) => {
              const done = joinStage > i + 1;
              const active = joinStage === i + 1 && !notFound;
              const failed = joinStage === i + 1 && notFound;
              const label = i === 1 && sentTo ? `Máy đang vào Wi-Fi "${sentTo}"` : text;
              return (
                <li key={text} className="flex items-center gap-3 text-sm font-semibold">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      done
                        ? 'bg-teal-600 text-white'
                        : failed
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          : active
                            ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                            : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                    }`}
                  >
                    {done ? (
                      <Check className="h-4 w-4" />
                    ) : failed ? (
                      <AlertCircle className="h-4 w-4" />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <span className="min-w-0">
                    <span
                      className={
                        done || active || failed ? 'text-slate-900 dark:text-white' : 'text-slate-400'
                      }
                    >
                      {label}
                    </span>
                    {active && i === 2 && (
                      <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        {findProgress}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>

          {notFound && (
            <>
              <p
                role="alert"
                className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              >
                Chưa thấy máy {foundId} trong Wi-Fi nhà. Bản web chưa tự gửi được Wi-Fi cho máy thật: hãy cho
                máy vào Wi-Fi bằng ứng dụng <b>EspTouch</b> (của Espressif, có trên CH Play/App Store), rồi
                bấm Tìm lại.
              </p>
              <div>
                <label
                  htmlFor="board-address"
                  className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300"
                >
                  Hoặc nhập địa chỉ máy (VD 192.168.1.23)
                </label>
                <div className="flex gap-2">
                  <input
                    id="board-address"
                    type="text"
                    inputMode="decimal"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={64}
                    value={manualAddress}
                    onChange={(e) => setManualAddress(e.target.value)}
                    placeholder="192.168.1.23"
                    className={`${inputCls} min-w-0 flex-1 font-mono`}
                  />
                  <button
                    type="button"
                    disabled={!manualAddress.trim()}
                    onClick={() => void findDevice(manualAddress.trim())}
                    className="min-h-[44px] shrink-0 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-45 dark:bg-slate-100 dark:text-slate-900"
                  >
                    Nối
                  </button>
                </div>
              </div>
              <button type="button" onClick={() => void findDevice()} className={primaryBtn}>
                <Search className="h-5 w-5" aria-hidden="true" />
                Tìm lại
              </button>
              <button type="button" onClick={() => setStep('wifi')} className={`${secondaryBtn} w-full`}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Nhập lại Wi-Fi
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
