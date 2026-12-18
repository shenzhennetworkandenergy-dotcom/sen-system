import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const base = process.env.ENGLISH_PREVIEW || "http://127.0.0.1:3510";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw Error("Use localhost");
const browser = await chromium.launch({channel:"chrome"});
try {
  const page = await browser.newPage({viewport:{width:360, height:740}});
  const errors = [];
  await page.addInitScript(() => {
    window.heardClips = [];
    const OriginalAudio = window.Audio;
    window.Audio = function (src) {
      const el = new OriginalAudio(src);
      el.addEventListener("playing", () => window.heardClips.push(src), {once:true});
      el.addEventListener("error", () => window.heardClips.push("failed " + src));
      return el;
    };
  });
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", req => {
    if (!req.url().startsWith(base + "/english/") || req.method() !== "GET") errors.push(req.method() + " " + req.url());
  });
  await page.goto(base + "/english/index.html");
  const click = selector => page.locator(selector).click();
  const phase = name => page.waitForSelector(`[data-phase="${name}"]`);
  await click(".speaking-entry");
  await phase("ready");
  const cue = name => "audio/voice-" + name + "-0.mp3";
  const hear = async (...names) => {
    await page.waitForFunction(n => window.heardClips.length >= n, names.length);
    assert.deepEqual(await page.evaluate(() => window.heardClips.splice(0)), names.map(cue));
  };
  await hear("how-bn", "how", "your-turn");
  await click("[data-action=english]");
  await hear("how");
  await click("[data-action=sample]");
  await hear("how-meaning", "how-say");
  // The only substitute is the input device. PCM capture, Vosk, feedback
  // selection and cleanup are the same code paths as in an ordinary session.
  await page.evaluate(() => {
    window.fakeSource = new AudioContext();
    navigator.mediaDevices.getUserMedia = async () => {
      if (window.deny) throw new DOMException("Denied", "NotAllowedError");
      const ac = window.fakeSource;
      await ac.resume();
      const dest = ac.createMediaStreamDestination();
      window.sentStream = dest.stream;
      if (window.testClip) {
        const src = ac.createBufferSource();
        const bytes = Uint8Array.from(atob(window.testClip), char => char.charCodeAt(0));
        src.buffer = await ac.decodeAudioData(bytes.buffer);
        src.connect(dest);
        src.start(ac.currentTime + 0.45);
      }
      return dest.stream;
    };
    window.deny = true;
  });
  await click(".microphone");
  await page.getByText(/মাইক্রোফোনের অনুমতি/).waitFor();
  await page.evaluate(() => { window.deny = false; });
  await click(".microphone");
  await phase("recording");
  await click(".microphone");
  await phase("feedback");
  assert.match(await page.innerText(".tip"), /পরিষ্কার শুনতে পাইনি/);
  await hear("again");
  for (const id of ["how", "study", "meet"]) {
    for (const correct of [false, true]) {
      const file = correct ? `public/english/audio/voice-${id}-say-0.mp3` : `mobile/english/test-audio/${id}.mp3`;
      await page.evaluate(b64 => { window.testClip = b64; }, readFileSync(file).toString("base64"));
      await click(".microphone");
      await phase("recording");
      await phase("feedback");
      assert.equal(await page.evaluate(() => window.sentStream.active), false);
      const transcript = await page.innerText(".heard b");
      assert.notEqual(transcript, "—");
      assert.equal(await page.locator(".tip.good").count(), Number(correct), transcript);
      assert.equal(await page.locator("[data-action=next]").count(), Number(correct));
      if (correct) {
        await hear("improved");
        await click("[data-action=next]");
        if (id !== "meet") {
          const next = id === "how" ? "study" : "meet";
          await hear(next + "-bn", next, "your-turn");
        }
      } else {
        const key = {how:"am", study:"study-fix", meet:"meet-fix"}[id];
        await hear(key, id + "-say", "retry");
        await page.getByRole("button", {name:"আমার কণ্ঠ শুনি"}).click();
        await click("[data-action=feedback]");
        await hear(key);
      }
      console.log(id, transcript, correct ? "accepted" : "retry");
    }
  }
  await phase("complete");
  await hear("done");
  await click("[data-action=finish]");
  await click(".speaking-entry");
  await phase("ready");
  await click(".microphone");
  await phase("recording");
  await click("[data-back]");
  assert.equal(await page.evaluate(() => window.sentStream.active), false);
  assert.equal(await page.locator(".learn-page").count(), 1);
  assert.deepEqual(errors, []);
  console.log("Voice test passed.");
} finally {
  await browser.close();
}
