// Watch pairing + sync, as an app-root Context (not a per-screen hook) --
// 2026-12-17, Darren's live report after first trying it: "I need to know
// there is still automatic syncing taking place... the user does not
// need to tap Sync Now in order to have their watch data sync up."
//
// Moved out of a plain hook (the original useWatchSync.ts, now deleted)
// specifically so the periodic auto-resync timer and the "sync once we
// know a device is paired" logic live in exactly ONE place, mounted once
// at the app root (src/app/_layout.tsx) -- same reasoning web's own
// BluetoothSyncContext.tsx documents for why it moved out of
// AccountManagement.tsx local state: a per-screen hook would only run
// its auto-sync while that one screen happened to be mounted, same as
// web's own pre-fix bug.
//
// Real, honest limitation this still can't get around (same as web's
// in-browser Chrome-Bluetooth sync): this only runs while the app is
// open. There is no way to keep a BLE GATT connection alive from a
// backgrounded React Native app without a much bigger (and battery-
// costly) background-mode setup, which hasn't been asked for -- the
// AppState 'active' listener below is what gives the practical "don't
// have to think about it" feel Darren asked for: every time the app is
// actually opened/foregrounded, if enough has really changed, a sync
// kicks off on its own, on top of the 5-minute timer covering a long
// single open session.
//
// Protocol logic (watchBluetooth.ts) and the BLE manager/permission/
// scan-picker mechanics are unchanged from the original hook -- only the
// auto-sync wiring and the live-streamed sync log (also new, 2026-12-17,
// same report: "nothing happened for 5-10 seconds until it paired")
// are new.

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, PermissionsAndroid, AppState } from 'react-native';
import { BleManager, Device, State as BleState } from 'react-native-ble-plx';
import * as SecureStore from 'expo-secure-store';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from './AuthContext';
import { syncWatch, UUID_SERVICE_MOYOUNG, type WatchSyncResult } from '../utils/watchBluetooth';
import { base64ToBytes, bytesToUtf8 } from '../utils/bleBase64';

// Standard Bluetooth SIG Generic Access service / Device Name
// characteristic -- NOT Moyoung-specific, this is the same well-known
// GATT service every BLE peripheral is supposed to expose if it has a
// readable name at all. Advertising packets often don't carry a local
// name at all (it's genuinely optional, not every manufacturer includes
// it), but a connected GATT read of this characteristic is the more
// reliable source most BLE utility apps fall back to for exactly this
// reason.
const GENERIC_ACCESS_SERVICE = '00001800-0000-1000-8000-00805f9b34fb';
const DEVICE_NAME_CHARACTERISTIC = '00002a00-0000-1000-8000-00805f9b34fb';

const PAIRED_DEVICE_ID_KEY = 'matilda_ble_device_id';
const PAIRED_DEVICE_NAME_KEY = 'matilda_ble_device_name';
// 2026-12-23: bumped 12s -> 25s (Darren, live testing: never saw the
// "Found your watch" confirmation after re-pairing, just the generic
// list again). Each identity check (connect + discover services + a
// GATT read) is serial and can take several seconds on its own -- in a
// crowded scan (70 devices, same test session) the budget of attempts
// that can actually COMPLETE within a short window is small, and the
// person's own watch isn't guaranteed to be among the very first ones
// tried. More wall-clock time directly means more attempts get a real
// chance to finish before the scan gives up.
const SCAN_TIMEOUT_MS = 25000;

// 2026-12-24, Darren's screenshot: a raw native BLE error ("Device
// C2236DDE-386A-891B-83C5-EF693F3A59C1 is not connected") was showing up
// directly as the user-facing banner text -- not a leftover, the actual
// message every one of these catch blocks was building with
// `e?.message || ...`. Every real technical detail is already captured
// separately into syncLog (shown via "Show sync details"), so the
// top-level banner never needs to repeat it. This is the one place that
// decides what's safe to show as-is (a short, already-human-readable
// message we wrote ourselves, like the concurrent-sync guard's own
// message) versus what must be replaced with a clean fallback (anything
// else, which is almost always raw native/BLE library text).
const KNOWN_FRIENDLY_MESSAGES = ['already in progress', 'permission was not granted'];
function friendlyError(e: any, fallback: string): string {
  const msg = typeof e?.message === 'string' ? e.message : '';
  if (KNOWN_FRIENDLY_MESSAGES.some((known) => msg.includes(known))) return msg;
  return fallback;
}
// Matches web's own BluetoothSyncContext.tsx AUTO_RESYNC_INTERVAL_MS
// exactly -- same cadence, same reasoning (frequent enough to feel
// automatic, infrequent enough not to hammer the watch's radio or the
// backend).
const AUTO_RESYNC_INTERVAL_MS = 5 * 60 * 1000;

// Shared with both WatchSyncBanner (decides whether to render at all) and
// MatildaDrawer (decides whether its own header still needs to reserve
// top-safe-area space for the notch, or whether the banner -- rendered
// above it with its own safe-area padding -- has already cleared it).
// Computed once here, exposed as `showSyncBanner` below, so the two
// consumers can never disagree about whether the banner is showing.
const STALE_THRESHOLD_MS = 15 * 60 * 1000;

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

interface WatchSyncContextValue {
  bleState: BleState | null;
  scanning: boolean;
  foundDevices: FoundDevice[];
  autoDetectedDeviceId: string | null;
  dismissAutoDetected: () => void;
  startScan: () => Promise<void>;
  stopScan: () => void;
  connectAndSync: (deviceId: string) => Promise<void>;
  syncing: boolean;
  syncLog: string[];
  syncError: string | null;
  lastResult: { daysImported: number; heartRateImported: number } | null;
  pairedDeviceId: string | null;
  pairedDeviceName: string | null;
  syncPairedDevice: () => Promise<void>;
  forgetDevice: () => Promise<void>;
  status: SyncStatus | null;
  refreshStatus: () => Promise<void>;
  /** True exactly when WatchSyncBanner is rendering something (actively
   *  syncing, or stale past STALE_THRESHOLD_MS) -- MatildaDrawer reads
   *  this too, to avoid double-reserving top-safe-area space once the
   *  banner (rendered above it) has already cleared the notch. */
  showSyncBanner: boolean;
}

const WatchSyncContext = createContext<WatchSyncContextValue | null>(null);

// Single module-scope BleManager instance -- react-native-ble-plx docs
// explicitly warn against creating more than one. A context Provider
// mounted once at the app root makes "exactly one" easy to guarantee;
// this constant is a belt-and-suspenders guard in case anything else
// ever imports this module directly.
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

export function WatchSyncProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  const manager = getManager();
  const [bleState, setBleState] = useState<BleState | null>(null);
  const [scanning, setScanning] = useState(false);
  const [foundDevices, setFoundDevices] = useState<FoundDevice[]>([]);
  // Set the moment a candidate's Bluetooth service signature CONFIRMS it's
  // a real MATILDA-compatible watch (not a name guess) -- lets the UI skip
  // straight to a one-tap "Found your watch -- pair it?" confirmation
  // instead of making the person find and recognize it in a list of
  // everything nearby. 2026-12-23, Darren: "I want the system to pair to
  // the watch automatically" -- a phone can't silently connect to a
  // specific device with zero human confirmation (no way to know which
  // of many nearby BLE devices is actually theirs), so this is the
  // honest version of "automatic": certain identification, one tap.
  const [autoDetectedDeviceId, setAutoDetectedDeviceId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncLog, setSyncLog] = useState<string[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{ daysImported: number; heartRateImported: number } | null>(null);
  const [pairedDeviceId, setPairedDeviceId] = useState<string | null>(null);
  const [pairedDeviceName, setPairedDeviceName] = useState<string | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Read synchronously inside the interval/AppState callbacks below --
  // `syncing` state itself can't be, since a closure captured when the
  // effect was set up would see whatever value was current THEN, not
  // "right now."
  const isSyncingRef = useRef(false);
  const autoSyncAttemptedRef = useRef(false);
  // Tracks whether we were authenticated as of the previous render, so
  // the effect below can detect a real sign-out (true -> false) rather
  // than firing on every render or on the initial mount (which starts
  // at `isAuthenticated === false` before the auth check resolves, and
  // would otherwise look identical to "just signed out").
  const wasAuthenticatedRef = useRef(isAuthenticated);

  useEffect(() => {
    const sub = manager.onStateChange((state) => setBleState(state), true);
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
    if (isAuthenticated) refreshStatus();
  }, [isAuthenticated, refreshStatus]);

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
    setAutoDetectedDeviceId(null);
    const granted = await requestAndroidBlePermissions();
    if (!granted) {
      setSyncError('Bluetooth permission was not granted.');
      return;
    }
    setScanning(true);
    setSyncLog([]);
    // 2026-12-24, Darren: "the watch is saying connected in iOS's native
    // Bluetooth menu... this is the one I was hoping we could get
    // around." One real, safely-triable thing a scan CAN do before
    // giving up: ask CoreBluetooth directly whether anything is
    // CURRENTLY connected at the system level matching the watch's own
    // service. connectedDevices() reflects the real radio-level
    // connection state, not just this JS instance's own memory of it --
    // so this also catches a stale handle left over from an earlier
    // session/app-reload that our own code simply lost track of, not
    // only a connection genuinely owned by something else. A BLE
    // peripheral commonly stops/reduces advertising while it believes
    // it already has an active central connection, which is exactly why
    // a scan never finds it at all in that state -- releasing a
    // connection we can actually release is what gives the watch a
    // chance to start advertising again before the scan even begins.
    // If cancelling fails, that's real, confirmed signal it's genuinely
    // not ours to release (see connectAndSync's own comment for the
    // Apple-forum-confirmed wall there is no public API around) -- this
    // is a no-op in that case and the scan proceeds exactly as before,
    // never blocking or delaying it.
    try {
      const stale = await manager.connectedDevices([UUID_SERVICE_MOYOUNG]);
      for (const d of stale) {
        try {
          await manager.cancelDeviceConnection(d.id);
          setSyncLog((prev) => [...prev, `Released a stale connection to ${d.name || d.id} before scanning.`]);
        } catch {
          // Confirmed not ours to release -- scan continues regardless.
        }
      }
    } catch {
      // connectedDevices() itself failing is rare and non-fatal.
    }
    const seen = new Map<string, FoundDevice>();
    // FoundDevice (the exported, UI-facing shape) has no isConnectable
    // field -- tracked separately here so considerNewResolutionCandidates
    // can still filter to connectable devices without widening that
    // public interface for an internal-only detail.
    const connectableIds = new Set<string>();
    // 2026-12-17 fix (Darren: "the majority of devices coming back as
    // unknown device... sometimes the phrase flips over to their
    // names"). Real cause: a BLE device's advertising packet and its
    // name-carrying scan-response packet often arrive as two SEPARATE
    // radio packets. With `allowDuplicates: false` (the original
    // setting), the OS only ever calls this callback ONCE per device for
    // the whole scan -- if that one call happened to land on the
    // nameless advertising packet (a real race, which is exactly why it
    // "sometimes" flipped to the real name and sometimes didn't), there
    // was never a second callback to pick up the name once the scan
    // response actually arrived. `allowDuplicates: true` lets every
    // subsequent packet re-fire this callback, so a device's entry keeps
    // getting a chance to pick up its real name even if the very first
    // sighting came back empty.
    // 2026-12-23 real-hardware test (Darren): ~70 devices found, most
    // "Unknown device," and the R50 Pro itself never showed up at all.
    // Two confirmed causes, both fixed below:
    // (1) `startDeviceScan(null, ...)` has no service-UUID filter, so it
    //     picks up every BLE advertiser nearby, not just recognized
    //     accessories -- this is genuinely normal in a populated area,
    //     NOT a radio-gain problem (iOS's own Bluetooth settings page
    //     isn't a raw scan; it only lists paired/known accessories, so
    //     it was never a fair comparison). Fixed with a display cap and
    //     a signal-strength sort, both below.
    // (2) The name-resolution budget (deliberately capped, since each
    //     attempt briefly connects to a stranger's device) used to be
    //     spent on whichever nameless devices happened to arrive FIRST
    //     in scan-callback order -- with 70 devices in range, that's
    //     effectively random, and could burn the whole budget on distant
    //     noise before the watch (sitting right next to the phone) ever
    //     got a turn. Now re-evaluated every commit tick, always picking
    //     the CURRENT strongest unresolved candidates, so the device
    //     actually closest to the phone is the one most likely to get
    //     identified.
    const MAX_DISPLAYED = 20;
    const rssiBucket = (rssi: number | null): number => (rssi === null ? -999 : Math.round(rssi / 5) * 5);

    let pendingCommit: ReturnType<typeof setTimeout> | null = null;
    const scheduleCommit = () => {
      // Throttled, not applied on every single packet -- allowDuplicates
      // can fire several times a second per nearby device, and committing
      // a fresh array to React state on every one of those would be
      // wasted re-renders for no visible benefit.
      if (pendingCommit) return;
      pendingCommit = setTimeout(() => {
        pendingCommit = null;
        // Sort by a ROUNDED signal-strength bucket, not raw RSSI --
        // raw RSSI jitters by several dBm tick to tick even for a
        // stationary device, and sorting on that raw value every 400ms
        // was exactly what caused the earlier "items changing twice a
        // second" bug (2026-12-17). Bucketing to the nearest 5 dBm
        // means two readings that are really the same signal stay in
        // the same bucket and don't visibly swap places; device id is
        // the tiebreak within a bucket, so order inside a bucket is
        // still stable.
        const sorted = Array.from(seen.values()).sort((a, b) => {
          const bucketDiff = rssiBucket(b.rssi) - rssiBucket(a.rssi);
          if (bucketDiff !== 0) return bucketDiff;
          return a.id.localeCompare(b.id);
        });
        setFoundDevices(sorted.slice(0, MAX_DISPLAYED));
        considerNewResolutionCandidates();
      }, 400);
    };
    // 2026-12-17, second real gap found after the allowDuplicates fix
    // above still left Darren seeing "a lot of unknown devices": many
    // BLE peripherals simply never put their name in the advertisement
    // at all (it's an optional field) -- allowDuplicates only helps for
    // devices that DO eventually advertise it in a later packet. A
    // connected GATT read of the standard Generic Access "Device Name"
    // characteristic is the more reliable fallback. Deliberately bounded
    // and serial, NOT attempted for every nameless device seen: this
    // briefly connects to each candidate, which is mildly intrusive for
    // whatever that device is and could, in a crowded area, mean
    // connecting to several strangers' devices.
    const MAX_NAME_RESOLUTIONS = 8;
    // 2026-12-24 real gap, found live (Darren: worked once, then the
    // very next attempt on the same watch never showed the auto-pair
    // card at all): connectToDevice's own timeout is a short 4 seconds,
    // and real BLE connections genuinely do fail/time out transiently
    // (radio contention, the watch mid-advertising-cycle, nothing wrong
    // with the device). A failed CONNECTION ATTEMPT is inconclusive --
    // it does NOT mean "not a match," it means "we don't actually know
    // yet" -- but attemptedResolution (a plain Set) wrote a device off
    // permanently after exactly one try, confirmed match or not. Now a
    // per-device attempt COUNT instead of a one-shot flag, so a transient
    // failure leaves the device eligible for one more try (still capped,
    // so a genuinely unreachable device doesn't get retried forever).
    // A successful connection+discovery is NOT retried regardless of its
    // isMoyoung result -- that's a confident answer either way, not an
    // inconclusive one.
    const MAX_ATTEMPTS_PER_DEVICE = 2;
    const attemptCount = new Map<string, number>();
    let resolutionsStarted = 0;
    let nameResolveChain: Promise<void> = Promise.resolve();

    // Re-run on every commit tick (every ~400ms while the scan is live):
    // looks at every currently-unresolved, connectable, nameless device
    // in `seen`, picks whichever ones have the STRONGEST signal right
    // now that haven't been attempted yet, and spends the remaining
    // budget on those -- not on whatever arrived first.
    const considerNewResolutionCandidates = () => {
      // 2026-12-23 real bug, confirmed live (Darren): this used to only
      // ever consider devices still labeled 'Unknown device' -- but a
      // device that successfully broadcasts its OWN real name (the R50
      // Pro apparently does, at least sometimes, e.g. right after being
      // freshly unpaired at the OS level) got a usable name from its
      // advertisement alone and so NEVER entered this pool at all --
      // which meant it never got the Moyoung-service confirmation check
      // either, and therefore never triggered the one-tap auto-pair
      // card, even though it's exactly the device this whole feature is
      // for. Now considers every not-yet-attempted connectable device,
      // named or not, still RSSI-prioritized -- the person's own device
      // is overwhelmingly likely to have the strongest signal (it's
      // physically closest), so this doesn't meaningfully increase how
      // many strangers' devices get connected to in practice, it just
      // stops excluding the one device this is actually for.
      if (resolutionsStarted >= MAX_NAME_RESOLUTIONS) return;
      const candidates = Array.from(seen.values())
        .filter((d) => connectableIds.has(d.id) && (attemptCount.get(d.id) ?? 0) < MAX_ATTEMPTS_PER_DEVICE)
        .sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999));
      const budget = MAX_NAME_RESOLUTIONS - resolutionsStarted;
      for (const candidate of candidates.slice(0, budget)) {
        tryResolveName(candidate.id);
      }
    };

    const tryResolveName = (deviceId: string) => {
      const attempts = attemptCount.get(deviceId) ?? 0;
      if (resolutionsStarted >= MAX_NAME_RESOLUTIONS || attempts >= MAX_ATTEMPTS_PER_DEVICE) return;
      attemptCount.set(deviceId, attempts + 1);
      resolutionsStarted++;
      nameResolveChain = nameResolveChain.then(async () => {
        let connected: Device | null = null;
        try {
          connected = await manager.connectToDevice(deviceId, { timeout: 4000 });
          // 2026-12-17 (Darren: "I don't know why the R50 Pro watch is
          // not showing up in the list anymore. For all I know, it is,
          // and it's one of the unknown devices"): a plain GAP name read
          // alone still leaves every candidate looking the same if none
          // of them happen to expose a name. Also check whether THIS
          // candidate is actually the Moyoung watch, by discovering its
          // services and looking for the Moyoung service UUID -- this
          // is a certain, unambiguous answer (not a guess from signal
          // strength) whenever it succeeds, regardless of whether a
          // readable GAP name is also available.
          let isMoyoung = false;
          try {
            await connected.discoverAllServicesAndCharacteristics();
            const services = await connected.services();
            isMoyoung = services.some((s) => s.uuid.toLowerCase() === UUID_SERVICE_MOYOUNG.toLowerCase());
          } catch {
            // Discovery failed/timed out -- fine, fall through to the
            // plain GAP name read below.
          }
          if (isMoyoung) {
            const existing = seen.get(deviceId);
            // Now that named devices are checked too, don't downgrade an
            // already-known real name (e.g. "R50 Pro") to the generic
            // placeholder -- that was only ever meant for a device with
            // no real name to show at all.
            const displayName = existing && existing.name !== 'Unknown device' ? existing.name : 'Smartwatch (your watch)';
            seen.set(deviceId, { id: deviceId, name: displayName, rssi: existing?.rssi ?? null });
            // First certain match wins -- if a second Moyoung-compatible
            // device somehow turns up in the same scan (e.g. someone
            // else's watch nearby too), don't let it silently replace an
            // already-offered confirmation out from under the person.
            setAutoDetectedDeviceId((prev) => prev ?? deviceId);
            scheduleCommit();
          } else {
            const char = await connected.readCharacteristicForService(GENERIC_ACCESS_SERVICE, DEVICE_NAME_CHARACTERISTIC);
            if (char.value) {
              const resolvedName = bytesToUtf8(base64ToBytes(char.value));
              if (resolvedName) {
                const existing = seen.get(deviceId);
                seen.set(deviceId, { id: deviceId, name: resolvedName, rssi: existing?.rssi ?? null });
                scheduleCommit();
              }
            }
          }
        } catch {
          // Not connectable, nothing readable, or it timed out -- fine,
          // this one just stays "Unknown device."
        } finally {
          if (connected) {
            try {
              await connected.cancelConnection();
            } catch {
              // Already disconnected -- fine.
            }
          }
        }
      });
    };

    manager.startDeviceScan(null, { allowDuplicates: true }, (error, device) => {
      if (error) {
        setSyncError(friendlyError(error, 'Could not start scanning -- try again.'));
        stopScan();
        return;
      }
      if (!device) return;
      const realName = device.name || device.localName || null;
      const existing = seen.get(device.id);
      // Never let a later nameless packet downgrade a name we already
      // captured -- once we have a real name for this device, keep it,
      // only refreshing the signal strength on subsequent sightings.
      const resolvedName = realName || existing?.name || 'Unknown device';
      seen.set(device.id, { id: device.id, name: resolvedName, rssi: device.rssi });
      if (device.isConnectable !== false) connectableIds.add(device.id);
      // Resolution attempts are no longer started here, in raw
      // scan-arrival order -- considerNewResolutionCandidates (run from
      // scheduleCommit, every ~400ms) re-evaluates the CURRENT strongest
      // unresolved candidates instead, so the budget goes to whatever's
      // actually closest right now, not whatever happened to be seen
      // first in a crowded area.
      scheduleCommit();
    });
    scanTimeoutRef.current = setTimeout(stopScan, SCAN_TIMEOUT_MS);
  }, [manager, stopScan]);

  // "Not mine" on the one-tap confirmation -- clears it so the person
  // falls back to the full device list (scanning itself keeps running;
  // only the confirmation card goes away).
  const dismissAutoDetected = useCallback(() => setAutoDetectedDeviceId(null), []);

  const forgetDevice = useCallback(async () => {
    await SecureStore.deleteItemAsync(PAIRED_DEVICE_ID_KEY);
    await SecureStore.deleteItemAsync(PAIRED_DEVICE_NAME_KEY);
    setPairedDeviceId(null);
    setPairedDeviceName(null);
    // 2026-12-24, Darren's screenshot: a stale error from a failed
    // pairing attempt was sitting right next to the plain "not yet
    // paired" prompt, since nothing ever cleared it once set. Forgetting
    // a device is the one clear "start fresh" moment -- clear it here.
    setSyncError(null);
    setSyncLog([]);
  }, []);

  const runSync = useCallback(async (device: Device) => {
    // 2026-12-23 real bug, found live (Darren): a successful "Last
    // synced" timestamp sitting right next to a stale-looking "Device
    // ... is not connected" error. Root cause -- a genuine race, not a
    // display bug: the two AUTOMATIC triggers (the 5-min interval, the
    // AppState 'active' listener) already checked isSyncingRef before
    // calling syncPairedDevice, but runSync itself never did, and
    // neither did the manual "Sync Now" button or first-time pairing
    // (connectAndSync). If an automatic resync was already mid-flight
    // when either of those fired, BOTH ran runSync concurrently against
    // the same physical BLE connection -- one's cleanup (the finally
    // block's cancelConnection) tore the connection out from under the
    // other's still-in-progress read/write, which is exactly where this
    // exact error text comes from. Guarding here, the one place every
    // sync path funnels through, is more robust than guarding each call
    // site individually (which is exactly the kind of thing that's easy
    // to add to two of three sites and miss the one that then still
    // races, same mistake as tonight's original bug).
    if (isSyncingRef.current) {
      const err: any = new Error('A sync is already in progress -- try again in a moment.');
      throw err;
    }
    isSyncingRef.current = true;
    setSyncing(true);
    setSyncError(null);
    setSyncLog([]);
    try {
      // Streamed live (2026-12-17) -- each line appears the moment
      // syncWatch logs it, not just once the whole thing finishes. This
      // is the actual fix for "nothing happened for 5-10 seconds" -- the
      // very first line ("Connecting to <name> ...") now shows almost
      // immediately after a device is picked/a sync starts.
      const result: WatchSyncResult = await syncWatch(device, (line) => {
        setSyncLog((prev) => [...prev, line]);
      });

      await SecureStore.setItemAsync(PAIRED_DEVICE_ID_KEY, device.id);
      const label = device.name || device.localName || 'Paired watch';
      await SecureStore.setItemAsync(PAIRED_DEVICE_NAME_KEY, label);
      // 2026-12-24 real race, confirmed live (Darren: saw "A sync is
      // already in progress" flash right after pairing, then it still
      // succeeded a moment later). Root cause: setPairedDeviceId below
      // is what the "immediate sync on mount/pairing" effect watches --
      // on a first-ever pairing in this session, autoSyncAttemptedRef
      // is still false, so the INSTANT this state change lands, that
      // effect fires a SECOND, totally redundant syncPairedDevice()
      // call, racing against the sync this very function (runSync,
      // called from connectAndSync for first-time pairing) is already
      // mid-flight on. Marking the guard here, at the moment we already
      // know a sync for this device just happened, stops that effect
      // from ever re-firing immediately after -- it's only meant to
      // catch "app just launched/resumed with an ALREADY-paired device",
      // not "a pairing sync literally just finished."
      autoSyncAttemptedRef.current = true;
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
      setSyncError(friendlyError(e, "Couldn't sync your watch -- try again."));
      if (e?.syncLog) setSyncLog(e.syncLog);
    } finally {
      try {
        await device.cancelConnection();
      } catch {
        // ignore -- already disconnected
      }
      isSyncingRef.current = false;
      setSyncing(false);
    }
  }, [refreshStatus]);

  const connectAndSync = useCallback(async (deviceId: string) => {
    stopScan();
    setSyncError(null);
    try {
      const device = await manager.connectToDevice(deviceId, { timeout: 15000 });
      await runSync(device);
    } catch (e: any) {
      // 2026-12-24, Darren: "the pairing does not work at all if iOS has
      // already retained the watch... the only way to pair is to forget
      // the device natively in iOS." Confirmed real, not a bug of ours:
      // Apple gives apps no API to force-release an OS-level BLE bond --
      // only the person, via Settings > Bluetooth > Forget This Device,
      // or the watch's own firmware, can clear it (CoreBluetooth keeps
      // bonding keys strictly system-side). react-native-ble-plx's
      // DeviceConnectionFailed (errorCode 200) is the real, distinct
      // code for "a connect attempt genuinely never completed" -- the
      // same failure shape an OS-held bond produces, though it can also
      // mean the watch is out of range or asleep, so this is phrased as
      // a thing to try, never a diagnosis we can't actually confirm.
      const fallback = e?.errorCode === 200
        ? "Couldn't connect to your watch. If this keeps happening, open iOS Settings > Bluetooth, tap your watch, tap Forget This Device, then try pairing here again."
        : "Couldn't pair with your watch -- try again.";
      setSyncError(friendlyError(e, fallback));
    }
  }, [manager, runSync, stopScan]);

  /** Reconnects to the already-remembered device and syncs, without showing the picker again. */
  const syncPairedDevice = useCallback(async () => {
    if (!pairedDeviceId) return;
    setSyncError(null);
    try {
      // 2026-12-23 real bug, found live (Darren): manager.devices([id])
      // returns a Device object the library still has a REFERENCE to
      // from any earlier connection -- it does not mean the watch is
      // currently connected. The BLE connection is always torn down
      // after a sync completes (expected -- nothing stays connected
      // indefinitely), so by the time the next automatic resync fires,
      // that cached handle is stale. Using it directly made every
      // automatic resync after the first manual one throw a raw native
      // "Device ... is not connected" error -- the manual Sync Now path
      // never reconnects through here, which is why it kept working
      // while this silently didn't. Now actually checks isConnected()
      // before trusting the cached handle, falling through to a real
      // reconnect otherwise.
      const alreadyKnown = await manager.devices([pairedDeviceId]);
      const cached = alreadyKnown[0];
      const stillConnected = cached ? await cached.isConnected().catch(() => false) : false;
      const device = stillConnected && cached
        ? cached
        : await manager.connectToDevice(pairedDeviceId, { timeout: 15000 });
      await runSync(device);
    } catch (e: any) {
      // "Already in progress" is informative on its own and shouldn't be
      // buried under the forget-and-repair suggestion -- that guidance
      // only makes sense for a genuine connection failure.
      const msg = typeof e?.message === 'string' ? e.message : '';
      setSyncError(
        KNOWN_FRIENDLY_MESSAGES.some((k) => msg.includes(k))
          ? msg
          : `Could not reconnect to ${pairedDeviceName || 'your watch'} -- try "Forget Device" and pairing again.`
      );
    }
  }, [manager, pairedDeviceId, pairedDeviceName, runSync]);

  // Always points at the CURRENT render's syncPairedDevice -- the
  // effects below are set up once per (isAuthenticated, pairedDeviceId)
  // pair and must not re-create their interval/listener every render
  // just because this callback's own identity changed (it depends on
  // pairedDeviceName too, which isn't itself something that should
  // reset the timer). Same ref-indirection pattern web's own
  // CoachChatPanel.tsx uses for exactly this reason.
  const syncPairedDeviceRef = useRef(syncPairedDevice);
  useEffect(() => {
    syncPairedDeviceRef.current = syncPairedDevice;
  });

  // Immediate sync once we know we're authenticated and a device is
  // already paired -- mirrors web's own "silently reacquire + sync
  // right away on mount" behavior, so opening the app for the first
  // time in a while doesn't just sit there until the 5-minute timer
  // happens to fire.
  useEffect(() => {
    if (!isAuthenticated || !pairedDeviceId || autoSyncAttemptedRef.current) return;
    autoSyncAttemptedRef.current = true;
    syncPairedDeviceRef.current();
  }, [isAuthenticated, pairedDeviceId]);

  // Periodic resync every 5 minutes while the app is open and a device
  // is paired -- the actual "you don't have to tap Sync Now" mechanism
  // for a long single open session.
  useEffect(() => {
    if (!isAuthenticated || !pairedDeviceId) return;
    const interval = setInterval(() => {
      if (!isSyncingRef.current) syncPairedDeviceRef.current();
    }, AUTO_RESYNC_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [isAuthenticated, pairedDeviceId]);

  // Resync when the app comes back to the foreground. React Native's own
  // JS timers get throttled/suspended while the app is backgrounded, so
  // the 5-minute interval above can't be relied on to have kept firing
  // across a stretch where the phone was locked or MATILDA wasn't the
  // active app -- this is what makes "comes back synced without me
  // tapping Sync Now" true after a real gap, not just during one long
  // open session.
  useEffect(() => {
    if (!isAuthenticated || !pairedDeviceId) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && !isSyncingRef.current) {
        syncPairedDeviceRef.current();
      }
    });
    return () => sub.remove();
  }, [isAuthenticated, pairedDeviceId]);

  // Real account-hygiene fix (2026-12-22, pre-alpha audit): clear this
  // device's paired-watch state on sign-out. Confirmed as a genuine gap
  // before this -- AuthContext's signOut() only ever cleared the auth
  // tokens themselves (see that file), never touched anything watch-
  // sync-related, so a paired device id/name/status persisted in
  // SecureStore across a sign-out and would silently carry over to
  // whichever account next signs in on the same physical phone (a real
  // cross-account data-leakage shape, not just a stale-UI annoyance --
  // the next account to sign in would see "Paired watch" already
  // connected, and an auto-resync could start importing THEIR watch's
  // data as if it belonged to the new account). WatchSyncProvider is
  // the right place for this fix rather than teaching AuthContext about
  // watch-sync internals: it already observes `isAuthenticated`
  // transitions for its own auto-sync effects above, so detecting a
  // sign-out here is the same pattern, not a new one.
  useEffect(() => {
    if (wasAuthenticatedRef.current && !isAuthenticated) {
      forgetDevice();
      autoSyncAttemptedRef.current = false;
      setStatus(null);
    }
    wasAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated, forgetDevice]);

  const lastImportedAtMs = status?.lastImportedAt ? new Date(status.lastImportedAt).getTime() : null;
  const isStale = !lastImportedAtMs || Date.now() - lastImportedAtMs > STALE_THRESHOLD_MS;
  const showSyncBanner = !!pairedDeviceId && (syncing || isStale);

  const value: WatchSyncContextValue = {
    bleState,
    scanning,
    foundDevices,
    autoDetectedDeviceId,
    dismissAutoDetected,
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
    showSyncBanner,
  };

  return <WatchSyncContext.Provider value={value}>{children}</WatchSyncContext.Provider>;
}

export function useWatchSync(): WatchSyncContextValue {
  const ctx = useContext(WatchSyncContext);
  if (!ctx) throw new Error('useWatchSync must be used inside a WatchSyncProvider');
  return ctx;
}
