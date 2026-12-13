import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  PauseCircle,
  PowerOff,
  RefreshCw,
  Utensils,
  WifiOff,
} from 'lucide-react';
import { Device, FAULT_META } from '../../types/aerator';
import { diagnoseOutlet } from '../../engine/physicsSimulation';

interface LiveBubbleCanvasProps {
  device: Device;
  onReconnect: () => void;
}

interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  wobblePhase: number;
  wobbleAmp: number;
  alpha: number;
}

export const LiveBubbleCanvas: React.FC<LiveBubbleCanvasProps> = ({
  device,
  onReconnect,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const deviceRef = useRef<Device>(device);
  deviceRef.current = device;
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const bubbles: Bubble[] = [];
    let waveTime = 0;
    let visible = true;
    let lastFrame = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr));
      canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      refreshRef.current();
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const render = (time = 0) => {
      rafId = 0;
      if (document.hidden || !visible) return;
      if (time - lastFrame < 32) {
        rafId = requestAnimationFrame(render);
        return;
      }
      lastFrame = time;
      const dev = deviceRef.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const isResting = dev.onBattery && dev.intermittent.enabled && dev.intermittent.phase === 'resting';
      const motorActive = dev.online && dev.isRunning && !isResting;
      const d1 = motorActive
        ? diagnoseOutlet(dev.p1, dev.baselineP1, dev.currentPwmPct, true)
        : { pctOfBaseline: null, status: 'offline' as const, statusText: 'Tạm ngưng' };
      const d2 = motorActive
        ? diagnoseOutlet(dev.p2, dev.baselineP2, dev.currentPwmPct, true)
        : { pctOfBaseline: null, status: 'offline' as const, statusText: 'Tạm ngưng' };
      const hasFault = motorActive && dev.currentFault !== 0;

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      if (!dev.online || !dev.isRunning) {
        grad.addColorStop(0, '#334155');
        grad.addColorStop(1, '#0F172A');
      } else if (hasFault) {
        grad.addColorStop(0, '#991B1B');
        grad.addColorStop(0.55, '#7F1D1D');
        grad.addColorStop(1, '#1E1B4B');
      } else if (dev.onBattery) {
        grad.addColorStop(0, '#B45309');
        grad.addColorStop(0.5, '#78350F');
        grad.addColorStop(1, '#1C1917');
      } else {
        grad.addColorStop(0, '#0284C7');
        grad.addColorStop(0.55, '#0369A1');
        grad.addColorStop(1, '#0C4A6E');
      }

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const pwmRatio = motorActive ? dev.currentPwmPct / 100 : 0;
      waveTime += motorActive ? 0.02 + pwmRatio * 0.035 : 0.008;
      const surfaceY = 36;
      const waveAmp = motorActive ? 2 + pwmRatio * 4.5 : 1.0;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, surfaceY);
      for (let x = 0; x <= w; x += 12) {
        ctx.lineTo(x, surfaceY + Math.sin(x * 0.025 + waveTime) * waveAmp);
      }
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.fill();

      ctx.beginPath();
      for (let x = 0; x <= w; x += 10) {
        const y = surfaceY + Math.sin(x * 0.025 + waveTime) * waveAmp;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const outlets = [
        { x: w * 0.3, diag: d1 },
        { x: w * 0.7, diag: d2 },
      ];
      const diffuserY = h - 24;
      const seedStreams = bubbles.length === 0;

      outlets.forEach(({ x, diag }) => {
        let intensity = 0;
        if (motorActive) {
          if (diag.status === 'ok') intensity = pwmRatio;
          else if (diag.status === 'clog') intensity = pwmRatio * 0.22;
          else if (diag.status === 'leak') intensity = 0.03;
          else if (diag.status === 'sensor_error') intensity = pwmRatio * 0.4;
        }

        if (intensity > 0.05) {
          const glow = ctx.createRadialGradient(x, diffuserY, 4, x, diffuserY, 50);
          glow.addColorStop(
            0,
            diag.status === 'clog'
              ? 'rgba(248, 113, 113, 0.35)'
              : dev.onBattery
              ? 'rgba(251, 191, 36, 0.35)'
              : 'rgba(186, 230, 253, 0.35)'
          );
          glow.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(x, diffuserY, 50, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle =
          motorActive && (diag.status === 'clog' || diag.status === 'leak')
            ? 'rgba(220, 38, 38, 0.78)'
            : 'rgba(15, 23, 42, 0.68)';
        ctx.beginPath();
        ctx.roundRect(x - 28, diffuserY - 5, 56, 12, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (intensity > 0.05 && seedStreams) {
          const count = Math.max(3, Math.round(22 * intensity));
          for (let i = 0; i < count; i++) {
            bubbles.push({
              x: x + Math.sin(i * 2.4) * 18,
              y: surfaceY + 12 + ((i + 0.5) / count) * Math.max(1, diffuserY - surfaceY - 22),
              r: 2 + (i % 4),
              vy: 0.9 + intensity * 2.2,
              wobblePhase: i * 1.7,
              wobbleAmp: 0.6,
              alpha: 0.5 + (i % 4) * 0.1,
            });
          }
        }
        if (intensity > 0.05 && bubbles.length < 160) {
          const spawnChance = Math.min(0.92, 0.08 + intensity * 0.75);
          const count = intensity > 0.75 ? 2 : 1;
          for (let s = 0; s < count; s++) {
            if (Math.random() < spawnChance) {
              bubbles.push({
                x: x + (Math.random() - 0.5) * 42,
                y: diffuserY - 7,
                r: 1.5 + Math.random() * (2.2 + intensity * 2.5),
                vy: 0.9 + intensity * 2.2 + Math.random() * 0.8,
                wobblePhase: Math.random() * Math.PI * 2,
                wobbleAmp: 0.35 + Math.random() * 0.7,
                alpha: 0.45 + Math.random() * 0.45,
              });
            }
          }
        }
      });

      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.y -= b.vy;
        b.wobblePhase += 0.08;
        b.x += Math.sin(b.wobblePhase) * b.wobbleAmp;
        if (b.y < surfaceY + 4) {
          bubbles.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = dev.onBattery
          ? `rgba(254, 243, 199, ${b.alpha * 0.55})`
          : `rgba(224, 242, 254, ${b.alpha * 0.55})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 255, 255, ${b.alpha * 0.85})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      rafId = requestAnimationFrame(render);
    };

    const refresh = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(render);
    };
    refreshRef.current = refresh;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', refresh);
    refresh();
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      observer.disconnect();
      document.removeEventListener('visibilitychange', refresh);
      refreshRef.current = () => {};
    };
  }, []);

  const isResting = device.onBattery && device.intermittent.enabled && device.intermittent.phase === 'resting';
  const motorActive = device.online && device.isRunning && !isResting;
  const d1 = motorActive
    ? diagnoseOutlet(device.p1, device.baselineP1, device.currentPwmPct, true)
    : null;
  const d2 = motorActive
    ? diagnoseOutlet(device.p2, device.baselineP2, device.currentPwmPct, true)
    : null;
  const hasFault = motorActive && device.currentFault !== 0;
  const faultMeta = FAULT_META[device.currentFault];

  return (
    <section
      aria-label="Mô phỏng 2 luồng khí và đèn trạng thái trên máy"
      className="atmy-card overflow-hidden border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="relative h-[180px] w-full bg-slate-900 sm:h-[310px]">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {/* Top Badges */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
          <span className="tabular-nums rounded-xl bg-slate-950/60 px-3 py-1.5 text-sm font-extrabold text-white backdrop-blur-xs">
            Mức sủi {device.online ? `${device.currentPwmPct}%` : '--'}
          </span>

          {hasFault ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm">
              <AlertTriangle className="h-4 w-4" />
              {faultMeta.label}
            </span>
          ) : device.online && !device.isRunning ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800/90 px-3 py-1.5 text-xs font-bold text-slate-200">
              <PowerOff className="h-3.5 w-3.5" />
              Đang tắt bơm
            </span>
          ) : device.online && isResting ? (
            <span className="tabular-nums inline-flex items-center gap-1.5 rounded-xl bg-amber-600/90 px-3 py-1.5 text-xs font-bold text-white">
              <PauseCircle className="h-3.5 w-3.5" />
              Đang nghỉ ({Math.floor(device.intermittent.phaseRemainingSec / 60)}:
              {String(device.intermittent.phaseRemainingSec % 60).padStart(2, '0')})
            </span>
          ) : device.online && device.feedingRemainingSec > 0 ? (
            <span className="tabular-nums inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950">
              <Utensils className="h-3.5 w-3.5" />
              Cho ăn ({Math.floor(device.feedingRemainingSec / 60)}:
              {String(device.feedingRemainingSec % 60).padStart(2, '0')})
            </span>
          ) : device.online && device.onBattery ? (
            <span className="tabular-nums inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 shadow-sm">
              <BatteryCharging className="h-4 w-4" />
              PIN DỰ PHÒNG • {Math.round(device.batteryPct)}%
            </span>
          ) : null}
        </div>

        {/* Bottom 2-Outlet Labels */}
        <div className="pointer-events-none absolute inset-x-3 bottom-2.5 grid grid-cols-2 gap-2">
          {[
            { num: 1, diag: d1 },
            { num: 2, diag: d2 },
          ].map(({ num, diag }) => (
            <div
              key={num}
              className={`tabular-nums rounded-xl px-2.5 py-1.5 text-center text-xs font-bold backdrop-blur-xs ${
                diag && (diag.status === 'clog' || diag.status === 'leak' || diag.status === 'sensor_error')
                  ? 'bg-red-600/85 text-white'
                  : 'bg-slate-950/55 text-white'
              }`}
            >
              Vòi {num}:{' '}
              {!device.online
                ? 'Mất Wi-Fi'
                : !device.isRunning
                ? 'Đang tắt'
                : isResting
                ? 'Đang nghỉ'
                : diag
                ? `${diag.pctOfBaseline ?? '--'}% • ${diag.statusText}`
                : '--'}
            </div>
          ))}
        </div>

        {/* Offline Overlay */}
        {!device.online && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/75 p-5 text-center backdrop-blur-[2px]">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-700/60 text-slate-300">
              <WifiOff className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-base font-extrabold text-white">
              Thiết bị tạm mất kết nối Wi-Fi
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-300">
              Kiểm tra nguồn điện và Wi-Fi của máy. Thông tin sẽ cập nhật khi kết nối lại.
            </p>
            <button
              type="button"
              onClick={onReconnect}
              className="mt-4 flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-600 px-4 text-xs font-bold text-white hover:bg-sky-700"
            >
              <RefreshCw className="h-4 w-4" />
              Kết nối lại Wi-Fi
            </button>
          </div>
        )}
      </div>

      {/* Thanh 3 Đèn LED trạng thái trên thân máy */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-3 py-2.5 dark:border-slate-800 sm:gap-3 sm:px-4 sm:py-3">
        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Đèn máy:</span>
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold sm:gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                device.online && device.isRunning && !hasFault && !device.onBattery
                  ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
            <span className="text-slate-600 dark:text-slate-300">Ổn định</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                device.online && !hasFault && device.onBattery
                  ? 'bg-sky-500 shadow-[0_0_8px_#0ea5e9]'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
            <span className="text-slate-600 dark:text-slate-300">Dùng pin</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                hasFault
                  ? 'bg-red-500 shadow-[0_0_8px_#ef4444]'
                  : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
            <span className="text-slate-600 dark:text-slate-300">Báo lỗi</span>
          </span>
        </div>
      </div>
    </section>
  );
};
