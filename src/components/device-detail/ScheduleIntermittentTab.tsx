import React, { useState } from 'react';
import { Clock, Plus, Trash2 } from 'lucide-react';
import { AirPresetPct, Device } from '../../types/aerator';
import { useAeratorStore } from '../../store/useAeratorStore';

interface ScheduleIntermittentTabProps {
  device: Device;
}

const DAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export const ScheduleIntermittentTab: React.FC<ScheduleIntermittentTabProps> = ({
  device,
}) => {
  const { addSchedule, updateSchedule, deleteSchedule, pushToast } = useAeratorStore();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('Giảm khí buổi trưa');
  const [startTime, setStartTime] = useState('12:00');
  const [endTime, setEndTime] = useState('14:00');
  const [targetPwmPct, setTargetPwmPct] = useState<AirPresetPct>(60);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);

  const toggleDay = (d: number) => {
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()));
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (days.length === 0) {
      pushToast('warning', 'Chưa chọn ngày áp dụng', 'Hãy chọn ít nhất 1 ngày trong tuần.');
      return;
    }
    if (startTime === endTime) {
      pushToast('warning', 'Khung giờ không hợp lệ', 'Giờ bắt đầu và kết thúc phải khác nhau.');
      return;
    }
    addSchedule(device.id, {
      name: name.trim(),
      enabled: true,
      startTime,
      endTime,
      days,
      targetPwmPct,
    });
    setShowForm(false);
  };

  return (
    <section className="atmy-card space-y-3 border border-slate-200/70 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Hẹn giờ đổi mức sủi
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" />
            Thêm lịch
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Giờ theo điện thoại. Lịch qua đêm tính từ ngày bắt đầu; khi trùng giờ, lịch thêm sau được ưu tiên.
        </p>
        {showForm && (
          <form
            onSubmit={handleAdd}
            className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 dark:border-sky-900 dark:bg-sky-950/20"
          >
            <input
              aria-label="Tên lịch trình"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tên lịch trình..."
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Bắt đầu
                </label>
                <input
                  aria-label="Giờ bắt đầu"
                  required
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="tabular-nums min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Kết thúc
                </label>
                <input
                  aria-label="Giờ kết thúc"
                  required
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="tabular-nums min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Mức khí
                </label>
                <select
                  aria-label="Mức khí theo lịch"
                  value={targetPwmPct}
                  onChange={(e) => setTargetPwmPct(Number(e.target.value) as AirPresetPct)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value={60}>Nhẹ (60%)</option>
                  <option value={80}>Vừa (80%)</option>
                  <option value={100}>Mạnh (100%)</option>
                </select>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DAY_LABELS.map((lbl, idx) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => toggleDay(idx)}
                  aria-pressed={days.includes(idx)}
                  className={`h-8 min-w-[36px] rounded-lg text-xs font-bold ${
                    days.includes(idx)
                      ? 'bg-sky-600 text-white'
                      : 'bg-white text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="min-h-[38px] rounded-xl bg-sky-600 px-4 text-xs font-bold text-white hover:bg-sky-700"
              >
                Lưu lịch
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {device.schedules.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              Chưa có lịch nào — bơm chạy theo mức khí bạn chọn.
            </p>
          )}
          {device.schedules.map((sch) => (
            <div
              key={sch.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {sch.name}
                  </span>
                  <span className="tabular-nums rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                    {sch.targetPwmPct}%
                  </span>
                  {sch.enabled && device.activeScheduleId === sch.id && (
                    <span className="shrink-0 rounded-md bg-teal-100 px-2 py-0.5 text-[11px] font-bold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300">
                      Đang áp dụng
                    </span>
                  )}
                </div>
                <div className="tabular-nums mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {sch.startTime} – {sch.endTime} •{' '}
                  {sch.days.length === 7
                    ? 'Hằng ngày'
                    : sch.days.map((d) => DAY_LABELS[d]).join(', ')}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={sch.enabled}
                  aria-label={`Bật/tắt lịch ${sch.name}`}
                  onClick={() => updateSchedule(device.id, sch.id, { enabled: !sch.enabled })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                    sch.enabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                      sch.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => deleteSchedule(device.id, sch.id)}
                  aria-label="Xóa lịch"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
  );
};
