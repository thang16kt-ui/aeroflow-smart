// Dò Wi-Fi thật quanh nhà bằng máy tính đang chạy ứng dụng (trình duyệt không tự dò được).
// Gắn vào Vite: GET /api/wifi-scan → { networks: [{ ssid, signal, locked, only5g }] }.
// Hiện hỗ trợ Windows (netsh). Máy khác trả lỗi "unsupported", ứng dụng sẽ cho gõ tay tên Wi-Fi.
import { execFile } from 'node:child_process';

const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

/** Đọc kết quả `netsh wlan show networks mode=bssid`, dựa vào thứ tự dòng nên không phụ thuộc ngôn ngữ Windows. */
export function parseNetsh(text) {
  const nets = [];
  let cur = null;
  let bssid = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const ssidMatch = line.match(/^SSID\s+\d+\s*:\s?(.*)$/i);
    if (ssidMatch) {
      cur = { ssid: ssidMatch[1].trim(), fields: [], bssids: [] };
      bssid = null;
      nets.push(cur);
      continue;
    }
    const sep = line.indexOf(' : ');
    if (!cur || sep < 0) continue;
    const value = line.slice(sep + 3).trim();
    if (MAC.test(value)) {
      bssid = { signal: null, band: null, channel: null };
      cur.bssids.push(bssid);
    } else if (!bssid) {
      cur.fields.push(value); // loại mạng, xác thực, mã hóa
    } else if (/^\d{1,3}%$/.test(value)) {
      bssid.signal = Number(value.slice(0, -1));
    } else if (/GHz/i.test(value)) {
      bssid.band = value;
    } else if (/^\d{1,3}$/.test(value) && bssid.signal !== null && bssid.channel === null) {
      bssid.channel = Number(value);
    }
  }
  return nets.map(({ ssid, fields, bssids }) => {
    const [, auth = '', enc = ''] = fields;
    const open = /^(open|mở)$/i.test(auth) || /^(none|không|không có)$/i.test(enc);
    const is5 = (b) => (b.band ? !/^2[.,]4/.test(b.band) : b.channel !== null && b.channel > 14);
    return {
      ssid,
      signal: Math.max(0, ...bssids.map((b) => b.signal ?? 0)),
      locked: !open,
      only5g: bssids.length > 0 && bssids.every(is5),
    };
  });
}

/** Bỏ mạng ẩn, gộp mạng trùng tên (giữ sóng mạnh nhất), xếp sóng mạnh lên đầu. */
export function mergeNetworks(list) {
  const byName = new Map();
  for (const n of list) {
    if (!n.ssid) continue;
    const old = byName.get(n.ssid);
    byName.set(
      n.ssid,
      old
        ? { ...old, signal: Math.max(old.signal, n.signal), only5g: old.only5g && n.only5g, locked: old.locked || n.locked }
        : n
    );
  }
  return [...byName.values()].sort((a, b) => b.signal - a.signal);
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function handle(req, res, next) {
  if (req.method !== 'GET' || req.url?.split('?')[0] !== '/api/wifi-scan') return next();
  if (process.platform !== 'win32') return send(res, 501, { error: 'unsupported' });
  // chcp 65001: bắt netsh in ra UTF-8 để tên Wi-Fi có dấu không bị lỗi chữ.
  execFile(
    'cmd',
    ['/d', '/c', 'chcp 65001 >nul && netsh wlan show networks mode=bssid'],
    { timeout: 8000, windowsHide: true, maxBuffer: 1024 * 1024 },
    (err, stdout) => {
      if (/privacy-location/i.test(stdout || '')) return send(res, 503, { error: 'location_off' });
      if (err) return send(res, 500, { error: 'scan_failed' });
      send(res, 200, { networks: mergeNetworks(parseNetsh(stdout)) });
    }
  );
}

export function wifiScanPlugin() {
  return {
    name: 'aeroflow-wifi-scan',
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}
