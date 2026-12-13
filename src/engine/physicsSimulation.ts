import {
  Device,
  FaultCode,
  IntermittentConfig,
  OutletDiagnostic,
  PWM_BATTERY_MAX,
  PWM_CLOG_SAFE_PCT,
  PWM_FEEDING_PCT,
  THRES_CLOG_RATIO,
  THRES_LEAK_RATIO,
} from '../types/aerator';

const FAULT_RATIOS: Record<Exclude<FaultCode, 'sensor_error'>, [number, number]> = {
  0: [1.0, 1.0],
  1: [1.46, 1.0],
  2: [1.0, 1.46],
  3: [1.48, 1.45],
  4: [0.44, 1.0],
  5: [1.0, 0.44],
  6: [0.46, 0.45],
};

export function diagnoseOutlet(
  p: number,
  baseline: number,
  currentPwmPct: number,
  online: boolean
): OutletDiagnostic {
  if (!online) {
    return { pctOfBaseline: null, status: 'offline', statusText: 'Mất kết nối' };
  }
  if (p < 0) {
    return { pctOfBaseline: null, status: 'sensor_error', statusText: 'Lỗi cảm biến' };
  }
  if (baseline <= 0) {
    // Máy thật mới thêm: chưa có mức chuẩn, sẽ tự đo khi bơm chạy ổn định.
    return { pctOfBaseline: null, status: 'ok', statusText: 'Đang đo mức chuẩn' };
  }
  const scale = Math.max(currentPwmPct / 100, 0.3);
  const ratio = p / baseline / scale;
  const pct = Math.round(ratio * 100);

  if (ratio >= THRES_CLOG_RATIO) {
    return { pctOfBaseline: pct, status: 'clog', statusText: 'Nghẹt đá sủi' };
  }
  if (ratio <= THRES_LEAK_RATIO) {
    return { pctOfBaseline: pct, status: 'leak', statusText: 'Tuột / rò dây' };
  }
  return { pctOfBaseline: pct, status: 'ok', statusText: 'Ổn định' };
}

export function diagnoseAirLines(
  p1: number,
  p2: number,
  baselineP1: number,
  baselineP2: number,
  currentPwmPct: number
): FaultCode {
  if (p1 < 0 || p2 < 0) return 'sensor_error';
  if (baselineP1 <= 0 || baselineP2 <= 0) return 0;

  const scale = Math.max(currentPwmPct / 100, 0.3);
  const r1 = p1 / baselineP1 / scale;
  const r2 = p2 / baselineP2 / scale;

  const clog1 = r1 >= THRES_CLOG_RATIO;
  const clog2 = r2 >= THRES_CLOG_RATIO;
  const leak1 = r1 <= THRES_LEAK_RATIO;
  const leak2 = r2 <= THRES_LEAK_RATIO;

  if (clog1 && clog2) return 3;
  if (leak1 && leak2) return 6;
  if (clog1 && !clog2) return 1;
  if (clog2 && !clog1) return 2;
  if (leak1 && !leak2) return 4;
  if (leak2 && !leak1) return 5;
  return 0;
}

export function estimateBatteryHours(
  batteryPct: number,
  intermittent?: IntermittentConfig
): string {
  const safePct = Math.max(0, Math.min(100, batteryPct));
  let factor = 1;
  if (intermittent?.enabled) {
    const run = Math.max(1, intermittent.runMinutes);
    const rest = Math.max(0, intermittent.restMinutes);
    // Chu kỳ nghỉ giúp kéo dài thời lượng pin (tối đa khoảng ~1.9x khi 5/5)
    factor = Math.min(2.5, (run + rest * 0.85) / run);
  }
  return ((safePct / 100) * 5.6 * factor).toFixed(1).replace('.', ',');
}

/** Số đo thật gửi về từ bo mạch ESP32 (xem firmware/aeroflow-esp32). */
export interface BoardReading {
  p1: number;
  p2: number;
  pwmPct: number;
  onBattery: boolean;
  batteryPct: number;
}

/** Mức sủi bơm cần chạy lúc này, theo thứ tự ưu tiên: nghẹt → cho ăn → pin → mức người dùng chọn. */
export function computeTargetPwm(device: Device, motorActive: boolean, fault: FaultCode): number {
  if (!motorActive) return 0;
  if (fault === 3) return PWM_CLOG_SAFE_PCT;
  if (device.feedingRemainingSec > 0) return PWM_FEEDING_PCT;
  if (device.onBattery) return Math.min(device.userPwmPct, PWM_BATTERY_MAX);
  return device.userPwmPct;
}

/** Không có `reading` thì mô phỏng; có `reading` thì dùng số đo thật của bo mạch. */
export function stepDevicePhysics(device: Device, now = Date.now(), reading?: BoardReading): Device {
  if (!device.online || device.heartbeatPaused) {
    return device;
  }

  // 1. Sủi ngắt đoạn tiết kiệm pin (chỉ chạy chu kỳ khi đang chạy pin và bơm đang bật)
  let nextIntermittent = device.intermittent;
  if (device.onBattery && device.isRunning && nextIntermittent.enabled) {
    const endsAt = nextIntermittent.phaseEndsAt ?? now + (nextIntermittent.phaseRemainingSec - 1) * 1000;
    let rem = (endsAt - now) / 1000;
    let phase = nextIntermittent.phase;
    if (rem <= 0) {
      const run = Math.max(60, nextIntermittent.runMinutes * 60);
      const rest = Math.max(60, nextIntermittent.restMinutes * 60);
      const cycleOffset = ((phase === 'running' ? run : run + rest) - rem) % (run + rest);
      phase = cycleOffset < run ? 'running' : 'resting';
      rem = phase === 'running' ? run - cycleOffset : run + rest - cycleOffset;
    }
    nextIntermittent = {
      ...nextIntermittent,
      phase,
      phaseRemainingSec: Math.ceil(rem),
      phaseEndsAt: now + rem * 1000,
    };
  }

  const isResting = device.onBattery && nextIntermittent.enabled && nextIntermittent.phase === 'resting';
  const motorActive = device.isRunning && !isResting;

  const fault = reading ? device.currentFault : device.simulatedFault;
  const targetPwm = computeTargetPwm(device, motorActive, fault);

  const diff = targetPwm - device.currentPwmPct;
  const nextPwm = reading
    ? reading.pwmPct
    : Math.abs(diff) <= 5
    ? targetPwm
    : device.currentPwmPct + (diff > 0 ? 5 : -5);

  // Pin 18650 3500mAh: xả theo trạng thái chạy / standby; sạc lại khi cắm USB-C
  const drainRate = motorActive ? 0.12 * (nextPwm / 70) : 0.02;
  const nextBattery = reading
    ? reading.batteryPct
    : device.onBattery
    ? Number(Math.max(5, device.batteryPct - drainRate).toFixed(1))
    : Number(Math.min(100, device.batteryPct + 0.5).toFixed(1));

  // Áp suất 2× HX710B
  let nextP1 = device.p1;
  let nextP2 = device.p2;
  let nextFault: FaultCode = device.currentFault;

  if (!motorActive) {
    nextP1 = 0;
    nextP2 = 0;
    nextFault = 0; // Không chẩn đoán nghẹt/rò khi bơm đang tắt hoặc nghỉ ngắt quãng
  } else if (reading) {
    nextP1 = reading.p1;
    nextP2 = reading.p2;
    nextFault =
      nextP1 < 0 || nextP2 < 0
        ? 'sensor_error'
        : diagnoseAirLines(nextP1, nextP2, device.baselineP1, device.baselineP2, nextPwm);
  } else if (fault === 'sensor_error') {
    nextP1 = -1;
    nextP2 = -1;
    nextFault = 'sensor_error';
  } else {
    const [r1, r2] = FAULT_RATIOS[fault];
    const scale = Math.max(nextPwm / 100, 0.3);
    const wave1 = Math.sin(now / 2500) * 0.012;
    const wave2 = Math.cos(now / 2900) * 0.012;
    const targetP1 = device.baselineP1 * scale * r1 * (1 + wave1);
    const targetP2 = device.baselineP2 * scale * r2 * (1 + wave2);

    nextP1 =
      device.p1 <= 0
        ? Math.round(targetP1)
        : Math.round(device.p1 + (targetP1 - device.p1) * 0.45);
    nextP2 =
      device.p2 <= 0
        ? Math.round(targetP2)
        : Math.round(device.p2 + (targetP2 - device.p2) * 0.45);

    nextFault = diagnoseAirLines(
      nextP1,
      nextP2,
      device.baselineP1,
      device.baselineP2,
      nextPwm
    );
  }

  // Bơm tắt / nghỉ: không có số đo (null) thay vì 0% — tránh biểu đồ hiển thị như đang rò khí
  const d1 = motorActive
    ? diagnoseOutlet(nextP1, device.baselineP1, nextPwm, true)
    : { pctOfBaseline: null };
  const d2 = motorActive
    ? diagnoseOutlet(nextP2, device.baselineP2, nextPwm, true)
    : { pctOfBaseline: null };

  const lastHist = device.history[device.history.length - 1];
  let history = device.history;
  if (!lastHist || now - lastHist.timestamp >= 2000) {
    const dt = new Date(now);
    const label = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(
      2,
      '0'
    )}:${String(dt.getSeconds()).padStart(2, '0')}`;
    history = [
      ...device.history.slice(-29),
      {
        timestamp: now,
        label,
        v1Pct: d1.pctOfBaseline,
        v2Pct: d2.pctOfBaseline,
        pwmPct: nextPwm,
        batteryPct: Math.round(nextBattery),
      },
    ];
  }

  return {
    ...device,
    p1: nextP1,
    p2: nextP2,
    currentPwmPct: nextPwm,
    batteryPct: nextBattery,
    currentFault: nextFault,
    buzzerMuted: nextFault === 0 ? false : device.buzzerMuted,
    intermittent: nextIntermittent,
    lastHeartbeatAt: now,
    history,
    history1:
      d1.pctOfBaseline !== null ? [...device.history1.slice(-23), d1.pctOfBaseline] : device.history1,
    history2:
      d2.pctOfBaseline !== null ? [...device.history2.slice(-23), d2.pctOfBaseline] : device.history2,
  };
}
