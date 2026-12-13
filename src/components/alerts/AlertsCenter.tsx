import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  History,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { useAeratorStore } from '../../store/useAeratorStore';
import { EventLog } from '../../types/aerator';

interface AlertsCenterProps {
  deviceId?: string;
}

const CATEGORY_LABELS: Record<EventLog['category'] | 'all', string> = {
  all: 'Tất cả',
  fault: 'Lỗi 2 vòi',
  power: 'Nguồn & Pin',
  control: 'Điều khiển',
  schedule: 'Lịch & Cho ăn',
  maintenance: 'Bảo trì',
  system: 'Kết nối',
};

export const AlertsCenter: React.FC<AlertsCenterProps> = ({ deviceId }) => {
  const { alerts, eventLogs, executeAlertAction, acknowledgeAlert, selectDevice } =
    useAeratorStore();
  const [logCategory, setLogCategory] = useState<EventLog['category'] | 'all'>('all');

  const scopedAlerts = useMemo(
    () => (deviceId ? alerts.filter((a) => a.deviceId === deviceId) : alerts),
    [alerts, deviceId]
  );
  const activeAlerts = useMemo(() => scopedAlerts.filter((a) => !a.resolved), [scopedAlerts]);
  const resolvedAlerts = useMemo(
    () => scopedAlerts.filter((a) => a.resolved).slice(0, 10),
    [scopedAlerts]
  );

  const filteredLogs = useMemo(() => {
    const byDevice = deviceId
      ? eventLogs.filter((l) => !l.deviceId || l.deviceId === deviceId)
      : eventLogs;
    return logCategory === 'all'
      ? byDevice
      : byDevice.filter((l) => l.category === logCategory);
  }, [eventLogs, deviceId, logCategory]);

  return (
    <div className="space-y-5">
      {/* Cảnh báo đang hoạt động */}
      <section className="atmy-card border border-slate-200/70 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Cảnh báo cần chú ý ({activeAlerts.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tổng hợp lỗi nghẹt vòi, rò dây, mất điện chạy pin và mất kết nối Wi-Fi.
            </p>
          </div>
        </div>

        {activeAlerts.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-teal-200 bg-teal-50/40 p-7 text-center dark:border-teal-900/50 dark:bg-teal-950/15">
            <CheckCircle2 className="h-8 w-8 text-teal-600 dark:text-teal-400" />
            <p className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-100">
              Không có cảnh báo đang kích hoạt
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {activeAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                  alert.severity === 'critical'
                    ? 'border-red-300 bg-red-50/60 dark:border-red-900/70 dark:bg-red-950/25'
                    : 'border-amber-300 bg-amber-50/60 dark:border-amber-800/70 dark:bg-amber-950/25'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      alert.severity === 'critical'
                        ? 'bg-red-100 text-red-600 dark:bg-red-900/60 dark:text-red-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300'
                    }`}
                  >
                    {alert.severity === 'critical' ? (
                      <ShieldAlert className="h-5 w-5" />
                    ) : (
                      <AlertTriangle className="h-5 w-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!deviceId && (
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {alert.deviceName} —
                        </span>
                      )}
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {alert.title}
                      </span>
                      <span className="tabular-nums text-[11px] text-slate-500">
                        {new Date(alert.createdAt).toLocaleTimeString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">
                      {alert.message}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {alert.actionType && alert.actionLabel && (
                    <button
                      type="button"
                      onClick={() => executeAlertAction(alert)}
                      className={`min-h-[40px] rounded-xl px-3.5 text-xs font-bold text-white ${
                        alert.severity === 'critical'
                          ? 'bg-red-600 hover:bg-red-700'
                          : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      {alert.actionLabel}
                    </button>
                  )}
                  {!deviceId && (
                    <button
                      type="button"
                      onClick={() => selectDevice(alert.deviceId)}
                      className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Mở máy
                    </button>
                  )}
                  {!alert.acknowledged && (
                    <button
                      type="button"
                      onClick={() => acknowledgeAlert(alert.id)}
                      className="min-h-[40px] rounded-xl px-2.5 text-xs font-semibold text-slate-500 hover:text-slate-800"
                    >
                      Đã xem
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {resolvedAlerts.length > 0 && (
          <div className="mt-4 border-t border-slate-200 pt-3.5 dark:border-slate-800">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              Đã khắc phục gần đây
            </h3>
            <div className="space-y-1.5">
              {resolvedAlerts.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/40"
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                    <strong className="text-slate-700 dark:text-slate-200">{a.deviceName}:</strong>{' '}
                    {a.title}
                  </span>
                  <span className="tabular-nums">
                    {new Date(a.createdAt).toLocaleTimeString('vi-VN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Nhật ký sự kiện */}
      <section className="atmy-card border border-slate-200/70 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Hoạt động gần đây
            </h3>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(CATEGORY_LABELS) as (EventLog['category'] | 'all')[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setLogCategory(cat)}
                className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold transition ${
                  logCategory === cat
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
          {filteredLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Chưa có sự kiện nào.</p>
          ) : (
            filteredLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-xs dark:border-slate-800/80 dark:bg-slate-800/30"
              >
                <Info
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    log.severity === 'critical'
                      ? 'text-red-600'
                      : log.severity === 'warning'
                      ? 'text-amber-600'
                      : 'text-sky-600'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {CATEGORY_LABELS[log.category]}
                    </span>
                    {log.deviceName && (
                      <span className="font-bold text-slate-900 dark:text-white">
                        {log.deviceName}
                      </span>
                    )}
                    <span className="tabular-nums text-[11px] text-slate-400">
                      {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                    </span>
                  </div>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                    {log.message.replace(/Heartbeat/g, 'tín hiệu kết nối').replace(/2× HX710B/g, 'hai vòi').replace(/Pin 18650/g, 'pin dự phòng').replace(/USB-C 5V/g, 'nguồn điện').replace(/PWM/g, 'mức sủi')}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
