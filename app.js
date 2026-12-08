const $ = (id) => document.getElementById(id);

const els = {
  audio: $("audio"),
  audioFile: $("audio-file"),
  sourceUrl: $("source-url"),
  urlForm: $("url-form"),
  trackTitle: $("track-title"),
  playerTitle: $("player-heading"),
  bpmReadout: $("bpm-readout"),
  sourceStatus: $("source-status"),
  sourceNote: $("source-note"),
  liveStatus: $("live-status"),
  playButton: $("play-button"),
  centerPlay: $("center-play"),
  back15: $("back-15"),
  forward15: $("forward-15"),
  playLabel: $("play-label"),
  playerState: $("player-state"),
  rhythmCard: document.querySelector(".rhythm-card"),
  trackDisc: document.querySelector(".track-disc"),
  seek: $("seek"),
  elapsed: $("elapsed-time"),
  total: $("total-time"),
  volume: $("volume"),
  volumeOutput: $("volume-output"),
  mute: $("mute-button"),
  frogButton: $("frog-button"),
  frogSpring: $("frog-spring"),
  frogDance: $("frog-dance"),
  frogStack: $("frog-stack"),
  stage: document.querySelector(".stage"),
  stageMotionLabel: $("stage-motion-label"),
  ripple: $("beat-ripple"),
  spectrum: $("spectrum"),
  miniEqualizer: $("mini-equalizer"),
  playerOrb: $("player-orb"),
  intensity: $("intensity"),
  intensityOutput: $("intensity-output"),
  hip: $("hip"),
  hipOutput: $("hip-output"),
  sensitivity: $("sensitivity"),
  sensitivityOutput: $("sensitivity-output"),
  rebound: $("rebound"),
  reboundOutput: $("rebound-output"),
};

const state = {
  audio: els.audio,
  audioContext: null,
  analyser: null,
  analyserData: null,
  sourceNode: null,
  usingAnalyser: false,
  playing: false,
  characterMode: "dance",
  motion: "groove",
  bpm: 120,
  beat: 0,
  energy: 0,
  lastBass: 0,
  lastMidEnergy: 0,
  fluxAverage: 0,
  beatCount: 0,
  lastBeatAt: 0,
  lastPhase: 0,
  poseTimer: null,
  detectedBeats: [],
  pointerX: 0,
  pressed: false,
  lastReleaseAt: 0,
  volume: 0.72,
  previousVolume: 0.72,
  objectUrl: null,
  sway: 0,
  swayTarget: 0,
  swayDirection: 1,
  swayReturnAt: 0,
  analysisFor: null,
};

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const motionLabels = {
  groove: "左右摆胯",
  pulse: "短促下压",
  wave: "连续波浪",
  heart: "双拍心跳",
};

function createBars(container, count) {
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < count; index += 1) {
    const bar = document.createElement("i");
    bar.style.setProperty("--bar-index", index);
    fragment.append(bar);
  }
  container.append(fragment);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "00:00";
  }
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

function setRangeProgress(input) {
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const value = Number(input.value) || 0;
  const percentage = max === min ? 0 : ((value - min) / (max - min)) * 100;
  input.style.setProperty("--range-progress", `${Math.max(0, Math.min(100, percentage))}%`);
}

function announce(message) {
  els.liveStatus.textContent = "";
  window.setTimeout(() => {
    els.liveStatus.textContent = message;
  }, 20);
}

function setSourceStatus(label, live = false) {
  els.sourceStatus.classList.toggle("is-live", live);
  els.sourceStatus.innerHTML = `<i></i> ${label}`;
}

function updateMotionLabel() {
  if (state.characterMode === "idle") {
    els.stageMotionLabel.textContent = "发呆模式 · 缓慢呼吸";
    return;
  }
  const current = motionLabels[state.motion] || "跟随节拍";
  els.stageMotionLabel.textContent = `${current} · ${Math.round(state.bpm)} BPM`;
}

function updatePlayingUI() {
  const playing = state.playing;
  document.body.classList.toggle("is-playing", playing);
  els.rhythmCard.classList.toggle("is-playing", playing);
  els.playButton.classList.toggle("is-playing", playing);
  els.centerPlay.classList.toggle("is-playing", playing);
  els.playButton.setAttribute("aria-label", playing ? "暂停音乐" : "播放音乐");
  els.centerPlay.setAttribute("aria-label", playing ? "暂停音乐" : "播放音乐");
  els.playLabel.textContent = playing ? "暂停" : "播放";
  els.playerState.textContent = playing ? "LIVE" : "STILL";
  setSourceStatus(playing ? "LIVE" : "READY", playing);
  updateMotionLabel();
}

function updateDuration() {
  const duration = Number.isFinite(state.audio.duration) ? state.audio.duration : 0;
  els.total.textContent = formatTime(duration || 60);
  els.seek.max = duration || 100;
}

function updateProgress() {
  const duration = Number.isFinite(state.audio.duration) ? state.audio.duration : 0;
  els.seek.max = duration || 100;
  els.seek.value = Math.min(state.audio.currentTime || 0, duration || 100);
  els.elapsed.textContent = formatTime(state.audio.currentTime || 0);
  setRangeProgress(els.seek);
}

function clearPoseTimer() {
  if (state.poseTimer) {
    window.clearTimeout(state.poseTimer);
    state.poseTimer = null;
  }
}

function setFrogPose(pose, side = "left") {
  if (!els.frogStack) {
    return;
  }
  els.frogStack.dataset.pose = pose;
  els.frogStack.dataset.side = side;
}

function triggerBeat({ detected = false, strength = 0.7 } = {}) {
  if (!state.playing || state.characterMode !== "dance") {
    return;
  }

  const now = performance.now();
  state.beat = 1;
  state.beatCount += 1;
  state.lastBeatAt = now;

  // Every detected beat changes the direction of travel. The smoothing in
  // applyMotion turns this into a continuous left-right sway instead of a
  // fixed-frequency loop.
  state.swayDirection *= -1;
  const amount = 0.58 + Math.max(0, Math.min(0.42, strength));
  state.swayTarget = state.swayDirection * amount;
  state.swayReturnAt = now + Math.max(130, (60000 / state.bpm) * 0.38);

  els.ripple.classList.remove("is-active");
  void els.ripple.offsetWidth;
  els.ripple.classList.add("is-active");

  if (detected) {
    recordDetectedBeat();
  }
}

function recordDetectedBeat() {
  const time = state.audio.currentTime;
  const previous = state.detectedBeats[state.detectedBeats.length - 1];
  if (Number.isFinite(previous) && time - previous < 0.24) {
    return;
  }
  state.detectedBeats.push(time);
  if (state.detectedBeats.length > 12) {
    state.detectedBeats.shift();
  }
  if (state.detectedBeats.length < 5) {
    return;
  }

  const intervals = [];
  for (let index = 1; index < state.detectedBeats.length; index += 1) {
    const interval = state.detectedBeats[index] - state.detectedBeats[index - 1];
    if (interval >= 0.28 && interval <= 1.4) {
      intervals.push(interval);
    }
  }
  if (intervals.length < 4) {
    return;
  }

  intervals.sort((a, b) => a - b);
  const median = intervals[Math.floor(intervals.length / 2)];
  let estimated = 60 / median;
  if (estimated < 55) {
    estimated *= 2;
  } else if (estimated > 190) {
    estimated /= 2;
  }
  if (estimated >= 55 && estimated <= 190) {
    state.bpm = state.bpm * 0.55 + estimated * 0.45;
    els.bpmReadout.textContent = String(Math.round(state.bpm));
    updateMotionLabel();
  }
}

function isCrossOriginSource(src) {
  try {
    const url = new URL(src, window.location.href);
    if (!/^https?:$/.test(url.protocol)) {
      return false;
    }
    return url.origin !== window.location.origin;
  } catch {
    return false;
  }
}

async function ensureAudioGraph() {
  if (isCrossOriginSource(state.audio.src)) {
    state.usingAnalyser = false;
    return false;
  }

  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      state.usingAnalyser = false;
      return false;
    }
    if (!state.audioContext) {
      state.audioContext = new AudioContextClass();
      state.analyser = state.audioContext.createAnalyser();
      state.analyser.fftSize = 256;
      state.analyser.smoothingTimeConstant = 0.76;
      state.analyserData = new Uint8Array(state.analyser.frequencyBinCount);
    }

    if (state.audioContext.state === "suspended") {
      await state.audioContext.resume();
    }
    if (!state.sourceNode) {
      state.sourceNode = state.audioContext.createMediaElementSource(state.audio);
      state.sourceNode.connect(state.analyser);
      state.analyser.connect(state.audioContext.destination);
    }
    state.usingAnalyser = true;
    return true;
  } catch {
    state.usingAnalyser = false;
    return false;
  }
}

async function analyzeRhythm(src) {
  if (!src || !state.audioContext || state.analysisFor === src) {
    return;
  }
  state.analysisFor = src;

  try {
    const response = await fetch(src, { cache: "force-cache" });
    if (!response.ok) {
      throw new Error("Audio response failed");
    }
    const encoded = await response.arrayBuffer();
    const buffer = await state.audioContext.decodeAudioData(encoded.slice(0));
    if (state.audio.currentSrc !== src) {
      return;
    }

    const sampleRate = buffer.sampleRate;
    const frameSize = 1024;
    const hopSize = 512;
    const frameCount = Math.max(
      0,
      Math.floor((Math.min(buffer.duration, 30) * sampleRate - frameSize) / hopSize)
    );
    if (frameCount < 80) {
      return;
    }

    const envelope = new Float32Array(frameCount);
    const channels = Math.min(buffer.numberOfChannels, 2);
    for (let frame = 0; frame < frameCount; frame += 1) {
      const offset = frame * hopSize;
      let energy = 0;
      for (let channel = 0; channel < channels; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (let sample = 0; sample < frameSize; sample += 4) {
          const value = data[offset + sample] || 0;
          energy += value * value;
        }
      }
      envelope[frame] = Math.sqrt(energy / (channels * (frameSize / 4)));
    }

    const onset = new Float32Array(frameCount);
    let running = 0;
    for (let index = 2; index < frameCount; index += 1) {
      const rise = Math.max(0, envelope[index] - envelope[index - 2]);
      running = running * 0.97 + rise * 0.03;
      onset[index] = Math.max(0, rise - running * 1.12);
    }

    const frameRate = sampleRate / hopSize;
    const minimumLag = Math.max(16, Math.round(frameRate * 60 / 190));
    const maximumLag = Math.min(frameCount - 2, Math.round(frameRate * 60 / 50));
    let bestLag = minimumLag;
    let bestScore = 0;
    for (let lag = minimumLag; lag <= maximumLag; lag += 1) {
      let score = 0;
      let energy = 0;
      for (let index = lag; index < frameCount; index += 1) {
        score += onset[index] * onset[index - lag];
        energy += onset[index] * onset[index];
      }
      const normalized = score / Math.max(0.000001, energy);
      if (normalized > bestScore) {
        bestScore = normalized;
        bestLag = lag;
      }
    }

    if (bestScore < 0.018) {
      return;
    }

    let bpm = 60 / (bestLag / frameRate);
    if (bpm < 58) {
      bpm *= 2;
    } else if (bpm > 185) {
      bpm /= 2;
    }
    if (bpm >= 55 && bpm <= 190) {
      state.bpm = bpm;
      state.detectedBeats = [];
      els.bpmReadout.textContent = String(Math.round(bpm));
      updateMotionLabel();
      els.sourceNote.textContent = `已识别上传歌曲节拍：约 ${Math.round(bpm)} BPM。`;
    }
  } catch {
    // Cross-origin audio may block decoding. The live analyser remains active.
  }
}

async function togglePlayback() {
  if (!state.audio.src) {
    announce("还没有可以播放的音频。");
    return;
  }

  if (!state.audio.paused) {
    state.audio.pause();
    return;
  }

  await ensureAudioGraph();
  analyzeRhythm(state.audio.currentSrc);
  try {
    await state.audio.play();
  } catch {
    announce("音频无法播放，请换一个本地 MP3 或 WAV 文件。");
    els.sourceNote.textContent = "音频加载失败。若是外链，可能不允许跨域播放。";
    setSourceStatus("ERROR");
  }
}

function bindAudioEvents(audio) {
  audio.addEventListener("play", () => {
    state.playing = true;
    if (audio.currentTime < 0.15) {
      state.detectedBeats = [];
    }
    state.lastPhase = (audio.currentTime * state.bpm) / 60 % 1;
    if (state.characterMode === "dance") {
      setFrogPose("crossed");
    }
    updatePlayingUI();
    announce("开始播放，奶蛙正在跟随节拍。");
  });

  audio.addEventListener("pause", () => {
    state.playing = false;
    state.beat = 0;
    state.energy = 0;
    clearPoseTimer();
    if (state.characterMode === "dance") {
      setFrogPose("crossed");
    }
    updatePlayingUI();
    announce("音乐已暂停。");
  });

  audio.addEventListener("ended", () => {
    state.playing = false;
    if (state.characterMode === "dance") {
      setFrogPose("crossed");
    }
    updatePlayingUI();
    announce("音乐播放结束。");
  });

  audio.addEventListener("loadedmetadata", updateDuration);
  audio.addEventListener("durationchange", updateDuration);
  audio.addEventListener("timeupdate", updateProgress);
  audio.addEventListener("error", () => {
    setSourceStatus("ERROR");
    els.sourceNote.textContent = "音频读取失败，请检查链接，或换成本地文件。";
    announce("音频读取失败。");
  });
}

function replaceAudioSource(src, title) {
  clearPoseTimer();
  const previousAudio = state.audio;
  if (previousAudio) {
    previousAudio.pause();
    previousAudio.removeAttribute("src");
    previousAudio.load();
    previousAudio.remove();
  }

  if (state.sourceNode) {
    try {
      state.sourceNode.disconnect();
    } catch {
      // A replaced media element may already have released the node.
    }
  }
  state.sourceNode = null;
  state.usingAnalyser = false;
  state.playing = false;
  state.detectedBeats = [];
  state.analysisFor = null;
  state.audioContext = null;
  state.analyser = null;
  state.analyserData = null;

  const audio = new Audio();
  audio.preload = "metadata";
  audio.crossOrigin = "anonymous";
  audio.volume = state.volume;
  audio.muted = state.volume === 0;
  audio.src = src;
  audio.className = "sr-only";
  document.body.append(audio);
  state.audio = audio;
  els.audio = audio;
  bindAudioEvents(audio);

  els.trackTitle.textContent = title;
  els.playerTitle.textContent = title;
  els.seek.value = 0;
  els.elapsed.textContent = "00:00";
  els.total.textContent = "00:00";
  setRangeProgress(els.seek);
  els.sourceNote.textContent = "已载入，点击播放让奶蛙开始律动。";
  if (state.characterMode === "dance") {
    setFrogPose("crossed");
  }
  updatePlayingUI();
  audio.load();
}

function cleanFileName(value) {
  return decodeURIComponent(value)
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_]+/g, " ")
    .trim() || "未命名奶蛙音乐";
}

function loadAudioFile(file) {
  if (!file) {
    return;
  }
  if (!file.type.startsWith("audio/")) {
    els.sourceNote.textContent = "请选择 MP3、WAV、OGG 等音频文件。";
    announce("所选文件不是音频。");
    return;
  }
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
  }
  state.objectUrl = URL.createObjectURL(file);
  replaceAudioSource(state.objectUrl, cleanFileName(file.name));
  announce(`已载入 ${file.name}，正在开始播放。`);
  togglePlayback();
}

function loadRemoteAudio(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    els.sourceUrl.focus();
    return;
  }

  let url;
  try {
    url = new URL(trimmed);
  } catch {
    els.sourceNote.textContent = "请输入完整的 http:// 或 https:// 音频直链。";
    announce("音频链接格式不正确。");
    return;
  }
  if (!/^https?:$/.test(url.protocol)) {
    els.sourceNote.textContent = "目前只支持 http 或 https 音频直链。";
    return;
  }

  const pathName = url.pathname.split("/").filter(Boolean).pop() || "外链音乐";
  replaceAudioSource(url.href, cleanFileName(pathName));
  els.sourceUrl.value = "";
  announce("外链音频已载入。跨域链接可能只能播放，无法读取节拍。");
}

function playQPress() {
  state.lastReleaseAt = performance.now();
  els.frogSpring.classList.remove("is-releasing");
  void els.frogSpring.offsetWidth;
  els.frogSpring.classList.add("is-releasing");
  window.setTimeout(() => els.frogSpring.classList.remove("is-releasing"), 760);
  burstParticles();
}

function burstParticles() {
  const colors = ["#f8d060", "#83cc73", "#ef6b35", "#fff1ad"];
  const count = 14;
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElement("i");
    const angle = (Math.PI * 2 * index) / count + Math.random() * 0.45;
    const distance = 85 + Math.random() * 150;
    const size = 5 + Math.random() * 8;
    particle.className = "pop-particle";
    particle.style.setProperty("--tx", `${Math.cos(angle) * distance}px`);
    particle.style.setProperty("--ty", `${Math.sin(angle) * distance - 10}px`);
    particle.style.setProperty("--size", `${size}px`);
    particle.style.setProperty("--radius", Math.random() > 0.45 ? "50%" : "3px");
    particle.style.setProperty("--color", colors[index % colors.length]);
    particle.style.setProperty("--rotate", `${Math.random() * 260 - 130}deg`);
    particle.style.animationDelay = `${Math.random() * 45}ms`;
    els.frogButton.append(particle);
    window.setTimeout(() => particle.remove(), 900);
  }
}

function applyMotion(now, phase, dt) {
  const slowBreath = Math.sin(now / 1550);
  const beat = state.beat;
  const hip = Number(els.hip.value) / 100;
  const intensity = Number(els.intensity.value) / 100;
  const reduceFactor = reducedMotion.matches ? 0.25 : 1;
  const swayTarget =
    state.playing && state.characterMode === "dance" && now <= state.swayReturnAt
      ? state.swayTarget
      : 0;
  state.sway += (swayTarget - state.sway) * (1 - Math.exp(-dt / 82));
  const sway = state.sway;
  let x = 0;
  let y = slowBreath * 1.8;
  let rotation = slowBreath * 0.3;
  let scaleX = 1;
  let scaleY = 1;
  let lean = state.pointerX * 1.2;

  if (state.playing && state.characterMode === "dance") {
    const sine = Math.sin(phase * Math.PI * 2);
    const slowSine = Math.sin(phase * Math.PI);
    const energyLift = 0.35 + state.energy * 0.65;

    if (state.motion === "groove") {
      x = sway * hip * 48 * intensity * reduceFactor;
      y -= beat * 5 * intensity + Math.abs(sway) * 2.8;
      rotation = sway * hip * 5 * intensity;
      lean += sway * hip * 7.5;
      scaleX = 1 + beat * 0.022 * intensity;
      scaleY = 1 - beat * 0.03 * intensity;
    } else if (state.motion === "pulse") {
      x = sway * hip * 24 * intensity;
      y -= beat * 24 * intensity;
      rotation = sway * 1.4;
      scaleX = 1 + beat * 0.055 * intensity;
      scaleY = 1 - beat * 0.07 * intensity;
      lean = state.pointerX * 0.8;
    } else if (state.motion === "wave") {
      x = (sway * 0.72 + slowSine * 0.28) * 34 * hip * intensity * reduceFactor;
      y -= Math.abs(slowSine) * 15 * intensity + beat * 4;
      rotation = slowSine * 4.5 * hip * intensity;
      lean = slowSine * 5.3 * intensity;
      scaleX = 1 + Math.abs(slowSine) * 0.015;
      scaleY = 1 - Math.abs(slowSine) * 0.018;
    } else if (state.motion === "heart") {
      const heartCurve = Math.pow(1 - beat, 3);
      x = sway * hip * 30 * intensity;
      y -= heartCurve * 20 * intensity;
      scaleX = 1 + heartCurve * 0.048 * intensity;
      scaleY = 1 - heartCurve * 0.055 * intensity;
      rotation = sine * 0.9;
      lean = state.pointerX * 1.3;
    }

    x *= energyLift;
    y *= 0.72 + state.energy * 0.4;
  } else {
    y += slowBreath * 1.2;
    lean += state.pointerX * 0.75;
  }

  els.frogDance.style.setProperty("--dx", `${x.toFixed(2)}px`);
  els.frogDance.style.setProperty("--dy", `${y.toFixed(2)}px`);
  els.frogDance.style.setProperty("--rot", `${rotation.toFixed(3)}deg`);
  els.frogDance.style.setProperty("--sx", scaleX.toFixed(4));
  els.frogDance.style.setProperty("--sy", scaleY.toFixed(4));
  els.frogStack.style.setProperty("--lean", `${lean.toFixed(3)}deg`);
}

function updateVisualizers(now, phase) {
  const bars = els.spectrum.children;
  const miniBars = els.miniEqualizer.children;
  const usingData = state.usingAnalyser && state.analyser && state.analyserData && state.playing;

  if (usingData) {
    state.analyser.getByteFrequencyData(state.analyserData);
  }

  for (let index = 0; index < bars.length; index += 1) {
    let level = 0;
    if (usingData) {
      const binIndex = Math.max(1, Math.floor((index / bars.length) * 54));
      level = state.analyserData[binIndex] / 255;
    } else if (state.playing) {
      level = 0.10 + Math.abs(Math.sin(now / 310 + index * 0.68)) * 0.35;
    } else {
      level = 0.03;
    }
    bars[index].style.transform = `scaleY(${Math.max(0.12, level * 3.5)})`;
    bars[index].style.opacity = String(0.3 + level * 1.4);
  }

  for (let index = 0; index < miniBars.length; index += 1) {
    let level = 0;
    if (usingData) {
      const binIndex = Math.max(1, Math.floor((index / miniBars.length) * 48));
      level = state.analyserData[binIndex] / 255;
    } else if (state.playing) {
      level = 0.16 + Math.abs(Math.sin(phase * Math.PI * 2 + index * 0.95)) * 0.64;
    }
    miniBars[index].style.height = `${Math.max(2, level * 16).toFixed(1)}px`;
  }
}

function animate(now) {
  const dt = Math.min(48, now - (animate.lastTime || now));
  animate.lastTime = now;

  if (state.playing && state.audio && Number.isFinite(state.audio.currentTime)) {
    const phase = ((state.audio.currentTime * state.bpm) / 60) % 1;
    const fallbackGap = Math.max(430, (60000 / state.bpm) * 0.82);
    if (
      phase < state.lastPhase - 0.52 &&
      now - state.lastBeatAt > fallbackGap
    ) {
      triggerBeat();
    }
    state.lastPhase = phase;
    if (state.usingAnalyser && state.analyser && state.analyserData) {
      state.analyser.getByteFrequencyData(state.analyserData);
      let lowTotal = 0;
      let midTotal = 0;
      for (let index = 1; index < 9; index += 1) {
        lowTotal += state.analyserData[index];
      }
      for (let index = 9; index < 32; index += 1) {
        midTotal += state.analyserData[index];
      }
      const low = lowTotal / 8 / 255;
      const mid = midTotal / 23 / 255;
      const lowFlux = Math.max(0, low - state.lastBass);
      const midFlux = Math.max(0, mid - state.lastMidEnergy);
      const onset = lowFlux * 0.72 + midFlux * 0.28;
      state.fluxAverage = state.fluxAverage * 0.93 + onset * 0.07;
      const sensitivity = Number(els.sensitivity.value) / 100;
      const threshold = 0.008 + (1 - sensitivity) * 0.026 + state.fluxAverage * 1.45;
      const minimumGap = Math.max(0.27, (60 / state.bpm) * 0.58);
      if (
        onset > threshold &&
        (low > 0.1 || mid > 0.12) &&
        state.audio.currentTime - (state.detectedBeats[state.detectedBeats.length - 1] ?? -10) > minimumGap
      ) {
        triggerBeat({ detected: true, strength: Math.min(1, low * 1.8 + onset * 5) });
      }
      state.lastBass = low;
      state.lastMidEnergy = mid;
      state.energy += (Math.min(1, low * 1.55 + mid * 0.42) - state.energy) * 0.14;
    } else {
      const synthetic = 0.16 + Math.abs(Math.sin(phase * Math.PI)) * 0.34;
      state.energy += (synthetic - state.energy) * 0.08;
    }
  } else {
    state.energy += (0 - state.energy) * 0.08;
    state.lastBass = 0;
    state.lastMidEnergy = 0;
    state.swayTarget = 0;
  }

  state.beat = Math.max(0, state.beat - dt / 250);
  const phase = state.playing && Number.isFinite(state.audio.currentTime)
    ? ((state.audio.currentTime * state.bpm) / 60) % 1
    : (now / 1000) * 0.24;

  document.documentElement.style.setProperty("--beat", state.beat.toFixed(4));
  document.documentElement.style.setProperty("--energy", state.energy.toFixed(4));
  applyMotion(now, phase, dt);
  updateVisualizers(now, phase);
  window.requestAnimationFrame(animate);
}

function setSelectedButton(containerSelector, clicked) {
  document.querySelectorAll(containerSelector).forEach((button) => {
    const active = button === clicked;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

createBars(els.spectrum, 24);
createBars(els.miniEqualizer, 16);
bindAudioEvents(state.audio);

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.characterMode = button.dataset.state;
    setSelectedButton(".mode-button", button);
    if (state.characterMode === "idle") {
      clearPoseTimer();
      setFrogPose("idle");
    } else {
      setFrogPose("crossed");
    }
    updateMotionLabel();
  });
});

document.querySelectorAll(".motion-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.motion = button.dataset.motion;
    setSelectedButton(".motion-button", button);
    updateMotionLabel();
  });
});

els.playButton.addEventListener("click", togglePlayback);
els.centerPlay.addEventListener("click", togglePlayback);
els.playerOrb.addEventListener("click", togglePlayback);

els.back15.addEventListener("click", () => {
  state.audio.currentTime = Math.max(0, state.audio.currentTime - 15);
  state.detectedBeats = [];
  updateProgress();
});

els.forward15.addEventListener("click", () => {
  const duration = Number.isFinite(state.audio.duration) ? state.audio.duration : state.audio.currentTime + 15;
  state.audio.currentTime = Math.min(duration, state.audio.currentTime + 15);
  state.detectedBeats = [];
  updateProgress();
});

els.seek.addEventListener("input", () => {
  const duration = Number.isFinite(state.audio.duration) ? state.audio.duration : 0;
  if (duration) {
    state.audio.currentTime = (Number(els.seek.value) / Number(els.seek.max)) * duration;
  }
  state.detectedBeats = [];
  els.elapsed.textContent = formatTime(state.audio.currentTime);
  setRangeProgress(els.seek);
});

els.volume.addEventListener("input", () => {
  state.volume = Number(els.volume.value) / 100;
  state.audio.volume = state.volume;
  state.audio.muted = state.volume === 0;
  if (state.volume > 0) {
    state.previousVolume = state.volume;
  }
  els.volumeOutput.textContent = String(Math.round(state.volume * 100));
  els.mute.classList.toggle("is-muted", state.audio.muted);
  els.mute.setAttribute("aria-pressed", String(state.audio.muted));
  els.mute.setAttribute("aria-label", state.audio.muted ? "取消静音" : "静音");
  setRangeProgress(els.volume);
});

els.mute.addEventListener("click", () => {
  if (state.audio.muted || state.audio.volume === 0) {
    state.audio.muted = false;
    state.volume = state.previousVolume || 0.72;
    els.volume.value = String(Math.round(state.volume * 100));
  } else {
    state.previousVolume = state.audio.volume;
    state.audio.muted = true;
  }
  els.volumeOutput.textContent = String(Math.round(Number(els.volume.value)));
  els.mute.classList.toggle("is-muted", state.audio.muted);
  els.mute.setAttribute("aria-pressed", String(state.audio.muted));
  els.mute.setAttribute("aria-label", state.audio.muted ? "取消静音" : "静音");
  setRangeProgress(els.volume);
});

els.audioFile.addEventListener("change", (event) => {
  loadAudioFile(event.target.files?.[0]);
});

els.urlForm.addEventListener("submit", (event) => {
  event.preventDefault();
  loadRemoteAudio(els.sourceUrl.value);
});

const tuningControls = [
  [els.intensity, els.intensityOutput],
  [els.hip, els.hipOutput],
  [els.sensitivity, els.sensitivityOutput],
  [els.rebound, els.reboundOutput],
];

tuningControls.forEach(([input, output]) => {
  input.addEventListener("input", () => {
    output.textContent = input.value;
    setRangeProgress(input);
  });
});

els.frogButton.addEventListener("pointermove", (event) => {
  const bounds = els.stage.getBoundingClientRect();
  state.pointerX = Math.max(-1, Math.min(1, (event.clientX - (bounds.left + bounds.width / 2)) / (bounds.width / 2)));
});

els.frogButton.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) {
    return;
  }
  state.pressed = true;
  els.frogSpring.classList.remove("is-releasing");
  els.frogSpring.classList.add("is-pressing");
  els.frogButton.setPointerCapture?.(event.pointerId);
});

els.frogButton.addEventListener("pointerup", (event) => {
  if (!state.pressed) {
    return;
  }
  state.pressed = false;
  els.frogSpring.classList.remove("is-pressing");
  playQPress();
  if (els.frogButton.hasPointerCapture?.(event.pointerId)) {
    els.frogButton.releasePointerCapture(event.pointerId);
  }
});

els.frogButton.addEventListener("pointercancel", () => {
  state.pressed = false;
  els.frogSpring.classList.remove("is-pressing");
});

els.stage.addEventListener("pointerleave", () => {
  state.pointerX = 0;
});

els.frogButton.addEventListener("click", (event) => {
  if (event.detail === 0 && performance.now() - state.lastReleaseAt > 300) {
    playQPress();
  }
});

window.addEventListener("keydown", (event) => {
  if (event.code === "Space" && document.activeElement !== els.frogButton && !["INPUT", "TEXTAREA", "BUTTON"].includes(document.activeElement?.tagName)) {
    event.preventDefault();
    togglePlayback();
  }
});

window.addEventListener("beforeunload", () => {
  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
  }
});

[
  els.seek,
  els.volume,
  els.intensity,
  els.hip,
  els.sensitivity,
  els.rebound,
].forEach(setRangeProgress);

updateMotionLabel();
updatePlayingUI();
window.requestAnimationFrame(animate);
