import React from 'react';
import {
  CheckCircle2,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { Device } from '../../types/aerator';
import { useAeratorStore } from '../../store/useAeratorStore';

interface MaintenanceTabProps {
  device: Device;
}

export const MaintenanceTab: React.FC<MaintenanceTabProps> = ({ device }) => {
  const { serviceMaintenancePart } = useAeratorStore();

  return (
    <section className="atmy-card border border-slate-200/70 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400">
          <Wrench className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
            Nhắc vệ sinh &amp; Chăm sóc máy
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Theo dõi độ sạch hai đá sủi. Bấm &ldquo;Đã vệ sinh / Thay mới&rdquo; sau khi chăm sóc
            để cập nhật lần nhắc tiếp theo.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {device.maintenance.map((part) => {
          const isLow = part.healthPercent < 55;
          const isMid = part.healthPercent >= 55 && part.healthPercent < 75;
          const barClass = isLow ? 'bg-red-500' : isMid ? 'bg-amber-500' : 'bg-teal-500';
          const badgeClass = isLow
            ? 'bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300'
            : isMid
            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
            : 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300';
          const statusLabel = isLow
            ? 'Cần vệ sinh ngay'
            : isMid
            ? 'Sắp đến kỳ'
            : 'Tốt';

          return (
            <div
              key={part.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-sky-600 shadow-xs dark:bg-slate-900 dark:text-sky-400">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {part.name}
                      </div>
                      <div className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        Lần cuối: {new Date(part.lastServicedAt).toLocaleDateString('vi-VN')} • Chu
                        kỳ {part.intervalDays} ngày
                      </div>
                    </div>
                  </div>
                  <span className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${badgeClass}`}>
                    {statusLabel}
                  </span>
                </div>

                <div className="mt-3.5">
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                      Độ sạch / Tuổi thọ
                    </span>
                    <span className="tabular-nums font-extrabold text-slate-900 dark:text-white">
                      {Math.round(part.healthPercent)}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barClass}`}
                      style={{ width: `${Math.max(4, Math.min(100, part.healthPercent))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex justify-end">
                <button
                  type="button"
                  onClick={() => serviceMaintenancePart(device.id, part.id)}
                  className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
                    isLow
                      ? 'bg-sky-600 text-white hover:bg-sky-700'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Đã vệ sinh / Thay mới
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
