/* 경기 소리: 파일 없이 브라우저(Web Audio)에서 만들어 낸다.
   관중 웅성거림(공이 골문에 가까울수록 커짐), 공 차는 소리(세기·종류별), 휘슬, 골망, 골 함성,
   아쉬운 슛의 탄성, 골대 맞는 소리. window.KickruSound 로 쓴다. */
(() => {
  "use strict";
  let ctx = null, master = null, crowdNodes = null, enabled = true;
  const STORE = "kickru-arcade-sound";
  try { enabled = localStorage.getItem(STORE) !== "off"; } catch (e) {}

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = enabled ? 0.75 : 0;
    master.connect(ctx.destination);
    return ctx;
  }

  // 분홍 잡음(관중·바람 소리 바탕): 고음이 줄어든 자연스러운 잡음
  const buffers = {};
  function noise(kind = "pink", seconds = 2) {
    const key = kind + seconds;
    if (buffers[key]) return buffers[key];
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") d[i] = w;
      else if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; }
    }
    return (buffers[key] = buf);
  }
  function noiseSource(kind, seconds, loop = false) {
    const s = ctx.createBufferSource();
    s.buffer = noise(kind, seconds);
    s.loop = loop;
    return s;
  }
  // 소리 크기 곡선: 빠르게 올라갔다가 천천히 줄어든다
  function envelope(gainNode, t0, peak, attack, release) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    g.exponentialRampToValueAtTime(0.0001, t0 + attack + release);
  }

  // 관중: 웅성거림(잡음을 사람 목소리 대역으로 거름) + 천천히 출렁이는 크기
  function startCrowd() {
    if (!ensure() || crowdNodes) return;
    const src = noiseSource("pink", 4, true);
    const band = ctx.createBiquadFilter(); band.type = "bandpass"; band.frequency.value = 650; band.Q.value = 0.6;
    const low = ctx.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = 2200;
    const gain = ctx.createGain(); gain.gain.value = 0.11;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.18;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(band).connect(low).connect(gain).connect(master);
    src.start(); lfo.start();
    crowdNodes = { src, gain, lfo, band };
  }
  function stopCrowd() {
    if (!crowdNodes) return;
    try { crowdNodes.src.stop(); crowdNodes.lfo.stop(); } catch (e) {}
    crowdNodes = null;
  }
  // 흥분도 0~1: 공이 골문에 가까울수록 관중 소리가 커지고 높아진다
  function setExcitement(v) {
    if (!crowdNodes) return;
    const t = ctx.currentTime;
    crowdNodes.gain.gain.setTargetAtTime(0.09 + v * 0.16, t, 0.6);
    crowdNodes.band.frequency.setTargetAtTime(600 + v * 350, t, 0.8);
  }

  // 공 차는 소리: 낮은 "퍽" + 짧은 마찰음. 세게 찰수록 크고 낮게.
  function kick(power = 0.5, kind = "pass") {
    const t = ctx.currentTime;
    const loud = kind === "touch" ? 0.12 : 0.25 + power * 0.55;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(kind === "touch" ? 190 : 150 - power * 40, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    const og = ctx.createGain(); envelope(og, t, loud, 0.004, 0.12);
    osc.connect(og).connect(master); osc.start(t); osc.stop(t + 0.2);
    const n = noiseSource("white", 0.3);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400 + power * 1800;
    const ng = ctx.createGain(); envelope(ng, t, loud * 0.45, 0.002, 0.05);
    n.connect(lp).connect(ng).connect(master); n.start(t); n.stop(t + 0.1);
  }

  // 휘슬: 떨리는 높은 두 음. long = 길게(경기 종료·전반 종료), times = 몇 번 불지
  function whistle(long = false, times = 1) {
    const t0 = ctx.currentTime;
    for (let k = 0; k < times; k++) {
      const t = t0 + k * (long ? 0.75 : 0.32);
      const dur = long ? 0.55 : 0.22;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.setValueAtTime(0.22, t + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const vib = ctx.createOscillator(); vib.frequency.value = 32;
      const vibG = ctx.createGain(); vibG.gain.value = 90;
      vib.connect(vibG);
      for (const f of [2900, 3080]) {
        const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f;
        vibG.connect(o.frequency);
        o.connect(g); o.start(t); o.stop(t + dur + 0.02);
      }
      g.connect(master); vib.start(t); vib.stop(t + dur + 0.02);
    }
  }

  // 골망: 잡음이 "쉭" 하고 퍼지며 줄어든다
  function net() {
    const t = ctx.currentTime;
    const n = noiseSource("white", 1);
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1800;
    const g = ctx.createGain(); envelope(g, t, 0.28, 0.01, 0.45);
    n.connect(hp).connect(g).connect(master); n.start(t); n.stop(t + 0.6);
  }

  // 관중 함성(골): 크게 부풀었다가 몇 초에 걸쳐 가라앉는다
  function roar(strength = 1) {
    const t = ctx.currentTime;
    const n = noiseSource("pink", 4);
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900; bp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.75 * strength, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    n.connect(bp).connect(g).connect(master); n.start(t); n.stop(t + 4);
  }

  // 아쉬운 탄성("오~"): 사람 목소리 대역 두 개가 올라갔다 내려온다
  function ooh() {
    const t = ctx.currentTime;
    const n = noiseSource("pink", 2);
    const g = ctx.createGain(); envelope(g, t, 0.4, 0.18, 1.2);
    for (const [f, q] of [[480, 4], [850, 5]]) {
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = q;
      bp.frequency.setValueAtTime(f * 0.9, t); bp.frequency.linearRampToValueAtTime(f * 1.1, t + 0.4); bp.frequency.linearRampToValueAtTime(f * 0.85, t + 1.3);
      n.connect(bp).connect(g);
    }
    g.connect(master); n.start(t); n.stop(t + 1.5);
  }

  // 골대·크로스바: 쇠가 울리는 "땡"
  function post() {
    const t = ctx.currentTime;
    for (const [f, v] of [[960, 0.18], [1460, 0.1], [2210, 0.06]]) {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = f;
      const g = ctx.createGain(); envelope(g, t, v, 0.002, 0.9);
      o.connect(g).connect(master); o.start(t); o.stop(t + 1);
    }
  }

  const players = { kick, whistle, net, roar, ooh, post };
  window.KickruSound = {
    // 사용자 입력(클릭·키) 뒤에 불러야 브라우저가 소리를 허락한다
    resume() { if (ensure() && ctx.state === "suspended") ctx.resume().catch(() => {}); },
    suspend() { if (ctx && ctx.state === "running") ctx.suspend().catch(() => {}); },
    startCrowd() { if (ensure()) startCrowd(); },
    stopCrowd,
    setExcitement(v) { if (ctx) setExcitement(Math.max(0, Math.min(1, v))); },
    play(type, ...args) {
      if (!enabled || !ensure() || ctx.state !== "running") return;
      try { players[type]?.(...args); } catch (e) {}
    },
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = !!on;
      try { localStorage.setItem(STORE, on ? "on" : "off"); } catch (e) {}
      if (master) master.gain.setTargetAtTime(on ? 0.75 : 0, ctx.currentTime, 0.05);
    },
  };
})();
