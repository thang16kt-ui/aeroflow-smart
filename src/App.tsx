import React, { lazy, Suspense, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  FlaskConical,
  Info,
  LayoutGrid,
  Moon,
  Sliders,
  Sun,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { AeratorProvider, useAeratorStore } from './store/useAeratorStore';
import { ActiveNav, Device, FAULT_META } from './types/aerator';

import { LiveBubbleCanvas } from './components/device-detail/LiveBubbleCanvas';
import { PumpControlCard } from './components/device-detail/PumpControlCard';
import { DevicePowerStatus } from './components/device-detail/DevicePowerStatus';
import { ScheduleIntermittentTab } from './components/device-detail/ScheduleIntermittentTab';
import { MaintenanceTab } from './components/device-detail/MaintenanceTab';
import { DemoPanel } from './components/simulator/DemoPanel';
import { AlertsCenter } from './components/alerts/AlertsCenter';
import { FleetOverview } from './components/fleet/FleetOverview';
import { DeviceFormModal } from './components/fleet/DeviceFormModal';

type DetailTab = 'schedule' | 'maintenance';
const AnalyticsPanel = lazy(() => import('./components/analytics/AnalyticsPanel').then((module) => ({ default: module.AnalyticsPanel })));

const MainDashboard: React.FC = () => {
  const {
    theme,
    activeNav,
    setActiveNav,
    devices,
    selectedDeviceId,
    selectDevice,
    alerts,
    toasts,
    dismissToast,
    toggleTheme,
    setDevicePower,
    setAirLevel,
    startFeeding,
    stopFeeding,
    updateIntermittent,
    toggleMuteBuzzer,
    simReconnect,
    pushToast,
  } = useAeratorStore();

  const [detailTab, setDetailTab] = useState<DetailTab>('schedule');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);

  const device = devices.find((d) => d.id === selectedDeviceId) ?? devices[0];
  const unresolvedCount = alerts.filter((a) => !a.resolved).length;

  const isResting =
    device.onBattery &&
    device.isRunning &&
    device.intermittent.enabled &&
    device.intermittent.phase === 'resting';
  const motorActive = device.online && device.isRunning && !isResting;
  const faultInfo = FAULT_META[device.currentFault];
  const hasFault = motorActive && device.currentFault !== 0;
  const buzzerRinging = hasFault && !device.buzzerMuted;

  const subtitleText = !device.online
    ? 'Mất kết nối Wi-Fi'
    : !device.isRunning
    ? 'Đang tắt bơm'
    : hasFault
    ? faultInfo.label
    : device.onBattery
    ? 'Đang chạy pin dự phòng'
    : 'Đang hoạt động ổn định';

  const navItems: { id: ActiveNav; label: string; shortLabel: string; badge?: number }[] = [
    { id: 'device', label: 'Điều khiển', shortLabel: 'Điều khiển' },
    { id: 'fleet', label: `Danh sách máy (${devices.length})`, shortLabel: 'Thiết bị' },
    { id: 'analytics', label: 'Biểu đồ', shortLabel: 'Biểu đồ' },
    { id: 'alerts', label: 'Cảnh báo', shortLabel: 'Cảnh báo', badge: unresolvedCount },
    { id: 'demo', label: 'Demo', shortLabel: 'Demo' },
  ];

  const navigate = (nav: ActiveNav) => {
    setActiveNav(nav);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleOpenAdd = () => {
    setEditingDevice(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (d: Device) => {
    setEditingDevice(d);
    setModalOpen(true);
  };

  return (
    <div className="min-h-dvh bg-[#F6F9FC] pb-[calc(5.75rem+env(safe-area-inset-bottom))] text-slate-900 transition-colors dark:bg-[#0B1120] dark:text-slate-100 lg:pb-10">
      <div className="mx-auto flex max-w-6xl flex-col gap-3.5 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] sm:gap-4 sm:px-6 sm:pt-6 lg:gap-5">
        {/* Header sticky tối giản tông Xanh biển & Trắng (Smart Home Applications) */}
        <header className="atmy-card sticky top-[max(0.5rem,env(safe-area-inset-top))] z-40 flex items-center justify-between gap-2 border border-sky-100/90 bg-white/95 px-3 py-2 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 sm:px-5 sm:py-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('device')}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-600 text-white shadow-sm shadow-sky-600/20 transition hover:from-sky-600 hover:to-sky-700"
              aria-label="Về màn hình điều khiển"
            >
              <Waves className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-base">
                AeroFlow <span className="font-semibold text-sky-600 dark:text-sky-400">Smart</span>
              </h1>
              <p
                className={`truncate text-xs font-medium ${
                  activeNav === 'demo'
                    ? 'text-sky-600 dark:text-sky-400'
                    : !device.online
                    ? 'text-slate-500 dark:text-slate-400'
                    : hasFault
                    ? 'text-red-600 dark:text-red-400'
                    : device.onBattery
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-sky-700 dark:text-sky-400'
                }`}
              >
                {activeNav === 'demo' ? 'Demo các tình huống' : subtitleText}
              </p>
            </div>
          </div>

          {/* Desktop Clean Ocean-Blue Pill Navigation */}
          <nav
            aria-label="Điều hướng chính"
            className="hidden items-center gap-1 rounded-xl border border-sky-100 bg-sky-50/70 p-1 dark:border-slate-800 dark:bg-slate-800/80 lg:flex"
          >
            {navItems.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition ${
                    active
                      ? 'bg-sky-600 text-white shadow-xs shadow-sky-600/20'
                      : 'text-slate-600 hover:bg-white/80 hover:text-sky-700 dark:text-slate-300 dark:hover:bg-slate-900/60 dark:hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="tabular-nums rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Header Controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {buzzerRinging && (
              <span
                role="status"
                aria-label="Còi đang kêu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600 dark:border-red-800 dark:bg-red-950/60 dark:text-red-400"
              >
                <Bell className="h-4 w-4 animate-pulse" aria-hidden="true" />
              </span>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Chuyển sang Giao diện Sáng' : 'Chuyển sang Giao diện Tối'
              }
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* VIEW 1: ĐIỀU KHIỂN & GIÁM SÁT MÁY */}
        {activeNav === 'device' && (
          <div className="space-y-3.5 sm:space-y-4 lg:space-y-5">
            {/* Bộ chọn máy trên cùng */}
            <div className="atmy-card border border-slate-200/70 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900 sm:p-3">
              <select
                value={device.id}
                onChange={(e) => selectDevice(e.target.value)}
                aria-label="Chọn máy sủi oxi"
                className="h-11 w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-extrabold leading-normal text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name.replace(/^Máy Sủi Oxi 2 Vòi\s*[—–-]\s*/i, '')}{' '}
                    {!d.online ? '(Mất Wi-Fi)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Chỉ 1 banner ưu tiên có hành động (lỗi + tắt còi). */}
            {hasFault && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-3 shadow-xs sm:items-center sm:justify-between sm:p-4 dark:border-red-800 dark:bg-red-950/35"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                  <div>
                    <h2 className="text-sm font-extrabold text-red-900 dark:text-red-200">
                      {faultInfo.label}
                    </h2>
                    <p className="mt-0.5 text-xs text-red-800/90 dark:text-red-200/85">
                      {faultInfo.action}
                    </p>
                  </div>
                </div>
                {!device.buzzerMuted && (
                  <button
                    type="button"
                    onClick={() => toggleMuteBuzzer(device.id)}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-bold text-white transition hover:bg-red-700 sm:px-4 sm:text-sm"
                  >
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                    <span>Tắt còi</span>
                  </button>
                )}
              </div>
            )}

            {/* Sân khấu chính:
                Mobile (1 cột): Mô phỏng bọt khí → Nguồn & Pin → Điều khiển.
                Desktop: trái = Mô phỏng bọt khí (7 cột), phải = Nguồn & Pin + Điều khiển (5 cột). */}
            <div className="grid grid-cols-1 items-start gap-3.5 sm:gap-4 lg:grid-cols-12 lg:gap-5">
              <div className="lg:col-span-7">
                <LiveBubbleCanvas
                  device={device}
                  onReconnect={() => simReconnect(device.id)}
                />
              </div>

              <div className="space-y-3.5 sm:space-y-4 lg:col-span-5">
                <div className="atmy-card border border-slate-200/70 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 sm:px-5 sm:py-4">
                  <DevicePowerStatus device={device} />
                </div>

                <PumpControlCard
                  key={device.id}
                  device={device}
                  onTogglePower={(on) => setDevicePower(device.id, on)}
                  onEarlyHoldRelease={() =>
                    pushToast(
                      'info',
                      'Đã hủy tắt bơm',
                      `${device.name} là hồ quan trọng — giữ nút đủ 1.5s để tắt.`
                    )
                  }
                  onSetAirLevel={(pct) => setAirLevel(device.id, pct)}
                  onStartFeeding={(min) => startFeeding(device.id, min)}
                  onStopFeeding={() => stopFeeding(device.id)}
                  onUpdateIntermittent={(patch) => updateIntermittent(device.id, patch)}
                />
              </div>
            </div>

            {/* Khối dưới: tự động hóa & bảo trì của máy đang chọn (Biểu đồ/Cảnh báo đã có ở nav chính) */}
            <section aria-labelledby="automation-heading" className="scroll-mt-20 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800 sm:pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="automation-heading"
                  className="text-sm font-extrabold text-slate-900 dark:text-white"
                >
                  Hẹn giờ &amp; Chăm sóc máy
                  <span className="ml-1.5 font-semibold text-slate-500 dark:text-slate-400">
                    • {device.name}
                  </span>
                </h2>
                <div
                  role="tablist"
                  aria-label="Hẹn giờ và chăm sóc"
                  className="flex w-full overflow-x-auto rounded-xl border border-sky-100 bg-white p-1 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:w-auto"
                >
                {(
                  [
                    { id: 'schedule', label: 'Hẹn giờ' },
                    { id: 'maintenance', label: 'Chăm sóc' },
                  ] as { id: DetailTab; label: string }[]
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={detailTab === t.id}
                    onClick={() => setDetailTab(t.id)}
                    className={`min-h-[42px] flex-1 whitespace-nowrap rounded-lg px-4 text-xs font-bold transition sm:px-5 sm:text-sm ${
                      detailTab === t.id
                        ? 'bg-sky-600 text-white shadow-xs shadow-sky-600/20'
                        : 'text-slate-600 hover:bg-sky-50 hover:text-sky-700 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                </div>
              </div>

              {detailTab === 'schedule' && <ScheduleIntermittentTab key={device.id} device={device} />}
              {detailTab === 'maintenance' && <MaintenanceTab device={device} />}

            </section>
          </div>
        )}

        {activeNav === 'demo' && <DemoPanel />}

        {/* VIEW 2: DANH SÁCH MÁY (DẠNG PHẲNG — KHÔNG CHIA NHÁNH) */}
        {activeNav === 'fleet' && (
          <FleetOverview onAddDevice={handleOpenAdd} onEditDevice={handleOpenEdit} />
        )}

        {/* VIEW 3: BIỂU ĐỒ TỔNG HỢP (#2) */}
        {activeNav === 'analytics' && <Suspense fallback={<p role="status" className="p-5 text-sm">Đang tải biểu đồ…</p>}><AnalyticsPanel /></Suspense>}

        {/* VIEW 4: TRUNG TÂM CẢNH BÁO & NHẬT KÝ (#3) */}
        {activeNav === 'alerts' && <AlertsCenter />}
      </div>

      {/* Mobile Clean White Bottom Navigation (Smart Home Applications style) */}
      <nav
        aria-label="Điều hướng"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-sky-100 bg-white/95 px-2 pt-1.5 shadow-[0_-4px_20px_rgba(2,132,199,0.06)] backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden"
        style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
          {[
            { id: 'device' as const, label: 'Điều khiển', Icon: Sliders, badge: 0 },
            { id: 'fleet' as const, label: 'Thiết bị', Icon: LayoutGrid, badge: 0 },
            { id: 'analytics' as const, label: 'Biểu đồ', Icon: BarChart3, badge: 0 },
            { id: 'alerts' as const, label: 'Cảnh báo', Icon: Bell, badge: unresolvedCount },
            { id: 'demo' as const, label: 'Demo', Icon: FlaskConical, badge: 0 },
          ].map(({ id, label, Icon, badge }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  navigate(id);
                }}
                className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-bold transition ${
                  active
                    ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                    : 'text-slate-500 hover:text-sky-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {badge > 0 && (
                    <span className="tabular-nums absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-extrabold text-white">
                      {badge}
                    </span>
                  )}
                </span>
                <span className="leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Live Toast Notifications (#3) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-3 z-[60] flex w-[calc(100vw-24px)] max-w-sm flex-col gap-2 sm:right-5 lg:bottom-5"
      >
        {toasts.map((toast) => {
          const styles =
            toast.severity === 'critical'
              ? 'border-red-300 bg-white text-slate-900 dark:border-red-800 dark:bg-slate-900 dark:text-slate-100'
              : toast.severity === 'warning'
              ? 'border-amber-300 bg-white text-slate-900 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100'
              : toast.severity === 'success'
              ? 'border-teal-300 bg-white text-slate-900 dark:border-teal-800 dark:bg-slate-900 dark:text-slate-100'
              : 'border-sky-300 bg-white text-slate-900 dark:border-sky-800 dark:bg-slate-900 dark:text-slate-100';

          const Icon =
            toast.severity === 'critical' || toast.severity === 'warning'
              ? AlertTriangle
              : toast.severity === 'success'
              ? CheckCircle2
              : Info;

          const iconColor =
            toast.severity === 'critical'
              ? 'text-red-600 dark:text-red-400'
              : toast.severity === 'warning'
              ? 'text-amber-600 dark:text-amber-400'
              : toast.severity === 'success'
              ? 'text-teal-600 dark:text-teal-400'
              : 'text-sky-600 dark:text-sky-400';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-3.5 shadow-xl ${styles}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold leading-snug">{toast.title}</div>
                {toast.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Đóng thông báo"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Device Modal (#1) */}
      <DeviceFormModal
        open={modalOpen}
        editingDevice={editingDevice}
        onClose={() => {
          setModalOpen(false);
          setEditingDevice(null);
        }}
      />

    </div>
  );
};

export function App() {
  return (
    <AeratorProvider>
      <MainDashboard />
    </AeratorProvider>
  );
}

export default App;
