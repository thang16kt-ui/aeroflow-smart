import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Fish,
  Leaf,
  ShieldAlert,
  Sliders,
  Sparkles,
  Waves,
  Wifi,
  X,
} from 'lucide-react';
import { AIR_PRESETS, AirPresetPct, Device } from '../../types/aerator';
import { DeviceFormInput, useAeratorStore } from '../../store/useAeratorStore';
import { useModal } from '../layout/useModal';
import { PairDeviceSteps, StepBar } from './PairDeviceSteps';

interface DeviceFormModalProps {
  open: boolean;
  editingDevice?: Device | null;
  onClose: () => void;
}

type TankPresetId = 'planted' | 'ornamental' | 'koi' | 'custom';

interface TankPreset {
  id: TankPresetId;
  label: string;
  desc: string;
  pwm: AirPresetPct;
  feedingMin: 10 | 15 | 20;
  stoneDays: number;
  isCritical: boolean;
  outlet1: string;
  outlet2: string;
  suggestedPrefix: string;
  Icon: React.FC<{ className?: string }>;
}

const TANK_PRESETS: TankPreset[] = [
  {
    id: 'planted',
    label: 'Thủy sinh / Tép',
    desc: 'Nhẹ 60% • Sủi mịn dịu',
    pwm: 60,
    feedingMin: 10,
    stoneDays: 60,
    isCritical: false,
    outlet1: 'Đĩa sủi mịn trái',
    outlet2: 'Đĩa sủi mịn phải',
    suggestedPrefix: 'Bể Thủy Sinh',
    Icon: Leaf,
  },
  {
    id: 'ornamental',
    label: 'Cá cảnh',
    desc: 'Vừa 80% • Bảo vệ 1.5s',
    pwm: 80,
    feedingMin: 15,
    stoneDays: 45,
    isCritical: true,
    outlet1: 'Thanh sủi nền',
    outlet2: 'Ngăn lọc tràn',
    suggestedPrefix: 'Bể Cá Cảnh',
    Icon: Fish,
  },
  {
    id: 'koi',
    label: 'Hồ Cá Koi',
    desc: 'Mạnh 100% • Bảo vệ 1.5s',
    pwm: 100,
    feedingMin: 20,
    stoneDays: 30,
    isCritical: true,
    outlet1: 'Đáy hồ chính',
    outlet2: 'Ngăn lọc sinh học',
    suggestedPrefix: 'Hồ Cá Koi',
    Icon: Waves,
  },
  {
    id: 'custom',
    label: 'Tùy chỉnh',
    desc: 'Tự đặt mọi thông số',
    pwm: 80,
    feedingMin: 15,
    stoneDays: 60,
    isCritical: false,
    outlet1: 'Nhánh trái',
    outlet2: 'Nhánh phải',
    suggestedPrefix: 'Máy Sủi Oxi 2 Vòi',
    Icon: Sliders,
  },
];

export const DeviceFormModal: React.FC<DeviceFormModalProps> = ({
  open,
  editingDevice,
  onClose,
}) => {
  const { zones, devices, addDevice, updateDevice, selectDevice } = useAeratorStore();
  const dialogRef = useModal(open, onClose);

  const defaultZoneId = zones[0]?.id ?? 'zone-living';
  const [presetId, setPresetId] = useState<TankPresetId>('ornamental');
  const [name, setName] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [outlet1Label, setOutlet1Label] = useState('Nhánh trái');
  const [outlet2Label, setOutlet2Label] = useState('Nhánh phải');
  const [initialPwmPct, setInitialPwmPct] = useState<number>(80);
  const [feedingDurationMin, setFeedingDurationMin] = useState<10 | 15 | 20>(15);
  const [stoneIntervalDays, setStoneIntervalDays] = useState<number>(45);
  const [isCritical, setIsCritical] = useState(true);
  const [copyFromId, setCopyFromId] = useState<string>('');
  const [openAfterCreate, setOpenAfterCreate] = useState(true);
  // Thêm mới: phải ghép nối xong (QR → chuẩn bị máy → Wi-Fi nhà) mới tới bước đặt tên.
  const [paired, setPaired] = useState(false);
  const [boardAddress, setBoardAddress] = useState<string | undefined>();


  // Tự sinh mã ESP32 chưa trùng
  const nextUniqueDeviceId = useMemo(() => {
    const existing = new Set(devices.map((d) => d.deviceId.toLowerCase()));
    for (let i = 1; i <= 99; i++) {
      const candidate = `oxi-pump-${String(i).padStart(2, '0')}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `oxi-pump-${Math.floor(100 + Math.random() * 899)}`;
  }, [devices]);

  useEffect(() => {
    if (!open) return;
    setPaired(false);
    setBoardAddress(undefined);

    if (editingDevice) {
      setPresetId('custom');
      setName(editingDevice.name);
      setDeviceId(editingDevice.deviceId);
      setOutlet1Label(editingDevice.outlet1Label);
      setOutlet2Label(editingDevice.outlet2Label);
      setInitialPwmPct(editingDevice.userPwmPct);
      setFeedingDurationMin(editingDevice.feedingDurationMin);
      setStoneIntervalDays(
        editingDevice.maintenance.find((m) => m.type === 'air_stone_1')?.intervalDays ?? 60
      );
      setIsCritical(editingDevice.isCritical);
      setCopyFromId('');
    } else {
      const defaultPreset = TANK_PRESETS[1]; // Cá cảnh
      setPresetId(defaultPreset.id);
      setName('');
      setDeviceId(nextUniqueDeviceId);
      setOutlet1Label(defaultPreset.outlet1);
      setOutlet2Label(defaultPreset.outlet2);
      setInitialPwmPct(defaultPreset.pwm);
      setFeedingDurationMin(defaultPreset.feedingMin);
      setStoneIntervalDays(defaultPreset.stoneDays);
      setIsCritical(defaultPreset.isCritical);
      setCopyFromId('');
      setOpenAfterCreate(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingDevice?.id]);

  if (!open) return null;

  const trimmedDeviceId = deviceId.trim().toLowerCase();
  const isDuplicateId =
    trimmedDeviceId.length > 0 &&
    devices.some(
      (d) =>
        d.deviceId.toLowerCase() === trimmedDeviceId &&
        d.id !== editingDevice?.id
    );

  const applyPreset = (preset: TankPreset) => {
    setPresetId(preset.id);
    setInitialPwmPct(preset.pwm);
    setFeedingDurationMin(preset.feedingMin);
    setStoneIntervalDays(preset.stoneDays);
    setIsCritical(preset.isCritical);
    setOutlet1Label(preset.outlet1);
    setOutlet2Label(preset.outlet2);
    if (!name.trim() && preset.id !== 'custom') {
      setName(preset.suggestedPrefix);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isDuplicateId) return;

    const payload: DeviceFormInput = {
      name: name.trim(),
      deviceId: deviceId.trim() || nextUniqueDeviceId,
      zoneId: editingDevice?.zoneId ?? defaultZoneId,
      outlet1Label: outlet1Label.trim() || 'Nhánh trái',
      outlet2Label: outlet2Label.trim() || 'Nhánh phải',
      isCritical,
      initialPwmPct,
      feedingDurationMin,
      stoneIntervalDays,
      copySchedulesFromDeviceId: !editingDevice && copyFromId ? copyFromId : null,
      ...(editingDevice ? {} : { address: boardAddress }),
    };

    if (editingDevice) {
      updateDevice(editingDevice.id, payload);
    } else {
      const created = addDevice(payload);
      if (openAfterCreate) {
        selectDevice(created.id);
      }
    }
    onClose();
  };

  return (
    <div
      className="aero-modal fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="device-modal-title"
      ref={dialogRef}
      tabIndex={-1}
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:px-5 sm:py-4">
          <div>
            <h2
              id="device-modal-title"
              className="text-base font-extrabold text-slate-900 dark:text-white"
            >
              {editingDevice ? 'Chỉnh sửa máy' : 'Thêm máy sủi oxi'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {editingDevice
                ? 'Cập nhật tên gọi, khu vực và cấu hình bảo vệ của máy.'
                : paired
                ? 'Máy đã kết nối. Đặt tên và chọn loại hồ là xong.'
                : 'Quét mã QR trên máy rồi cho máy vào Wi-Fi nhà bạn.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!editingDevice && !paired ? (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
            <PairDeviceSteps
              existingIds={devices.map((d) => d.deviceId.toLowerCase())}
              demoId={nextUniqueDeviceId}
              onPaired={(id, address) => {
                setDeviceId(id);
                setBoardAddress(address);
                setPaired(true);
                setName((n) => n || (TANK_PRESETS.find((t) => t.id === presetId) ?? TANK_PRESETS[1]).suggestedPrefix);
              }}
            />
          </div>
        ) : (
        <>
        <form id="device-form" onSubmit={handleSubmit} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {!editingDevice && (
            <>
              <StepBar n={3} label="Đặt tên và chọn loại hồ" />
              <p className="flex items-center gap-1.5 rounded-xl bg-teal-50 p-3 text-xs font-bold text-teal-800 dark:bg-teal-950/40 dark:text-teal-300">
                <Wifi className="h-4 w-4 shrink-0" aria-hidden="true" />
                {boardAddress
                  ? `Đã nối máy ${deviceId} (địa chỉ ${boardAddress})`
                  : `Đã nối máy mẫu ${deviceId}, số đo sẽ là mô phỏng`}
              </p>
            </>
          )}

          {/* 2. Chọn mẫu bể thông minh (chỉ hiện khi Thêm mới) */}
          {!editingDevice && (
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Chọn loại hồ để cài đặt nhanh
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {TANK_PRESETS.map((p) => {
                  const active = presetId === p.id;
                  const Icon = p.Icon;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyPreset(p)}
                      className={`flex min-h-[72px] flex-col items-start justify-between rounded-xl border p-2.5 text-left transition ${
                        active
                          ? 'border-sky-600 bg-sky-50 text-sky-950 ring-1 ring-sky-600 dark:border-sky-500 dark:bg-sky-950/50 dark:text-white'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-sky-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <Icon
                          className={`h-4 w-4 ${
                            active ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400'
                          }`}
                        />
                        {active && <Check className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />}
                      </div>
                      <div className="mt-1.5">
                        <div className="text-xs font-extrabold leading-tight">{p.label}</div>
                        <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          {p.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Thông tin cơ bản: Tên & Mã máy */}
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="device-name" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Tên thiết bị / Bể *
                </label>
                <input
                  id="device-name"
                  maxLength={100}
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Bể Cá Rồng"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="device-code" className="mb-1 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Mã máy
                </label>
                <input
                  id="device-code"
                  maxLength={64}
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={isDuplicateId}
                  aria-describedby={isDuplicateId ? 'device-code-error' : undefined}
                  type="text"
                  value={deviceId}
                  readOnly={!editingDevice}
                  onChange={(e) => setDeviceId(e.target.value)}
                  className={`min-h-[44px] w-full rounded-xl border bg-slate-50 px-3.5 font-mono text-xs text-slate-900 focus:bg-white focus:outline-none dark:bg-slate-800 dark:text-slate-100 ${
                    isDuplicateId
                      ? 'border-red-500 focus:border-red-500'
                      : 'border-slate-200 focus:border-sky-500 dark:border-slate-700'
                  }`}
                />
                {isDuplicateId && (
                  <p id="device-code-error" role="alert" className="mt-1 flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    Mã này đã tồn tại trên máy khác.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="outlet-one" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tên vòi 1
                </label>
                <input
                  id="outlet-one"
                  maxLength={80}
                  type="text"
                  value={outlet1Label}
                  onChange={(e) => setOutlet1Label(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="outlet-two" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Tên vòi 2
                </label>
                <input
                  id="outlet-two"
                  maxLength={80}
                  type="text"
                  value={outlet2Label}
                  onChange={(e) => setOutlet2Label(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* 4. Cấu hình vận hành mặc định & Sao chép lịch */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Mức sục khí mặc định
                  {!AIR_PRESETS.some((preset) => preset.pct === initialPwmPct) && ` (${initialPwmPct}% tùy chỉnh)`}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {AIR_PRESETS.map((p) => (
                    <button
                      key={p.pct}
                      type="button"
                      aria-pressed={initialPwmPct === p.pct}
                      onClick={() => setInitialPwmPct(p.pct)}
                      className={`tabular-nums min-h-[40px] rounded-xl border text-xs font-bold transition ${
                        initialPwmPct === p.pct
                          ? 'border-sky-600 bg-sky-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {p.label} {p.pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Thời gian Cho ăn mặc định
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([10, 15, 20] as const).map((min) => (
                    <button
                      key={min}
                      type="button"
                      aria-pressed={feedingDurationMin === min}
                      onClick={() => setFeedingDurationMin(min)}
                      className={`tabular-nums min-h-[40px] rounded-xl border text-xs font-bold transition ${
                        feedingDurationMin === min
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {min} phút
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {!editingDevice && devices.length > 0 && (
              <div>
                <label htmlFor="copy-schedules" className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <Copy className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  Dùng lại hẹn giờ của một máy khác
                </label>
                <select
                  id="copy-schedules"
                  value={copyFromId}
                  onChange={(e) => setCopyFromId(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="">Tự tạo lịch mặc định theo mẫu bể ({initialPwmPct}%)</option>
                  {devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      Sao chép từ: {d.name} ({d.schedules.length} lịch)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <input
                type="checkbox"
                checked={isCritical}
                onChange={(e) => setIsCritical(e.target.checked)}
                className="h-4 w-4 rounded text-sky-600"
              />
              <span className="text-xs">
                <strong className="flex items-center gap-1.5 text-sm text-slate-900 dark:text-white">
                  <ShieldAlert className="h-4 w-4 text-rose-500" />
                  Hồ quan trọng (Nhấn giữ 1.5s để tắt bơm)
                </strong>
                <span className="text-slate-500 dark:text-slate-400">
                  Chống tắt nhầm oxy cho bể cá giá trị cao hoặc mật độ cá dày.
                </span>
              </span>
            </label>
          </div>

        </form>
          {/* Always visible above the mobile keyboard and bottom navigation. */}
          <div className="flex shrink-0 flex-col gap-3 border-t border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
            {!editingDevice ? (
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={openAfterCreate}
                  onChange={(e) => setOpenAfterCreate(e.target.checked)}
                  className="h-4 w-4 rounded text-sky-600"
                />
                Mở điều khiển máy mới ngay
              </label>
            ) : (
              <span />
            )}

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
              <button
                type="submit"
                form="device-form"
                disabled={isDuplicateId || !name.trim()}
                className="min-h-[44px] rounded-xl bg-sky-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {editingDevice ? 'Lưu thay đổi' : 'Thêm thiết bị'}
              </button>
            </div>
          </div>
        </>
        )}
      </div>
    </div>
  );
};
