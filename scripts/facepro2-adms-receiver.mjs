import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { isIPv4 } from "node:net";
import { join, resolve } from "node:path";

const [listenAddress, deviceAddress, queueDirectory, portArgument = "8081"] = process.argv.slice(2);
const port = Number(portArgument);
if (!isIPv4(listenAddress) || !isIPv4(deviceAddress) || !queueDirectory ||
    !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Usage: node scripts/facepro2-adms-receiver.mjs <listen-ip> <device-ip> <queue-dir> [port]");
}

const queue = resolve(queueDirectory);
await mkdir(queue, { recursive: true, mode: 0o700 });
const serialPath = join(queue, "terminal-serial.txt");
const serialPattern = /^[a-z0-9_-]{1,64}$/i;
let terminalSerial = await readFile(serialPath, "utf8").then((value) => value.trim()).catch((error) => {
  if (error.code !== "ENOENT") throw error;
  return null;
});
if (terminalSerial !== null && !serialPattern.test(terminalSerial)) {
  throw new Error("Stored FacePro2 serial is invalid.");
}
let serialWrite;

function reply(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    Connection: "close",
  });
  response.end(body);
}

async function readAttendance(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 128 * 1024) throw new Error("Attendance batch exceeds the size limit.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseAttendance(serial, body) {
  const lines = body.split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) throw new Error("Attendance batch has no records.");
  return lines.map((line) => {
    const [pin, time, state] = line.split("\t");
    const employeeExternalId = pin.replace(/^PIN=/i, "");
    if (!/^[a-z0-9_.-]{1,120}$/i.test(employeeExternalId) ||
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time ?? "") ||
        !/^\d{1,3}$/.test(state ?? "") || Number(state) > 255) {
      throw new Error("Attendance record is invalid.");
    }
    const utcRepresentation = time.replace(" ", "T") + ".000Z";
    const date = new Date(utcRepresentation);
    if (Number.isNaN(date.valueOf()) || date.toISOString() !== utcRepresentation) {
      throw new Error("Attendance record has an invalid clock time.");
    }
    const status = Number(state);
    const eventType = status === 0 ? "check_in" : status === 1 ? "check_out" : null;
    const eventUid = createHash("sha256")
      .update(JSON.stringify([serial, employeeExternalId, time, status]))
      .digest("hex");
    return { eventUid, employeeExternalId, localClockTime: time, eventType, status };
  });
}

async function saveQueueFile(target, contents) {
  const temporary = join(queue, randomUUID() + ".tmp");
  try {
    await writeFile(temporary, contents, { flag: "wx", mode: 0o600, flush: true });
    await rename(temporary, target);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

function report(message) {
  console.log(new Date().toISOString(), message);
}

const recentRejections = new Map();
function reportRejection(reason) {
  const now = Date.now();
  if (now - (recentRejections.get(reason) ?? 0) < 60_000) return;
  recentRejections.set(reason, now);
  report(reason);
}

async function rememberSerial(serial) {
  if (terminalSerial !== null) return;
  serialWrite ??= saveQueueFile(serialPath, serial + "\n").then(() => {
    terminalSerial = serial;
    report("FacePro2 serial recorded.");
  }).finally(() => {
    serialWrite = undefined;
  });
  await serialWrite;
}

const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (request, response) => {
  if (request.socket.remoteAddress !== deviceAddress) return reply(response, 403, "Unexpected terminal address");

  let url;
  try {
    url = new URL(request.url, "http://adms.local");
  } catch {
    return reply(response, 400, "Invalid request");
  }
  const serial = url.searchParams.get("SN") ?? "";
  if (!serialPattern.test(serial)) return reply(response, 400, "Invalid device serial");

  const path = url.pathname.toLowerCase().replace(/\.aspx$/, "");
  if (!["/iclock/cdata", "/iclock/getrequest", "/iclock/ping"].includes(path)) {
    reportRejection("FacePro2 requested an unsupported ADMS endpoint.");
    return reply(response, 404, "Unsupported ADMS request");
  }
  try {
    await rememberSerial(serial);
  } catch {
    report("Could not save the FacePro2 serial.");
    return reply(response, 503, "Terminal identity save failed");
  }
  if (terminalSerial !== serial) {
    reportRejection("FacePro2 request did not match the registered serial.");
    return reply(response, 403, "Unexpected terminal serial");
  }

  const table = url.searchParams.get("table")?.toUpperCase();
  if (request.method === "GET" && path === "/iclock/cdata" && url.searchParams.get("options") === "all") {
    report("FacePro2 requested attendance push settings.");
    return reply(response, 200, [
      "GET OPTION FROM: " + serial,
      "ATTLOGStamp=None",
      "ErrorDelay=30",
      "Delay=10",
      "TransInterval=1",
      "TransFlag=TransData AttLog",
      "Realtime=1",
      "Encrypt=None",
      "ServerVer=2.2.14",
      "",
    ].join("\n"));
  }
  if (request.method === "GET" && ["/iclock/getrequest", "/iclock/ping", "/iclock/cdata"].includes(path)) {
    return reply(response, 200, "OK");
  }
  if (request.method === "POST" && path === "/iclock/cdata" && table === "OPTIONS") {
    request.resume();
    report("FacePro2 configuration exchange completed.");
    return reply(response, 200, "OK");
  }
  if (request.method !== "POST" || path !== "/iclock/cdata" || table !== "ATTLOG") {
    const knownTable = ["ATTLOG", "OPERLOG", "ATTPHOTO", "RTLOG", "RTSTATE"].includes(table) ? table : "other";
    reportRejection("FacePro2 requested an unsupported ADMS message (" + knownTable + ").");
    return reply(response, 404, "Unsupported ADMS request");
  }

  let events;
  try {
    events = parseAttendance(serial, await readAttendance(request));
  } catch {
    report("FacePro2 sent an unreadable attendance batch.");
    return reply(response, 400, "Invalid attendance batch");
  }
  try {
    for (const event of events) {
      await saveQueueFile(join(queue, event.eventUid + ".json"), JSON.stringify(event) + "\n");
    }
  } catch {
    report("Local attendance save failed.");
    return reply(response, 503, "Attendance save failed");
  }
  report(`Saved ${events.length} attendance record(s); statuses: ${[...new Set(events.map((event) => event.status))].join(",")}.`);
  return reply(response, 200, `OK: ${events.length}`);
});

server.setTimeout(20_000);
server.on("error", (error) => {
  console.error("FacePro2 receiver failed:", error.code);
  process.exitCode = 1;
});
server.listen(port, listenAddress, () => report(`FacePro2 receiver listening on ${listenAddress}:${port}.`));
