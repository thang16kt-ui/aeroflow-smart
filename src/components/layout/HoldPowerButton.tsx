import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Power } from 'lucide-react';

interface HoldPowerButtonProps {
  isRunning: boolean;
  isCritical: boolean;
  disabled?: boolean;
  compact?: boolean;
  onToggle: (nextState: boolean) => void;
  onEarlyRelease?: () => void;
}

const HOLD_DURATION_MS = 1500;

/**
 * Nút nguồn chống tắt nhầm (#10):
 * - Bật bơm hoặc tắt máy không quan trọng: bấm 1 chạm.
 * - Tắt máy quan trọng (`isCritical: true`): bắt buộc nhấn giữ đủ 1.5s, nhả sớm sẽ hủy và nhắc nhẹ;
 *   sau khi giữ đủ 1.5s tự động chặn sự kiện `click` tổng hợp lúc nhả tay để không tự bật lại.
 */
export const HoldPowerButton: React.FC<HoldPowerButtonProps> = ({
  isRunning,
  isCritical,
  disabled = false,
  compact = false,
  onToggle,
  onEarlyRelease,
}) => {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [hintText, setHintText] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);
  const suppressClickUntilRef = useRef<number>(0);

  const needsHold = isRunning && isCritical;

  const stopHold = useCallback(
    (releasedEarly: boolean) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (holding && releasedEarly && !completedRef.current) {
        suppressClickUntilRef.current = performance.now() + 350;
        setHintText('Giữ đủ 1,5 giây để tắt máy an toàn');
        onEarlyRelease?.();
        window.setTimeout(() => setHintText(null), 2600);
      }
      setHolding(false);
      setProgress(0);
    },
    [holding, onEarlyRelease]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    // Phím lặp khi giữ không được tạo click, kẻo vừa tắt xong lại tự bật lại
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    handlePointerDown(e);
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') stopHold(true);
  };

  // Dùng chung cho chuột/cảm ứng và bàn phím (giữ Space/Enter) để người dùng bàn phím vẫn tắt được hồ quan trọng
  const handlePointerDown = (e: React.SyntheticEvent<HTMLButtonElement>) => {
    if (disabled || !needsHold) return;
    e.preventDefault();
    completedRef.current = false;
    setHolding(true);
    setHintText(null);
    startTimeRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(100, (elapsed / HOLD_DURATION_MS) * 100);
      setProgress(pct);
      if (elapsed >= HOLD_DURATION_MS) {
        completedRef.current = true;
        suppressClickUntilRef.current = performance.now() + 650;
        setHolding(false);
        setProgress(0);
        rafRef.current = null;
        onToggle(false);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (completedRef.current || performance.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      completedRef.current = false;
      return;
    }
    if (needsHold) return;
    onToggle(!isRunning);
  };

  const radius = compact ? 14 : 18;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (progress / 100) * circumference;

  if (compact) {
    return (
      <div className="relative inline-flex flex-col items-end">
        <button
          type="button"
          disabled={disabled}
          onClick={handleClick}
          onPointerDown={handlePointerDown}
          onPointerUp={() => stopHold(true)}
          onPointerLeave={() => {
            if (holding) stopHold(true);
          }}
          onPointerCancel={() => stopHold(true)}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onBlur={() => {
            if (holding) stopHold(true);
          }}
          aria-label={
            needsHold
              ? 'Nhấn giữ 1,5 giây để tắt máy'
              : isRunning
              ? 'Tắt bơm'
              : 'Bật bơm'
          }
          title={
            needsHold
              ? 'Nhấn giữ 1,5 giây để tắt máy'
              : isRunning
              ? 'Tắt bơm'
              : 'Bật bơm'
          }
          className={`relative flex min-h-[44px] min-w-[44px] select-none items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
            disabled
              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-800/60'
              : isRunning
              ? holding
                ? 'border-red-600 bg-red-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              : 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700'
          }`}
        >
          {holding ? (
            <svg className="h-5 w-5 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
              <circle
                cx="18"
                cy="18"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.3)"
                strokeWidth="3.5"
              />
              <circle
                cx="18"
                cy="18"
                r={radius}
                fill="none"
                stroke="#ffffff"
                strokeWidth="3.5"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <Power className="h-4 w-4" />
          )}
          <span className="tabular-nums">
            {holding
              ? `${Math.max(0.1, ((100 - progress) / 100) * 1.5).toFixed(1)}s`
              : isRunning
              ? needsHold
                ? 'Giữ để tắt'
                : 'Tắt'
              : 'Bật'}
          </span>
        </button>
        {hintText && (
          <span className="pointer-events-none absolute -top-9 right-0 z-20 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg">
            {hintText}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={disabled}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerUp={() => stopHold(true)}
        onPointerLeave={() => {
          if (holding) stopHold(true);
        }}
        onPointerCancel={() => stopHold(true)}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={() => {
          if (holding) stopHold(true);
        }}
        className={`relative flex min-h-[48px] w-full select-none items-center justify-center gap-2.5 overflow-hidden rounded-xl border px-4 py-2.5 text-sm font-bold transition ${
          disabled
            ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-800/60'
            : isRunning
            ? holding
              ? 'border-red-600 bg-red-600 text-white'
              : 'border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100/80 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
            : 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700'
        }`}
      >
        {holding && (
          <span
            className="pointer-events-none absolute inset-y-0 left-0 bg-red-700/60"
            style={{ width: `${progress}%` }}
          />
        )}
        <span className="relative z-10 flex items-center gap-2">
          {holding ? (
            <svg className="h-5 w-5 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
              <circle
                cx="22"
                cy="22"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.3)"
                strokeWidth="4"
              />
              <circle
                cx="22"
                cy="22"
                r={radius}
                fill="none"
                stroke="#ffffff"
                strokeWidth="4"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <Power className="h-4 w-4" />
          )}
          <span className="tabular-nums">
            {holding
              ? `Đang giữ tắt... ${Math.max(0.1, ((100 - progress) / 100) * 1.5).toFixed(1)}s`
              : isRunning
              ? needsHold
                ? 'Giữ 1,5 giây để tắt máy'
                : 'Tắt bơm sủi oxy'
              : 'Bật lại bơm sủi oxy'}
          </span>
        </span>
      </button>
      {hintText && (
        <p className="text-center text-xs font-semibold text-amber-600 dark:text-amber-400">
          {hintText}
        </p>
      )}
    </div>
  );
};
