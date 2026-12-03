import { mkdir, readFile, readdir, rename } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { isValidTimeZone, zonedLocalDateTimeToIso } from "../lib/hr/attendance.ts";
import { parseDeviceEvent } from "../lib/hr/device-ingestion.ts";

const [queueDirectory, eventUid, deviceTimeZone, senOrigin] = process.argv.slice(2);
const key = process.env.SEN_ATTENDANCE_DEVICE_KEY?.trim();
const watching = eventUid === "--watch";
const uidPattern = /^[a-f0-9]{64}$/;
if (!queueDirectory || (!watching && !uidPattern.test(eventUid ?? "")) ||
    !isValidTimeZone(deviceTimeZone) || !senOrigin || !key) {
  throw new Error("Usage: set SEN_ATTENDANCE_DEVICE_KEY and run node scripts/facepro2-adms-send.mjs <queue-dir> <event-id|--watch> <device-timezone> <sen-origin>");
}

const endpoint = new URL("/api/hr/attendance-events", senOrigin);
const isLocalTest = endpoint.protocol === "http:" && endpoint.hostname === "127.0.0.1";
if ((!isLocalTest && endpoint.protocol !== "https:") || endpoint.username || endpoint.password) {
  throw new Error("Use the HTTPS origin for SEN or an HTTP loopback URL for a local test.");
}

const queue = resolve(queueDirectory);

async function readRecord(id) {
  const record = JSON.parse(await readFile(join(queue, id + ".json"), "utf8"));
  if (record.eventUid !== id) throw new Error("Stored attendance event ID does not match its file.");
  return record;
}

function hasPunchType(record) {
  return (record.status === 0 && record.eventType === "check_in") ||
    (record.status === 1 && record.eventType === "check_out");
}

async function deliver(record) {
  if (!hasPunchType(record)) throw new Error("The record needs an explicit check-in or check-out status.");
  const [date, time] = String(record.localClockTime).split(" ");
  if (!/^\d{2}:\d{2}:[0-5]\d$/.test(time ?? "")) throw new Error("Device clock time is invalid.");
  const minute = zonedLocalDateTimeToIso(date, time.slice(0, 5), deviceTimeZone);
  const occurredAt = new Date(Date.parse(minute) + Number(time.slice(6)) * 1000).toISOString();
  const event = parseDeviceEvent({
    eventUid: record.eventUid,
    employeeExternalId: record.employeeExternalId,
    eventType: record.eventType,
    occurredAt,
  });
  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json", "x-sen-device-key": key },
    body: JSON.stringify(event),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true || typeof result.duplicate !== "boolean") {
    const error = new Error(`SEN did not accept the attendance event (HTTP ${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return result;
}

if (!watching) {
  const result = await deliver(await readRecord(eventUid));
  console.log(result.duplicate ? "SEN already has this event." : "SEN accepted this event.");
} else {
  const sent = join(dirname(queue), "sent");
  await Promise.all([mkdir(queue, { recursive: true, mode: 0o700 }), mkdir(sent, { recursive: true, mode: 0o700 })]);
  const retryAfter = new Map();
  console.log(new Date().toISOString(), "SEN attendance forwarding started.");
  while (true) {
    const due = [];
    for (const file of await readdir(queue)) {
      const id = file.slice(0, -5);
      if (!file.endsWith(".json") || !uidPattern.test(id) || (retryAfter.get(id) ?? 0) > Date.now()) continue;
      try {
        const record = await readRecord(id);
        if (hasPunchType(record)) due.push(record);
      } catch {
        retryAfter.set(id, Date.now() + 300_000);
        console.error(new Date().toISOString(), "Could not read a queued attendance event.");
      }
    }
    due.sort((a, b) => a.localClockTime.localeCompare(b.localClockTime));
    for (const record of due) {
      const id = record.eventUid;
      try {
        const result = await deliver(record);
        await rename(join(queue, id + ".json"), join(sent, id + ".json"));
        retryAfter.delete(id);
        console.log(new Date().toISOString(), result.duplicate ? "Duplicate receipt confirmed." : "SEN attendance receipt confirmed.", id);
      } catch (error) {
        const retryPerEmployee = error.status === 422 || error.status === 400;
        retryAfter.set(id, Date.now() + (retryPerEmployee ? 300_000 : 30_000));
        console.error(new Date().toISOString(), error.status ? `Attendance sync HTTP ${error.status}.` : "Attendance sync needs a retry.");
        if (!retryPerEmployee) break;
      }
    }
    await wait(5_000);
  }
}
