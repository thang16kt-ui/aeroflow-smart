import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActiveNav,
  AirPresetPct,
  AlertItem,
  Device,
  EventLog,
  FAULT_META,
  FaultCode,
  IntermittentConfig,
  MaintenancePart,
  PWM_MAX_PCT,
  PWM_MIN_PCT,
  Schedule,
  TelemetryPoint,
  ToastNotification,
  Zone,
} from '../types/aerator';
import { runDiagnosticsTick } from '../engine/diagnosticsEngine';
import { createDeviceTransport } from '../services/deviceTransport';
import {
  deleteDeviceFromSupabase,
  isSupabaseConfigured,
  loadFromSupabase,
  pushEventLogsToSupabase,
  syncDevicesToSupabase,
} from '../services/supabaseSync';

const THEME_KEY = 'aeroflow_theme_v4';
const STATE_KEY = 'aeroflow_state_v1';
const AIR_CYCLE = [60, 80, 100] as const;

interface PersistedState {
  zones: Zone[];
  devices: Device[];
  selectedDeviceId: string;
  eventLogs?: EventLog[];
}

// Dữ liệu localStorage là đầu vào không tin cậy: sai cấu trúc thì bỏ, dùng dữ liệu mẫu.
function loadPersistedState(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<PersistedState>;
    if (!Array.isArray(data.zones) || !Array.isArray(data.devices) || data.devices.length === 0) {
      return null;
    }
    const valid = data.zones.length > 0 && data.zones.every((zone) => zone && typeof zone.id === 'string' && typeof zone.name === 'string') && data.devices.every(
      (d) =>
        d &&
        typeof d.id === 'string' &&
        typeof d.zoneId === 'string' &&
        typeof d.name === 'string' &&
        typeof d.deviceId === 'string' &&
        typeof d.outlet1Label === 'string' &&
        typeof d.outlet2Label === 'string' &&
        (d.address === undefined || typeof d.address === 'string') &&
        ['online', 'isRunning', 'isCritical', 'onBattery', 'buzzerMuted', 'heartbeatPaused'].every((key) => typeof d[key as keyof Device] === 'boolean') &&
        ['p1', 'p2', 'baselineP1', 'baselineP2', 'userPwmPct', 'currentPwmPct', 'batteryPct', 'feedingRemainingSec'].every((key) => Number.isFinite(d[key as keyof Device])) &&
        Object.prototype.hasOwnProperty.call(FAULT_META, d.currentFault) && Object.prototype.hasOwnProperty.call(FAULT_META, d.simulatedFault) &&
        Array.isArray(d.schedules) &&
        d.schedules.every((s) => s && typeof s.id === 'string' && typeof s.startTime === 'string' && typeof s.endTime === 'string' && Array.isArray(s.days) && s.days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) &&
        Array.isArray(d.maintenance) &&
        d.maintenance.every((part) => part && typeof part.id === 'string' && Number.isFinite(part.healthPercent) && Number.isFinite(part.lastServicedAt) && Number.isFinite(part.intervalDays)) &&
        Array.isArray(d.history) &&
        Array.isArray(d.history1) &&
        Array.isArray(d.history2) &&
        typeof d.intermittent === 'object' &&
        d.intermittent !== null &&
        Number.isFinite(d.intermittent.runMinutes) && Number.isFinite(d.intermittent.restMinutes) && Number.isFinite(d.intermittent.phaseRemainingSec)
    );
    if (!valid) return null;
    const now = Date.now();
    const devices = data.devices.map((d) => ({
      ...d,
      lastHeartbeatAt: now,
      maintenance: d.maintenance.filter(
        (part) => part.type === 'air_stone_1' || part.type === 'air_stone_2'
      ),
    }));
    const selectedDeviceId = devices.some((d) => d.id === data.selectedDeviceId)
      ? (data.selectedDeviceId as string)
      : devices[0].id;
    const eventLogs = Array.isArray(data.eventLogs)
      ? data.eventLogs.filter((log) => log && typeof log.id === 'string' && typeof log.message === 'string' && Number.isFinite(log.timestamp)).slice(0, 100)
      : undefined;
    return { zones: data.zones, devices, selectedDeviceId, eventLogs };
  } catch {
    return null;
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function createDefaultZones(): Zone[] {
  return [
    { id: 'zone-living', name: 'Phòng khách' },
    { id: 'zone-balcony', name: 'Ban công' },
  ];
}

function createDefaultSchedules(dayPct: AirPresetPct = 100): Schedule[] {
  return [
    {
      id: makeId('sch'),
      name: 'Ban đêm êm ái',
      enabled: true,
      startTime: '22:00',
      endTime: '06:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      targetPwmPct: 60,
    },
    {
      id: makeId('sch'),
      name: 'Ban ngày tăng khí',
      enabled: true,
      startTime: '06:00',
      endTime: '22:00',
      days: [0, 1, 2, 3, 4, 5, 6],
      targetPwmPct: dayPct,
    },
  ];
}

function createDefaultMaintenance(): MaintenancePart[] {
  const now = Date.now();
  const day = 86_400_000;
  return [
    {
      id: makeId('part'),
      type: 'air_stone_1',
      name: 'Đá sủi Vòi 1',
      healthPercent: 90,
      lastServicedAt: now - 18 * day,
      intervalDays: 60,
    },
    {
      id: makeId('part'),
      type: 'air_stone_2',
      name: 'Đá sủi Vòi 2',
      healthPercent: 88,
      lastServicedAt: now - 20 * day,
      intervalDays: 60,
    },
  ];
}

function createInitialHistory(pwmPct: number, batteryPct: number): TelemetryPoint[] {
  const now = Date.now();
  const pts: TelemetryPoint[] = [];
  for (let i = 15; i >= 0; i--) {
    const ts = now - i * 4000;
    const d = new Date(ts);
    const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
      2,
      '0'
    )}:${String(d.getSeconds()).padStart(2, '0')}`;
    const wave = Math.round(Math.sin(i * 0.6) * 2);
    pts.push({
      timestamp: ts,
      label,
      v1Pct: 100 + wave,
      v2Pct: 100 - wave,
      pwmPct,
      batteryPct,
    });
  }
  return pts;
}

function createSeedDevices(): Device[] {
  const now = Date.now();
  const h1 = createInitialHistory(100, 100);
  const h2 = createInitialHistory(80, 96);

  return [
    {
      id: 'dev-oxi-01',
      deviceId: 'oxi-pump-01',
      name: 'Máy Sủi Oxi 2 Vòi — Phòng Khách',
      zoneId: 'zone-living',
      outlet1Label: 'Nhánh trái',
      outlet2Label: 'Nhánh phải',
      notes: 'Hồ cá chính — bật bảo vệ nhấn giữ 1.5s để tắt.',
      isCritical: true,
      isRunning: true,
      baselineP1: 420000,
      baselineP2: 415000,
      p1: 421000,
      p2: 414500,
      userPwmPct: 100,
      currentPwmPct: 100,
      onBattery: false,
      batteryPct: 100,
      buzzerMuted: false,
      currentFault: 0,
      simulatedFault: 0,
      lastHeartbeatAt: now,
      online: true,
      heartbeatPaused: false,
      feedingDurationMin: 15,
      feedingRemainingSec: 0,
      intermittent: {
        enabled: false,
        runMinutes: 5,
        restMinutes: 5,
        phase: 'running',
        phaseRemainingSec: 300,
      },
      schedules: createDefaultSchedules(100),
      maintenance: createDefaultMaintenance(),
      history: h1,
      history1: h1.map((p) => p.v1Pct ?? 100),
      history2: h1.map((p) => p.v2Pct ?? 100),
    },
    {
      id: 'dev-oxi-02',
      deviceId: 'oxi-pump-02',
      name: 'Máy Sủi Oxi 2 Vòi — Ban Công',
      zoneId: 'zone-balcony',
      outlet1Label: 'Nhánh trái',
      outlet2Label: 'Nhánh phải',
      notes: 'Bể phụ ngoài ban công — chạy mức Vừa 80%.',
      isCritical: false,
      isRunning: true,
      baselineP1: 410000,
      baselineP2: 408000,
      p1: 329000,
      p2: 325500,
      userPwmPct: 80,
      currentPwmPct: 80,
      onBattery: false,
      batteryPct: 96,
      buzzerMuted: false,
      currentFault: 0,
      simulatedFault: 0,
      lastHeartbeatAt: now,
      online: true,
      heartbeatPaused: false,
      feedingDurationMin: 15,
      feedingRemainingSec: 0,
      intermittent: {
        enabled: false,
        runMinutes: 5,
        restMinutes: 5,
        phase: 'running',
        phaseRemainingSec: 300,
      },
      schedules: createDefaultSchedules(80),
      maintenance: createDefaultMaintenance(),
      history: h2,
      history1: h2.map((p) => p.v1Pct ?? 100),
      history2: h2.map((p) => p.v2Pct ?? 100),
    },
  ];
}

function createSeedEventLogs(): EventLog[] {
  const now = Date.now();
  return [
    {
      id: 'evt-init-1',
      timestamp: now - 90_000,
      deviceId: 'dev-oxi-01',
      deviceName: 'Máy Sủi Oxi 2 Vòi — Phòng Khách',
      category: 'system',
      severity: 'info',
      message: 'Nhận Heartbeat ổn định — 2× HX710B bình thường, Pin 18650 đầy 100%.',
    },
    {
      id: 'evt-init-2',
      timestamp: now - 35_000,
      deviceId: 'dev-oxi-02',
      deviceName: 'Máy Sủi Oxi 2 Vòi — Ban Công',
      category: 'control',
      severity: 'info',
      message: 'Đang sục khí mức Vừa (80% PWM).',
    },
  ];
}

export interface DeviceFormInput {
  name: string;
  deviceId: string;
  zoneId: string;
  outlet1Label: string;
  outlet2Label: string;
  isCritical: boolean;
  initialPwmPct?: number;
  feedingDurationMin?: 10 | 15 | 20;
  stoneIntervalDays?: number;
  copySchedulesFromDeviceId?: string | null;
  notes?: string;
  /** Chỉ khi thêm máy thật: địa chỉ tìm được lúc kết nối. */
  address?: string;
}

interface AeratorContextValue {
  theme: 'light' | 'dark';
  activeNav: ActiveNav;
  selectedDeviceId: string;
  tickNow: number;
  zones: Zone[];
  devices: Device[];
  alerts: AlertItem[];
  eventLogs: EventLog[];
  toasts: ToastNotification[];

  toggleTheme: () => void;
  setActiveNav: (nav: ActiveNav) => void;
  selectDevice: (id: string) => void;
  dismissToast: (id: string) => void;
  pushToast: (severity: ToastNotification['severity'], title: string, description?: string) => void;

  // Điều khiển máy thật + #5 (Cho ăn) + #10 (Bật/tắt + Hold 1.5s)
  setDevicePower: (id: string, on: boolean) => void;
  setAirLevel: (id: string, pct: number) => void;
  startFeeding: (id: string, minutes: 10 | 15 | 20) => void;
  stopFeeding: (id: string) => void;
  pressPhysicalButton: (id: string) => void;
  toggleMuteBuzzer: (id: string) => void;

  // #1 Quản lý nhiều máy & khu vực
  addZone: (name: string) => Zone | null;
  renameZone: (zoneId: string, newName: string) => void;
  batchZoneAirLevel: (zoneId: string, pct: AirPresetPct) => void;
  batchZoneFeeding: (zoneId: string) => void;
  addDevice: (input: DeviceFormInput) => Device;
  updateDevice: (id: string, input: DeviceFormInput) => void;
  deleteDevice: (id: string) => void;

  // #6 Lịch & Sủi ngắt quãng
  addSchedule: (deviceId: string, schedule: Omit<Schedule, 'id'>) => void;
  updateSchedule: (deviceId: string, scheduleId: string, patch: Partial<Schedule>) => void;
  deleteSchedule: (deviceId: string, scheduleId: string) => void;
  updateIntermittent: (deviceId: string, patch: Partial<IntermittentConfig>) => void;

  // #7 Bảo trì & Vệ sinh
  serviceMaintenancePart: (deviceId: string, partId: string) => void;

  // #2 Biểu đồ CSV & #3 Cảnh báo
  exportHistoryCsv: (deviceIds: string[]) => void;
  acknowledgeAlert: (alertId: string) => void;
  executeAlertAction: (alert: AlertItem) => void;

  // Chế độ thử nghiệm
  simSetFault: (id: string, fault: FaultCode) => void;
  simSetBattery: (id: string, onBattery: boolean) => void;
  simForceOffline: (id: string) => void;
  simReconnect: (id: string) => void;
}

const AeratorContext = createContext<AeratorContextValue | null>(null);

export const AeratorProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const transportRef = useRef(createDeviceTransport('lan'));

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [persisted] = useState(loadPersistedState);
  const [activeNav, setActiveNav] = useState<ActiveNav>('device');
  const [zones, setZones] = useState<Zone[]>(() => persisted?.zones ?? createDefaultZones());
  const [devices, setDevices] = useState<Device[]>(
    () => persisted?.devices ?? createSeedDevices()
  );
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    () => persisted?.selectedDeviceId ?? 'dev-oxi-01'
  );
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [eventLogs, setEventLogs] = useState<EventLog[]>(() => persisted?.eventLogs ?? createSeedEventLogs());
  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [tickNow, setTickNow] = useState<number>(() => Date.now());

  const devicesRef = useRef<Device[]>(devices);
  devicesRef.current = devices;
  const alertsRef = useRef<AlertItem[]>(alerts);
  alertsRef.current = alerts;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const persistenceRef = useRef<PersistedState>({ zones, devices, selectedDeviceId, eventLogs });
  persistenceRef.current = { zones, devices, selectedDeviceId, eventLogs };
  // Batch synchronous storage writes, and flush before reload/backgrounding on phones.
  useEffect(() => {
    const save = () => {
      try { localStorage.setItem(STATE_KEY, JSON.stringify(persistenceRef.current)); }
      catch { /* Storage can be unavailable; in-memory controls still work. */ }
    };
    const onVisibility = () => { if (document.hidden) save(); };
    const timer = window.setInterval(save, 3000);
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      save();
      window.clearInterval(timer);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    void transportRef.current.connect();
    return () => transportRef.current.disconnect();
  }, []);

  // Đồng bộ dữ liệu máy & nhật ký với Supabase (nếu đã cấu hình biến môi trường)
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let cancelled = false;
    let hydrated = false;
    let lastFingerprint = '';

    const computeFingerprint = () => {
      const cur = persistenceRef.current;
      const devSig = cur.devices
        .map(
          (d) =>
            `${d.id}|${d.deviceId}|${d.name}|${d.outlet1Label}|${d.outlet2Label}|${d.address ?? ''}|${d.isCritical}|${d.isRunning}|${d.userPwmPct}|${d.onBattery}|${Math.round(d.batteryPct)}|${d.simulatedFault}|${d.buzzerMuted}|${d.online}|${d.feedingDurationMin}|${d.feedingRemainingSec > 0}|${d.intermittent.enabled}:${d.intermittent.runMinutes}:${d.intermittent.restMinutes}|${d.schedules.length}:${d.schedules.map((s) => `${s.id}:${s.enabled}:${s.startTime}:${s.endTime}:${s.targetPwmPct}`).join(',')}|${d.maintenance.map((m) => `${m.id}:${Math.round(m.healthPercent)}:${m.lastServicedAt}`).join(',')}`
        )
        .join('||');
      const topLog = cur.eventLogs?.[0]?.id ?? '';
      return `${devSig}###${topLog}`;
    };

    const flushToRemote = () => {
      if (!hydrated) return;
      const fp = computeFingerprint();
      if (fp === lastFingerprint) return;
      lastFingerprint = fp;
      const cur = persistenceRef.current;
      void syncDevicesToSupabase(cur.devices);
      if (cur.eventLogs && cur.eventLogs.length > 0) {
        void pushEventLogsToSupabase(cur.eventLogs);
      }
    };

    void loadFromSupabase().then((remote) => {
      if (cancelled) return;
      if (remote && remote.devices.length > 0) {
        devicesRef.current = remote.devices;
        setDevices(remote.devices);
        setSelectedDeviceId((prev) =>
          remote.devices.some((d) => d.id === prev) ? prev : remote.devices[0].id
        );
        if (remote.eventLogs.length > 0) {
          setEventLogs(remote.eventLogs);
        }
      } else {
        const cur = persistenceRef.current;
        void syncDevicesToSupabase(cur.devices);
        if (cur.eventLogs && cur.eventLogs.length > 0) {
          void pushEventLogsToSupabase(cur.eventLogs);
        }
      }
      hydrated = true;
      lastFingerprint = computeFingerprint();
    });

    const timer = window.setInterval(flushToRemote, 5000);
    const onHidden = () => {
      if (document.hidden) flushToRemote();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  const pushToast = useCallback(
    (severity: ToastNotification['severity'], title: string, description?: string) => {
      const id = makeId('toast');
      setToasts((prev) =>
        [{ id, severity, title, description, createdAt: Date.now() }, ...prev].slice(0, 4)
      );
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const appendLog = useCallback(
    (
      category: EventLog['category'],
      severity: EventLog['severity'],
      message: string,
      device?: { id: string; name: string }
    ) => {
      setEventLogs((prev) =>
        [
          {
            id: makeId('evt'),
            timestamp: Date.now(),
            deviceId: device?.id,
            deviceName: device?.name,
            category,
            severity,
            message,
          },
          ...prev,
        ].slice(0, 100)
      );
    },
    []
  );

  // Vòng lặp 1s (tách side-effect khỏi setState updater để không trùng lặp trong StrictMode)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTickNow(now);

      const stepped = transportRef.current.stepTelemetry(devicesRef.current);
      const result = runDiagnosticsTick(stepped, alertsRef.current, now);

      devicesRef.current = result.devices;
      alertsRef.current = result.alerts;
      setDevices(result.devices);
      setAlerts(result.alerts);

      if (result.newLogs.length > 0) {
        setEventLogs((prev) => [...result.newLogs, ...prev].slice(0, 100));
      }
      if (result.newToasts.length > 0) {
        result.newToasts.forEach((t) => {
          setToasts((prev) => [t, ...prev].slice(0, 4));
          window.setTimeout(() => {
            setToasts((prev) => prev.filter((x) => x.id !== t.id));
          }, 5500);
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const selectDevice = useCallback((id: string) => {
    setSelectedDeviceId(id);
    setActiveNav('device');
  }, []);

  // --- #10 Bật / Tắt bơm ---
  const setDevicePower = useCallback(
    (id: string, on: boolean) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target || !target.online) return;
      appendLog(
        'control',
        on ? 'info' : 'warning',
        on ? 'Đã bật bơm sủi oxy.' : 'Đã tắt nguồn bơm sủi oxy (0% PWM).',
        { id: target.id, name: target.name }
      );
      pushToast(
        on ? 'success' : 'warning',
        on ? `${target.name}: Đã bật bơm` : `${target.name}: Đã tắt bơm`,
        on ? 'Máy đang trở lại mức sủi đã chọn.' : 'Máy đang tạm ngưng sủi.'
      );
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                isRunning: on,
                feedingRemainingSec: on ? d.feedingRemainingSec : 0,
                // Bật lại thì bắt đầu từ pha chạy, không rơi ngay vào pha nghỉ cũ
                intermittent: on
                  ? {
                      ...d.intermittent,
                      phase: 'running' as const,
                      phaseRemainingSec: Math.max(60, d.intermittent.runMinutes * 60),
                      phaseEndsAt: undefined,
                    }
                  : d.intermittent,
              }
            : d
        )
      );
    },
    [appendLog, pushToast]
  );

  const setAirLevel = useCallback(
    (id: string, pct: number) => {
      const clamped = Math.max(PWM_MIN_PCT, Math.min(PWM_MAX_PCT, Math.round(pct)));
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target || !target.online) return;
      void transportRef.current.setAirLevel(target.deviceId, clamped);
      const wasFeeding = target.feedingRemainingSec > 0;
      appendLog(
        'control',
        'info',
        wasFeeding
          ? `Đặt mức sục khí ${clamped}% (kết thúc Cho ăn sớm).`
          : `Đặt mức sục khí ${clamped}%.`,
        { id: target.id, name: target.name }
      );
      // Chọn mức thủ công = người dùng muốn áp dụng ngay, nên dừng Cho ăn đang chạy
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id
            ? { ...d, userPwmPct: clamped, isRunning: true, feedingRemainingSec: 0 }
            : d
        )
      );
    },
    [appendLog]
  );

  // --- #5 Chế độ Cho ăn ---
  const startFeeding = useCallback(
    (id: string, minutes: 10 | 15 | 20) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target || !target.online) return;
      appendLog(
        'schedule',
        'info',
        `Bắt đầu Cho ăn (${minutes} phút — hạ nhẹ 40%, tự phục hồi ${target.userPwmPct}%).`,
        { id: target.id, name: target.name }
      );
      pushToast(
        'info',
        `${target.name}: Bắt đầu cho ăn`,
        `Giảm sủi trong ${minutes} phút, sau đó tự trở lại mức cũ.`
      );
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                isRunning: true,
                feedingDurationMin: minutes,
                feedingRemainingSec: minutes * 60,
                feedingEndsAt: Date.now() + minutes * 60_000,
              }
            : d
        )
      );
    },
    [appendLog, pushToast]
  );

  const stopFeeding = useCallback(
    (id: string) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target || !target.online) return;
      appendLog('schedule', 'info', `Kết thúc sớm chế độ Cho ăn — phục hồi ${target.userPwmPct}%.`, {
        id: target.id,
        name: target.name,
      });
      setDevices((prev) =>
        prev.map((d) => (d.id === id ? { ...d, feedingRemainingSec: 0 } : d))
      );
    },
    [appendLog]
  );

  const toggleMuteBuzzer = useCallback(
    (id: string) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target || !target.online) return;
      const nextMuted = !target.buzzerMuted;
      void transportRef.current.toggleMute(target.deviceId);
      appendLog(
        'control',
        'info',
        nextMuted ? 'Đã tắt tiếng còi báo lỗi.' : 'Đã bật lại tiếng còi.',
        { id: target.id, name: target.name }
      );
      setDevices((prev) =>
        prev.map((d) => (d.id === id ? { ...d, buzzerMuted: nextMuted } : d))
      );
    },
    [appendLog]
  );

  const pressPhysicalButton = useCallback(
    (id: string) => {
      const cur = devicesRef.current.find((d) => d.id === id);
      if (!cur || !cur.online) return;
      if (cur.currentFault !== 0) {
        toggleMuteBuzzer(id);
      } else {
        const next = AIR_CYCLE.find((lvl) => lvl > cur.userPwmPct) ?? AIR_CYCLE[0];
        setAirLevel(id, next);
      }
    },
    [toggleMuteBuzzer, setAirLevel]
  );

  // --- #1 Quản lý Khu vực & Nhiều máy ---
  const addZone = useCallback(
    (name: string): Zone | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const newZone: Zone = { id: makeId('zone'), name: trimmed };
      setZones((prev) => [...prev, newZone]);
      pushToast('success', `Đã thêm khu vực "${trimmed}"`);
      return newZone;
    },
    [pushToast]
  );

  const renameZone = useCallback(
    (zoneId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      setZones((prev) => prev.map((z) => (z.id === zoneId ? { ...z, name: trimmed } : z)));
      pushToast('success', `Đã đổi tên khu vực thành "${trimmed}"`);
    },
    [pushToast]
  );

  const batchZoneAirLevel = useCallback(
    (zoneId: string, pct: AirPresetPct) => {
      const zoneName = zones.find((z) => z.id === zoneId)?.name ?? 'Khu vực';
      setDevices((prev) =>
        prev.map((d) =>
          d.zoneId === zoneId && d.online
            ? { ...d, userPwmPct: pct, isRunning: true, feedingRemainingSec: 0 }
            : d
        )
      );
      appendLog('control', 'info', `${zoneName}: Đặt mức khí ${pct}% cho cả khu vực.`);
      pushToast('success', `${zoneName}: Đã đặt mức ${pct}%`);
    },
    [zones, appendLog, pushToast]
  );

  const batchZoneFeeding = useCallback(
    (zoneId: string) => {
      const zoneName = zones.find((z) => z.id === zoneId)?.name ?? 'Khu vực';
      setDevices((prev) =>
        prev.map((d) =>
          d.zoneId === zoneId && d.online
            ? { ...d, isRunning: true, feedingRemainingSec: d.feedingDurationMin * 60, feedingEndsAt: Date.now() + d.feedingDurationMin * 60_000 }
            : d
        )
      );
      appendLog('schedule', 'info', `${zoneName}: Kích hoạt Cho ăn cả khu.`);
      pushToast('info', `${zoneName}: Đang Cho ăn cả khu`);
    },
    [zones, appendLog, pushToast]
  );

  const addDevice = useCallback(
    (input: DeviceFormInput): Device => {
      const now = Date.now();
      const initPwm = input.initialPwmPct ?? 80;
      const feedingMin = input.feedingDurationMin ?? 15;
      const stoneInterval = input.stoneIntervalDays ?? 60;
      const h = createInitialHistory(initPwm, 100);
      const scale = initPwm / 100;

      // Sao chép lịch & sủi ngắt quãng từ máy nguồn nếu người dùng chọn
      const copySource = input.copySchedulesFromDeviceId
        ? devicesRef.current.find((d) => d.id === input.copySchedulesFromDeviceId)
        : undefined;

      const schedules = copySource
        ? copySource.schedules.map((s) => ({ ...s, id: makeId('sch') }))
        : createDefaultSchedules(initPwm as AirPresetPct);

      const intermittent = copySource
        ? {
            ...copySource.intermittent,
            phase: 'running' as const,
            phaseRemainingSec: Math.max(60, copySource.intermittent.runMinutes * 60),
            phaseEndsAt: undefined,
          }
        : {
            enabled: false,
            runMinutes: 5,
            restMinutes: 5,
            phase: 'running' as const,
            phaseRemainingSec: 300,
          };

      const maintenance = createDefaultMaintenance().map((m) =>
        m.type === 'air_stone_1' || m.type === 'air_stone_2'
          ? { ...m, intervalDays: stoneInterval, healthPercent: 100, lastServicedAt: now }
          : { ...m, healthPercent: 100, lastServicedAt: now }
      );

      const newDev: Device = {
        id: makeId('dev'),
        deviceId: input.deviceId.trim() || `oxi-pump-${Math.floor(10 + Math.random() * 89)}`,
        name: input.name.trim(),
        zoneId: input.zoneId,
        outlet1Label: input.outlet1Label.trim() || 'Nhánh trái',
        outlet2Label: input.outlet2Label.trim() || 'Nhánh phải',
        notes: input.notes?.trim() || undefined,
        isCritical: input.isCritical,
        isRunning: true,
        // Máy thật: mức chuẩn = 0, tự đo khi bơm chạy đều; số đo lấy từ bo mạch.
        ...(input.address
          ? { address: input.address, baselineP1: 0, baselineP2: 0, p1: 0, p2: 0, currentPwmPct: 0 }
          : {
              baselineP1: 420000,
              baselineP2: 415000,
              p1: Math.round(420000 * scale),
              p2: Math.round(415000 * scale),
              currentPwmPct: initPwm,
            }),
        userPwmPct: initPwm,
        onBattery: false,
        batteryPct: 100,
        buzzerMuted: false,
        currentFault: 0,
        simulatedFault: 0,
        lastHeartbeatAt: now,
        online: true,
        heartbeatPaused: false,
        feedingDurationMin: feedingMin,
        feedingRemainingSec: 0,
        intermittent,
        schedules,
        maintenance,
        history: input.address ? [] : h,
        history1: input.address ? [] : h.map((p) => p.v1Pct ?? 100),
        history2: input.address ? [] : h.map((p) => p.v2Pct ?? 100),
      };
      setDevices((prev) => [...prev, newDev]);
      appendLog(
        'system',
        'info',
        `Đã thêm máy mới "${newDev.name}" (${newDev.deviceId}, mức ${initPwm}%${
          copySource ? `, sao chép lịch từ ${copySource.name}` : ''
        }).`,
        { id: newDev.id, name: newDev.name }
      );
      pushToast('success', `Đã thêm "${newDev.name}"`, 'Bạn có thể bắt đầu điều khiển máy.');
      return newDev;
    },
    [appendLog, pushToast]
  );

  const updateDevice = useCallback(
    (id: string, input: DeviceFormInput) => {
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                name: input.name.trim(),
                deviceId: input.deviceId.trim(),
                zoneId: input.zoneId,
                outlet1Label: input.outlet1Label.trim() || 'Nhánh trái',
                outlet2Label: input.outlet2Label.trim() || 'Nhánh phải',
                isCritical: input.isCritical,
                userPwmPct: input.initialPwmPct ?? d.userPwmPct,
                feedingDurationMin: input.feedingDurationMin ?? d.feedingDurationMin,
                maintenance: d.maintenance.map((part) =>
                  (part.type === 'air_stone_1' || part.type === 'air_stone_2') && input.stoneIntervalDays
                    ? { ...part, intervalDays: input.stoneIntervalDays }
                    : part
                ),
                notes: input.notes?.trim() || undefined,
              }
            : d
        )
      );
      pushToast('success', `Đã cập nhật "${input.name.trim()}"`);
    },
    [pushToast]
  );

  const deleteDevice = useCallback(
    (id: string) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (devicesRef.current.length <= 1) {
        pushToast('warning', 'Cần giữ lại ít nhất 1 máy trong hệ thống');
        return;
      }
      setDevices((prev) => prev.filter((d) => d.id !== id));
      setAlerts((prev) => prev.filter((alert) => alert.deviceId !== id));
      void deleteDeviceFromSupabase(id);
      if (selectedDeviceId === id) {
        const next = devicesRef.current.find((d) => d.id !== id);
        if (next) setSelectedDeviceId(next.id);
        setActiveNav('device');
      }
      if (target) {
        appendLog('system', 'warning', `Đã xóa thiết bị "${target.name}".`);
        pushToast('info', `Đã xóa "${target.name}"`);
      }
    },
    [selectedDeviceId, appendLog, pushToast]
  );

  // --- #6 Lịch trình & Sủi ngắt quãng ---
  const addSchedule = useCallback(
    (deviceId: string, schedule: Omit<Schedule, 'id'>) => {
      const target = devicesRef.current.find((d) => d.id === deviceId);
      const sch: Schedule = { ...schedule, id: makeId('sch') };
      setDevices((prev) =>
        prev.map((d) => (d.id === deviceId ? { ...d, schedules: [...d.schedules, sch] } : d))
      );
      if (target) {
        appendLog('schedule', 'info', `Thêm lịch "${sch.name}" (${sch.startTime}–${sch.endTime}, ${sch.targetPwmPct}%).`, {
          id: target.id,
          name: target.name,
        });
      }
      pushToast('success', `Đã thêm lịch "${sch.name}"`);
    },
    [appendLog, pushToast]
  );

  const updateSchedule = useCallback(
    (deviceId: string, scheduleId: string, patch: Partial<Schedule>) => {
      setDevices((prev) =>
        prev.map((d) =>
          d.id === deviceId
            ? {
                ...d,
                schedules: d.schedules.map((s) =>
                  s.id === scheduleId ? { ...s, ...patch } : s
                ),
              }
            : d
        )
      );
    },
    []
  );

  const deleteSchedule = useCallback(
    (deviceId: string, scheduleId: string) => {
      const sch = devicesRef.current
        .find((d) => d.id === deviceId)
        ?.schedules.find((s) => s.id === scheduleId);
      setDevices((prev) =>
        prev.map((d) =>
          d.id === deviceId
            ? { ...d, schedules: d.schedules.filter((s) => s.id !== scheduleId) }
            : d
        )
      );
      if (sch) pushToast('info', `Đã xóa lịch "${sch.name}"`);
    },
    [pushToast]
  );

  const updateIntermittent = useCallback(
    (deviceId: string, patch: Partial<IntermittentConfig>) => {
      const target = devicesRef.current.find((d) => d.id === deviceId);
      if (!target) return;
      const clampMin = (v: number) => Math.min(60, Math.max(1, Math.round(v) || 1));
      const merged: IntermittentConfig = { ...target.intermittent, ...patch };
      merged.runMinutes = clampMin(merged.runMinutes);
      merged.restMinutes = clampMin(merged.restMinutes);
      if (patch.enabled !== undefined || patch.runMinutes !== undefined || patch.restMinutes !== undefined) {
        merged.phase = 'running';
        merged.phaseRemainingSec = Math.max(60, merged.runMinutes * 60);
        merged.phaseEndsAt = undefined;
      }
      // Chỉ ghi nhật ký khi bật/tắt, tránh mỗi lần gõ số phút lại sinh 1 dòng log
      if (patch.enabled !== undefined) {
        appendLog(
          'schedule',
          'info',
          merged.enabled
            ? `Bật Sủi ngắt quãng: chạy ${merged.runMinutes}p / nghỉ ${merged.restMinutes}p.`
            : 'Tắt Sủi ngắt quãng (chạy liên tục).',
          { id: target.id, name: target.name }
        );
        pushToast(
          'info',
          merged.enabled ? 'Đã bật Sủi ngắt quãng' : 'Đã tắt Sủi ngắt quãng',
          merged.enabled
            ? `Chạy ${merged.runMinutes} phút / nghỉ ${merged.restMinutes} phút.`
            : 'Bơm chạy liên tục.'
        );
      }
      setDevices((prev) =>
        prev.map((d) => (d.id === deviceId ? { ...d, intermittent: merged } : d))
      );
    },
    [appendLog, pushToast]
  );

  // --- #7 Bảo trì & Vệ sinh ---
  const serviceMaintenancePart = useCallback(
    (deviceId: string, partId: string) => {
      const target = devicesRef.current.find((d) => d.id === deviceId);
      const part = target?.maintenance.find((p) => p.id === partId);
      if (!target || !part) return;

      const now = Date.now();
      setDevices((prev) =>
        prev.map((d) => {
          if (d.id !== deviceId) return d;
          let nextFault = d.simulatedFault;
          if (part.type === 'air_stone_1') {
            if (nextFault === 1) nextFault = 0;
            else if (nextFault === 3) nextFault = 2;
          } else if (part.type === 'air_stone_2') {
            if (nextFault === 2) nextFault = 0;
            else if (nextFault === 3) nextFault = 1;
          }
          const isStone = part.type === 'air_stone_1' || part.type === 'air_stone_2';
          return {
            ...d,
            // Máy thật: đá sủi mới làm áp suất đổi, nên đo lại mức chuẩn.
            ...(d.address && isStone ? { baselineP1: 0, baselineP2: 0 } : {}),
            simulatedFault: nextFault,
            buzzerMuted: nextFault === 0 ? false : d.buzzerMuted,
            maintenance: d.maintenance.map((p) =>
              p.id === partId ? { ...p, healthPercent: 100, lastServicedAt: now } : p
            ),
          };
        })
      );

      appendLog(
        'maintenance',
        'info',
        `Đã vệ sinh / thay mới "${part.name}" — phục hồi 100%.`,
        { id: target.id, name: target.name }
      );
      pushToast('success', 'Đã ghi nhận chăm sóc máy', 'Đã cập nhật nhắc nhở cho lần tiếp theo.');
    },
    [appendLog, pushToast]
  );

  // --- #2 Xuất CSV & #3 Cảnh báo ---
  const exportHistoryCsv = useCallback(
    (deviceIds: string[]) => {
      const selected = devicesRef.current.filter((d) => deviceIds.includes(d.id));
      if (selected.length === 0) return;
      const rows = ['ThietBi,MaESP32,ThoiGian,Voi1_PctChuan,Voi2_PctChuan,CongSuat_PWM,Pin_Pct'];
      selected.forEach((dev) => {
        dev.history.forEach((pt) => {
          rows.push(
            [
              `"${dev.name.replace(/"/g, '""')}"`,
              `"${dev.deviceId}"`,
              `"${pt.label}"`,
              pt.v1Pct ?? '',
              pt.v2Pct ?? '',
              pt.pwmPct,
              pt.batteryPct,
            ].join(',')
          );
        });
      });
      const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `may-sui-oxi-2-voi-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('success', 'Đã xuất tệp CSV dữ liệu 2 vòi & pin');
    },
    [pushToast]
  );

  const acknowledgeAlert = useCallback((alertId: string) => {
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a))
    );
  }, []);

  const simReconnect = useCallback(
    (id: string) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target) return;
      appendLog('system', 'info', 'Đã kết nối lại Wi-Fi & nhận Heartbeat.', {
        id: target.id,
        name: target.name,
      });
      pushToast('success', `${target.name}: Đã kết nối lại Wi-Fi`);
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id
            ? { ...d, online: true, heartbeatPaused: false, lastHeartbeatAt: Date.now() }
            : d
        )
      );
    },
    [appendLog, pushToast]
  );

  const executeAlertAction = useCallback(
    (alert: AlertItem) => {
      if (alert.actionType === 'mute_buzzer') toggleMuteBuzzer(alert.deviceId);
      else if (alert.actionType === 'reconnect') simReconnect(alert.deviceId);
      acknowledgeAlert(alert.id);
    },
    [toggleMuteBuzzer, simReconnect, acknowledgeAlert]
  );

  // --- Chế độ thử nghiệm ---
  const simSetFault = useCallback(
    (id: string, fault: FaultCode) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target) return;
      const meta = FAULT_META[fault];
      appendLog(
        'fault',
        fault === 0 ? 'info' : meta.severity === 'critical' ? 'critical' : 'warning',
        `[Thử nghiệm] ${meta.label} — ${meta.action}`,
        { id: target.id, name: target.name }
      );
      if (fault !== 0) {
        pushToast(
          meta.severity === 'critical' ? 'critical' : 'warning',
          `${target.name}: ${meta.label}`,
          meta.action
        );
      } else {
        pushToast('success', `${target.name}: Bình thường`);
      }
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id ? { ...d, simulatedFault: fault, buzzerMuted: false } : d
        )
      );
    },
    [appendLog, pushToast]
  );

  const simSetBattery = useCallback(
    (id: string, onBattery: boolean) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target) return;
      appendLog(
        'power',
        onBattery ? 'warning' : 'info',
        onBattery
          ? 'Mất điện lưới → Chuyển Pin dự phòng 18650 (trần 70% PWM).'
          : 'Đã cắm lại nguồn điện USB-C 5V.',
        { id: target.id, name: target.name }
      );
      pushToast(
        onBattery ? 'warning' : 'success',
        onBattery ? `${target.name}: Chạy Pin dự phòng` : `${target.name}: Đã có điện lại`
      );
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                onBattery,
                batteryPct: onBattery && d.batteryPct >= 98 ? 86 : d.batteryPct,
                // Khi cắm điện lại, tự tắt chế độ sủi ngắt đoạn tiết kiệm pin để bơm chạy liên tục
                intermittent: !onBattery
                  ? {
                      ...d.intermittent,
                      enabled: false,
                      phase: 'running' as const,
                      phaseRemainingSec: Math.max(60, d.intermittent.runMinutes * 60),
                      phaseEndsAt: undefined,
                    }
                  : d.intermittent,
              }
            : d
        )
      );
    },
    [appendLog, pushToast]
  );

  const simForceOffline = useCallback(
    (id: string) => {
      const target = devicesRef.current.find((d) => d.id === id);
      if (!target) return;
      appendLog('system', 'critical', 'Mất kết nối Wi-Fi (ngừng Heartbeat).', {
        id: target.id,
        name: target.name,
      });
      pushToast('critical', `${target.name}: Mất kết nối Wi-Fi`);
      setDevices((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                online: false,
                heartbeatPaused: true,
                lastHeartbeatAt: Date.now() - 95_000,
              }
            : d
        )
      );
    },
    [appendLog, pushToast]
  );

  const value: AeratorContextValue = {
    theme,
    activeNav,
    selectedDeviceId,
    tickNow,
    zones,
    devices,
    alerts,
    eventLogs,
    toasts,
    toggleTheme,
    setActiveNav,
    selectDevice,
    dismissToast,
    pushToast,
    setDevicePower,
    setAirLevel,
    startFeeding,
    stopFeeding,
    pressPhysicalButton,
    toggleMuteBuzzer,
    addZone,
    renameZone,
    batchZoneAirLevel,
    batchZoneFeeding,
    addDevice,
    updateDevice,
    deleteDevice,
    addSchedule,
    updateSchedule,
    deleteSchedule,
    updateIntermittent,
    serviceMaintenancePart,
    exportHistoryCsv,
    acknowledgeAlert,
    executeAlertAction,
    simSetFault,
    simSetBattery,
    simForceOffline,
    simReconnect,
  };

  return React.createElement(AeratorContext.Provider, { value }, children);
};

export function useAeratorStore(): AeratorContextValue {
  const ctx = useContext(AeratorContext);
  if (!ctx) throw new Error('useAeratorStore must be used inside AeratorProvider');
  return ctx;
}
