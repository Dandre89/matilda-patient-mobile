// Watch pairing + sync, wired to the same Moyoung BLE protocol as web's
// Chrome-Bluetooth sync (watchBluetooth.ts) and the same real backend
// import endpoint (POST /api/devices/dafit-import). Unlike web's
// Python/Task-Scheduler auto-sync path (which needs a separate paired
// token), this mirrors web's in-browser "Pair & Sync (Chrome Bluetooth)"
// flow -- it runs entirely inside the app, using the same Cognito
// session already authenticating every other screen, tagged with its
// own X-Sync-Trigger value so "last synced" can tell a mobile-app sync
// apart from a desktop-browser one or the unattended script.
//
// Real, honest limitation carried over from web's own BLE sync: this
// only runs while the app is open and in the foreground -- there is no
// way to keep a BLE GATT connection alive from a backgrounded RN app on
// either platform without a much bigger (and battery-costly) background-
// mode setup, which hasn't been asked for.
//
// FLAGGED HONESTLY (see watchBluetooth.ts's own top-of-file comment):
// this has never run against real hardware. Expect a live-debugging pass
// with Darren's actual phone + watch, the same way web's own version
// needed several rounds before the byte offsets/command IDs were right.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, PermissionsAndroid } from 'react-native';
import { BleManager, Device, State as BleState } from 'react-native-ble-plx';
import * as SecureStore from 'expo-secure-store';
import { apiGet, apiPost } from '../api/client';
import { syncWatch, type WatchSyncResult } from '../utils/watchBluetooth';

const PAIRED_DEVICE_ID_KEY = 'matilda_ble_device_id';
const PAIRED_DEVICE_NAME_KEY = 'matilda_ble_device_name';
const SCAN_TIMEOUT_MS = 12000;

export interface FoundDevice {
  id: string;
  name: string;
  rssi: number | null;
}

export interface SyncStatus {
  lastImportedAt: string | null;
  lastImportSource: string | null;
  paired: boolean;
  deviceLabel: string | null;
}

// Single module-scope BleManager instance -- react-native-ble-plx docs
// explicitly warn against creating more than one.
let managerInstance: BleManager | null = null;
function getManager(): BleManager {
  if (!managerInstance) managerInstance = new BleManager();
  return managerInstance;
}

async function requestAndroidBlePermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : parseInt(String(Platform.Version), 10);
  try {
    if (apiLevel >= 31) {
      const result = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
        PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      ]);
      return (
        result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] === PermissionsAndroid.RESULTS.GRANTED &&
        result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] === PermissionsAndroid.RESULTS.GRANTED
      );
    }
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export function useWatchSync() {
  const manager = getManager();
  const [bleState, setBleState] = useState<BleState | null>(null);
  const [scanning, setScanning] = useState(false);
  const [foundDevices, setFoundDevices] = useState<FoundDevice[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncLog, setSyncLog] = useState<string[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{ daysImported: number; heartRateImported: number } | null>(null);
  const [pairedDeviceId, setPairedDeviceId] = useState<string | null>(null);
  const [pairedDeviceName, setPairedDeviceName] = useState<string | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const sub = manager.onStateChange(state => setBleState(state), true);
    return () => sub.remove();
  }, [manager]);

  useEffect(() => {
    (async () => {
      const [id, name] = await Promise.all([
        SecureStore.getItemAsync(PAIRED_DEVICE_ID_KEY),
        SecureStore.getItemAsync(PAIRED_DEVICE_NAME_KEY),
      ]);
      setPairedDeviceId(id);
      setPairedDeviceName(name);
    })();
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const resp = await apiGet<{ success: boolean; data: SyncStatus }>('/api/devices/dafit-import/status');
      if (resp.success) setStatus(resp.data);
    } catch {
      // Non-fatal -- the rest of the card still works without a status line.
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const stopScan = useCallback(() => {
    manager.stopDeviceScan();
    setScanning(false);
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
  }, [manager]);

  /**
   * Opens a fresh scan. Most watches (confirmed with web's own Python/
   * browser tools against the real R50 Pro) don't put their full GATT
   * service list in the plain advertisement, so this can't filter by
   * UUID the way a more cooperative device would -- it lists everything
   * nearby, sorted by signal strength, and lets the person pick by name,
   * same fallback web's sync.py and watchBluetooth.ts both needed.
   */
  const startScan = useCallback(async () => {
    setSyncError(null);
    setFoundDevices([]);
    const granted = await requestAndroidBlePermissions();
    if (!granted) {
      setSyncError('Bluetooth permission was not granted.');
      return;
    }
    setScanning(true);
    const seen = new Map<string, FoundDevice>();
    manager.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
      if (error) {
        setSyncError(error.message || 'Scan failed.');
        stopScan();
        return;
      }
      if (!device) return;
      seen.set(device.id, { id: device.id, name: device.name || device.localName || 'Unknown device', rssi: device.rssi });
      setFoundDevices(Array.from(seen.values()).sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999)));
    });
    scanTimeoutRef.current = setTimeout(stopScan, SCAN_TIMEOUT_MS);
  }, [manager, stopScan]);

  const forgetDevice = useCallback(async () => {
    await SecureStore.deleteItemAsync(PAIRED_DEVICE_ID_KEY);
    await SecureStore.deleteItemAsync(PAIRED_DEVICE_NAME_KEY);
    setPairedDeviceId(null);
    setPairedDeviceName(null);
  }, []);

  const runSync = useCallback(async (device: Device) => {
    setSyncing(true);
    setSyncError(null);
    setSyncLog([]);
    try {
      const result: WatchSyncResult = await syncWatch(device);
      setSyncLog(result.log);

      await SecureStore.setItemAsync(PAIRED_DEVICE_ID_KEY, device.id);
      const label = device.name || device.localName || 'Paired watch';
      await SecureStore.setItemAsync(PAIRED_DEVICE_NAME_KEY, label);
      setPairedDeviceId(device.id);
      setPairedDeviceName(label);

      const importResp = await apiPost<{ success: boolean; data: { daysImported: number; heartRateImported: number } }>(
        '/api/devices/dafit-import',
        {
          sport: result.sport,
          once_heart_rate: result.once_heart_rate,
          sleep_stage_days: result.sleep_stage_days,
          stress_samples: result.stress_samples,
        },
        { 'X-Sync-Trigger': 'mobile-bluetooth' },
      );
      if (importResp.success) {
        setLastResult(importResp.data);
      }
      await refreshStatus();
    } catch (e: any) {
      setSyncError(e?.message || 'Sync failed.');
      if (e?.syncLog) setSyncLog(e.syncLog);
    } finally {
      try {
        await device.cancelConnection();
      } catch {
        // ignore -- already disconnected
      }
      setSyncing(false);
    }
  }, [refreshStatus]);

  const connectAndSync = useCallback(async (deviceId: string) => {
    stopScan();
    try {
      const device = await manager.connectToDevice(deviceId, { timeout: 15000 });
      await runSync(device);
    } catch (e: any) {
      setSyncError(e?.message || 'Could not connect to that device.');
    }
  }, [manager, runSync, stopScan]);

  /** Reconnects to the already-remembered device and syncs, without showing the picker again. */
  const syncPairedDevice = useCallback(async () => {
    if (!pairedDeviceId) return;
    setSyncError(null);
    try {
      const alreadyKnown = await manager.devices([pairedDeviceId]);
      const device = alreadyKnown[0] || (await manager.connectToDevice(pairedDeviceId, { timeout: 15000 }));
      await runSync(device);
    } catch (e: any) {
      setSyncError(`Could not reconnect to ${pairedDeviceName || 'the paired watch'} -- try "Forget Device" and pairing again. (${e?.message || e})`);
    }
  }, [manager, pairedDeviceId, pairedDeviceName, runSync]);

  return {
    bleState,
    isSupported: Platform.OS === 'ios' || Platform.OS === 'android',
    scanning,
    foundDevices,
    startScan,
    stopScan,
    connectAndSync,
    syncing,
    syncLog,
    syncError,
    lastResult,
    pairedDeviceId,
    pairedDeviceName,
    syncPairedDevice,
    forgetDevice,
    status,
    refreshStatus,
  };
}
