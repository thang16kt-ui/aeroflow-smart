export type FaultCode = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 'sensor_error';
export type OutletStatus = 'ok' | 'clog' | 'leak' | 'sensor_error' | 'offline';
export type AirPresetPct = 60 | 80 | 100;
export type AlertSeverity = 'info' | 'warning' | 'critical';
export type MaintenancePartType = 'air_stone_1' | 'air_stone_2';

export type ActiveNav = 'device' | 'fleet' | 'analytics' | 'alerts' | 'demo';
export type FleetFilterStatus = 'all' | 'alerts' | 'battery' | 'offline';
export type FleetViewMode = 'grid' | 'table';

export const AIR_PRESETS: { label: string; pct: AirPresetPct }[] = [
  { label: 'Nhẹ', pct: 60 },
  { label: 'Vừa', pct: 80 },
  { label: 'Mạnh', pct: 100 },
];

export const PWM_MIN_PCT = 40;
export const PWM_MAX_PCT = 100;
export const PWM_BATTERY_MAX = 70;
export const PWM_CLOG_SAFE_PCT = 50;
export const PWM_FEEDING_PCT = 40;
export const THRES_CLOG_RATIO = 1.35;
export const THRES_LEAK_RATIO = 0.60;

export interface FaultInfo {
  label: string;
  shortLabel: string;
  action: string;
  severity: 'ok' | 'warning' | 'critical';
}

export const FAULT_META: Record<FaultCode, FaultInfo> = {
  0: {
    label: 'Hoạt động bình thường',
    shortLabel: 'Ổn định',
    action: 'Cả 2 vòi đang sục khí ổn định.',
    severity: 'ok',
  },
  1: {
    label: 'Nghẹt Vòi 1',
    shortLabel: 'Nghẹt Vòi 1',
    action: 'Đá sủi hoặc dây khí Vòi 1 bị tắc. Hãy vệ sinh đá sủi hoặc kiểm tra dây bị gập.',
    severity: 'critical',
  },
  2: {
    label: 'Nghẹt Vòi 2',
    shortLabel: 'Nghẹt Vòi 2',
    action: 'Đá sủi hoặc dây khí Vòi 2 bị tắc. Hãy vệ sinh đá sủi hoặc kiểm tra dây bị gập.',
    severity: 'critical',
  },
  3: {
    label: 'Nghẹt cả 2 vòi',
    shortLabel: 'Nghẹt 2 vòi',
    action: 'Máy đã tự giảm mức sủi để bảo vệ bơm. Hãy vệ sinh cả hai đá sủi.',
    severity: 'critical',
  },
  4: {
    label: 'Tuột / rò dây Vòi 1',
    shortLabel: 'Rò Vòi 1',
    action: 'Đường khí Vòi 1 bị hở hoặc tuột đầu nối. Hãy kiểm tra lại dây và van 1 chiều.',
    severity: 'warning',
  },
  5: {
    label: 'Tuột / rò dây Vòi 2',
    shortLabel: 'Rò Vòi 2',
    action: 'Đường khí Vòi 2 bị hở hoặc tuột đầu nối. Hãy kiểm tra lại dây và van 1 chiều.',
    severity: 'warning',
  },
  6: {
    label: 'Bơm yếu',
    shortLabel: 'Bơm yếu',
    action: 'Áp suất cả 2 vòi đều thấp bất thường. Hãy kiểm tra dây dẫn hoặc màng bơm.',
    severity: 'critical',
  },
  sensor_error: {
    label: 'Lỗi cảm biến',
    shortLabel: 'Lỗi cảm biến',
    action: 'Không nhận được tín hiệu đo áp suất. Hãy rút nguồn cắm lại hoặc liên hệ hỗ trợ.',
    severity: 'critical',
  },
};

export interface OutletDiagnostic {
  pctOfBaseline: number | null;
  status: OutletStatus;
  statusText: string;
}

export interface Zone {
  id: string;
  name: string;
}

export interface Schedule {
  id: string;
  name: string;
  enabled: boolean;
  startTime: string; // "HH:mm"
  endTime: string;   // "HH:mm"
  days: number[];    // 0 (CN) - 6 (T7)
  targetPwmPct: AirPresetPct;
}

export interface IntermittentConfig {
  enabled: boolean;
  runMinutes: number;
  restMinutes: number;
  phase: 'running' | 'resting';
  phaseRemainingSec: number;
  phaseEndsAt?: number;
}

export interface MaintenancePart {
  id: string;
  type: MaintenancePartType;
  name: string;
  healthPercent: number; // 0 - 100
  lastServicedAt: number;
  intervalDays: number;
}

export interface TelemetryPoint {
  timestamp: number;
  label: string;
  v1Pct: number | null;
  v2Pct: number | null;
  pwmPct: number;
  batteryPct: number;
}

export interface AlertItem {
  id: string;
  deviceId: string;
  deviceName: string;
  code: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  createdAt: number;
  acknowledged: boolean;
  resolved: boolean;
  actionType?: 'mute_buzzer' | 'reconnect';
  actionLabel?: string;
}

export interface EventLog {
  id: string;
  timestamp: number;
  deviceId?: string;
  deviceName?: string;
  category: 'control' | 'fault' | 'power' | 'schedule' | 'maintenance' | 'system';
  severity: AlertSeverity;
  message: string;
}

export interface ToastNotification {
  id: string;
  severity: AlertSeverity | 'success';
  title: string;
  description?: string;
  createdAt: number;
}

export interface Device {
  id: string;
  deviceId: string;
  name: string;
  zoneId: string;
  outlet1Label: string;
  outlet2Label: string;
  notes?: string;
  /** Địa chỉ máy thật trong Wi-Fi nhà (IP hoặc tên .local). Không có = máy mô phỏng. */
  address?: string;
  isCritical: boolean;
  isRunning: boolean;

  baselineP1: number;
  baselineP2: number;
  p1: number;
  p2: number;
  userPwmPct: number;
  currentPwmPct: number;
  onBattery: boolean;
  batteryPct: number;
  buzzerMuted: boolean;
  currentFault: FaultCode;
  simulatedFault: FaultCode;
  lastHeartbeatAt: number;
  online: boolean;
  heartbeatPaused: boolean;

  feedingDurationMin: 10 | 15 | 20;
  feedingRemainingSec: number;
  /** Absolute deadline so background tabs and reloads do not extend feeding mode. */
  feedingEndsAt?: number;
  intermittent: IntermittentConfig;
  schedules: Schedule[];
  /** Lịch đã áp dụng gần nhất — chỉ đổi mức khí khi bước sang khung giờ mới */
  activeScheduleId?: string;
  maintenance: MaintenancePart[];
  history: TelemetryPoint[];
  history1: number[];
  history2: number[];
}
