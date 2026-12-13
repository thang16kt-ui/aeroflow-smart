// Bo mạch giả: trả lời giống hệt firmware/aeroflow-esp32, để thử kết nối khi chưa có máy thật.
// Chạy: npm run fake-board        (mặc định cổng 8080, mã máy af-a1b2c3)
// Trong ứng dụng: thêm máy, gõ mã "af-a1b2c3", tới bước tìm máy thì nhập địa chỉ "localhost:8080".
// Gõ vào cửa sổ này để thử tình huống: nghet | ro | matdien | codien | loi | binhthuong
const http = require('node:http');
const readline = require('node:readline');

const PORT = Number(process.argv[2] || 8080);
const ID = (process.argv[3] || 'af-a1b2c3').toLowerCase();

const st = { run: true, pct: 80, alarm: false, pwm: 0, muted: false, onBattery: false, battery: 100, fault: 'ok', knobSeq: 0, lastCmdAt: 0 };
const BASE = [420000, 415000];

setInterval(() => {
  let target = st.run ? st.pct : 0;
  if (st.onBattery) target = Math.min(target, 70);
  st.pwm += Math.max(-5, Math.min(5, target - st.pwm));
  st.battery = st.onBattery ? Math.max(0, st.battery - 0.05) : Math.min(100, st.battery + 0.2);
}, 200);

function pressure(i) {
  if (st.fault === 'loi') return -1;
  if (st.pwm === 0) return 0;
  const ratio = st.fault === 'nghet' ? [1.5, 1.0][i] : st.fault === 'ro' ? [0.4, 1.0][i] : 1;
  const scale = Math.max(st.pwm / 100, 0.3);
  return Math.round(BASE[i] * scale * ratio * (1 + (Math.random() - 0.5) * 0.02));
}

const state = () => ({
  id: ID, fw: 'fake-1.0', p1: pressure(0), p2: pressure(1), pwm: st.pwm,
  onBattery: st.onBattery, batteryPct: Math.round(st.battery), muted: st.muted,
  knobPct: null, knobSeq: st.knobSeq, rssi: -55,
});

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Private-Network': 'true',
};
const json = (res, obj) => { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.method === 'GET' && req.url === '/api/info') return json(res, { id: ID, model: 'AF-2V', fw: 'fake-1.0' });
  if (req.method === 'GET' && req.url === '/api/state') return json(res, state());
  if (req.method === 'POST' && req.url === '/api/cmd') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1000) req.destroy(); });
    req.on('end', () => {
      let c = {};
      try { c = JSON.parse(body); } catch { /* bỏ qua lệnh hỏng */ }
      if (typeof c.run === 'boolean') st.run = c.run;
      if (Number.isInteger(c.pct) && c.pct >= 40 && c.pct <= 100) st.pct = c.pct;
      if (typeof c.alarm === 'boolean') { if (!c.alarm && st.alarm) st.muted = false; st.alarm = c.alarm; }
      if (c.toggleMute === true) st.muted = !st.muted;
      st.lastCmdAt = Date.now();
      json(res, state());
    });
    return;
  }
  res.writeHead(404, cors); res.end('not found');
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Bo mạch giả ${ID} đang chạy: http://localhost:${PORT}  (gõ: nghet | ro | matdien | codien | loi | binhthuong)`);
});

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const cmd = line.trim().toLowerCase();
  if (cmd === 'matdien') st.onBattery = true;
  else if (cmd === 'codien') st.onBattery = false;
  else if (['nghet', 'ro', 'loi'].includes(cmd)) st.fault = cmd;
  else if (cmd === 'binhthuong') { st.fault = 'ok'; st.onBattery = false; }
  else return console.log('Lệnh: nghet | ro | matdien | codien | loi | binhthuong');
  console.log('Đã đổi:', cmd);
});
