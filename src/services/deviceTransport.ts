import { Device } from '../types/aerator';
import { BoardReading, computeTargetPwm, stepDevicePhysics } from '../engine/physicsSimulation';

export interface IDeviceTransport {
  readonly mode: 'mock' | 'lan';
  connect(): Promise<void>;
  disconnect(): void;
  setAirLevel(deviceId: string, pct: number): Promise<boolean>;
  toggleMute(deviceId: string): Promise<boolean>;
  stepTelemetry(devices: Device[]): Device[];
}

export class MockTransport implements IDeviceTransport {
  readonly mode = 'mock' as const;
  async connect(): Promise<void> {}
  disconnect(): void {}
  async setAirLevel(): Promise<boolean> {
    return true;
  }
  async toggleMute(): Promise<boolean> {
    return true;
  }
  stepTelemetry(devices: Device[]): Device[] {
    const now = Date.now();
    return devices.map((d) => stepDevicePhysics(d, now));
  }
}

/** Trạng thái bo mạch trả về từ http://<địa chỉ máy>/api/cmd (xem firmware/aeroflow-esp32). */
export interface BoardState {
  id: string;
  /** Áp suất 2 vòi (số đo HX710B đã trừ mức 0), -1 = lỗi cảm biến. */
  p1: number;
  p2: number;
  /** Mức bơm đang chạy thật, %. */
  pwm: number;
  onBattery: boolean;
  batteryPct: number;
  muted: boolean;
  /** Núm xoay trên máy: null = AUTO (theo ứng dụng). */
  knobPct: number | null;
  /** Tăng 1 mỗi lần xoay núm trên máy. */
  knobSeq: number;
}

function isBoardState(s: unknown): s is BoardState {
  const b = s as BoardState;
  return (
    !!b &&
    typeof b.id === 'string' &&
    [b.p1, b.p2, b.pwm, b.batteryPct, b.knobSeq].every(Number.isFinite) &&
    typeof b.onBattery === 'boolean' &&
    typeof b.muted === 'boolean'
  );
}

/** "192.168.1.23", "aeroflow-a1b2c3.local" hoặc "http://..." → URL tới API của máy. */
export function boardUrl(address: string, path: string): string {
  const host = address.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return `http://${host}${path}`;
}

/** Hỏi máy "bạn là ai". Trả về mã máy (viết thường) hoặc null nếu không thấy. */
export async function fetchBoardId(address: string, timeoutMs = 3000): Promise<string | null> {
  try {
    const res = await fetch(boardUrl(address, '/api/info'), { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const info = (await res.json()) as { id?: unknown };
    return typeof info.id === 'string' ? info.id.toLowerCase() : null;
  } catch {
    return null;
  }
}

const OFFLINE_AFTER_MS = 6000;
const CALIBRATE_MIN_PWM = 40;
const CALIBRATE_STEADY_TICKS = 3;

/**
 * Máy có `address` (máy thật trong Wi-Fi nhà): mỗi giây gửi lệnh cho bo và nhận số đo về.
 * Máy không có `address` (máy mẫu): vẫn mô phỏng như cũ.
 */
export class LanTransport implements IDeviceTransport {
  readonly mode = 'lan' as const;
  private states = new Map<string, { s: BoardState; at: number }>();
  private seenKnobSeq = new Map<string, number>();
  private steady = new Map<string, { pwm: number; ticks: number }>();
  private busy = new Set<string>();
  private addressOf = new Map<string, string>();

  async connect(): Promise<void> {}
  disconnect(): void {}

  // Mức mới được gửi ở lần đồng bộ kế tiếp (≤ 1 giây).
  async setAirLevel(): Promise<boolean> {
    return true;
  }

  async toggleMute(deviceId: string): Promise<boolean> {
    const address = this.addressOf.get(deviceId);
    if (!address) return true;
    try {
      const res = await fetch(boardUrl(address, '/api/cmd'), {
        method: 'POST',
        body: JSON.stringify({ toggleMute: true }),
        signal: AbortSignal.timeout(2500),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  stepTelemetry(devices: Device[]): Device[] {
    const now = Date.now();
    return devices.map((d) => (d.address ? this.stepReal(d, now) : stepDevicePhysics(d, now)));
  }

  private stepReal(device: Device, now: number): Device {
    this.addressOf.set(device.deviceId, device.address!);
    const got = this.states.get(device.id);
    let d = device;

    if (!got || now - got.at > OFFLINE_AFTER_MS) {
      if (d.online) d = { ...d, online: false };
    } else {
      const s = got.s;
      d = { ...d, online: true, onBattery: s.onBattery, buzzerMuted: s.muted };
      // Xoay núm trên máy: lấy mức đó làm mức người dùng chọn.
      const prevSeq = this.seenKnobSeq.get(d.id);
      if (prevSeq !== undefined && prevSeq !== s.knobSeq && s.knobPct !== null) {
        d = { ...d, userPwmPct: s.knobPct, isRunning: true };
      }
      this.seenKnobSeq.set(d.id, s.knobSeq);

      const reading: BoardReading = {
        p1: s.p1,
        p2: s.p2,
        pwmPct: s.pwm,
        onBattery: s.onBattery,
        batteryPct: s.batteryPct,
      };
      d = { ...stepDevicePhysics(d, now, reading), lastHeartbeatAt: got.at };
      d = this.autoCalibrate(d, s);
    }

    this.sync(d);
    return d;
  }

  /** Máy mới (mức chuẩn = 0): đo áp suất khi bơm chạy đều vài giây để làm mức chuẩn. */
  private autoCalibrate(d: Device, s: BoardState): Device {
    if (d.baselineP1 > 0 && d.baselineP2 > 0) {
      this.steady.delete(d.id);
      return d;
    }
    const resting = d.onBattery && d.intermittent.enabled && d.intermittent.phase === 'resting'; // sủi ngắt đoạn chỉ khi chạy pin
    if (!d.isRunning || resting || s.pwm < CALIBRATE_MIN_PWM || s.p1 <= 0 || s.p2 <= 0) {
      this.steady.delete(d.id);
      return d;
    }
    const prev = this.steady.get(d.id);
    const ticks = prev && prev.pwm === s.pwm ? prev.ticks + 1 : 1;
    this.steady.set(d.id, { pwm: s.pwm, ticks });
    if (ticks < CALIBRATE_STEADY_TICKS) return d;

    this.steady.delete(d.id);
    const scale = Math.max(s.pwm / 100, 0.3);
    return { ...d, baselineP1: Math.round(s.p1 / scale), baselineP2: Math.round(s.p2 / scale) };
  }

  private sync(d: Device): void {
    if (this.busy.has(d.id)) return;
    this.busy.add(d.id);
    const resting = d.onBattery && d.intermittent.enabled && d.intermittent.phase === 'resting'; // sủi ngắt đoạn chỉ khi chạy pin
    const run = d.isRunning && !resting;
    // Không đặt Content-Type để trình duyệt gửi dạng text/plain, khỏi phải hỏi CORS trước.
    fetch(boardUrl(d.address!, '/api/cmd'), {
      method: 'POST',
      body: JSON.stringify({
        run,
        pct: computeTargetPwm(d, run, d.currentFault),
        alarm: d.currentFault !== 0,
      }),
      signal: AbortSignal.timeout(2500),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((s: unknown) => {
        if (isBoardState(s)) this.states.set(d.id, { s, at: Date.now() });
      })
      .catch(() => {
        // Máy không trả lời: sau OFFLINE_AFTER_MS sẽ hiện "Mất kết nối".
      })
      .finally(() => this.busy.delete(d.id));
  }
}

export function createDeviceTransport(mode: 'mock' | 'lan' = 'lan'): IDeviceTransport {
  return mode === 'lan' ? new LanTransport() : new MockTransport();
}
