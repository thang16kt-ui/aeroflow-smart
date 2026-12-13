import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  Device,
  EventLog,
  FAULT_META,
  FaultCode,
  IntermittentConfig,
  MaintenancePart,
  Schedule,
  TelemetryPoint,
} from '../types/aerator';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false },
    });
  }
  return client;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

interface DeviceRow {
  id: string;
  device_id: string;
  name: string;
  zone_id: string;
  outlet1_label: string;
  outlet2_label: string;
  address: string | null;
  is_critical: boolean;
  is_running: boolean;
  user_pwm_pct: number;
  feeding_duration_min: number;
  intermittent: IntermittentConfig;
  schedules: Schedule[];
  maintenance: MaintenancePart[];
  state: {
    baselineP1?: number;
    baselineP2?: number;
    onBattery?: boolean;
    batteryPct?: number;
    buzzerMuted?: boolean;
    simulatedFault?: FaultCode;
    online?: boolean;
    heartbeatPaused?: boolean;
    feedingRemainingSec?: number;
    feedingEndsAt?: number;
    activeScheduleId?: string;
  } | null;
}

interface EventLogRow {
  id: string;
  device_id: string | null;
  device_name: string | null;
  category: EventLog['category'];
  severity: EventLog['severity'];
  message: string;
  created_at: string;
}

function buildFreshHistory(pwmPct: number, batteryPct: number): TelemetryPoint[] {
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

function deviceToRow(d: Device): DeviceRow {
  return {
    id: d.id,
    device_id: d.deviceId,
    name: d.name,
    zone_id: d.zoneId,
    outlet1_label: d.outlet1Label,
    outlet2_label: d.outlet2Label,
    address: d.address ?? null,
    is_critical: d.isCritical,
    is_running: d.isRunning,
    user_pwm_pct: Math.max(40, Math.min(100, Math.round(d.userPwmPct))),
    feeding_duration_min: d.feedingDurationMin,
    intermittent: d.intermittent,
    schedules: d.schedules,
    maintenance: d.maintenance.filter(
      (part) => part.type === 'air_stone_1' || part.type === 'air_stone_2'
    ),
    state: {
      baselineP1: d.baselineP1,
      baselineP2: d.baselineP2,
      onBattery: d.onBattery,
      batteryPct: d.batteryPct,
      buzzerMuted: d.buzzerMuted,
      simulatedFault: d.simulatedFault,
      online: d.online,
      heartbeatPaused: d.heartbeatPaused,
      feedingRemainingSec: d.feedingRemainingSec,
      feedingEndsAt: d.feedingEndsAt,
      activeScheduleId: d.activeScheduleId,
    },
  };
}

function rowToDevice(row: DeviceRow): Device {
  const now = Date.now();
  const st = row.state ?? {};
  const baselineP1 = typeof st.baselineP1 === 'number' ? st.baselineP1 : 420000;
  const baselineP2 = typeof st.baselineP2 === 'number' ? st.baselineP2 : 415000;
  const pwm = Math.max(40, Math.min(100, row.user_pwm_pct || 80));
  const batteryPct = typeof st.batteryPct === 'number' ? st.batteryPct : 100;
  const scale = pwm / 100;
  const h = buildFreshHistory(pwm, Math.round(batteryPct));
  const simFault =
    st.simulatedFault !== undefined &&
    Object.prototype.hasOwnProperty.call(FAULT_META, st.simulatedFault)
      ? st.simulatedFault
      : 0;
  const feedingMin: 10 | 15 | 20 =
    row.feeding_duration_min === 10 || row.feeding_duration_min === 20
      ? row.feeding_duration_min
      : 15;

  return {
    id: row.id,
    deviceId: row.device_id,
    name: row.name,
    zoneId: row.zone_id || 'zone-living',
    outlet1Label: row.outlet1_label || 'Nhánh trái',
    outlet2Label: row.outlet2_label || 'Nhánh phải',
    address: row.address ?? undefined,
    isCritical: Boolean(row.is_critical),
    isRunning: row.is_running !== false,
    baselineP1,
    baselineP2,
    p1: Math.round(baselineP1 * scale),
    p2: Math.round(baselineP2 * scale),
    userPwmPct: pwm,
    currentPwmPct: pwm,
    onBattery: Boolean(st.onBattery),
    batteryPct,
    buzzerMuted: Boolean(st.buzzerMuted),
    currentFault: simFault,
    simulatedFault: simFault,
    lastHeartbeatAt: now,
    online: st.online !== false,
    heartbeatPaused: Boolean(st.heartbeatPaused),
    feedingDurationMin: feedingMin,
    feedingRemainingSec: typeof st.feedingRemainingSec === 'number' ? st.feedingRemainingSec : 0,
    feedingEndsAt: typeof st.feedingEndsAt === 'number' ? st.feedingEndsAt : undefined,
    intermittent: row.intermittent ?? {
      enabled: false,
      runMinutes: 5,
      restMinutes: 5,
      phase: 'running',
      phaseRemainingSec: 300,
    },
    schedules: Array.isArray(row.schedules) ? row.schedules : [],
    activeScheduleId: st.activeScheduleId,
    maintenance: (() => {
      const filtered = Array.isArray(row.maintenance)
        ? row.maintenance.filter(
            (part) => part.type === 'air_stone_1' || part.type === 'air_stone_2'
          )
        : [];
      if (filtered.length > 0) return filtered;
      const day = 86_400_000;
      return [
        {
          id: `part-${row.id}-s1`,
          type: 'air_stone_1' as const,
          name: 'Đá sủi Vòi 1',
          healthPercent: 90,
          lastServicedAt: now - 18 * day,
          intervalDays: 60,
        },
        {
          id: `part-${row.id}-s2`,
          type: 'air_stone_2' as const,
          name: 'Đá sủi Vòi 2',
          healthPercent: 88,
          lastServicedAt: now - 20 * day,
          intervalDays: 60,
        },
      ];
    })(),
    history: h,
    history1: h.map((p) => p.v1Pct ?? 100),
    history2: h.map((p) => p.v2Pct ?? 100),
  };
}

export async function loadFromSupabase(): Promise<{
  devices: Device[];
  eventLogs: EventLog[];
} | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const [devRes, logRes] = await Promise.all([
      sb.from('aeroflow_devices').select('*').order('created_at', { ascending: true }),
      sb
        .from('aeroflow_event_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80),
    ]);
    if (devRes.error) return null;
    const devices = ((devRes.data ?? []) as DeviceRow[]).map(rowToDevice);
    const eventLogs: EventLog[] = logRes.error
      ? []
      : ((logRes.data ?? []) as EventLogRow[]).map((l) => ({
          id: l.id,
          timestamp: Date.parse(l.created_at) || Date.now(),
          deviceId: l.device_id ?? undefined,
          deviceName: l.device_name ?? undefined,
          category: l.category,
          severity: l.severity,
          message: l.message,
        }));
    return { devices, eventLogs };
  } catch {
    return null;
  }
}

export async function syncDevicesToSupabase(devices: Device[]): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb || devices.length === 0) return false;
  try {
    const { error } = await sb
      .from('aeroflow_devices')
      .upsert(devices.map(deviceToRow), { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
}

export async function deleteDeviceFromSupabase(id: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  try {
    const { error } = await sb.from('aeroflow_devices').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

export async function pushEventLogsToSupabase(logs: EventLog[]): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb || logs.length === 0) return false;
  try {
    const rows = logs.slice(0, 40).map((l) => ({
      id: l.id,
      device_id: l.deviceId ?? null,
      device_name: l.deviceName ?? null,
      category: l.category,
      severity: l.severity,
      message: l.message,
      created_at: new Date(l.timestamp).toISOString(),
    }));
    const { error } = await sb
      .from('aeroflow_event_logs')
      .upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    return !error;
  } catch {
    return false;
  }
}
