import React from 'react';
import { BatteryCharging, Gauge, PlugZap, Wifi, WifiOff, Wind } from 'lucide-react';
import { Device } from '../../types/aerator';
import { diagnoseOutlet, estimateBatteryHours } from '../../engine/physicsSimulation';

type Tone = 'ok' | 'warn' | 'bad' | 'off';

const TONE: Record<Tone, string> = {
  ok: 'border-teal-200 bg-teal-50/70 text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300',
  warn: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  bad: 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300',
  off: 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400',
};

interface TileProps {
  label: string;
  value: string;
  sub: string;
  tone: Tone;
  Icon: React.FC<{ className?: string }>;
}

const Tile: React.FC<TileProps> = ({ label, value, sub, tone, Icon }) => (
  <div className={`min-w-0 rounded-xl border px-2.5 py-2 ${TONE[tone]}`}>
    <div className="flex items-center gap-1 text-[11px] font-semibold opacity-90">
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </div>
    <p className="tabular-nums mt-0.5 truncate text-base font-extrabold leading-tight text-slate-900 dark:text-white">
      {value}
    </p>
    <p className="truncate text-[11px] font-semibold">{sub}</p>
  </div>
);

/** Hàng ô trạng thái nhỏ ở đầu màn Điều khiển: mức sủi, 2 vòi, nguồn, pin, Wi-Fi. */
export const DevicePowerStatus: React.FC<{ device: Device }> = ({ device }) => {
  const { online, isRunning, onBattery, intermittent } = device;
  const isResting = isRunning && onBattery && intermittent.enabled && intermittent.phase === 'resting';
  const isFeeding = isRunning && device.feedingRemainingSec > 0;
  const motorActive = online && isRunning && !isResting;
  const batteryPct = Math.round(device.batteryPct);
  const secondsAgo = Math.max(1, Math.floor((Date.now() - device.lastHeartbeatAt) / 1000));

  const outletTile = (num: 1 | 2): TileProps => {
    const label = `Vòi ${num}`;
    if (!motorActive) {
      return {
        label,
        value: '--',
        sub: !online ? 'Chưa cập nhật' : !isRunning ? 'Đang tắt' : 'Đang nghỉ',
        tone: 'off',
        Icon: Wind,
      };
    }
    const d = diagnoseOutlet(
      num === 1 ? device.p1 : device.p2,
      num === 1 ? device.baselineP1 : device.baselineP2,
      device.currentPwmPct,
      true
    );
    return {
      label,
      value: d.pctOfBaseline === null ? '--' : `${d.pctOfBaseline}%`,
      sub: d.statusText,
      tone: d.status === 'ok' ? 'ok' : 'bad',
      Icon: Wind,
    };
  };

  const tiles: TileProps[] = [
    {
      label: 'Mức sủi',
      value: online ? `${device.currentPwmPct}%` : '--',
      sub: !online
        ? 'Chưa cập nhật'
        : !isRunning
        ? 'Đang tắt'
        : isResting
        ? 'Đang nghỉ'
        : isFeeding
        ? 'Đang cho ăn'
        : 'Đang chạy',
      tone: !online || !isRunning ? 'off' : isResting || isFeeding ? 'warn' : 'ok',
      Icon: Gauge,
    },
    outletTile(1),
    outletTile(2),
    {
      label: 'Nguồn',
      value: !online ? '--' : onBattery ? 'Dùng pin' : 'Cắm điện',
      sub: !online ? 'Chưa cập nhật' : onBattery ? 'Mất điện lưới' : 'Bình thường',
      tone: !online ? 'off' : onBattery ? 'warn' : 'ok',
      Icon: PlugZap,
    },
    {
      label: 'Pin',
      value: online ? `${batteryPct}%` : '--',
      sub: !online
        ? 'Chưa cập nhật'
        : onBattery
        ? `Còn ~${estimateBatteryHours(device.batteryPct, intermittent)} giờ`
        : batteryPct >= 100
        ? 'Đầy pin'
        : 'Đang sạc',
      tone: !online ? 'off' : onBattery ? (batteryPct <= 20 ? 'bad' : 'warn') : 'ok',
      Icon: BatteryCharging,
    },
    {
      label: 'Wi-Fi',
      value: online ? 'Đã nối' : 'Mất nối',
      sub: `${secondsAgo}s trước`,
      tone: online ? 'ok' : 'bad',
      Icon: online ? Wifi : WifiOff,
    },
  ];

  return (
    <section
      aria-label="Trạng thái máy"
      className="grid grid-cols-3 gap-2"
    >
      {tiles.map((t) => (
        <Tile key={t.label} {...t} />
      ))}
    </section>
  );
};
