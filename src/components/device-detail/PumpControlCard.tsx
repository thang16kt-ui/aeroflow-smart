import React, { useEffect, useState } from 'react';
import { Repeat, Sliders, Utensils, XCircle } from 'lucide-react';
import {
  AIR_PRESETS,
  Device,
  IntermittentConfig,
  PWM_MAX_PCT,
  PWM_MIN_PCT,
} from '../../types/aerator';
import { estimateBatteryHours } from '../../engine/physicsSimulation';

import { HoldPowerButton } from '../layout/HoldPowerButton';

const INTERMITTENT_PRESETS: { label: string; runMinutes: number; restMinutes: number }[] = [
  { label: '5p/5p', runMinutes: 5, restMinutes: 5 },
  { label: '10p/5p', runMinutes: 10, restMinutes: 5 },
  { label: '15p/5p', runMinutes: 15, restMinutes: 5 },
];

interface PumpControlCardProps {
  device: Device;
  onTogglePower: (on: boolean) => void;
  onEarlyHoldRelease: () => void;
  onSetAirLevel: (pct: number) => void;
  onStartFeeding: (minutes: 10 | 15 | 20) => void;
  onStopFeeding: () => void;
  onUpdateIntermittent: (patch: Partial<IntermittentConfig>) => void;
}

export const PumpControlCard: React.FC<PumpControlCardProps> = ({
  device,
  onTogglePower,
  onEarlyHoldRelease,
  onSetAirLevel,
  onStartFeeding,
  onStopFeeding,
  onUpdateIntermittent,
}) => {
  const [draftPwm, setDraftPwm] = useState(device.userPwmPct);
  const [feedingMin, setFeedingMin] = useState<10 | 15 | 20>(device.feedingDurationMin);

  useEffect(() => {
    setDraftPwm(device.userPwmPct);
  }, [device.userPwmPct]);

  useEffect(() => setFeedingMin(device.feedingDurationMin), [device.feedingDurationMin]);

  // Kéo thanh trượt chỉ gửi lệnh khi người dùng dừng tay 350ms (không spam lệnh/nhật ký mỗi bước 5%)
  useEffect(() => {
    if (draftPwm === device.userPwmPct) return;
    const t = window.setTimeout(() => onSetAirLevel(draftPwm), 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftPwm]);

  const {
    online,
    isRunning,
    isCritical,
    onBattery,
    userPwmPct,
    feedingRemainingSec,
    intermittent,
  } = device;

  const isFeeding = isRunning && feedingRemainingSec > 0;

  const fillPct = ((draftPwm - PWM_MIN_PCT) / (PWM_MAX_PCT - PWM_MIN_PCT)) * 100;

  return (
    <section
      aria-label="Điều khiển mức sủi"
      className={`atmy-card flex flex-col gap-3 border bg-white p-3.5 transition dark:bg-slate-900 sm:gap-5 sm:p-5 ${
        onBattery && online
          ? 'border-amber-400 dark:border-amber-600'
          : 'border-slate-200/70 dark:border-slate-800'
      } ${!online ? 'opacity-70' : ''}`}
    >
      {/* #10 Nút Nguồn (Nhấn giữ 1.5s nếu Hồ quan trọng) */}
      <div className="order-last border-t border-slate-100 pt-3 dark:border-slate-800 sm:order-first sm:border-0 sm:pt-0">
      <HoldPowerButton
        isRunning={isRunning}
        isCritical={isCritical}
        disabled={!online}
        onToggle={onTogglePower}
        onEarlyRelease={onEarlyHoldRelease}
      />
      </div>

      {/* 3 Mức sủi nhanh */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Sliders className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>Mức sủi</span>
          </span>
          <span className="tabular-nums text-xs font-semibold text-slate-500 dark:text-slate-400">
            Bạn chọn: {userPwmPct}%
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {AIR_PRESETS.map((preset) => {
            const active = isRunning && !isFeeding && userPwmPct === preset.pct;
            return (
              <button
                key={preset.pct}
                type="button"
                aria-pressed={active}
                disabled={!online}
                onClick={() => onSetAirLevel(preset.pct)}
                className={`min-h-[56px] rounded-xl border px-2 py-2 transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  active
                    ? 'border-sky-600 bg-sky-600 text-white shadow-sm shadow-sky-600/20'
                    : 'border-sky-100 bg-sky-50/50 text-slate-800 hover:border-sky-300 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-slate-600'
                }`}
              >
                <span
                  className={`block text-xs font-semibold ${
                    active ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {preset.label}
                </span>
                <span className="tabular-nums block text-lg font-extrabold leading-tight">
                  {preset.pct}%
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Thanh trượt 40% - 100% */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
          <label htmlFor="pwm-slider" className="text-slate-600 dark:text-slate-300">
            Điều chỉnh mức sủi
          </label>
          <span className="tabular-nums text-sky-700 dark:text-sky-400">{draftPwm}%</span>
        </div>
        <div className="flex min-h-[44px] items-center">
          <input
            id="pwm-slider"
            type="range"
            min={PWM_MIN_PCT}
            max={PWM_MAX_PCT}
            step={5}
            value={draftPwm}
            disabled={!online}
            onChange={(e) => setDraftPwm(Number(e.target.value))}
            aria-valuetext={`${draftPwm}% công suất`}
            className="aero-slider w-full"
            style={{
              backgroundImage: `linear-gradient(to right, #0284c7 ${fillPct}%, #cbd5e1 ${fillPct}%)`,
              backgroundSize: '100% 8px',
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'center',
              borderRadius: '9999px',
              height: '44px',
            }}
          />
        </div>
        <div className="flex justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>Nhẹ</span>
          <span>Mạnh</span>
        </div>
      </div>

      {/* #5 Chế độ Cho ăn (10 / 15 / 20 phút + đếm ngược) */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/20 sm:p-3">
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Utensils className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-bold text-amber-950 dark:text-amber-200">
              Cho cá ăn (sủi nhẹ)
            </span>
          </div>

          {isFeeding ? (
            <div className="flex items-center gap-2">
              <span className="tabular-nums rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-extrabold text-white">
                {Math.floor(feedingRemainingSec / 60)}:
                {String(feedingRemainingSec % 60).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={onStopFeeding}
                disabled={!online}
                className="flex min-h-[40px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300"
              >
                <XCircle className="h-3.5 w-3.5" />
                Kết thúc ngay
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-4 items-center gap-1.5 sm:flex">
              {([10, 15, 20] as const).map((min) => (
                <button
                  key={min}
                  type="button"
                  disabled={!online}
                  onClick={() => setFeedingMin(min)}
                  aria-pressed={feedingMin === min}
                  className={`tabular-nums min-h-[40px] min-w-[44px] rounded-lg px-2.5 text-xs font-bold transition disabled:opacity-45 ${
                    feedingMin === min
                      ? 'bg-amber-600 text-white'
                      : 'bg-white text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {min}p
                </button>
              ))}
              <button
                type="button"
                disabled={!online}
                onClick={() => onStartFeeding(feedingMin)}
                title={!isRunning ? 'Bơm sẽ tự bật ở mức 40% trong lúc cho ăn' : undefined}
                className="min-h-[40px] rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 dark:bg-amber-500 dark:text-slate-950"
              >
                Cho ăn
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Sủi ngắt đoạn — chỉ xuất hiện khi chạy pin để tiết kiệm pin */}
      {online && onBattery && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-2.5 dark:border-amber-800/70 dark:bg-amber-950/30 sm:p-3">
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <div className="flex items-center gap-2">
                <Repeat className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span className="text-xs font-bold text-amber-950 dark:text-amber-200">
                  Sủi ngắt đoạn (tiết kiệm pin)
                </span>
              </div>
              <span className="tabular-nums text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                ~{estimateBatteryHours(device.batteryPct, intermittent)} giờ
              </span>
            </div>

            {intermittent.enabled ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {INTERMITTENT_PRESETS.map((preset) => {
                  const selected =
                    intermittent.runMinutes === preset.runMinutes &&
                    intermittent.restMinutes === preset.restMinutes;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onUpdateIntermittent({
                          runMinutes: preset.runMinutes,
                          restMinutes: preset.restMinutes,
                        })
                      }
                      className={`tabular-nums min-h-[38px] rounded-lg px-2 text-xs font-bold transition ${
                        selected
                          ? 'bg-amber-600 text-white'
                          : 'bg-white text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <span className="tabular-nums rounded-lg bg-amber-700 px-2.5 py-1.5 text-xs font-extrabold text-white">
                  {intermittent.phase === 'running' ? 'Chạy' : 'Nghỉ'}{' '}
                  {Math.floor(intermittent.phaseRemainingSec / 60)}:
                  {String(intermittent.phaseRemainingSec % 60).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateIntermittent({ enabled: false })}
                  className="flex min-h-[38px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Tắt
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-4 items-center gap-1.5 sm:flex">
                {INTERMITTENT_PRESETS.map((preset) => {
                  const selected =
                    intermittent.runMinutes === preset.runMinutes &&
                    intermittent.restMinutes === preset.restMinutes;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        onUpdateIntermittent({
                          runMinutes: preset.runMinutes,
                          restMinutes: preset.restMinutes,
                        })
                      }
                      className={`tabular-nums min-h-[40px] rounded-lg px-2 text-xs font-bold transition ${
                        selected
                          ? 'bg-amber-600 text-white'
                          : 'bg-white text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onUpdateIntermittent({ enabled: true })}
                  className="min-h-[40px] rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950"
                >
                  Bật
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
