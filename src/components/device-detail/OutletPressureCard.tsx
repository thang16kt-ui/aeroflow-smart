import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { diagnoseOutlet } from '../../engine/physicsSimulation';

interface OutletPressureCardProps {
  outletNumber: 1 | 2;
  subtitle: string;
  pressure: number;
  baseline: number;
  currentPwmPct: number;
  online: boolean;
  pausedLabel?: string;
  history: (number | null)[];
}

function buildSparkPaths(points: number[], width = 140, height = 34) {
  if (points.length < 2) return { line: '', area: '' };
  const maxVal = 175;
  const minVal = 15;
  const coords = points.map((v, i) => {
    const x = (i / (points.length - 1)) * width;
    const clamped = Math.max(minVal, Math.min(maxVal, v));
    const y = height - ((clamped - minVal) / (maxVal - minVal)) * height;
    return [x, y] as const;
  });
  const line = coords
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  return { line, area };
}

export const OutletPressureCard: React.FC<OutletPressureCardProps> = ({
  outletNumber,
  subtitle,
  pressure,
  baseline,
  currentPwmPct,
  online,
  pausedLabel,
  history,
}) => {
  const diag = pausedLabel
    ? { pctOfBaseline: null, status: 'offline' as const, statusText: pausedLabel }
    : diagnoseOutlet(pressure, baseline, currentPwmPct, online);
  const validHistory = history.filter((v): v is number => v !== null);
  const { line, area } = buildSparkPaths(validHistory);

  const isError =
    online && (diag.status === 'clog' || diag.status === 'leak' || diag.status === 'sensor_error');

  const barPct =
    diag.pctOfBaseline === null
      ? 0
      : Math.max(0, Math.min(100, (diag.pctOfBaseline / 180) * 100));

  const badgeClass =
    diag.status === 'ok'
      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300'
      : diag.status === 'clog' || diag.status === 'sensor_error'
      ? 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300'
      : diag.status === 'leak'
      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';

  const strokeColor =
    diag.status === 'ok'
      ? '#0284C7'
      : diag.status === 'clog' || diag.status === 'sensor_error'
      ? '#DC2626'
      : diag.status === 'leak'
      ? '#D97706'
      : '#64748B';

  const fillColor =
    diag.status === 'ok'
      ? 'rgba(2, 132, 199, 0.14)'
      : diag.status === 'clog' || diag.status === 'sensor_error'
      ? 'rgba(220, 38, 38, 0.16)'
      : diag.status === 'leak'
      ? 'rgba(217, 119, 6, 0.16)'
      : 'rgba(100, 116, 139, 0.12)';

  const barClass =
    diag.status === 'ok'
      ? 'bg-sky-600'
      : diag.status === 'clog' || diag.status === 'sensor_error'
      ? 'bg-red-600'
      : diag.status === 'leak'
      ? 'bg-amber-500'
      : 'bg-slate-400';

  const StatusIcon =
    diag.status === 'ok'
      ? CheckCircle2
      : diag.status === 'offline'
      ? WifiOff
      : diag.status === 'sensor_error'
      ? XCircle
      : AlertTriangle;

  return (
    <section
      aria-label={`Tình trạng Vòi ${outletNumber}: ${diag.statusText}`}
      className={`atmy-card border bg-white p-3.5 transition dark:bg-slate-900 sm:p-5 ${
        isError
          ? 'border-red-300 dark:border-red-800'
          : 'border-slate-200/70 dark:border-slate-800'
      } ${!online ? 'opacity-70' : ''}`}
    >
      {/* Top Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${
              isError
                ? 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400'
                : 'bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400'
            }`}
          >
            <Gauge className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Vòi {outletNumber}
            </h3>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold ${badgeClass}`}
        >
          <StatusIcon className="h-3.5 w-3.5" />
          {diag.statusText}
        </span>
      </div>

      {/* Middle Row: % of Baseline + Sparkline */}
      <div className="my-2 flex items-center justify-between gap-3 sm:my-3.5 sm:gap-4">
        <div>
          <div
            className={`tabular-nums text-2xl font-extrabold tracking-tight sm:text-3xl ${
              isError ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white'
            }`}
          >
            {diag.pctOfBaseline !== null ? `${diag.pctOfBaseline}%` : '--'}
          </div>
          <div className="text-[11px] font-medium text-slate-400">Bình thường ở mức 100%</div>
        </div>

        <div className="w-24 shrink-0 sm:w-36">
          <svg viewBox="0 0 140 34" preserveAspectRatio="none" className="h-9 w-full overflow-visible">
            <line
              x1="0"
              y1="16"
              x2="140"
              y2="16"
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-700"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            {area && <path d={area} fill={fillColor} />}
            {line && (
              <path
                d={line}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </div>
      </div>

      {/* Bottom Row: 3-Zone Bar (Rò <= 60% | Bình thường | Nghẹt >= 135%) */}
      <div>
        <div
          role="meter"
          aria-label={`Chỉ số Vòi ${outletNumber}`}
          aria-valuemin={0}
          aria-valuemax={180}
          aria-valuenow={diag.pctOfBaseline ?? 0}
          className="relative h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-500 ${barClass}`}
            style={{ width: `${barPct}%` }}
          />
          {/* Ngưỡng 60% / 180 = 33.33% */}
          <div
            className="absolute inset-y-0 w-0.5 bg-amber-500/80"
            style={{ left: '33.33%' }}
            title="Ngưỡng rò dây ≤ 60%"
          />
          {/* Ngưỡng 135% / 180 = 75% */}
          <div
            className="absolute inset-y-0 w-0.5 bg-red-500/85"
            style={{ left: '75%' }}
            title="Ngưỡng nghẹt đá sủi ≥ 135%"
          />
        </div>
        <div className="mt-1.5 grid grid-cols-3 text-[11px] font-semibold">
          <span className="text-left text-amber-600 dark:text-amber-400">Sủi yếu</span>
          <span className="text-center text-slate-400">Bình thường</span>
          <span className="text-right text-red-600 dark:text-red-400">Có thể bị tắc</span>
        </div>
      </div>
    </section>
  );
};
