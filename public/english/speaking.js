// Three short speaking turns. These rules judge word choice and syntax, not accent.
const questions = [
  { key: "how", ask: "How are you today?", bn: "আজ তুমি কেমন আছ?", sample: "I am fine, thank you." },
  { key: "study", ask: "What do you study?", bn: "তুমি কী নিয়ে পড়াশোনা করো?", sample: "I study English." },
  { key: "meet", ask: "Can we meet on Monday?", bn: "আমরা কি সোমবার দেখা করতে পারি?", sample: "Yes, I can meet on Monday." }
];

function evaluateSpeech(question, text, words) {
  const answer = text.toLowerCase().replace(/’/g, "'").replace(/\bi'm\b/g, "i am")
    .replace(/\bcan't\b/g, "cannot").replace(/[.,?!]/g, "").trim().replace(/\s+/g, " ");
  if (!answer || !words.length || words.reduce((sum, w) => sum + w.conf, 0) / words.length < 0.66) {
    return ["again", "পরিষ্কার শুনতে পাইনি। মাইকের কাছে একটু ধীরে বলো।"];
  }
  const yes = ["great", "ঠিক বলেছ! উত্তরটা স্বাভাবিক শোনাচ্ছে।"];
  const short = ["short", "ছোট উত্তরটাও চলে। এবার পুরো বাক্যে বলার চেষ্টা করো।"];
  if (question === 0) {
    const line = answer.replace(/^(hi |hello |well )/, "").replace(/ (how about you|and you|how are you)$/, "")
      .replace(/ (thanks|thank you)( so much)?$/, "").replace(/ today$/, "");
    const feeling = /^(?:(?:pretty|quite|really|very|not so|not|a bit) )?(?:fine|good|great|well|okay|ok|happy|tired|bad|sick|better|wonderful|excited|sad|busy|alright)$/;
    if (feeling.test(line) || line === "doing well") return short;
    if (/^i /.test(line) && feeling.test(line.slice(2))) return ["am", "I-এর পরে am বসাও। যেমন, I am fine।"];
    if (/^i (am (doing |feeling )?|feel )/.test(line) && feeling.test(line.replace(/^i (am (doing |feeling )?|feel )/, ""))) return yes;
  }
  if (question === 1) {
    const subject = "(?:english|bangla|bengali|math|maths|mathematics|physics|chemistry|biology|science|computer science|history|music|medicine|engineering|art|business|law|economics|accounting|literature|geography|social science|education|architecture|business administration)";
    const line = answer.replace(/ (at|in) (school|college|university)$/, "");
    if (new RegExp("^" + subject + "$").test(line)) return short;
    if (new RegExp("^(?:i study|i am studying|i am learning|my major is|i major in) " + subject + "(?: and " + subject + ")?$").test(line)) return yes;
    if (/^i (am study |studying |studies )/.test(line)) return ["study-fix", "I study অথবা I am studying বলো। am-এর পরে studying হয়।"];
  }
  if (question === 2) {
    if (/^(yes (i|we) cannot|no (i|we) can\b)/.test(answer)) return ["yes-no", "রাজি হলে Yes, I can। না পারলে No, I can't বলো।"];
    const line = answer.replace(/^(yes |sure |of course |no |sorry |no sorry )/, "").replace(/ thank you$/, "");
    if (/^(yes|no|sure|of course)$/.test(line)) return short;
    if (/\b(in|at|and) monday$/.test(line)) return ["meet-fix", "সপ্তাহের দিনের আগে on বলো। যেমন, on Monday।"];
    if (/\bcan (to meet|meeting|meets)\b/.test(line)) return ["meet-can", "can-এর পরে meet বলো। এখানে to বা ing লাগবে না।"];
    if (/^(?:i|we) (can|cannot)( meet( you)?( on monday)?)?$/.test(line) ||
        /^(i am (free|available|busy)|let's meet)( on monday)?$/.test(line) ||
        /^(monday (is fine|works for me)|that works for me|see you on monday)$/.test(line)) return yes;
  }
  return ["try", "এই উত্তরটি নিশ্চিতভাবে মেলাতে পারিনি। নিচের উদাহরণ শুনে চেষ্টা করো।"];
}

window.startSpeaking = function startSpeaking({ root, icon, mascot, bn, slow, finish }) {
  const passed = new Set();
  let current = 0;
  let attempt = 0;
  let phase = "loading";
  let worker;
  let ready = false;
  let timeout;
  let voice;
  let recording;
  let replay;
  let context;
  let stream;
  let capture;
  let source;
  let worklet;
  let clips;
  let previousError = false;
  let disposed = false;

  root.innerHTML = `<header class="row">
    <button class="square" data-back aria-label="ফিরে যাও">${icon("arrow-left")}</button>
    <h1>ইংরেজিতে কথা বলি</h1>
    <button class="small speed" data-speed aria-label="শোনার গতি" aria-pressed="${slow()}">${icon("turtle")}<span>${slow() ? "0.75×" : "1×"}</span></button>
    </header>
    <div class="turns row"></div>
    <section class="prompt">
      <div class="row">${mascot}<span>পিকু বলছে</span>
        <button class="square" data-action="question" aria-label="বাংলা অর্থসহ প্রশ্ন আবার শুনি">${icon("volume-2")}</button>
      </div>
      <h2 lang="en"></h2><p></p>
      <button class="repeat-en" data-action="english">${icon("volume-2")} শুধু ইংরেজি শুনি</button>
    </section>
    <div id="conversation" aria-live="polite"></div>
    <section class="record-zone">
      <button class="microphone" data-action="mic" aria-label="মাইক্রোফোনে উত্তর দাও" disabled>${icon("mic")}</button>
      <strong id="mic-state" role="status"></strong>
      <meter aria-label="কণ্ঠের আওয়াজ" min="0" max="1" value="0" hidden></meter>
      <div id="next-action"></div>
    </section>
    <div class="speech-tools">
      <button data-action="sample">${icon("headphones")} নমুনা উত্তর</button>
      <button data-action="skip">অন্য প্রশ্ন ${icon("chevron-right")}</button>
    </div>
    <p class="privacy">${icon("wifi-off")} তোমার কণ্ঠ ফোনেই থাকে। পাঠ ছাড়লে মুছে যায়।</p>`;
  const find = selector => root.querySelector(selector);
  const mic = find(".microphone");
  const status = find("#mic-state");
  const conversation = find("#conversation");
  const meter = find("meter");
  const next = find("#next-action");

  function setPhase(value, message) {
    phase = value;
    root.dataset.phase = value;
    const busy = ["requesting", "analyzing", "recording"].includes(value);
    mic.disabled = ["loading", "requesting", "analyzing"].includes(value);
    mic.innerHTML = icon(value === "recording" ? "square" : value === "error" ? "rotate-ccw" : "mic");
    mic.setAttribute("aria-label", value === "recording" ? "রেকর্ড শেষ করি" : value === "error" ? "আবার চালু করি" : "মাইক্রোফোনে উত্তর দাও");
    meter.hidden = value !== "recording";
    status.textContent = message;
    for (const button of root.querySelectorAll("[data-action]:not(.microphone)")) button.disabled = busy;
  }

  function stopPlayback() {
    if (voice) {
      voice.onended = null;
      voice.onerror = null;
      voice.pause();
      voice = null;
    }
    if (replay) {
      replay.onended = null;
      replay.stop();
      replay = null;
    }
    root.classList.remove("speaking");
  }

  function play(...ids) {
    stopPlayback();
    clips = ids;
    function advance() {
      if (!clips.length || disposed) {
        stopPlayback();
        return;
      }
      const audio = voice = new Audio("audio/voice-" + clips.shift() + "-0.mp3");
      root.classList.add("speaking");
      audio.playbackRate = slow() ? 0.75 : 1;
      audio.onended = advance;
      function failed() {
        if (voice !== audio) return;
        stopPlayback();
        status.textContent = "অডিওটি শুনতে স্পিকার বোতামে চাপ দাও।";
      }
      audio.onerror = failed;
      audio.play().catch(failed);
    }
    advance();
  }

  function askQuestion() {
    const {key} = questions[current];
    play(key + "-bn", key, "your-turn");
  }

  function displayQuestion() {
    previousError = false;
    recording = null;
    conversation.innerHTML = "";
    next.innerHTML = "";
    const question = questions[current];
    find(".turns").innerHTML = `<b>প্রশ্ন ${bn(current + 1)} / ৩</b><div>${questions.map((_, i) =>
      `<i class="${passed.has(i) ? "pass" : current === i ? "now" : ""}"></i>`).join("")}</div>`;
    find(".prompt h2").textContent = question.ask;
    find(".prompt p").textContent = question.bn;
    if (ready) setPhase("ready", "মাইকে চাপ দিয়ে ইংরেজিতে বলো");
    window.scrollTo(0, 0);
    askQuestion();
  }

  function respond(text, words) {
    clearTimeout(timeout);
    const [kind, description] = evaluateSpeech(current, text, words);
    const correct = kind === "great";
    const unclear = kind === "again";
    const sounds = correct ? [previousError ? "improved" : "great"] :
      unclear ? ["again"] : [kind, questions[current].key + "-say", "retry"];
    if (correct) passed.add(current);
    previousError = !correct;
    conversation.innerHTML = `<div class="heard row">
      <div><small>যা শুনেছি</small><b lang="en"></b></div>
      ${recording ? `<button class="square" data-action="replay" aria-label="আমার কণ্ঠ শুনি">${icon("play")}</button>` : ""}
      </div>
      <article class="tip ${correct ? "good" : "review"}">
      <div class="row"><b>${correct ? "চমৎকার!" : unclear ? "আরেকবার বলো" : "পিকুর পরামর্শ"}</b>
        <button class="square" data-action="feedback" aria-label="পরামর্শ আবার শুনি">${icon("volume-2")}</button></div>
      <p>${description}</p>${correct || unclear ? "" : `<strong lang="en">${questions[current].sample}</strong>`}</article>`;
    find(".heard b").textContent = text || "—";
    find("[data-action=feedback]").onclick = () => play(...sounds);
    next.innerHTML = correct ? `<button class="primary" data-action="next">${passed.size === 3 ? "শেষ করি" : "পরের প্রশ্ন"} ${icon("arrow-right")}</button>` : "";
    if (correct) find(".turns i:nth-child(" + (current + 1) + ")").className = "pass";
    setPhase("feedback", correct ? "চাইলে আবার বলো" : "মাইকে চাপ দিয়ে আবার বলো");
    play(...sounds);
    conversation.scrollIntoView({block:"nearest"});
  }

  function engineFailure() {
    clearTimeout(timeout);
    if (worker) worker.terminate();
    worker = null;
    ready = false;
    releaseMic();
    setPhase("error", "ভয়েস মডেল চালু হয়নি। আবার চালু করতে চাপ দাও।");
  }
  function prepare() {
    setPhase("loading", "ভয়েস মডেল প্রস্তুত হচ্ছে…");
    try {
      worker = new Worker("speech/engine.js");
      worker.onerror = engineFailure;
      worker.onmessage = ({ data }) => {
        if (disposed) return;
        if (data.type === "ready") {
          ready = true;
          clearTimeout(timeout);
          setPhase("ready", "মাইকে চাপ দিয়ে ইংরেজিতে বলো");
        } else if (data.type === "transcript" && data.id === attempt && phase === "analyzing") {
          respond(data.text, data.words);
        } else if (data.type === "error") engineFailure();
      };
      timeout = setTimeout(engineFailure, 65000);
      worker.postMessage({type:"load"});
    } catch { engineFailure(); }
  }

  function releaseMic() {
    if (stream) stream.getTracks().forEach(track => track.stop());
    if (capture) {
      if (capture.port) capture.port.onmessage = null;
      else capture.onaudioprocess = null;
      capture.disconnect();
    }
    if (source) source.disconnect();
    stream = capture = source = null;
    clearTimeout(timeout);
  }

  let frames;
  let framesLength;
  let lastSpeech;
  function collect(pcm) {
    if (phase !== "recording") return;
    frames.push(pcm);
    framesLength += pcm.length;
    let power = 0;
    for (const value of pcm) power += value * value;
    const rms = Math.sqrt(power / pcm.length);
    meter.value = Math.min(1, rms * 10);
    if (rms > 0.012) lastSpeech = framesLength;
    if (framesLength >= context.sampleRate * 8 ||
        (lastSpeech && framesLength - lastSpeech > context.sampleRate * 1.6)) endTurn();
  }

  async function endTurn() {
    if (phase !== "recording") return;
    const turn = attempt;
    releaseMic();
    setPhase("analyzing", "তোমার উত্তর শুনছি…");
    if (framesLength < context.sampleRate * 0.25 || !lastSpeech) {
      frames = [];
      respond("", []);
      return;
    }
    try {
      const buffer = context.createBuffer(1, framesLength, context.sampleRate);
      let offset = 0;
      for (const frame of frames) {
        buffer.copyToChannel(frame, 0, offset);
        offset += frame.length;
      }
      frames = [];
      recording = buffer;
      const resampler = new OfflineAudioContext(1, Math.ceil(buffer.duration * 16000), 16000);
      const input = resampler.createBufferSource();
      input.buffer = buffer;
      input.connect(resampler.destination);
      input.start();
      const pcm = (await resampler.startRendering()).getChannelData(0);
      if (disposed || turn !== attempt) return;
      timeout = setTimeout(engineFailure, 25000);
      worker.postMessage({type:"audio", id:turn, pcm}, [pcm.buffer]);
    } catch { if (!disposed && turn === attempt) engineFailure(); }
  }

  async function beginTurn() {
    const turn = ++attempt;
    stopPlayback();
    recording = null;
    conversation.innerHTML = "";
    next.innerHTML = "";
    setPhase("requesting", "মাইক্রোফোন চালু হচ্ছে…");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPhase("ready", "মাইক্রোফোন পাওয়া যাচ্ছে না। Android অ্যাপ বা Chrome ব্যবহার করো।");
      return;
    }
    try {
      if (!context) context = new AudioContext();
      await context.resume();
      const device = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true }, video: false
      });
      if (disposed || document.hidden || turn !== attempt) {
        device.getTracks().forEach(track => track.stop());
        if (!disposed && turn === attempt) setPhase("ready", "মাইকে চাপ দিয়ে আবার বলো");
        return;
      }
      stream = device;
      source = context.createMediaStreamSource(stream);
      if (!worklet && context.audioWorklet) {
        worklet = context.audioWorklet.addModule("speech/capture.js").then(() => true, () => false);
      }
      const supported = await worklet;
      if (disposed || turn !== attempt) return;
      if (supported) {
        capture = new AudioWorkletNode(context, "sen-capture");
        capture.port.onmessage = ({data}) => collect(data);
      } else {
        // Older Android WebViews can lack AudioWorklet support.
        capture = context.createScriptProcessor(2048, 1, 1);
        capture.onaudioprocess = event => collect(event.inputBuffer.getChannelData(0).slice());
      }
      frames = [];
      framesLength = lastSpeech = 0;
      source.connect(capture);
      capture.connect(context.destination);
      setPhase("recording", "এখন বলো · শেষ হলে চাপ দাও");
      timeout = setTimeout(endTurn, 8200);
    } catch (error) {
      if (disposed || turn !== attempt) return;
      releaseMic();
      setPhase("ready", error.name === "NotAllowedError" ?
        "মাইক্রোফোনের অনুমতি দিয়ে আবার চেষ্টা করো।" :
        "মাইক চালু হয়নি। মাইক্রোফোনটি পরীক্ষা করে আবার চেষ্টা করো।");
    }
  }

  function click(event) {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if ("speed" in button.dataset) {
      if (voice) voice.playbackRate = slow() ? 1 : 0.75;
      return;
    }
    switch (button.dataset.action) {
      case "question": askQuestion(); break;
      case "english": play(questions[current].key); break;
      case "sample": play(questions[current].key + "-meaning", questions[current].key + "-say"); break;
      case "mic":
        if (phase === "error") prepare();
        else if (phase === "recording") endTurn();
        else beginTurn();
        break;
      case "replay":
        if (!recording) return;
        stopPlayback();
        context.resume();
        replay = context.createBufferSource();
        replay.buffer = recording;
        replay.connect(context.destination);
        replay.onended = () => { replay = null; };
        replay.start();
        break;
      case "skip":
        current = (current + 1) % questions.length;
        displayQuestion();
        break;
      case "next":
        if (passed.size === 3) {
          root.innerHTML = `<div class="empty result">${mascot}<h1>তিনটি উত্তরই হয়েছে!</h1>
            <p>ইংরেজিতে নিজের কথা বলা, পড়াশোনা আর দেখা করার সময় নিয়ে অনুশীলন শেষ করেছ।</p>
            <button class="primary" data-action="finish">পাঠে ফিরে যাই</button></div>`;
          setPhase("complete", "");
          recording = null;
          play("done");
        } else {
          do { current = (current + 1) % questions.length; } while (passed.has(current));
          displayQuestion();
        }
        break;
      case "finish": finish(); break;
    }
  }
  function pause() {
    stopPlayback();
    // Android briefly hides the page while showing its own permission dialog.
    if (phase === "recording" || phase === "analyzing" || (phase === "requesting" && stream)) {
      attempt++;
      releaseMic();
      frames = [];
      recording = null;
      setPhase("ready", "মাইকে চাপ দিয়ে আবার বলো");
    }
  }
  function dispose() {
    disposed = true;
    attempt++;
    root.removeEventListener("click", click);
    stopPlayback();
    releaseMic();
    if (context) context.close();
    if (worker) worker.terminate();
    recording = null;
    frames = [];
    delete root.dataset.phase;
  }
  root.addEventListener("click", click);
  displayQuestion();
  prepare();
  return {pause, dispose};
};
