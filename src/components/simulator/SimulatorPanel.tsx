import React, { useState } from 'react';
import {
  BatteryCharging,
  ChevronDown,
  FlaskConical,
  PlugZap,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Device, FaultCode } from '../../types/aerator';

interface SimulatorPanelProps {
  device: Device;
  onSetBattery: (onBattery: boolean) => void;
  onToggleMute: () => void;
  onForceOffline: () => void;
  onReconnect: () => void;
  onSetFault: (fault: FaultCode) => void;
  defaultOpen?: boolean;
  alwaysOpen?: boolean;
}

const FAULT_OPTIONS: { value: FaultCode; label: string }[] = [
  { value: 0, label: 'Bình thường' },
  { value: 1, label: 'Nghẹt Vòi 1' },
  { value: 2, label: 'Nghẹt Vòi 2' },
  { value: 3, label: 'Nghẹt cả 2 vòi' },
  { value: 4, label: 'Tuột dây Vòi 1' },
  { value: 5, label: 'Tuột dây Vòi 2' },
  { value: 6, label: 'Bơm yếu' },
  { value: 'sensor_error', label: 'Lỗi cảm biến' },
];

export const SimulatorPanel: React.FC<SimulatorPanelProps> = ({
  device,
  onSetBattery,
  onToggleMute,
  onForceOffline,
  onReconnect,
  onSetFault,
  defaultOpen = false,
  alwaysOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const isExpanded = alwaysOpen || open;

  const heading = (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400">
        <FlaskConical className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white sm:text-base">
          Demo các tình huống
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Thử các tình huống mất điện, nghẹt đá sủi hoặc mất Wi-Fi
        </p>
      </div>
    </div>
  );

  return (
    <section
      aria-label="Demo các tình huống"
      className="atmy-card overflow-hidden border border-slate-200/70 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      {alwaysOpen ? (
        <div className="px-4 py-4 sm:px-5">{heading}</div>
      ) : (
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-[64px] w-full items-center justify-between gap-4 px-4 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50 sm:px-5"
        >
          {heading}
          <ChevronDown
            className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
              isExpanded ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>
      )}

      {isExpanded && (
        <div className="flex flex-col gap-5 border-t border-slate-100 px-4 pb-5 pt-4 dark:border-slate-800 sm:px-5">
          {/* Nguồn & Kết nối */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Nguồn &amp; kết nối
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                aria-pressed={device.onBattery}
                onClick={() => onSetBattery(!device.onBattery)}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition ${
                  device.onBattery
                    ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-300 hover:bg-amber-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {device.onBattery ? (
                  <PlugZap className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                ) : (
                  <BatteryCharging className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                )}
                <span>{device.onBattery ? 'Cắm điện lại' : 'Thử mất điện'}</span>
              </button>

              <button
                type="button"
                aria-pressed={device.buzzerMuted}
                disabled={!device.online || device.currentFault === 0}
                title={device.currentFault === 0 ? 'Còi chỉ kêu khi máy đang báo lỗi' : undefined}
                onClick={onToggleMute}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition disabled:opacity-45 ${
                  device.buzzerMuted
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{device.buzzerMuted ? 'Đã tắt còi' : 'Tắt còi báo'}</span>
              </button>

              {device.online ? (
                <button
                  type="button"
                  onClick={onForceOffline}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3 text-xs font-bold text-red-700 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Thử mất Wi-Fi</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onReconnect}
                  className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-teal-600 px-3 text-xs font-bold text-white transition hover:bg-teal-700"
                >
                  <Wifi className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Kết nối lại Wi-Fi</span>
                </button>
              )}
            </div>
          </div>

          {/* 8 Tình huống 2 vòi */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Tình huống 2 vòi
            </p>
            {device.online && !device.isRunning && (
              <p className="mb-2 text-xs font-medium text-amber-700 dark:text-amber-400">
                Bơm đang tắt — lỗi chỉ được chẩn đoán khi bơm chạy.
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {FAULT_OPTIONS.map((opt) => {
                const active = device.simulatedFault === opt.value;
                const isOk = opt.value === 0;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    aria-pressed={active}
                    disabled={!device.online}
                    onClick={() => onSetFault(opt.value)}
                    className={`min-h-[46px] rounded-xl border px-3 py-2 text-left text-xs font-bold transition disabled:opacity-45 ${
                      active
                        ? isOk
                          ? 'border-teal-500 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-200'
                          : 'border-red-500 bg-red-50 text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-200'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
