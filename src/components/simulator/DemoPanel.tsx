import React from 'react';
import { RotateCcw } from 'lucide-react';
import { useAeratorStore } from '../../store/useAeratorStore';
import { SimulatorPanel } from './SimulatorPanel';

export const DemoPanel: React.FC = () => {
  const {
    devices, selectedDeviceId, simSetBattery, toggleMuteBuzzer,
    simForceOffline, simReconnect, simSetFault,
  } = useAeratorStore();
  const device = devices.find((item) => item.id === selectedDeviceId) ?? devices[0];
  if (!device) return null;

  const reset = () => {
    if (!device.online) simReconnect(device.id);
    if (device.onBattery) simSetBattery(device.id, false);
    if (device.simulatedFault !== 0) simSetFault(device.id, 0);
  };

  return (
    <section aria-label="Khu vực Demo" className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
          Máy đang chọn: <strong className="text-slate-900 dark:text-white">{device.name.replace(/^Máy Sủi Oxi 2 Vòi\s*[—–-]\s*/i, '')}</strong>
        </p>
        {!device.address && (
        <button type="button" onClick={reset}
          disabled={device.online && !device.onBattery && device.simulatedFault === 0}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <RotateCcw className="h-4 w-4" aria-hidden="true" />Về bình thường
        </button>
        )}
      </div>
      {device.address ? (
        <p className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm font-semibold text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
          Đây là máy thật nên không thử tình huống giả được. Hãy chọn một máy mẫu để thử Demo.
        </p>
      ) : (
      <SimulatorPanel device={device} alwaysOpen
        onSetBattery={(onBattery) => simSetBattery(device.id, onBattery)}
        onToggleMute={() => toggleMuteBuzzer(device.id)}
        onForceOffline={() => simForceOffline(device.id)}
        onReconnect={() => simReconnect(device.id)}
        onSetFault={(fault) => simSetFault(device.id, fault)} />
      )}
    </section>
  );
};

