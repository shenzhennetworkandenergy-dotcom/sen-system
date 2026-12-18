const root = document.getElementById("app");
const nav = document.querySelector("nav");
const levels = ["স্কুল", "কলেজ", "বিশ্ববিদ্যালয়"];
const levelIcons = ["school", "library-big", "graduation-cap"];
const tabs = [
  ["learn", "book-open", "শিখি"], ["coach", "sparkles", "AI কোচ"],
  ["saved", "bookmark", "সেভ করা"], ["progress", "chart-no-axes-column", "অগ্রগতি"]
];
const all = new Map();
lessons.forEach(lesson => lesson.lines.forEach((line, i) => {
  all.set(lesson.id + "-" + i, { line, lesson, i });
}));
const predict = trainCoach(lessons);
const key = "sen-english-v1";
const state = { level: 0, saved: [], done: [], focus: "", misses: [], slow: false };
try { Object.assign(state, JSON.parse(localStorage.getItem(key))); } catch { /* Private browsing */ }
let screen = "learn";
let active;
let quiz;
let toastTimer;
let player;
const bn = value => String(value).replace(/[0-9]/g, n => "০১২৩৪৫৬৭৮৯"[n]);
const icon = id => `<svg class="icon" aria-hidden="true"><use href="icons.svg#${id}"/></svg>`;
const mascot = `<img class="mascot" src="piku.webp" alt="">`;
const isDone = lesson => state.done.includes(lesson.id);
const byId = id => lessons.find(l => l.id === id);
const selected = () => lessons.filter(l => l.level === state.level);
const meter = (value, max) => `<progress max="${max}" value="${value}" aria-label="সম্পন্ন"></progress>`;

function notify(message) {
  clearTimeout(toastTimer);
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.textContent = ""; }, 2400);
}
function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); }
  catch { notify("এই ডিভাইসে অগ্রগতি সেভ করা যাচ্ছে না।"); }
}
function stopVoice() {
  if (player) {
    player.pause();
    player.onended = null;
    player.onerror = null;
    player = null;
  }
  document.querySelectorAll(".playing").forEach(el => el.classList.remove("playing"));
}
function speak(id, playlist = false) {
  stopVoice();
  const audio = new Audio("audio/" + id + ".mp3");
  player = audio;
  audio.playbackRate = state.slow ? 0.75 : 1;
  const control = document.querySelector(`[data-play="${id}"]`);
  if (control) control.classList.add("playing");
  if (playlist) {
    document.querySelector("[data-all]").classList.add("playing");
    if (control) control.scrollIntoView({ block: "nearest" });
  }
  audio.onended = () => {
    if (!playlist) return stopVoice();
    if (id.startsWith("bn-")) return speak(id.slice(3), true);
    const item = all.get(id);
    if (item.i + 1 < item.lesson.lines.length) speak("bn-" + item.lesson.id + "-" + (item.i + 1), true);
    else stopVoice();
  };
  function failed() {
    if (player === audio) {
      stopVoice();
      notify("অডিও চালু হয়নি। আবার চেষ্টা করো।");
    }
  }
  audio.onerror = failed;
  audio.play().catch(failed);
}

function bar(title) {
  return `<header class="row"><button class="square" data-back aria-label="ফিরে যাও">${icon("arrow-left")}</button>
    <h1>${title}</h1>${speed()}</header>`;
}
function speed() {
  return `<button class="small speed" data-speed aria-label="শোনার গতি" aria-pressed="${state.slow}">${icon("turtle")}<span>${state.slow ? "0.75×" : "1×"}</span></button>`;
}
function progressCard() {
  return `<div class="progress-card">
    <div class="row"><b>পাঠের অগ্রগতি</b><strong>${bn(state.done.length)} / ${bn(lessons.length)} পাঠ</strong></div>
    ${meter(state.done.length, lessons.length)}</div>`;
}
function nextLesson() {
  const focus = byId(state.focus);
  const list = selected();
  return (focus && focus.level === state.level && !isDone(focus) && focus) || list.find(l => !isDone(l)) || list[0];
}
function home() {
  const lesson = nextLesson();
  const index = lessons.indexOf(lesson) % 4;
  return `<header class="row brand"><h1><span>${icon("book-open")}</span>SEN <em>English</em></h1>
    <span class="offline">${icon("wifi-off")} অফলাইন</span></header>
    <div class="columns">
      <section class="feature">
        <div class="hero">
          <div class="eye">${icon("clock")} ৫ মিনিট <i></i> ${levels[state.level]} · পাঠ ${bn(index + 1)}</div>
          <h2 lang="en">${lesson.title}</h2>
          <p>${lesson.bn}</p>
          <button class="sun" data-open="${lesson.id}">${isDone(lesson) ? "আবার পড়ি" : state.focus === lesson.id ? "চালিয়ে যাই" : "শুরু করি"} ${icon("arrow-right")}</button>
          ${mascot}
        </div>
        ${speakingCard()}
        ${progressCard()}
      </section>
      <section class="catalog">
        <div class="row"><h2>পাঠ বেছে নাও</h2><span class="muted">${bn(selected().filter(isDone).length)} / ৪ শেষ</span></div>
        <div class="levels">${levels.map((title, i) => `<button data-level="${i}" aria-pressed="${state.level === i}">${icon(levelIcons[i])}${title}</button>`).join("")}</div>
        <div class="list">${selected().map((item, i) => `<button class="lesson" data-open="${item.id}">
          <span class="tile t${i}">${icon(item.icon)}</span>
          <span><b lang="en">${item.title}</b><small>${item.bn}</small></span>
          <span class="indicator ${isDone(item) ? "done" : ""}" aria-label="${isDone(item) ? "শেষ" : "খুলো"}">${icon(isDone(item) ? "check" : "chevron-right")}</span></button>`).join("")}</div>
      </section>
    </div>`;
}
function playButton(id) {
  return `<button class="square listen" data-play="${id}" aria-label="উচ্চারণ শোনো বা থামাও">${icon("volume-2")}</button>`;
}
function saveButton(id) {
  return `<button class="square mark" data-mark="${id}" aria-pressed="${state.saved.includes(id)}" aria-label="বাক্য সেভ করো">${icon("bookmark")}</button>`;
}
function sentence(id, showRole = true) {
  const { lesson, i, line } = all.get(id);
  const label = showRole ? (lesson.roles ? lesson.roles[i % 2] : ["সম্বোধন", "মূল কথা", "অনুরোধ", "শেষ কথা"][i]) : lesson.title;
  return `<article class="phrase">
    <div class="row"><span class="tag">${label}</span>${saveButton(id)}</div>
    <h3 lang="en">${line[0]}</h3><p>${line[1]}</p>
    <div class="language-audio">
      <button class="small listen" data-play="bn-${id}">${icon("volume-2")} বাংলা অর্থ</button>
      <button class="small listen" data-play="${id}">${icon("volume-2")} ইংরেজি</button>
    </div>
    <details><summary>${icon("lightbulb")} কীভাবে বলব?</summary><p>${line[2]}</p>
      <button class="small listen" data-play="tip-${id}">${icon("headphones")} পিকুর ব্যাখ্যা শুনি</button>
      ${line[3] && line[3] !== line[0] ? `<p lang="en">${line[3]}</p>` : ""}</details>
    </article>`;
}
function lessonPage() {
  return `${bar(active.title)}
    <div class="scene"><b>${active.bn}</b><p>${active.scene}</p></div>
    <div class="row lesson-toolbar">
      <b>${active.subject ? "নমুনা চিঠি" : "কথোপকথন"}</b>
      <button class="small" data-all>${icon("headphones")}<span>অর্থসহ সব শুনি</span><span>থামাই</span></button>
    </div>
    ${active.subject ? `<div class="subject">Subject · ${active.subject}</div>` : ""}
    <div class="list">${active.lines.map((_, i) => sentence(active.id + "-" + i)).join("")}</div>
    ${active.sign ? `<p class="sign">${active.sign}</p>` : ""}
    <div class="foot"><button class="primary" data-quiz>অনুশীলন করি ${icon("arrow-right")}</button></div>`;
}
function speakingCard() {
  return `<button class="coach-card speaking-entry" data-tab="talk"><span class="tile">${icon("mic")}</span>
    <span><b>পিকুর সঙ্গে ইংরেজিতে বলি</b><small>বাংলায় বুঝে ইংরেজিতে উত্তর দাও</small></span>
    ${icon("chevron-right")}</button>`;
}
function coachPage() {
  return `${bar("AI কোচ")}
    ${speakingCard()}
    <section class="intro">${mascot}<div><h2>ইংরেজিতে লিখে দেখো</h2>
    <p>আমার নাম পিকু। এই ১২টি পাঠের বাক্য মিলিয়ে তোমাকে পরামর্শ দেব।</p></div></section>
    <form class="box" id="coach-form">
      <label for="response">তুমি কী বলতে চাও?</label>
      <textarea id="response" lang="en" maxlength="180" placeholder="Can I borrow your notes?" required></textarea>
      <button class="primary">${icon("sparkles")} মিলিয়ে দেখি</button>
    </form>
    <div id="response-area" aria-live="polite"></div>
    <div class="samples"><b>এগুলো দিয়ে চেষ্টা করো</b>
    ${["May I ask question?", "I miss class yesterday.", "Could I submit it by Friday?"].map((s, i) => `<button data-example="${i}">${s} ${icon("pencil-line")}</button>`).join("")}</div>
    <p class="privacy">${icon("wifi-off")} তোমার লেখা এই ডিভাইসেই থাকে।</p>`;
}
function guidance(result) {
  if (!result) return "ভালো মিল খুঁজে পেলাম না। পাঠের বিষয় নিয়ে একটি ছোট ইংরেজি বাক্য লেখো।";
  if (result.exact) return "দারুণ! তোমার বাক্যটি একটি শেখানো উদাহরণের সঙ্গে মিলেছে।";
  if (result.missing.length && result.missing.length <= 2 && result.score > 0.6)
    return `এই শব্দগুলো খেয়াল করো — <strong lang="en">${result.missing.join(", ")}</strong>।`;
  return "কাছাকাছি একটি উদাহরণ পেয়েছি। বাক্যের অর্থ আর শব্দের ক্রম মিলিয়ে দেখো।";
}
function savedPage() {
  return `${bar("সেভ করা বাক্য")}${state.saved.length ?
    `<div class="list">${state.saved.map(id => sentence(id, false)).join("")}</div>` :
    `<div class="empty">${mascot}<h2>নিজের বাক্যখাতা বানাও</h2>
    <p>পাঠে বুকমার্ক চিহ্নে চাপলে বাক্য ও উচ্চারণ এখানে পাবে।</p>
    <button class="primary" data-open="${nextLesson().id}">পাঠ খুলি ${icon("arrow-right")}</button></div>`}`;
}
function statsPage() {
  return `${bar("আমার অগ্রগতি")}${progressCard()}
    <div class="box stats">${levels.map((level, i) => {
      const count = lessons.filter(l => l.level === i && isDone(l)).length;
      return `<button data-level="${i}">${icon(levelIcons[i])} ${level} <b>${bn(count)} / ৪</b>${icon("chevron-right")}</button>`;
    }).join("")}</div>
    <h2>আরেকবার চর্চা</h2><p class="muted">অনুশীলনে যেসব বাক্যে ভুল হবে, সেগুলো এখানে পাবে।</p>
    <div class="list">${state.misses.map(id => `<button class="lesson" data-review="${id}"><span class="tile t2">${icon("rotate-ccw")}</span>
      <span><b>${all.get(id).line[0]}</b><small>আবার চেষ্টা করো</small></span>${icon("chevron-right")}</button>`).join("")}</div>
    ${state.misses.length ? "" : `<p class="privacy">${icon("badge-check")} এখন কোনো বাকি বাক্য নেই।</p>`}`;
}

function shuffled(list) {
  const items = list.slice();
  for (let i = items.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [items[i], items[other]] = [items[other], items[i]];
  }
  return items;
}
function beginQuiz(reviewId) {
  if (reviewId) active = all.get(reviewId).lesson;
  quiz = { ids: reviewId ? [reviewId] : active.lines.map((_, i) => active.id + "-" + i), index: 0, score: 0, review: !!reviewId };
  show("quiz");
}
function quizPage() {
  const id = quiz.ids[quiz.index];
  const { line, i } = all.get(id);
  const choices = shuffled(active.lines.map((_, n) => n).filter(n => n !== i)).slice(0, 2);
  const writing = quiz.review || quiz.index % 2 === 1;
  quiz.answered = false;
  return `${bar("অনুশীলন")}
    <div class="row"><b>${active.title}</b><span class="muted">${bn(quiz.index + 1)} / ${bn(quiz.ids.length)}</span></div>
    ${meter(quiz.index + 1, quiz.ids.length)}
    <section class="question box">
      <div class="row"><b>${writing ? "ইংরেজিতে লেখো" : "বাংলা অর্থ বেছে নাও"}</b>${playButton(id)}</div>
      <h2>${writing ? line[1] : line[0]}</h2>
      ${writing ? `<form id="quiz-form"><textarea aria-label="ইংরেজি উত্তর" id="answer" maxlength="180" lang="en" placeholder="Write in English…" required></textarea>
      <button class="primary">উত্তর মিলিয়ে দেখি</button><button class="link" type="button" data-reveal>উত্তর দেখাও</button></form>` :
        shuffled([...choices, i]).map(n => `<button class="choice" data-choice="${n}">${active.lines[n][1]}</button>`).join("")}
    </section><div aria-live="polite" id="feedback"></div>`;
}
function evaluateAnswer(correct, result) {
  if (quiz.answered) return;
  quiz.answered = true;
  const id = quiz.ids[quiz.index];
  if (correct) {
    quiz.score++;
    state.misses = state.misses.filter(k => k !== id);
  } else if (!state.misses.includes(id)) state.misses.push(id);
  save();
  document.querySelectorAll(".question button:not([data-play]),.question textarea").forEach(el => { el.disabled = true; });
  const { line } = all.get(id);
  const box = document.getElementById("feedback");
  box.innerHTML = `<article class="feedback ${correct ? "good" : "review"}"><b>${correct ? "চমৎকার! ঠিক হয়েছে।" : "উদাহরণটি আবার দেখে নাও"}</b>
    ${!correct && result ? `<p>${guidance(result)}</p>` : ""}
    <h3>${line[0]}</h3><p>${line[1]}</p><p>${line[2]}</p></article>
    <button class="primary" data-next>${quiz.index + 1 === quiz.ids.length ? "ফলাফল দেখি" : "পরের প্রশ্ন"} ${icon("arrow-right")}</button>`;
  box.scrollIntoView({block: "nearest"});
}
function resultPage() {
  const next = lessons.find(l => !isDone(l) && l.level === active.level) || lessons.find(l => !isDone(l));
  return `<div class="empty result">${mascot}<h1>${quiz.score === quiz.ids.length ? "চমৎকার!" : "চর্চা চালিয়ে যাও!"}</h1>
    <p>${active.title} · ${bn(quiz.ids.length)}টির মধ্যে ${bn(quiz.score)}টি মিলেছে</p>
    ${progressCard()}
    ${state.misses.length ? `<button class="primary" data-tab="progress">আবার চর্চা করি ${icon("rotate-ccw")}</button>` :
      next ? `<button class="primary" data-open="${next.id}">পরের পাঠ ${icon("arrow-right")}</button>` : ""}
    <button class="link" data-tab="learn">সব পাঠে ফিরি</button></div>`;
}

let practice;
function show(page) {
  if (practice) {
    practice.dispose();
    practice = null;
  }
  stopVoice();
  screen = page;
  const pages = { learn: home, lesson: lessonPage, coach: coachPage, saved: savedPage, progress: statsPage, quiz: quizPage, result: resultPage };
  root.className = screen + "-page";
  if (screen === "talk") {
    practice = window.startSpeaking({ root, icon, mascot, bn, slow: () => state.slow, finish: () => show("learn") });
  } else root.innerHTML = pages[screen]();
  nav.hidden = !tabs.some(t => t[0] === screen);
  nav.innerHTML = tabs.map(([id, svg, text]) => `<button data-tab="${id}" aria-current="${id === screen ? "page" : "false"}">${icon(svg)}${text}</button>`).join("");
  window.scrollTo(0, 0);
}
function goBack() {
  if (screen === "learn") return false;
  show(screen === "quiz" ? (quiz.review ? "progress" : "lesson") : "learn");
  return true;
}
document.addEventListener("click", event => {
  const el = event.target.closest("button");
  if (!el || el.disabled) return;
  const data = el.dataset;
  if (data.tab) show(data.tab);
  if ("back" in data) goBack();
  if ("level" in data) {
    state.level = Number(data.level);
    save();
    show("learn");
  }
  if (data.open) {
    active = byId(data.open);
    state.focus = active.id;
    state.level = active.level;
    save();
    show("lesson");
  }
  if (data.play) {
    if (el.classList.contains("playing")) stopVoice();
    else speak(data.play);
  }
  if ("speed" in data) {
    state.slow = !state.slow;
    save();
    if (player) player.playbackRate = state.slow ? 0.75 : 1;
    el.outerHTML = speed();
  }
  if ("all" in data) {
    if (el.classList.contains("playing")) stopVoice();
    else speak("bn-" + active.id + "-0", true);
  }
  if (data.mark) {
    const exists = state.saved.includes(data.mark);
    if (exists) state.saved = state.saved.filter(id => id !== data.mark);
    else state.saved.unshift(data.mark);
    notify(exists ? "সেভ করা থেকে সরানো হয়েছে" : "বাক্যটি সেভ হয়েছে");
    save();
    if (screen === "saved") show("saved");
    else el.outerHTML = saveButton(data.mark);
  }
  if ("example" in data) {
    const input = document.getElementById("response");
    input.value = el.textContent.trim();
    input.focus();
  }
  if ("quiz" in data) beginQuiz();
  if (data.review) beginQuiz(data.review);
  if ("choice" in data) {
    const correct = all.get(quiz.ids[quiz.index]).i;
    el.classList.add("picked");
    document.querySelector(`[data-choice="${correct}"]`).classList.add("correct");
    evaluateAnswer(correct === Number(data.choice));
  }
  if ("reveal" in data) evaluateAnswer(false);
  if ("next" in data) {
    if (++quiz.index === quiz.ids.length) {
      if (!quiz.review && !isDone(active)) state.done.push(active.id);
      save();
      show("result");
    } else show("quiz");
  }
});
document.addEventListener("submit", event => {
  event.preventDefault();
  const input = event.target.querySelector("textarea").value.trim();
  if (!input) return notify("আগে একটি ইংরেজি বাক্য লেখো।");
  if (event.target.id === "quiz-form") {
    const result = predict(input, quiz.ids[quiz.index]);
    evaluateAnswer(!!result && result.exact, result);
  } else {
    stopVoice();
    const result = predict(input);
    const output = document.getElementById("response-area");
    output.innerHTML = `<div class="hint">${guidance(result)}</div>`;
    if (result) {
      const { lesson } = all.get(result.key);
      output.innerHTML += sentence(result.key, false) + `<button class="link" data-open="${lesson.id}">সম্পূর্ণ পাঠ দেখো ${icon("arrow-right")}</button>`;
    }
    output.scrollIntoView({block: "nearest"});
  }
});
window.pausePractice = () => {
  stopVoice();
  if (practice) practice.pause();
};
document.addEventListener("visibilitychange", () => { if (document.hidden) window.pausePractice(); });
window.addEventListener("pagehide", window.pausePractice);
show("learn");
