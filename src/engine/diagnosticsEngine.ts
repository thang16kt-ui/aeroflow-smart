import {
  AlertItem,
  Device,
  EventLog,
  FAULT_META,
  Schedule,
  ToastNotification,
} from '../types/aerator';

export interface DiagnosticsTickResult {
  devices: Device[];
  alerts: AlertItem[];
  newLogs: EventLog[];
  newToasts: ToastNotification[];
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isScheduleActive(schedule: Schedule, date: Date): boolean {
  const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!schedule.enabled || !validTime.test(schedule.startTime) || !validTime.test(schedule.endTime)) return false;
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const start = minutes(schedule.startTime);
  const end = minutes(schedule.endTime);
  const current = date.getHours() * 60 + date.getMinutes();
  const day = date.getDay();
  if (start === end) return false;
  if (start < end) return schedule.days.includes(day) && current >= start && current < end;
  // The early-morning portion belongs to the day the overnight schedule STARTED.
  return current >= start
    ? schedule.days.includes(day)
    : current < end && schedule.days.includes((day + 6) % 7);
}

/**
 * Chạy mỗi giây trên toàn bộ thiết bị:
 * - Đếm ngược chế độ Cho ăn (#5)
 * - Áp dụng Lịch khung giờ (#6)
 * - Đồng bộ độ bền đá sủi Vòi 1 / Vòi 2 (#7)
 * - Tạo & giải quyết Cảnh báo tập trung (#3)
 */
export function runDiagnosticsTick(
  devices: Device[],
  existingAlerts: AlertItem[],
  now = Date.now()
): DiagnosticsTickResult {
  const newLogs: EventLog[] = [];
  const newToasts: ToastNotification[] = [];

  const curDate = new Date(now);

  const nextDevices = devices.map((dev) => {
    let updated = dev;

    // 1. Đếm ngược Cho ăn (#5)
    if (updated.online && updated.isRunning && updated.feedingRemainingSec > 0) {
      const endsAt = updated.feedingEndsAt ?? now + (updated.feedingRemainingSec - 1) * 1000;
      const rem = Math.max(0, Math.ceil((endsAt - now) / 1000));
      if (rem <= 0) {
        updated = { ...updated, feedingRemainingSec: 0, feedingEndsAt: undefined };
        newLogs.push({
          id: makeId('evt'),
          timestamp: now,
          deviceId: updated.id,
          deviceName: updated.name,
          category: 'schedule',
          severity: 'info',
          message: `Hoàn tất thời gian Cho ăn — tự động phục hồi công suất ${updated.userPwmPct}%.`,
        });
        newToasts.push({
          id: makeId('toast'),
          severity: 'success',
          title: `${updated.name}: Kết thúc Cho ăn`,
          description: 'Máy đã tự trở lại mức sủi trước khi cho ăn.',
          createdAt: now,
        });
      } else {
        updated = { ...updated, feedingRemainingSec: rem, feedingEndsAt: endsAt };
      }
    }

    // 2. Lịch trình theo khung giờ (#6) — chỉ áp dụng khi bước vào khung giờ mới,
    //    để mức khí chỉnh tay trong khung giờ không bị lịch ghi đè lại mỗi phút.
    if (updated.online && updated.isRunning && updated.feedingRemainingSec === 0) {
      // Most recently added schedule wins when time ranges overlap.
      const matched = [...updated.schedules].reverse().find((s) => isScheduleActive(s, curDate));
      if (matched?.id !== updated.activeScheduleId) {
        updated = { ...updated, activeScheduleId: matched?.id };
      }
      if (matched && matched.id !== dev.activeScheduleId && matched.targetPwmPct !== updated.userPwmPct) {
        updated = { ...updated, userPwmPct: matched.targetPwmPct };
        newLogs.push({
          id: makeId('evt'),
          timestamp: now,
          deviceId: updated.id,
          deviceName: updated.name,
          category: 'schedule',
          severity: 'info',
          message: `Áp dụng lịch "${matched.name}" → đặt mức khí ${matched.targetPwmPct}%.`,
        });
      }
    }

    // 3. Đồng bộ tình trạng đá sủi Vòi 1 / Vòi 2 trong Bảo trì (#7)
    const clog1 = updated.simulatedFault === 1 || updated.simulatedFault === 3;
    const clog2 = updated.simulatedFault === 2 || updated.simulatedFault === 3;
    if (clog1 || clog2) {
      updated = {
        ...updated,
        maintenance: updated.maintenance.map((part) => {
          if (part.type === 'air_stone_1' && clog1 && part.healthPercent > 40) {
            return { ...part, healthPercent: 35 };
          }
          if (part.type === 'air_stone_2' && clog2 && part.healthPercent > 40) {
            return { ...part, healthPercent: 35 };
          }
          return part;
        }),
      };
    }

    return updated;
  });

  // 4. Đồng bộ cảnh báo (không trùng lặp theo deviceId + code)
  const alertMap = new Map<string, AlertItem>();
  existingAlerts.forEach((a) => alertMap.set(`${a.deviceId}:${a.code}`, a));
  const activeKeys = new Set<string>();

  const ensureAlert = (
    dev: Device,
    code: string,
    severity: AlertItem['severity'],
    title: string,
    message: string,
    actionType?: AlertItem['actionType'],
    actionLabel?: string
  ) => {
    const key = `${dev.id}:${code}`;
    activeKeys.add(key);
    const existing = alertMap.get(key);
    if (!existing || existing.resolved) {
      alertMap.set(key, {
        id: makeId('alert'),
        deviceId: dev.id,
        deviceName: dev.name,
        code,
        severity,
        title,
        message,
        createdAt: now,
        acknowledged: false,
        resolved: false,
        actionType,
        actionLabel,
      });
    } else {
      alertMap.set(key, { ...existing, title, message, severity, actionType, actionLabel });
    }
  };

  for (const dev of nextDevices) {
    if (!dev.online) {
      ensureAlert(
        dev,
        'offline',
        'critical',
        'Thiết bị tạm mất kết nối Wi-Fi',
        'Không nhận được dữ liệu mới. Kiểm tra nguồn điện và Wi-Fi tại máy; trạng thái bơm hiện chưa xác minh được.',
        'reconnect',
        'Kết nối lại Wi-Fi'
      );
      continue;
    }

    if (dev.isRunning && dev.currentFault !== 0) {
      const meta = FAULT_META[dev.currentFault];
      ensureAlert(
        dev,
        `fault_${dev.currentFault}`,
        meta.severity === 'critical' ? 'critical' : 'warning',
        meta.label,
        meta.action,
        !dev.buzzerMuted ? 'mute_buzzer' : undefined,
        !dev.buzzerMuted ? 'Tắt còi' : undefined
      );
    }

    if (dev.onBattery) {
      const pct = Math.round(dev.batteryPct);
      ensureAlert(
        dev,
        'on_battery',
        pct <= 20 ? 'critical' : 'warning',
        `Đang chạy pin dự phòng (${pct}%)`,
        'Máy đang dùng pin dự phòng. Hãy kiểm tra lại nguồn điện để máy tiếp tục hoạt động.'
      );
    }
  }

  const finalAlerts: AlertItem[] = [];
  alertMap.forEach((alert, key) => {
    if (!activeKeys.has(key) && !alert.resolved) {
      finalAlerts.push({ ...alert, resolved: true });
    } else {
      finalAlerts.push(alert);
    }
  });

  finalAlerts.sort((a, b) => {
    if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
    return b.createdAt - a.createdAt;
  });

  return {
    devices: nextDevices,
    alerts: finalAlerts.slice(0, 60),
    newLogs,
    newToasts,
  };
}
