const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Run the actual TypeScript engine without adding a test-framework dependency.
const cache = new Map();
function load(relative) {
  const filename = path.resolve(__dirname, '..', relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInThisContext(`(function(require,module,exports){${compiled}\n})`, { filename })(
    (id) => load(path.relative(path.resolve(__dirname, '..'), path.resolve(path.dirname(filename), id + '.ts'))),
    module, module.exports
  );
  return module.exports;
}
const { isScheduleActive, runDiagnosticsTick } = load('src/engine/diagnosticsEngine.ts');
const { stepDevicePhysics } = load('src/engine/physicsSimulation.ts');

const schedule = (patch = {}) => ({ id: 'night', name: 'Night', enabled: true, startTime: '22:00', endTime: '06:00', days: [1], targetPwmPct: 60, ...patch });
const device = (patch = {}) => ({
  id: 'test', deviceId: 'test', name: 'Test tank', zoneId: 'test',
  isRunning: true, online: true, heartbeatPaused: false, onBattery: false,
  userPwmPct: 100, currentPwmPct: 100, batteryPct: 90,
  baselineP1: 420000, baselineP2: 415000, p1: 420000, p2: 415000,
  currentFault: 0, simulatedFault: 0, buzzerMuted: false,
  feedingRemainingSec: 0, lastHeartbeatAt: 1000,
  intermittent: { enabled: false, runMinutes: 1, restMinutes: 1, phase: 'running', phaseRemainingSec: 60 },
  schedules: [], maintenance: [], history: [], history1: [], history2: [], ...patch,
});

test('Monday overnight schedule continues into Tuesday morning, not Monday morning', () => {
  assert.equal(isScheduleActive(schedule(), new Date(2026, 11, 7, 23)), true);
  assert.equal(isScheduleActive(schedule(), new Date(2026, 11, 8, 5, 59)), true);
  assert.equal(isScheduleActive(schedule(), new Date(2026, 11, 7, 5)), false);
  assert.equal(isScheduleActive(schedule(), new Date(2026, 11, 8, 22)), false);
  assert.equal(isScheduleActive(schedule(), new Date(2026, 11, 8, 6)), false);
});

test('Daytime, disabled and malformed schedules respect boundaries', () => {
  const s = schedule({ startTime: '10:00', endTime: '12:00' });
  assert.equal(isScheduleActive(s, new Date(2026, 11, 7, 10)), true);
  assert.equal(isScheduleActive(s, new Date(2026, 11, 7, 12)), false);
  assert.equal(isScheduleActive({ ...s, enabled: false }, new Date(2026, 11, 7, 11)), false);
  assert.equal(isScheduleActive({ ...s, startTime: '25:00' }, new Date(2026, 11, 7, 11)), false);
});

test('New overlapping schedule takes priority over the all-day default', () => {
  const now = new Date(2026, 11, 7, 11).getTime();
  const d = device({ schedules: [schedule({ id: 'default', startTime: '06:00', endTime: '22:00', targetPwmPct: 100 }), schedule({ id: 'custom', startTime: '10:00', endTime: '12:00', targetPwmPct: 60 })] });
  const result = runDiagnosticsTick([d], [], now).devices[0];
  assert.equal(result.userPwmPct, 60);
  assert.equal(result.activeScheduleId, 'custom');
});

test('Manual override survives ticks within the same active schedule', () => {
  const now = new Date(2026, 11, 7, 23).getTime();
  const result = runDiagnosticsTick([device({ schedules: [schedule()], activeScheduleId: 'night', userPwmPct: 80 })], [], now);
  assert.equal(result.devices[0].userPwmPct, 80);
});

test('Feeding countdown catches up after tab suspension and JSON reload', () => {
  const d = JSON.parse(JSON.stringify(device({ feedingRemainingSec: 600, feedingEndsAt: 601000 })));
  assert.equal(runDiagnosticsTick([d], [], 301000).devices[0].feedingRemainingSec, 300);
  const finished = runDiagnosticsTick([d], [], 602000);
  assert.equal(finished.devices[0].feedingRemainingSec, 0);
  assert.equal(finished.newLogs.length, 1);
  assert.equal(runDiagnosticsTick(finished.devices, [], 603000).newLogs.length, 0);
});

test('Intermittent phase catches up across several cycles and a reload when on battery', () => {
  const d = device({ onBattery: true, intermittent: { enabled: true, runMinutes: 1, restMinutes: 1, phase: 'running', phaseRemainingSec: 60, phaseEndsAt: 61000 } });
  const resting = stepDevicePhysics(d, 71000);
  assert.equal(resting.intermittent.phase, 'resting');
  assert.equal(resting.intermittent.phaseRemainingSec, 50);
  const resumed = stepDevicePhysics(JSON.parse(JSON.stringify(d)), 251000);
  assert.equal(resumed.intermittent.phase, 'running');
  assert.equal(resumed.intermittent.phaseRemainingSec, 50);
  const onAc = stepDevicePhysics(device({ onBattery: false, intermittent: { enabled: true, runMinutes: 1, restMinutes: 1, phase: 'resting', phaseRemainingSec: 50, phaseEndsAt: 52000 } }), 2000);
  assert.equal(onAc.currentPwmPct, 100);
});

test('Stopped and resting pumps do not produce false leak faults', () => {
  const stopped = stepDevicePhysics(device({ isRunning: false }), 2000);
  assert.equal(stopped.currentFault, 0);
  assert.equal(stopped.history.at(-1).v1Pct, null);
  const resting = stepDevicePhysics(device({ onBattery: true, intermittent: { enabled: true, runMinutes: 1, restMinutes: 1, phase: 'resting', phaseRemainingSec: 50, phaseEndsAt: 52000 } }), 2000);
  assert.equal(resting.currentFault, 0);
  assert.equal(resting.p1, 0);
});

test('Battery and two-outlet clog protection cap PWM', () => {
  const battery = stepDevicePhysics(device({ onBattery: true, currentPwmPct: 70 }), 2000);
  assert.equal(battery.currentPwmPct, 70);
  const clogged = stepDevicePhysics(device({ simulatedFault: 3, currentPwmPct: 50 }), 2000);
  assert.equal(clogged.currentPwmPct, 50);
});

test('Alerts are deduplicated, acknowledgement survives ticks, recovery resolves them', () => {
  const faulty = device({ currentFault: 1 });
  const first = runDiagnosticsTick([faulty], [], 1000);
  const acknowledged = first.alerts.map((a) => ({ ...a, acknowledged: true }));
  const repeated = runDiagnosticsTick([faulty], acknowledged, 2000);
  assert.equal(repeated.alerts.length, 1);
  assert.equal(repeated.alerts[0].id, first.alerts[0].id);
  assert.equal(repeated.alerts[0].acknowledged, true);
  assert.equal(runDiagnosticsTick([device()], repeated.alerts, 3000).alerts[0].resolved, true);
});

const { parsePairingCode, isValidWifiPassword, mdnsAddress, subnetHosts } = load('src/services/pairing.ts');

test('QR pairing code accepts AEROFLOW: prefix or bare code, rejects junk', () => {
  assert.equal(parsePairingCode('AEROFLOW:AF-A1B2C3'), 'af-a1b2c3');
  assert.equal(parsePairingCode('  oxi-pump-07 '), 'oxi-pump-07');
  assert.equal(parsePairingCode('https://example.com/x'), null);
  assert.equal(parsePairingCode(''), null);
  assert.equal(isValidWifiPassword('1234567', false), false);
  assert.equal(isValidWifiPassword('12345678', false), true);
  assert.equal(mdnsAddress('af-a1b2c3'), 'aeroflow-a1b2c3.local');
});

test('subnet scan only for private IPv4 page hosts', () => {
  const hosts = subnetHosts('192.168.1.10');
  assert.equal(hosts.length, 253);
  assert.ok(hosts.includes('192.168.1.1') && hosts.includes('192.168.1.254') && !hosts.includes('192.168.1.10'));
  assert.deepEqual(subnetHosts('localhost'), []);
  assert.deepEqual(subnetHosts('8.8.8.8'), []);
  assert.deepEqual(subnetHosts('aeroflow.onrender.com'), []);
});

test('Windows Wi-Fi scan parser works for English and localized netsh output', async () => {
  const { parseNetsh, mergeNetworks } = await import('../tools/wifi-scan.mjs');
  const en = [
    'Interface name : Wi-Fi',
    'There are 3 networks currently visible.',
    '',
    'SSID 1 : Wifi_Nha',
    '    Network type            : Infrastructure',
    '    Authentication          : WPA2-Personal',
    '    Encryption              : CCMP',
    '    BSSID 1                 : aa:bb:cc:dd:ee:01',
    '         Signal             : 92%',
    '         Radio type         : 802.11n',
    '         Band               : 2.4 GHz',
    '         Channel            : 6',
    '    BSSID 2                 : aa:bb:cc:dd:ee:02',
    '         Signal             : 80%',
    '         Radio type         : 802.11ac',
    '         Band               : 5 GHz',
    '         Channel            : 36',
    '',
    'SSID 2 : Nha_5G',
    '    Network type            : Infrastructure',
    '    Authentication          : WPA2-Personal',
    '    Encryption              : CCMP',
    '    BSSID 1                 : aa:bb:cc:dd:ee:03',
    '         Signal             : 70%',
    '         Radio type         : 802.11ac',
    '         Channel            : 44',
    '         Basic rates (Mbps) : 6 12 24',
    '',
    'SSID 3 : ',
    '    Network type            : Infrastructure',
    '    Authentication          : Open',
    '    Encryption              : None',
    '    BSSID 1                 : aa:bb:cc:dd:ee:04',
    '         Signal             : 30%',
    '         Channel            : 11',
  ].join('\r\n');
  const vi = [
    'SSID 1 : Quán Cà Phê',
    '    Loại mạng               : Cơ sở hạ tầng',
    '    Xác thực                : Mở',
    '    Mã hóa                  : Không có',
    '    BSSID 1                 : 11:22:33:44:55:66',
    '         Tín hiệu           : 45%',
    '         Kênh               : 1',
  ].join('\n');
  const list = mergeNetworks([...parseNetsh(en), ...parseNetsh(vi)]);
  assert.deepEqual(list, [
    { ssid: 'Wifi_Nha', signal: 92, locked: true, only5g: false },
    { ssid: 'Nha_5G', signal: 70, locked: true, only5g: true },
    { ssid: 'Quán Cà Phê', signal: 45, locked: false, only5g: false },
  ]);
});
