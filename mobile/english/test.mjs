// Start the local website first. Run from the repository root with Node.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const base = process.env.ENGLISH_PREVIEW || 'http://127.0.0.1:3510';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Use a local review server');

async function verify() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const errors = [];
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (!req.url().startsWith(base + '/')) errors.push('External request ' + req.url());
    });
    await page.goto(base + '/english/index.html');
    const course = await page.evaluate(() => lessons);
    assert.equal(course.length, 12);
    const click = selector => page.locator(selector).first().click();
    const visible = async selector => assert.ok(await page.locator(selector).first().isVisible(), selector);
    const fit = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await fit();
    const count = await page.evaluate(async () => {
      const ac = new AudioContext();
      const clips = [...all.keys()].flatMap(id => [id, "bn-" + id, "tip-" + id]);
      for (const id of clips) {
        const response = await fetch("audio/" + id + ".mp3");
        const audio = await ac.decodeAudioData(await response.arrayBuffer());
        if (audio.duration < 0.4 || !audio.getChannelData(0).some(s => Math.abs(s) > 0.05)) throw Error(id);
      }
      await ac.close();
      return clips.length;
    });
    assert.equal(count, 144);
    await click('.sun');
    await click('[data-all]');
    await page.waitForFunction(() => player?.src.endsWith('/bn-hello-0.mp3') && !player.paused);
    await page.waitForFunction(() => player?.src.endsWith('/hello-0.mp3') && !player.paused);
    await click('[data-all]');
    await click('summary');
    await click('[data-play="tip-hello-0"]');
    await page.waitForFunction(() => player?.src.endsWith('/tip-hello-0.mp3') && player.currentTime > 0);
    await click('[data-mark]');
    await click('[data-speed]');
    await click('[data-play]');
    await page.waitForFunction(() => player && player.currentTime > 0 && player.playbackRate === 0.75);
    await click('[data-back]');
    await page.reload();
    await click('nav [data-tab=saved]');
    await visible('[data-mark][aria-pressed=true]');
    await click('[data-mark]');
    await visible('.empty');
    await click('nav [data-tab=coach]');
    await click('[data-example="0"]');
    await click('#coach-form button');
    assert.match(await page.innerText('#response-area'), /May I ask a question/);
    assert.equal(await page.evaluate(() => predict("Can I borrow your notes?").exact), true);
    assert.equal(await page.evaluate(() => predict("I missed class yesterday.").key), 'homework-0');
    assert.equal(await page.evaluate(() => predict("zxqzxqzxq")), null);
    await page.fill('#response','<img onerror=alert(1)>');
    await click('#coach-form button');
    assert.equal(await page.locator('#response-area img').count(), 0);
    await click('nav [data-tab=learn]');
    await page.setViewportSize({ width: 320, height: 660 });
    await context.setOffline(true);
    for (const lesson of course) {
      await click(`[data-level="${lesson.level}"]`);
      await fit();
      await click(`.list [data-open="${lesson.id}"]`);
      await fit();
      assert.equal(await page.locator('.phrase').count(), 4);
      if (lesson.subject) assert.equal(await page.locator('.subject').innerText(), 'Subject · ' + lesson.subject);
      await click('[data-quiz]');
      for (let i = 0; i < 4; i++) {
        const wrong = i === 0 && lesson.id === 'hello';
        if (i % 2 === 0) await click(wrong ? '[data-choice]:not([data-choice="0"])' : `[data-choice="${i}"]`);
        else {
          await page.fill('#answer', lesson.lines[i][3]);
          await click('#quiz-form .primary');
        }
        await visible(wrong ? '.review' : '.good');
        await click('[data-next]');
      }
      await click('.result [data-tab=learn]');
    }
    await click('nav [data-tab=progress]');
    await click('[data-review=hello-0]');
    await page.fill('#answer',course[0].lines[0][0]);
    await click('#quiz-form .primary');
    await click('[data-next]');
    await context.setOffline(false);
    await page.reload();
    assert.equal(await page.evaluate(() => state.done.length), 12);
    assert.equal(await page.evaluate(() => state.misses.length), 0);
    assert.deepEqual(errors, []);
    console.log('Passed 12 lessons, 144 clips, Bengali instruction, bilingual playlist, coaching, offline quizzes, targeted review, bookmarks and persistence.');

    const url = '/downloads/sen-english-1.2.0.apk';
    const app = await context.request.get(base + '/app');
    assert.equal(app.status(), 200);
    assert.ok((await app.text()).includes(url));
    const apk = await context.request.get(base + url);
    assert.equal(apk.status(), 200);
    assert.match(apk.headers()['content-type'], /application\/vnd.android.package-archive/);
    assert.match(apk.headers()['content-disposition'], /attachment/);
    assert.ok((await apk.body()).equals(fs.readFileSync(path.join('public', url))));
    const office = await context.request.get(base + '/downloads/attendance-receiver', {maxRedirects:0});
    assert.ok([301,302,303,307,308,401,403,404].includes(office.status()));
    console.log('Passed public APK byte comparison and private MSI access check.');
  } finally { await browser.close(); }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
