import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  Edit3,
  LayoutGrid,
  List,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { useAeratorStore } from '../../store/useAeratorStore';
import {
  Device,
  FAULT_META,
  FleetFilterStatus,
  FleetViewMode,
} from '../../types/aerator';
import { diagnoseOutlet, estimateBatteryHours } from '../../engine/physicsSimulation';
import { HoldPowerButton } from '../layout/HoldPowerButton';

interface FleetOverviewProps {
  onAddDevice: () => void;
  onEditDevice: (device: Device) => void;
}

function formatSecondsAgo(lastAt: number, now: number): string {
  const sec = Math.max(1, Math.floor((now - lastAt) / 1000));
  if (sec < 60) return `${sec}s`;
  return `${Math.floor(sec / 60)}p ${sec % 60}s`;
}

/**
 * Danh sách máy dạng phẳng — hiển thị tất cả máy chung 1 danh sách (Lưới hoặc Bảng),
 * không chia nhánh theo khu vực.
 */
export const FleetOverview: React.FC<FleetOverviewProps> = ({
  onAddDevice,
  onEditDevice,
}) => {
  const {
    devices,
    tickNow,
    selectDevice,
    setDevicePower,
    simReconnect,
    pushToast,
  } = useAeratorStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FleetFilterStatus>('all');
  const [viewMode, setViewMode] = useState<FleetViewMode>('grid');

  const batteryCount = devices.filter((d) => d.online && d.onBattery).length;
  const offlineCount = devices.filter((d) => !d.online).length;
  const faultCount = devices.filter(
    (d) => d.online && d.isRunning && d.currentFault !== 0
  ).length;

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return devices.filter((d) => {
      if (q) {
        const match =
          d.name.toLowerCase().includes(q) || d.deviceId.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (statusFilter === 'alerts') return !d.online || (d.isRunning && d.currentFault !== 0);
      if (statusFilter === 'battery') return d.online && d.onBattery;
      if (statusFilter === 'offline') return !d.online;
      return true;
    });
  }, [devices, searchQuery, statusFilter]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Thanh tìm kiếm, lọc trạng thái & nút Thêm máy */}
      <section className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm máy, mã ESP32..."
              aria-label="Tìm máy sủi"
              className="min-h-[40px] w-44 rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-medium focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 sm:w-56 sm:text-sm"
            />
          </div>

          {(
            [
              { id: 'all', label: `Tất cả (${devices.length})` },
              { id: 'alerts', label: `Có lỗi (${faultCount + offlineCount})` },
              { id: 'battery', label: `Chạy Pin (${batteryCount})` },
              { id: 'offline', label: `Mất Wi-Fi (${offlineCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`min-h-[40px] rounded-xl px-3 text-xs font-bold transition ${
                statusFilter === f.id
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Xem dạng lưới"
              className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg ${
                viewMode === 'grid'
                  ? 'bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-400'
                  : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Xem dạng bảng"
              className={`flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg ${
                viewMode === 'table'
                  ? 'bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-400'
                  : 'text-slate-500'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onAddDevice}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 text-xs font-bold text-white hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" />
            Thêm máy
          </button>
        </div>
      </section>

      {/* Danh sách phẳng duy nhất (Lưới hoặc Bảng — không chia nhánh) */}
      {filteredDevices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Không tìm thấy máy phù hợp
          </p>
        </div>
      ) : viewMode === 'table' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-3">Thiết bị</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Vòi 1 / Vòi 2</th>
                  <th className="px-4 py-3">PWM</th>
                  <th className="px-4 py-3">Nguồn &amp; Pin</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredDevices.map((dev) => {
                  const d1 = dev.isRunning
                    ? diagnoseOutlet(dev.p1, dev.baselineP1, dev.currentPwmPct, dev.online)
                    : null;
                  const d2 = dev.isRunning
                    ? diagnoseOutlet(dev.p2, dev.baselineP2, dev.currentPwmPct, dev.online)
                    : null;
                  const fault = FAULT_META[dev.currentFault];
                  return (
                    <tr key={dev.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => selectDevice(dev.id)}
                          className="text-left font-bold text-slate-900 hover:text-sky-600 dark:text-white"
                        >
                          {dev.name}
                        </button>
                        <div className="font-mono text-xs text-slate-400">{dev.deviceId}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-bold">
                        {!dev.online ? (
                          <span className="text-red-600">Mất Wi-Fi</span>
                        ) : !dev.isRunning ? (
                          <span className="text-slate-500">Đã tắt bơm</span>
                        ) : dev.currentFault !== 0 ? (
                          <span className="text-red-600">{fault.shortLabel}</span>
                        ) : dev.onBattery ? (
                          <span className="text-amber-600">Pin dự phòng</span>
                        ) : (
                          <span className="text-teal-600">Ổn định</span>
                        )}
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-xs font-bold">
                        {dev.isRunning && d1 && d2
                          ? `V1: ${d1.pctOfBaseline ?? '--'}% • V2: ${d2.pctOfBaseline ?? '--'}%`
                          : 'Tạm ngưng'}
                      </td>
                      <td className="tabular-nums px-4 py-3.5 font-bold">
                        {dev.online ? `${dev.currentPwmPct}%` : '--'}
                      </td>
                      <td className="tabular-nums px-4 py-3.5 text-xs font-semibold">
                        {dev.onBattery ? 'Pin DC' : 'USB-C 5V'} • {Math.round(dev.batteryPct)}%
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => selectDevice(dev.id)}
                            className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            Điều khiển
                          </button>
                          <HoldPowerButton
                            compact
                            isRunning={dev.isRunning}
                            isCritical={dev.isCritical}
                            disabled={!dev.online}
                            onToggle={(on) => setDevicePower(dev.id, on)}
                            onEarlyRelease={() =>
                              pushToast(
                                'info',
                                'Đã hủy tắt bơm',
                                `${dev.name} là hồ quan trọng — giữ nút đủ 1.5s để tắt.`
                              )
                            }
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredDevices.map((dev) => {
            const d1 = dev.isRunning
              ? diagnoseOutlet(dev.p1, dev.baselineP1, dev.currentPwmPct, dev.online)
              : null;
            const d2 = dev.isRunning
              ? diagnoseOutlet(dev.p2, dev.baselineP2, dev.currentPwmPct, dev.online)
              : null;
            const fault = FAULT_META[dev.currentFault];
            const hasFault = dev.online && dev.isRunning && dev.currentFault !== 0;
            const estHours = estimateBatteryHours(dev.batteryPct, dev.intermittent);

            const borderClass =
              !dev.online || hasFault
                ? 'border-red-300 dark:border-red-800'
                : dev.onBattery
                ? 'border-amber-400 bg-amber-50/20 dark:border-amber-600 dark:bg-amber-950/15'
                : 'border-slate-200 dark:border-slate-800';

            return (
              <article
                key={dev.id}
                className={`atmy-card flex flex-col justify-between border bg-white p-5 transition hover:shadow-md dark:bg-slate-900 ${borderClass}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            !dev.online || !dev.isRunning
                              ? 'bg-slate-400'
                              : hasFault
                              ? 'bg-red-500'
                              : dev.onBattery
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => selectDevice(dev.id)}
                          className="truncate text-left text-base font-extrabold text-slate-900 hover:text-sky-600 dark:text-white dark:hover:text-sky-400"
                        >
                          {dev.name}
                        </button>
                        {dev.isCritical && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                            <ShieldAlert className="h-3 w-3" />
                            Quan trọng
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`rounded-lg px-2 py-0.5 font-bold ${
                            !dev.online
                              ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              : !dev.isRunning
                              ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                              : hasFault
                              ? 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300'
                              : dev.feedingRemainingSec > 0 || dev.onBattery
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300'
                          }`}
                        >
                          {!dev.online
                            ? 'Mất kết nối Wi-Fi'
                            : !dev.isRunning
                            ? 'Đã tắt bơm'
                            : hasFault
                            ? fault.label
                            : dev.feedingRemainingSec > 0
                            ? `Cho ăn (${Math.floor(dev.feedingRemainingSec / 60)}:${String(
                                dev.feedingRemainingSec % 60
                              ).padStart(2, '0')})`
                            : dev.onBattery
                            ? 'Đang chạy Pin dự phòng'
                            : 'Hoạt động ổn định'}
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {dev.online
                            ? `Heartbeat ${formatSecondsAgo(dev.lastHeartbeatAt, tickNow)}`
                            : `Mất tín hiệu ${formatSecondsAgo(dev.lastHeartbeatAt, tickNow)}`}
                        </span>
                        {hasFault && !dev.buzzerMuted && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            <Bell className="h-3 w-3" />
                            Còi kêu
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditDevice(dev)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Sửa thông tin máy"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <div
                      className={`rounded-xl px-3 py-2.5 ${
                        d1 && (d1.status === 'clog' || d1.status === 'leak' || d1.status === 'sensor_error')
                          ? 'bg-red-50 dark:bg-red-950/40'
                          : 'bg-slate-50 dark:bg-slate-800/60'
                      }`}
                    >
                      <div className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Vòi 1 • {d1 ? d1.statusText : 'Tạm ngưng'}
                      </div>
                      <div className="tabular-nums mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white">
                        {d1 && d1.pctOfBaseline !== null ? `${d1.pctOfBaseline}%` : '--'}
                      </div>
                    </div>

                    <div
                      className={`rounded-xl px-3 py-2.5 ${
                        d2 && (d2.status === 'clog' || d2.status === 'leak' || d2.status === 'sensor_error')
                          ? 'bg-red-50 dark:bg-red-950/40'
                          : 'bg-slate-50 dark:bg-slate-800/60'
                      }`}
                    >
                      <div className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Vòi 2 • {d2 ? d2.statusText : 'Tạm ngưng'}
                      </div>
                      <div className="tabular-nums mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white">
                        {d2 && d2.pctOfBaseline !== null ? `${d2.pctOfBaseline}%` : '--'}
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Công suất bơm
                      </div>
                      <div className="tabular-nums mt-0.5 text-base font-extrabold text-sky-700 dark:text-sky-400">
                        {dev.online ? `${dev.currentPwmPct}%` : '--'}
                      </div>
                    </div>

                    <div
                      className={`rounded-xl px-3 py-2.5 ${
                        dev.onBattery
                          ? 'bg-amber-100/80 dark:bg-amber-950/60'
                          : 'bg-slate-50 dark:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {dev.onBattery ? (
                          <BatteryCharging className="h-3.5 w-3.5 text-amber-600" />
                        ) : (
                          <PlugZap className="h-3.5 w-3.5 text-teal-600" />
                        )}
                        <span>{dev.onBattery ? 'Pin dự phòng' : 'USB-C 5V'}</span>
                      </div>
                      <div className="tabular-nums mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
                        {Math.round(dev.batteryPct)}%
                        {dev.onBattery && (
                          <span className="ml-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                            (~{estHours}h)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  {!dev.online ? (
                    <button
                      type="button"
                      onClick={() => simReconnect(dev.id)}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-700"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Kết nối lại Wi-Fi
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => selectDevice(dev.id)}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-bold text-slate-800 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <Sliders className="h-4 w-4" />
                        Điều khiển
                      </button>
                      <HoldPowerButton
                        compact
                        isRunning={dev.isRunning}
                        isCritical={dev.isCritical}
                        disabled={!dev.online}
                        onToggle={(on) => setDevicePower(dev.id, on)}
                        onEarlyRelease={() =>
                          pushToast(
                            'info',
                            'Đã hủy tắt bơm',
                            `${dev.name} là hồ quan trọng — giữ nút đủ 1.5s để tắt.`
                          )
                        }
                      />
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
