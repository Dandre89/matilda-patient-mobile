/**
 * React Native port of the Moyoung smartwatch BLE protocol (web's own
 * front-end/src/utils/watchBluetooth.ts, itself ported from Gadgetbridge's
 * MoyoungConstants.java / MoyoungDeviceSupport.java and confirmed live
 * against a real R50 Pro -- see that file's own extensive comments for
 * where each byte layout came from).
 *
 * The protocol constants, packet framing, and per-feature decode logic
 * below are a DIRECT, byte-for-byte port of web's file -- nothing about
 * the wire protocol changes on mobile, only how bytes get in and out of
 * the device (react-native-ble-plx's Device object instead of the Web
 * Bluetooth API).
 *
 * IMPORTANT, flagged honestly rather than glossed over: this file has
 * never been run against real hardware. Web's own version went through
 * multiple rounds of live debugging against Darren's actual watch before
 * it worked (wrong command for heart rate, wrong byte offset for steps,
 * a watch that doesn't advertise its service UUID so the chooser had to
 * fall back to picking by name/signal strength -- all documented in that
 * file's comments and in healthcare-ai-main's CLAUDE.md). This port
 * should be treated as a first draft to debug live with Darren's phone
 * and watch, not as something that "should just work."
 */

import { Device } from 'react-native-ble-plx';
import { bytesToBase64, base64ToBytes, bytesToUtf8 } from './bleBase64';

export const UUID_SERVICE_MOYOUNG = '0000feea-0000-1000-8000-00805f9b34fb';
export const UUID_CHARACTERISTIC_STEPS = '0000fee1-0000-1000-8000-00805f9b34fb';
export const UUID_CHARACTERISTIC_DATA_OUT = '0000fee2-0000-1000-8000-00805f9b34fb';
export const UUID_CHARACTERISTIC_DATA_IN = '0000fee3-0000-1000-8000-00805f9b34fb';
export const UUID_DEVICE_INFO_SERVICE = '0000180a-0000-1000-8000-00805f9b34fb';
export const UUID_MANUFACTURER_NAME = '00002a29-0000-1000-8000-00805f9b34fb';

const CMD_SYNC_TIME = 49;
const CMD_SYNC_SLEEP = 50;
const CMD_SYNC_PAST_SLEEP_AND_STEP = 51;
const CMD_QUERY_MOVEMENT_HEART_RATE = 55;
const ARG_SYNC_YESTERDAY_STEPS = 1;
const ARG_SYNC_DAY_BEFORE_YESTERDAY_STEPS = 2;
const ARG_SYNC_YESTERDAY_SLEEP = 3;
const ARG_SYNC_DAY_BEFORE_YESTERDAY_SLEEP = 4;
const NOTIFY_TIMEOUT_MS = 8000;

const SLEEP_STAGE_AWAKE = 0;
const SLEEP_STAGE_LIGHT = 1;
const SLEEP_STAGE_DEEP = 2;
const SLEEP_STAGE_REM = 3;

const CMD_ADVANCED_QUERY = 0xb9;
const ARG_ADVANCED_STRESS_PACKET = 0x11;
const ARG_ADVANCED_STRESS_SUBTYPE_DAY_SYNC = 0x03;
const STRESS_SLOTS_PER_PACKET = 26;

const CMD_QUERY_PAST_HEART_RATE_1 = 53;
const PAST_HR_PACKET_COUNT = 8;
const PAST_HR_MIN_VALID_BPM = 10;
const PAST_HR_MAX_VALID_BPM = 250;

const CMD_QUERY_V2_WORKOUT = 0xb2;
const ARG_V2_WORKOUT_LIST_REQUEST = 0x00;
const ARG_V2_WORKOUT_LIST_RESPONSE = 0x01;
const ARG_V2_WORKOUT_DETAIL_REQUEST = 0x02;
const ARG_V2_WORKOUT_DETAIL_RESPONSE = 0x03;
const ARG_V2_WORKOUT_HR_REQUEST = 0x04;
const ARG_V2_WORKOUT_HR_RESPONSE = 0x05;
const MAX_V2_WORKOUTS = 10;
const MAX_V2_HR_PACKETS_PER_WORKOUT = 60;

/** Same framing as web's buildPacket -- verified byte-for-byte against that file. */
export function buildPacket(cmd: number, payload: Uint8Array = new Uint8Array(0), mtu20 = true): Uint8Array {
  const totalLen = 5 + payload.length;
  const header = mtu20
    ? new Uint8Array([0xfe, 0xea, 16, totalLen & 0xff])
    : new Uint8Array([0xfe, 0xea, 32 + ((totalLen >> 8) & 0xff), totalLen & 0xff]);
  const packet = new Uint8Array(header.length + 1 + payload.length);
  packet.set(header, 0);
  packet[header.length] = cmd & 0xff;
  packet.set(payload, header.length + 1);
  return packet;
}

function parsePacketDeclaredLength(raw: Uint8Array): number {
  if (raw.length < 4 || raw[0] !== 0xfe || raw[1] !== 0xea) return -1;
  let lenH = 0;
  if (raw[2] !== 16) {
    if (raw[2] < 32) return -1;
    lenH = raw[2] - 32;
  }
  return (lenH << 8) | raw[3];
}

export function parseResponse(raw: Uint8Array): { cmd: number; payload: Uint8Array } | null {
  const declaredLen = parsePacketDeclaredLength(raw);
  if (declaredLen < 5 || raw.length < declaredLen) return null;
  return { cmd: raw[4], payload: raw.slice(5, declaredLen) };
}

export function uint24(b: Uint8Array, offset: number): number {
  return b[offset] | (b[offset + 1] << 8) | (b[offset + 2] << 16);
}

/**
 * Local-calendar-day string ("YYYY-MM-DD"), reading the Date's own local
 * year/month/day fields -- NOT `.toISOString().slice(0, 10)` or
 * `.split('T')[0]`, which convert to UTC first and silently roll over to
 * the next (or previous) calendar day for anyone west of UTC once local
 * time crosses midnight UTC (e.g. 7pm Eastern onward). Same bug class
 * web's own app fixed everywhere else back on 2026-10-21 ("evening
 * entries land on the wrong day") -- confirmed live 2026-12-17 (Darren,
 * testing at 9:56pm Eastern): the live "today" step count got
 * mislabeled onto a date that doesn't exist locally yet, while the real
 * local day's true count (requested from the watch as "yesterday") got
 * mislabeled onto today's real date by coincidence of the arithmetic --
 * exactly backwards, and exactly what the dashboard showed (58 steps
 * for "today" vs. the watch's own screen reading 0). Ported faithfully
 * from web's watchBluetooth.ts, bug included -- fixed there in the same
 * pass as this file.
 */
function localDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/**
 * Reassembles notify chunks into full response packets -- same role as
 * web's WatchBleSync class, re-targeted at react-native-ble-plx's
 * Device methods (write/monitor by serviceUUID+characteristicUUID
 * string, base64-encoded values) instead of the Web Bluetooth API's
 * GATT characteristic objects.
 */
class WatchBleSync {
  private device: Device;
  private bufferChunks: Uint8Array[] = [];
  private resolveWait: ((v: { cmd: number; payload: Uint8Array } | null) => void) | null = null;
  private subscription: { remove: () => void } | null = null;

  constructor(device: Device) {
    this.device = device;
  }

  async start() {
    this.subscription = this.device.monitorCharacteristicForService(
      UUID_SERVICE_MOYOUNG,
      UUID_CHARACTERISTIC_DATA_IN,
      (error, characteristic) => {
        if (error || !characteristic?.value) return;
        const bytes = base64ToBytes(characteristic.value);
        this.bufferChunks.push(bytes);
        const parsed = parseResponse(concatBytes(this.bufferChunks));
        if (parsed) {
          this.bufferChunks = [];
          if (this.resolveWait) {
            const resolve = this.resolveWait;
            this.resolveWait = null;
            resolve(parsed);
          }
        }
      },
    );
  }

  stop() {
    try {
      this.subscription?.remove();
    } catch {
      // ignore -- device may already be disconnected
    }
  }

  async sendCommand(cmd: number, payload: Uint8Array = new Uint8Array(0), mtu20 = true): Promise<{ cmd: number; payload: Uint8Array } | null> {
    const packet = buildPacket(cmd, payload, mtu20);
    this.bufferChunks = [];
    const chunkSize = 20;
    for (let i = 0; i < packet.length; i += chunkSize) {
      const chunk = packet.slice(i, i + chunkSize);
      await this.device.writeCharacteristicWithoutResponseForService(
        UUID_SERVICE_MOYOUNG,
        UUID_CHARACTERISTIC_DATA_OUT,
        bytesToBase64(chunk),
      );
    }
    return new Promise(resolve => {
      this.resolveWait = resolve;
      setTimeout(() => {
        if (this.resolveWait === resolve) {
          this.resolveWait = null;
          resolve(null);
        }
      }, NOTIFY_TIMEOUT_MS);
    });
  }
}

export interface SleepStageDay {
  date: string;
  deep: number;
  light: number;
  rem: number;
  awake: number;
}

export interface WatchSyncResult {
  sport: Array<{ DATE: number; STEPS: number }>;
  once_heart_rate: Array<{ DATE: number; HEART_RATE: number }>;
  sleep_stage_days: SleepStageDay[];
  stress_samples: Array<{ timestamp: string; value: number }>;
  log: string[];
}

export function reshapeForImport(
  stepsByDay: Record<string, number>,
  heartRateSamples: Array<{ DATE: number; HEART_RATE: number }> = [],
  sleepStageDays: SleepStageDay[] = [],
  stressSamples: Array<{ timestamp: string; value: number }> = [],
): WatchSyncResult {
  const sport = Object.entries(stepsByDay).map(([dateStr, steps]) => ({
    DATE: Date.parse(`${dateStr}T00:00:00Z`),
    STEPS: steps,
  }));
  return { sport, once_heart_rate: heartRateSamples, sleep_stage_days: sleepStageDays, stress_samples: stressSamples, log: [] };
}

function readUint32LE(b: Uint8Array, offset: number): number {
  return (b[offset] | (b[offset + 1] << 8) | (b[offset + 2] << 16) | (b[offset + 3] << 24)) >>> 0;
}

function readUint16BE(b: Uint8Array, offset: number): number {
  return (b[offset] << 8) | b[offset + 1];
}

function watchTimeToUtcMillis(watchTimeSeconds: number): number {
  return (watchTimeSeconds - 8 * 3600) * 1000;
}

async function fetchV2WorkoutHeartRate(
  sync: WatchBleSync,
  push: (msg: string) => void,
): Promise<Array<{ DATE: number; HEART_RATE: number }>> {
  const samples: Array<{ DATE: number; HEART_RATE: number }> = [];

  const listResp = await sync.sendCommand(CMD_QUERY_V2_WORKOUT, new Uint8Array([ARG_V2_WORKOUT_LIST_REQUEST]), false);
  if (!listResp || listResp.payload[0] !== ARG_V2_WORKOUT_LIST_RESPONSE) {
    push("  no workout list response -- nothing recorded, or this watch doesn't support the V2 workout query");
    return samples;
  }
  const totalWorkouts = Math.min(Math.floor(listResp.payload.length / 5), MAX_V2_WORKOUTS);
  push(`  found ${totalWorkouts} recorded workout(s)`);

  for (let workoutId = 0; workoutId < totalWorkouts; workoutId++) {
    const detailResp = await sync.sendCommand(
      CMD_QUERY_V2_WORKOUT,
      new Uint8Array([ARG_V2_WORKOUT_DETAIL_REQUEST, workoutId]),
      false,
    );
    if (!detailResp || detailResp.payload[0] !== ARG_V2_WORKOUT_DETAIL_RESPONSE || detailResp.payload.length < 6) {
      push(`  workout ${workoutId}: no detail response -- skipping`);
      continue;
    }
    const rawStartTime = readUint32LE(detailResp.payload, 2);
    if (rawStartTime === 0) {
      push(`  workout ${workoutId}: empty slot (no recording) -- skipping`);
      continue;
    }
    const workoutStartSec = Math.floor(rawStartTime / 10) * 10;
    let sampleTimeMs = watchTimeToUtcMillis(workoutStartSec);
    const startedAt = new Date(sampleTimeMs).toISOString();
    push(`  workout ${workoutId}: started ${startedAt}`);

    let index = 0;
    let packetsFetched = 0;
    let gotSamples = 0;
    while (packetsFetched < MAX_V2_HR_PACKETS_PER_WORKOUT) {
      packetsFetched++;
      const indexBytes = new Uint8Array([(index >> 8) & 0xff, index & 0xff]);
      const hrResp = await sync.sendCommand(
        CMD_QUERY_V2_WORKOUT,
        new Uint8Array([ARG_V2_WORKOUT_HR_REQUEST, workoutId, indexBytes[0], indexBytes[1]]),
        false,
      );
      if (!hrResp || hrResp.payload[0] !== ARG_V2_WORKOUT_HR_RESPONSE || hrResp.payload.length < 5) {
        push(`  workout ${workoutId}: no HR response at index ${index} -- stopping this workout`);
        break;
      }
      const nextIndex = readUint16BE(hrResp.payload, 2);
      for (let i = 4; i < hrResp.payload.length; i++) {
        const hr = hrResp.payload[i];
        if (hr > 0 && hr < 255) {
          samples.push({ DATE: sampleTimeMs, HEART_RATE: hr });
          gotSamples++;
        }
        sampleTimeMs += 10000;
      }
      if (nextIndex === 0xffff) break;
      index = nextIndex;
    }
    push(`  workout ${workoutId}: ${gotSamples} valid heart-rate sample(s)`);
  }

  return samples;
}

async function fetchPastHeartRateHistory(
  sync: WatchBleSync,
  isV2: boolean,
  push: (msg: string) => void,
): Promise<Array<{ DATE: number; HEART_RATE: number }>> {
  const samples: Array<{ DATE: number; HEART_RATE: number }> = [];
  const now = Date.now();

  for (let packetIndex = 0; packetIndex < PAST_HR_PACKET_COUNT; packetIndex++) {
    const resp = await sync.sendCommand(CMD_QUERY_PAST_HEART_RATE_1, new Uint8Array([packetIndex]), !isV2);
    if (!resp || resp.payload.length < 2) {
      push(`  no past heart-rate response at packet ${packetIndex} -- stopping (this watch may not support background HR history)`);
      break;
    }

    const daysAgo = Math.floor(packetIndex / 4);
    const startHour = (packetIndex % 4) * 6;
    let countThisPacket = 0;
    let payloadIdx = 1;

    for (let hour = startHour; hour < startHour + 6; hour++) {
      for (let minute = 0; minute < 60; minute += 5) {
        const hr = resp.payload[payloadIdx];
        payloadIdx++;
        if (hr >= PAST_HR_MIN_VALID_BPM && hr <= PAST_HR_MAX_VALID_BPM) {
          const sampleDate = new Date();
          sampleDate.setDate(sampleDate.getDate() - daysAgo);
          sampleDate.setHours(hour, minute, 0, 0);
          if (sampleDate.getTime() < now) {
            samples.push({ DATE: sampleDate.getTime(), HEART_RATE: hr });
            countThisPacket++;
          }
        }
      }
    }
    push(`  past heart-rate packet ${packetIndex} (day -${daysAgo}, hours ${startHour}-${startHour + 6}): ${countThisPacket} sample(s)`);
    if (countThisPacket === 0) {
      push(`    raw: ${Array.from(resp.payload).map(b => b.toString(16).padStart(2, '0')).join('')}`);
    }
  }

  return samples;
}

async function fetchSleepStageHistory(
  sync: WatchBleSync,
  isV2: boolean,
  push: (msg: string) => void,
): Promise<SleepStageDay[]> {
  type RawSegment = { ms: number; stage: number };
  const raw: RawSegment[] = [];

  const decodeSegments = (data: Uint8Array, daysAgo: number, label: string) => {
    if (data.length % 3 !== 0) {
      push(`  ${label}: unexpected length ${data.length} bytes (not a multiple of 3) -- raw: ${Array.from(data).map(b => b.toString(16).padStart(2, '0')).join('')}`);
      return;
    }
    let count = 0;
    for (let i = 0; i < data.length / 3; i++) {
      const stage = data[3 * i];
      const startH = data[3 * i + 1];
      const startM = data[3 * i + 2];
      if (stage > SLEEP_STAGE_REM || startH > 23 || startM > 59) continue;
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      d.setHours(startH, startM, 0, 0);
      raw.push({ ms: d.getTime(), stage });
      count++;
    }
    push(`  ${label}: ${count} sleep-stage segment(s)`);
  };

  const todayResp = await sync.sendCommand(CMD_SYNC_SLEEP, new Uint8Array(0), !isV2);
  if (todayResp) decodeSegments(todayResp.payload, 0, 'today (in progress)');
  else push("  no response for today's sleep");

  const dayArgs: Array<[number, number, string]> = [
    [ARG_SYNC_YESTERDAY_SLEEP, 1, 'yesterday'],
    [ARG_SYNC_DAY_BEFORE_YESTERDAY_SLEEP, 2, 'day before yesterday'],
  ];
  for (const [arg, daysAgo, label] of dayArgs) {
    const resp = await sync.sendCommand(CMD_SYNC_PAST_SLEEP_AND_STEP, new Uint8Array([arg]), !isV2);
    if (!resp || resp.payload.length < 1) {
      push(`  no response for ${label}'s sleep`);
      continue;
    }
    decodeSegments(resp.payload.slice(1), daysAgo, label);
  }

  if (raw.length === 0) return [];

  raw.sort((a, b) => a.ms - b.ms);
  const nightDateOf = (ms: number) => {
    const d = new Date(ms);
    if (d.getHours() < 12) d.setDate(d.getDate() - 1);
    return localDateString(d);
  };

  const byNight = new Map<string, RawSegment[]>();
  for (const seg of raw) {
    const night = nightDateOf(seg.ms);
    if (!byNight.has(night)) byNight.set(night, []);
    byNight.get(night)!.push(seg);
  }

  const days: SleepStageDay[] = [];
  for (const [date, segments] of Array.from(byNight.entries())) {
    const totals = { deep: 0, light: 0, rem: 0, awake: 0 };
    for (let i = 0; i < segments.length - 1; i++) {
      const minutes = Math.round((segments[i + 1].ms - segments[i].ms) / 60000);
      if (minutes <= 0) continue;
      if (segments[i].stage === SLEEP_STAGE_DEEP) totals.deep += minutes;
      else if (segments[i].stage === SLEEP_STAGE_LIGHT) totals.light += minutes;
      else if (segments[i].stage === SLEEP_STAGE_REM) totals.rem += minutes;
      else totals.awake += minutes;
    }
    if (totals.deep + totals.light + totals.rem + totals.awake > 0) {
      days.push({ date, ...totals });
    }
  }
  return days;
}

async function fetchStressHistory(
  sync: WatchBleSync,
  isV2: boolean,
  push: (msg: string) => void,
): Promise<Array<{ timestamp: string; value: number }>> {
  const samples: Array<{ timestamp: string; value: number }> = [];
  const now = Date.now();

  for (const daysAgo of [0, 1]) {
    const resp = await sync.sendCommand(
      CMD_ADVANCED_QUERY,
      new Uint8Array([ARG_ADVANCED_STRESS_PACKET, ARG_ADVANCED_STRESS_SUBTYPE_DAY_SYNC, daysAgo]),
      !isV2,
    );
    if (!resp || resp.payload.length < 3 || resp.payload[0] !== ARG_ADVANCED_STRESS_PACKET || resp.payload[1] !== ARG_ADVANCED_STRESS_SUBTYPE_DAY_SYNC) {
      push(`  no stress response for day -${daysAgo}`);
      continue;
    }
    let count = 0;
    for (let i = 0; i < STRESS_SLOTS_PER_PACKET && 3 + i < resp.payload.length; i++) {
      const value = resp.payload[3 + i];
      if (value <= 0 || value >= 255) continue;
      const d = new Date();
      d.setDate(d.getDate() - daysAgo);
      d.setHours(Math.floor(i / 2), (i % 2) * 30, 0, 0);
      if (d.getTime() > now) continue;
      samples.push({ timestamp: d.toISOString(), value });
      count++;
    }
    push(`  stress day -${daysAgo}: ${count} half-hour reading(s)`);
  }

  return samples;
}

/**
 * Connects to an already-paired/discovered Device and runs the same
 * request sequence as web's syncWatch(). Returns the data reshaped for
 * the import endpoint, plus a log of what happened for the UI to show.
 */
export async function syncWatch(
  device: Device,
  onProgress?: (line: string) => void,
): Promise<WatchSyncResult> {
  const log: string[] = [];
  // Streams every log line out live via onProgress, in addition to still
  // building the full `log` array returned at the end -- 2026-12-17,
  // Darren's live report ("nothing happened for 5-10 seconds until it
  // paired"): the UI had no way to show real progress during the
  // connect/discover-services/first-few-commands window because the log
  // was only ever handed back as one complete array at the very end.
  const push = (msg: string) => {
    const line = `[${new Date().toLocaleTimeString()}] ${msg}`;
    log.push(line);
    onProgress?.(line);
  };

  push(`Connecting to ${device.name || device.id} ...`);
  let connectedDevice = device;
  try {
    const isConnected = await device.isConnected();
    connectedDevice = isConnected ? device : await device.connect();
  } catch (e) {
    push(`Connection failed: ${e}`);
    const err: any = new Error(`Could not connect to the watch: ${e}`);
    err.syncLog = log;
    throw err;
  }
  push('Connected. Discovering services...');
  await connectedDevice.discoverAllServicesAndCharacteristics();
  push('Services discovered.');

  let manufacturer: string | null = null;
  try {
    const manuChar = await connectedDevice.readCharacteristicForService(UUID_DEVICE_INFO_SERVICE, UUID_MANUFACTURER_NAME);
    if (manuChar.value) {
      manufacturer = bytesToUtf8(base64ToBytes(manuChar.value));
      push(`Manufacturer name: ${JSON.stringify(manufacturer)}`);
    }
  } catch (e) {
    push(`Couldn't read manufacturer name (${e}) -- assuming default (MTU=20) protocol variant.`);
  }
  const isV2 = !!manufacturer && manufacturer.toUpperCase().includes('V2');
  if (isV2) {
    push('Detected MOYOUNG-V2 (MTU-based) variant.');
  }

  const sync = new WatchBleSync(connectedDevice);
  await sync.start();

  try {
    const now = Math.floor(Date.now() / 1000);
    const timePayload = new Uint8Array([
      (now >> 24) & 0xff, (now >> 16) & 0xff, (now >> 8) & 0xff, now & 0xff, 8,
    ]);
    await sync.sendCommand(CMD_SYNC_TIME, timePayload, !isV2);

    const stepsByDay: Record<string, number> = {};
    const today = new Date();

    const stepArgs: Array<[number, number]> = [
      [ARG_SYNC_YESTERDAY_STEPS, 1],
      [ARG_SYNC_DAY_BEFORE_YESTERDAY_STEPS, 2],
    ];
    for (const [arg, daysAgo] of stepArgs) {
      const resp = await sync.sendCommand(CMD_SYNC_PAST_SLEEP_AND_STEP, new Uint8Array([arg]), !isV2);
      if (!resp) {
        push(`  no response for day -${daysAgo}`);
        continue;
      }
      if (resp.payload.length >= 10) {
        const steps = uint24(resp.payload, 1);
        const d = new Date(today);
        d.setDate(d.getDate() - daysAgo);
        const dateStr = localDateString(d);
        stepsByDay[dateStr] = steps;
        push(`  ${dateStr}: ${steps} steps`);
      } else {
        push(`  unexpected payload length for day -${daysAgo}: ${resp.payload.length} bytes (expected 10) -- raw: ${Array.from(resp.payload).map(b => b.toString(16).padStart(2, '0')).join('')}`);
      }
    }

    try {
      const rawChar = await connectedDevice.readCharacteristicForService(UUID_SERVICE_MOYOUNG, UUID_CHARACTERISTIC_STEPS);
      if (rawChar.value) {
        const bytes = base64ToBytes(rawChar.value);
        push(`  live steps characteristic raw: ${Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')}`);
        if (bytes.length >= 6) {
          const stepsToday = uint24(bytes, 3);
          const todayStr = localDateString(today);
          stepsByDay[todayStr] = stepsToday;
          push(`  ${todayStr} (today, live): ${stepsToday} steps`);
        }
      }
    } catch (e) {
      push(`Couldn't read live step count: ${e}`);
    }

    let heartRateSamples: Array<{ DATE: number; HEART_RATE: number }> = [];
    try {
      if (isV2) {
        heartRateSamples = await fetchV2WorkoutHeartRate(sync, push);
      } else {
        const hrResp = await sync.sendCommand(CMD_QUERY_MOVEMENT_HEART_RATE, new Uint8Array(0), true);
        if (hrResp) {
          const hex = Array.from(hrResp.payload).map(b => b.toString(16).padStart(2, '0')).join('');
          push(`  movement heart-rate response raw (${hrResp.payload.length} bytes, non-V2 fallback -- not known to carry BPM): ${hex}`);
        } else {
          push("  no movement heart-rate response (may be normal if nothing's been recorded)");
        }
      }
    } catch (e) {
      push(`  heart-rate query failed: ${e}`);
    }

    try {
      const pastHeartRateSamples = await fetchPastHeartRateHistory(sync, isV2, push);
      heartRateSamples = heartRateSamples.concat(pastHeartRateSamples);
      push(`  passive heart-rate history: ${pastHeartRateSamples.length} sample(s) across today/yesterday`);
    } catch (e) {
      push(`  passive heart-rate history query failed: ${e}`);
    }

    let sleepStageDays: SleepStageDay[] = [];
    try {
      sleepStageDays = await fetchSleepStageHistory(sync, isV2, push);
      push(`  sleep stages: ${sleepStageDays.length} night(s) with real data`);
    } catch (e) {
      push(`  sleep-stage query failed: ${e}`);
    }

    let stressSamples: Array<{ timestamp: string; value: number }> = [];
    try {
      stressSamples = await fetchStressHistory(sync, isV2, push);
    } catch (e) {
      push(`  stress query failed: ${e}`);
    }

    const result = reshapeForImport(stepsByDay, heartRateSamples, sleepStageDays, stressSamples);
    result.log = log;
    return result;
  } catch (e: any) {
    if (e && typeof e === 'object') e.syncLog = log;
    throw e;
  } finally {
    sync.stop();
  }
}
