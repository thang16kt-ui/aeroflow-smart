import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, PauseCircle, WifiOff } from 'lucide-react';
import { useAeratorStore } from '../../store/useAeratorStore';

type ChartView = 'pressure' | 'power_battery';

export const AnalyticsPanel: React.FC = () => {
  const { devices, theme, selectedDeviceId } = useAeratorStore();
  // Mặc định mở đúng máy đang điều khiển
  const [selectedId, setSelectedId] = useState<string>(selectedDeviceId);
  const [chartView, setChartView] = useState<ChartView>('pressure');

  const device = useMemo(
    () => devices.find((d) => d.id === selectedId) ?? devices[0],
    [devices, selectedId]
  );

  if (!device) return null;

  const last = device.history[device.history.length - 1];
  const pumpPaused =
    device.online &&
    (!device.isRunning ||
      (device.onBattery && device.intermittent.enabled && device.intermittent.phase === 'resting'));

  const gridStroke = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const tooltipBg = theme === 'dark' ? '#0F172A' : '#FFFFFF';
  const tooltipBorder = theme === 'dark' ? '#334155' : '#E2E8F0';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-400">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Theo dõi hai vòi &amp; Pin
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Xem tình trạng hai vòi, mức sủi và pin thay đổi theo thời gian.
            </p>
          </div>
        </div>

        {devices.length > 1 && (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <select
              value={device.id}
              onChange={(e) => setSelectedId(e.target.value)}
              aria-label="Chọn thiết bị xem biểu đồ"
              className="h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold leading-normal dark:border-slate-700 dark:bg-slate-800 sm:w-auto sm:max-w-xs"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Số liệu mới nhất */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Vòi 1', value: last?.v1Pct },
          { label: 'Vòi 2', value: last?.v2Pct },
          { label: 'Mức sủi', value: last?.pwmPct },
          { label: 'Pin dự phòng', value: last?.batteryPct },
        ].map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{s.label}</div>
            <div className="tabular-nums mt-0.5 text-xl font-extrabold text-slate-900 dark:text-white">
              {s.value === null || s.value === undefined ? '--' : `${s.value}%`}
            </div>
          </div>
        ))}
      </div>

      {(!device.online || pumpPaused) && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
        >
          {!device.online ? (
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          {!device.online
            ? 'Mất Wi-Fi — biểu đồ tạm dừng, sẽ cập nhật lại khi máy kết nối.'
            : 'Bơm đang tắt / nghỉ — đoạn trống trên biểu đồ hai vòi là lúc không sục khí.'}
        </div>
      )}

      <div className="atmy-card border border-slate-200/70 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setChartView('pressure')}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition ${
              chartView === 'pressure'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Chỉ số hai vòi (%)
          </button>
          <button
            type="button"
            onClick={() => setChartView('power_battery')}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition ${
              chartView === 'power_battery'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            Mức sủi &amp; Pin (%)
          </button>
        </div>

        <div className="h-[260px] w-full sm:h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            {chartView === 'pressure' ? (
              <LineChart data={device.history} margin={{ top: 10, right: 14, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickColor, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                  minTickGap={28}
                />
                <YAxis
                  domain={[0, 175]}
                  tick={{ fill: tickColor, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                  width={54}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                <ReferenceLine
                  y={135}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Nghẹt 135%',
                    fill: '#DC2626',
                    fontSize: 10,
                    position: 'insideTopRight',
                  }}
                />
                <ReferenceLine
                  y={60}
                  stroke="#D97706"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Rò khí 60%',
                    fill: '#D97706',
                    fontSize: 10,
                    position: 'insideBottomRight',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="v1Pct"
                  name={`Vòi 1 (${device.outlet1Label})`}
                  stroke="#0284C7"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="v2Pct"
                  name={`Vòi 2 (${device.outlet2Label})`}
                  stroke="#0D9488"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            ) : (
              <LineChart data={device.history} margin={{ top: 10, right: 14, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickColor, fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: gridStroke }}
                  minTickGap={28}
                />
                <YAxis
                  domain={[0, 105]}
                  tick={{ fill: tickColor, fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  unit="%"
                  width={54}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                <Line
                  type="monotone"
                  dataKey="pwmPct"
                  name="Mức sủi (%)"
                  stroke="#0284C7"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="batteryPct"
                  name="Pin dự phòng (%)"
                  stroke="#D97706"
                  strokeWidth={2.5}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
