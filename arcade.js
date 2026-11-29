/*
 * 벤치에서 발롱까지 · 직접 플레이 매치 엔진 (arcade)
 * 선수 키우기 / 팀 키우기에서 사용자가 직접 경기에 개입할 수 있는
 * FIFA · 위닝일레븐 스타일의 3D 축구 경기 화면 + 조작 엔진입니다.
 */
(function () {
  "use strict";

  /* ─────────────────────────── 기본 상수 ─────────────────────────── */
  const HALF_L = 52.5;          // 하프 라인 기준 골라인까지 (m)
  const HALF_W = 34;            // 사이드라인 (m)
  const GOAL_HALF = 3.66;       // 골대 폭 절반
  const GOAL_H = 2.44;          // 골대 높이
  const MATCH_SECONDS = 150;    // 90분 = 실시간 150초
  const TAU = Math.PI * 2;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const SKIN_TONES = ["#f7d7b6", "#eec49c", "#dda873", "#c08856", "#96653f", "#6f4628"];
  const HAIR_COLORS = ["#12141a", "#241a12", "#3a2a1b", "#5a4225", "#8a6a35", "#0c0c10"];

  // 4-3-3 기준 슬롯 (공격 방향 +x 기준, GK는 -46)
  const SLOTS = [
    { role: "GK", pos: "GK", x: -46, y: 0 },
    { role: "DEF", pos: "LB", x: -33, y: -22 },
    { role: "DEF", pos: "CB", x: -37, y: -7.5 },
    { role: "DEF", pos: "CB", x: -37, y: 7.5 },
    { role: "DEF", pos: "RB", x: -33, y: 22 },
    { role: "MID", pos: "CDM", x: -18, y: 0 },
    { role: "MID", pos: "CM", x: -8, y: -14 },
    { role: "MID", pos: "CM", x: -8, y: 14 },
    { role: "ATT", pos: "LW", x: 5, y: -23 },
    { role: "ATT", pos: "ST", x: 11, y: 0 },
    { role: "ATT", pos: "RW", x: 5, y: 23 },
  ];

  const MATE_FIRST = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "황"];
  const MATE_LAST = ["민재", "지훈", "성민", "재현", "도윤", "시우", "건우", "현우", "준서", "태양", "우진", "하람", "지환", "승민"];
  const MATE_INTL = ["Lucas Silva", "Marco Ruiz", "Jonas Berg", "Adam Novak", "Leo Ferrari", "Mateo Diaz", "Kai Tanaka", "Noah Klein"];

  const KIT_PALETTE = [
    { shirt: "#1d4ed8", shirt2: "#ffffff", shorts: "#12245e", socks: "#1d4ed8", num: "#ffffff" },
    { shirt: "#dc2626", shirt2: "#ffffff", shorts: "#7f1d1d", socks: "#dc2626", num: "#ffffff" },
    { shirt: "#0f766e", shirt2: "#fde047", shorts: "#064e3b", socks: "#0f766e", num: "#fde047" },
    { shirt: "#7c3aed", shirt2: "#ffffff", shorts: "#4c1d95", socks: "#7c3aed", num: "#ffffff" },
    { shirt: "#ea580c", shirt2: "#111827", shorts: "#7c2d12", socks: "#ea580c", num: "#ffffff" },
    { shirt: "#111827", shirt2: "#fbbf24", shorts: "#0b0f17", socks: "#111827", num: "#fbbf24" },
    { shirt: "#16a34a", shirt2: "#ffffff", shorts: "#14532d", socks: "#16a34a", num: "#ffffff" },
    { shirt: "#be123c", shirt2: "#f8fafc", shorts: "#881337", socks: "#be123c", num: "#ffffff" },
    { shirt: "#0369a1", shirt2: "#e0f2fe", shorts: "#075985", socks: "#0369a1", num: "#e0f2fe" },
    { shirt: "#eab308", shirt2: "#111827", shorts: "#854d0e", socks: "#eab308", num: "#111827" },
  ];

  /* ─────────────────────────── 모듈 상태 ─────────────────────────── */
  let game = null;
  let dom = null;
  let ctx = null;
  let rafId = null;
  let lastTs = 0;
  const keys = Object.create(null);
  const touchInput = { x: 0, y: 0, active: false };
  let fabTimer = null;

  const shorten = (s, n) => (String(s || "").length > n ? String(s).slice(0, n - 1) + "…" : String(s || ""));

  /* ─────────────────────────── 게임 데이터 구성 ─────────────────────────── */
  function slotForPos(pos) {
    if (pos === "GK") return 0;
    if (["CB", "LB", "RB"].includes(pos)) return 2;
    if (["CDM", "CM", "CAM"].includes(pos)) return 6;
    return 9;
  }

  function normalizeLineup(list, strength) {
    const src = Array.isArray(list) ? list : [];
    const out = [];
    for (let i = 0; i < 11; i++) {
      const s = src[i] || null;
      out.push({
        name: s?.name || `${pickOne(MATE_FIRST)}${pickOne(MATE_LAST)}`,
        pos: s?.pos || SLOTS[i].pos,
        ovr: clamp(Math.round(Number(s?.ovr) || (strength || 72) + rand(-4, 4)), 40, 99),
        stamina: clamp(Math.round(Number(s?.stamina) || 100), 25, 100),
        playerId: s?.playerId || null,
      });
    }
    return out;
  }

  function createPlayer(team, idx, info, colors, isFocus) {
    const slot = SLOTS[idx] || SLOTS[10];
    return {
      id: `${team}-${idx}`,
      team,
      slotIdx: idx,
      role: slot.role,
      pos: info.pos || slot.pos,
      name: info.name,
      num: idx + 1,
      ovr: info.ovr,
      stamina: info.stamina,
      baseX: slot.x,
      baseY: slot.y,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      facing: team === "home" ? 1 : -1,
      anim: Math.random() * TAU,
      moving: 0,
      skin: isFocus ? "#eec49c" : SKIN_TONES[(idx * 3 + (team === "home" ? 1 : 4)) % SKIN_TONES.length],
      hair: HAIR_COLORS[(idx * 5 + (team === "home" ? 2 : 3)) % HAIR_COLORS.length],
      speed: 5.7 + (info.ovr - 50) * 0.042,
      slide: 0,
      stun: 0,
      decisionTimer: rand(0.35, 1.1),
      goals: 0,
      shots: 0,
      passes: 0,
      completed: 0,
      tackles: 0,
      saves: 0,
      dive: 0,
      playerId: info.playerId || null,
      isFocus: !!isFocus,
      colors,
    };
  }

  function buildGame(cfg) {
    const mySide = cfg.mySide === "away" ? "away" : "home";
    const startMy = clamp(Number(cfg.startScore?.my) || 0, 0, 40);
    const startOpp = clamp(Number(cfg.startScore?.opp) || 0, 0, 40);
    const startMinute = clamp(Number(cfg.startMinute) || 0, 0, 88);

    const myColors = Object.assign({}, KIT_PALETTE[(cfg.colorSeed || 0) % KIT_PALETTE.length], cfg.myColors || {});
    const oppColors = Object.assign({}, KIT_PALETTE[(cfg.colorSeed || 0) + 1 % KIT_PALETTE.length], cfg.oppColors || {});

    const myInfo = normalizeLineup(cfg.myPlayers, cfg.myStrength || 72);
    const oppInfo = normalizeLineup(cfg.oppPlayers, cfg.oppStrength || 72);

    const focusSlot = slotForPos(cfg.focusPosition || "ST");
    let focusIdx = -1;
    if (cfg.mode === "player") {
      focusIdx = focusSlot;
      myInfo[focusIdx] = {
        name: cfg.focusName || "내 선수",
        pos: cfg.focusPosition || "ST",
        ovr: clamp(Math.round(Number(cfg.focusOvr) || 70), 40, 99),
        stamina: 100,
        playerId: cfg.focusPlayerId || "focus",
      };
    }

    const players = [];
    for (let i = 0; i < 11; i++) {
      players.push(
        createPlayer("home", i, myInfo[i], myColors, i === focusIdx)
      );
    }
    for (let i = 0; i < 11; i++) {
      players.push(createPlayer("away", i, oppInfo[i], oppColors, false));
    }

    const g = {
      cfg,
      mode: cfg.mode === "player" ? "player" : "manager",
      mySide,
      myName: cfg.myName || "우리 팀",
      oppName: cfg.oppName || "상대 팀",
      competition: cfg.competition || "친선 경기",
      kits: {
        my: myColors,
        opp: oppColors,
        myGk: { shirt: "#facc15", shirt2: "#111827", shorts: "#111827", socks: "#facc15", num: "#111827" },
        oppGk: { shirt: "#22d3ee", shirt2: "#0f172a", shorts: "#0f172a", socks: "#22d3ee", num: "#0f172a" },
      },
      players,
      focus: focusIdx >= 0 ? players[focusIdx] : null,
      controlled: null,
      manualSwitch: false,
      ball: {
        x: 0, y: 0, z: 0.11,
        vx: 0, vy: 0, vz: 0,
        owner: null,
        lastTouch: null,
        noPickup: 0,
        passFrom: null,
        spin: 0,
        rot: 0,
        trail: [],
      },
      score: { my: startMy, opp: startOpp },
      clock: startMinute,
      half: startMinute >= 45 ? 2 : 1,
      time: 0,
      W: 960,
      H: 600,
      state: "play",
      paused: false,
      speed: 1,
      chaser: { home: null, away: null },
      possession: { home: 0, away: 0 },
      stats: {
        shotsMy: 0, shotsOpp: 0, onTargetMy: 0, onTargetOpp: 0,
        passesMy: 0, passesOpp: 0, completedMy: 0, completedOpp: 0,
        tackles: 0, savesMy: 0, savesOpp: 0,
      },
      goals: [],
      events: [],
      halfTimer: 0,
      dead: null,
      charging: false,
      chargeStart: 0,
      charge: 0,
      cam: { x: 0, y: -95, z: 34, lx: 0, ly: 2.5, lz: 1.4 },
      banner: { text: "", sub: "", until: 0 },
      result: null,
      applied: false,
      lastHud: 0,
    };

    resetPositions(g, "home");
    return g;
  }

  function anchorOf(p, ball) {
    const dir = p.team === "home" ? 1 : -1;
    const push = clamp(ball.x * dir, -46, 46);
    let ax;
    if (p.role === "GK") {
      ax = -46.6;
    } else {
      ax = clamp(p.baseX + push * 0.5, -47, 33);
    }
    const ay = clamp(p.baseY + ball.y * 0.22, -30.5, 30.5);
    return { x: ax * dir, y: ay };
  }

  function resetPositions(g, teamWithBall) {
    const ball = g.ball;
    ball.x = 0;
    ball.y = 0;
    ball.z = 0.11;
    ball.vx = ball.vy = ball.vz = 0;
    ball.owner = null;
    ball.lastTouch = null;
    ball.noPickup = 0;
    ball.trail = [];
    for (const p of g.players) {
      const a = anchorOf(p, ball);
      p.x = a.x;
      p.y = a.y;
      p.vx = p.vy = 0;
      p.anim = Math.random() * TAU;
    }
    const starter =
      g.players.find((p) => p.team === teamWithBall && p.role === "ATT") ||
      g.players.find((p) => p.team === teamWithBall && p.role === "MID") ||
      g.players.find((p) => p.team === teamWithBall);
    if (starter) {
      starter.x = -1.1 * (teamWithBall === "home" ? 1 : -1);
      starter.y = 0;
      ball.owner = starter;
      ball.lastTouch = starter;
    }
    if (g.mode === "player" && g.focus) g.controlled = g.focus;
    else if (teamWithBall === "home") g.controlled = starter || g.players[9];
    else g.controlled = g.players[9];
  }

  /* ─────────────────────────── DOM 구성 ─────────────────────────── */
  function buildDOM() {
    const overlay = document.createElement("div");
    overlay.className = "arc-overlay";
    overlay.id = "arc-overlay";
    overlay.innerHTML = `
      <div class="arc-stage">
        <canvas id="arc-canvas"></canvas>

        <div class="arc-scoreboard">
          <div class="arc-sb-team">
            <span class="arc-kit-dot" data-kit="my"></span>
            <b id="arc-name-my">우리 팀</b>
          </div>
          <div class="arc-sb-center">
            <div class="arc-sb-score" id="arc-score">0 : 0</div>
            <div class="arc-sb-clock"><span id="arc-clock">0'</span><i id="arc-half">전반</i></div>
          </div>
          <div class="arc-sb-team is-away">
            <b id="arc-name-opp">상대 팀</b>
            <span class="arc-kit-dot" data-kit="opp"></span>
          </div>
        </div>

        <div class="arc-topbar">
          <span class="arc-comp" id="arc-comp"></span>
          <div class="arc-top-actions">
            <button type="button" class="arc-mini" id="arc-speed">1x</button>
            <button type="button" class="arc-mini" id="arc-pause">⏸</button>
            <button type="button" class="arc-mini arc-exit" id="arc-exit">✕</button>
          </div>
        </div>

        <div class="arc-banner" id="arc-banner"><strong></strong><span></span></div>

        <div class="arc-hud">
          <div class="arc-hud-left">
            <div class="arc-focus">
              <span class="arc-focus-num" id="arc-focus-num">10</span>
              <div>
                <b id="arc-focus-name">선수</b>
                <small id="arc-focus-pos">ST · OVR 70</small>
              </div>
            </div>
            <div class="arc-bar-row"><span>체력</span><div class="arc-bar"><i id="arc-stamina"></i></div></div>
            <div class="arc-bar-row"><span>슛 파워</span><div class="arc-bar is-power"><i id="arc-power"></i></div></div>
          </div>
          <div class="arc-hud-right">
            <canvas id="arc-radar" width="220" height="140"></canvas>
          </div>
        </div>

        <div class="arc-hint" id="arc-hint">
          <b>이동</b> WASD / 방향키 · <b>질주</b> Shift · <b>패스</b> Space · <b>슛(길게 누르면 강슛)</b> J/X · <b>태클</b> K/C · <b>선수 전환</b> Q · <b>일시정지</b> P
        </div>

        <div class="arc-touch" id="arc-touch">
          <div class="arc-pad" id="arc-pad"><span class="arc-stick" id="arc-stick"></span></div>
          <div class="arc-touch-actions">
            <button type="button" class="arc-tbtn is-pass" data-arc-act="pass">패스</button>
            <button type="button" class="arc-tbtn is-shoot" data-arc-act="shoot">슛</button>
            <button type="button" class="arc-tbtn is-tackle" data-arc-act="tackle">태클</button>
            <button type="button" class="arc-tbtn is-switch" data-arc-act="switch">전환</button>
          </div>
        </div>

        <div class="arc-modal" id="arc-modal"><div class="arc-panel" id="arc-panel"></div></div>
      </div>
    `;
    document.body.appendChild(overlay);
    document.body.classList.add("is-arcade-open");

    dom = {
      overlay,
      stage: overlay.querySelector(".arc-stage"),
      canvas: overlay.querySelector("#arc-canvas"),
      score: overlay.querySelector("#arc-score"),
      clock: overlay.querySelector("#arc-clock"),
      half: overlay.querySelector("#arc-half"),
      nameMy: overlay.querySelector("#arc-name-my"),
      nameOpp: overlay.querySelector("#arc-name-opp"),
      comp: overlay.querySelector("#arc-comp"),
      banner: overlay.querySelector("#arc-banner"),
      hint: overlay.querySelector("#arc-hint"),
      radar: overlay.querySelector("#arc-radar"),
      stamina: overlay.querySelector("#arc-stamina"),
      power: overlay.querySelector("#arc-power"),
      focusName: overlay.querySelector("#arc-focus-name"),
      focusNum: overlay.querySelector("#arc-focus-num"),
      focusPos: overlay.querySelector("#arc-focus-pos"),
      modal: overlay.querySelector("#arc-modal"),
      panel: overlay.querySelector("#arc-panel"),
      speedBtn: overlay.querySelector("#arc-speed"),
      pauseBtn: overlay.querySelector("#arc-pause"),
    };

    dom.nameMy.textContent = game.myName;
    dom.nameOpp.textContent = game.oppName;
    dom.comp.textContent = game.competition;
    dom.overlay.querySelector('[data-kit="my"]').style.background = game.kits.my.shirt;
    dom.overlay.querySelector('[data-kit="opp"]').style.background = game.kits.opp.shirt;

    const focus = game.focus || game.controlled || game.players[9];
    if (focus) {
      dom.focusName.textContent = focus.name;
      dom.focusNum.textContent = focus.num;
      dom.focusPos.textContent = `${focus.pos} · OVR ${focus.ovr}`;
    }

    ctx = dom.canvas.getContext("2d");
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    dom.overlay.addEventListener("contextmenu", (e) => e.preventDefault());
    bindDOMEvents();
    setTimeout(() => dom.hint && dom.hint.classList.add("is-faded"), 9000);
  }

  function resizeCanvas() {
    if (!game || !dom) return;
    const rect = dom.stage.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || 960));
    const h = Math.max(240, Math.round(rect.height || 600));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    game.W = w;
    game.H = h;
    dom.canvas.width = Math.round(w * dpr);
    dom.canvas.height = Math.round(h * dpr);
    dom.canvas.style.width = w + "px";
    dom.canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ─────────────────────────── 입력 ─────────────────────────── */
  function bindDOMEvents() {
    dom.pauseBtn.addEventListener("click", () => togglePause());
    dom.speedBtn.addEventListener("click", () => {
      game.speed = game.speed === 1 ? 2 : 1;
      dom.speedBtn.textContent = game.speed + "x";
    });
    dom.overlay.querySelector("#arc-exit").addEventListener("click", () => {
      if (game.state === "finished") return;
      openPausePanel();
    });

    dom.modal.addEventListener("click", (e) => {
      if (!dom || !game) return;
      if (e.target === e.currentTarget && game.state !== "finished") closePanel();
    });

    // 터치 조이스틱
    const pad = dom.overlay.querySelector("#arc-pad");
    const stick = dom.overlay.querySelector("#arc-stick");
    if (pad && stick) {
      let dragging = false;
      const move = (ev) => {
        if (!dragging) return;
        const r = pad.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = clamp((ev.clientX - cx) / (r.width / 2), -1, 1);
        const dy = clamp((ev.clientY - cy) / (r.height / 2), -1, 1);
        touchInput.x = Math.abs(dx) < 0.16 ? 0 : dx;
        touchInput.y = -Math.abs(dy) < 0.16 ? 0 : -dy;
        stick.style.transform = `translate(${dx * r.width * 0.22}px, ${dy * r.height * 0.22}px)`;
      };
      const end = () => {
        dragging = false;
        touchInput.x = 0;
        touchInput.y = 0;
        stick.style.transform = "";
      };
      pad.addEventListener("pointerdown", (ev) => {
        dragging = true;
        pad.setPointerCapture?.(ev.pointerId);
        move(ev);
      });
      pad.addEventListener("pointermove", move);
      pad.addEventListener("pointerup", end);
      pad.addEventListener("pointercancel", end);
      pad.addEventListener("pointerleave", end);
    }

    dom.overlay.querySelectorAll("[data-arc-act]").forEach((btn) => {
      const act = btn.dataset.arcAct;
      btn.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        if (act === "shoot") startCharge();
        else if (act === "pass") doPass(game.controlled, false);
        else if (act === "tackle") doTackle(game.controlled);
        else if (act === "switch") switchControlled();
      });
      if (act === "shoot") {
        btn.addEventListener("pointerup", (ev) => {
          ev.preventDefault();
          releaseShot();
        });
        btn.addEventListener("pointercancel", releaseShot);
      }
    });
  }

  function onKeyDown(e) {
    if (!game) return;
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "spacebar"].includes(k)) e.preventDefault();
    keys[k] = true;
    if (e.repeat) return;

    if (k === " ") doPass(game.controlled, false);
    else if (k === "j" || k === "z") startCharge();
    else if (k === "k" || k === "x") doTackle(game.controlled);
    else if (k === "q") switchControlled();
    else if (k === "p" || k === "escape") {
      e.preventDefault();
      togglePause();
    }
  }

  function onKeyUp(e) {
    const k = e.key.toLowerCase();
    keys[k] = false;
    if (k === "j" || k === "z") releaseShot();
  }

  function onBlur() {
    if (!game || game.state === "finished") return;
    if (!game.paused) togglePause();
  }

  function bindInput() {
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
  }

  function unbindInput() {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", onBlur);
  }

  function readMoveInput() {
    let x = 0;
    let y = 0;
    if (keys["a"] || keys["arrowleft"]) x -= 1;
    if (keys["d"] || keys["arrowright"]) x += 1;
    if (keys["w"] || keys["arrowup"]) y += 1;
    if (keys["s"] || keys["arrowdown"]) y -= 1;
    x += touchInput.x;
    y += touchInput.y;
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    return { x, y };
  }

  function isSprinting() {
    return !!(keys["shift"] || keys["l"]);
  }

  /* ─────────────────────────── 선수 액션 ─────────────────────────── */
  function ballOwnerIsMyTeam() {
    return game.ball.owner && game.ball.owner.team === "home";
  }

  function nearestToBall(team, excludeGK) {
    let best = null;
    let bestD = Infinity;
    for (const p of game.players) {
      if (p.team !== team) continue;
      if (excludeGK && p.role === "GK") continue;
      const d = dist(p.x, p.y, game.ball.x, game.ball.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function switchControlled() {
    if (!game || game.state === "finished") return;
    const team = game.controlled ? game.controlled.team : "home";
    const target = nearestToBall(team, true);
    if (!target) return;
    game.controlled = target;
    if (game.mode === "player") game.manualSwitch = true;
    updateHUD(true);
  }

  function pickPassTarget(p) {
    let best = null;
    let bestScore = -Infinity;
    const forward = p.team === "home" ? 1 : -1;
    for (const mate of game.players) {
      if (mate.team !== p.team || mate === p) continue;
      const dx = mate.x - p.x;
      const dy = mate.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 3.5 || d > 46) continue;
      let score = (dx / d) * forward * 4;
      score += 1 - Math.abs(dy) / 42;
      score -= Math.abs(d - 20) * 0.03;
      if (mate.role === "ATT") score += 0.7;
      if (mate.role === "DEF") score -= 0.8;
      if (mate.isFocus) score += 3.2;
      // 패스 라인에 상대 선수가 있으면 감점
      for (const opp of game.players) {
        if (opp.team === p.team) continue;
        const t = ((opp.x - p.x) * dx + (opp.y - p.y) * dy) / (d * d);
        if (t < 0.08 || t > 0.95) continue;
        const px = p.x + dx * t;
        const py = p.y + dy * t;
        const lane = dist(px, py, opp.x, opp.y);
        if (lane < 2.4) score -= 1.6;
      }
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  function doPass(p, isAI) {
    if (!game || game.state !== "play" || game.paused) return;
    const b = game.ball;
    if (!p || b.owner !== p) return;
    const mate = pickPassTarget(p);
    if (!mate) {
      const dir = p.team === "home" ? 1 : -1;
      b.owner = null;
      b.lastTouch = p;
      b.noPickup = 0.3;
      b.passFrom = p;
      b.vx = dir * 18;
      b.vy = rand(-3, 3);
      b.vz = 2.2;
      b.z = 0.2;
      if (p.team === "home") game.stats.passesMy++;
      else game.stats.passesOpp++;
      return;
    }
    const lead = 0.34;
    const tx = mate.x + mate.vx * lead;
    const ty = mate.y + mate.vy * lead;
    const dx = tx - b.x;
    const dy = ty - b.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = clamp(d * 1.45, 12, 29);
    b.owner = null;
    b.lastTouch = p;
    b.noPickup = 0.26;
    b.passFrom = p;
    b.vx = (dx / d) * speed;
    b.vy = (dy / d) * speed;
    b.vz = 1.0 + d * 0.05;
    b.z = 0.18;
    p.passes++;
    if (p.team === "home") game.stats.passesMy++;
    else game.stats.passesOpp++;
    if (!isAI) game.lastUserPass = { from: p, to: mate };
  }

  function startCharge() {
    if (!game || game.state !== "play" || game.paused) return;
    game.charging = true;
    game.chargeStart = game.time;
    game.charge = 0.2;
  }

  function releaseShot() {
    if (!game || !game.charging) return;
    game.charging = false;
    const power = clamp(game.charge, 0.22, 1);
    game.charge = 0;
    const p = game.controlled;
    if (!p) return;
    const b = game.ball;
    if (b.owner !== p && dist(p.x, p.y, b.x, b.y) > 2.6) return;
    shootBall(p, power);
  }

  function shootBall(p, power) {
    const b = game.ball;
    const goalX = p.team === "home" ? HALF_L : -HALF_L;
    const aimY = clamp(p.y * 0.1 + rand(-1.7, 1.7) * (1.05 - power * 0.3), -3.25, 3.25);
    const dx = goalX - p.x;
    const dy = aimY - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const spd = 23 + power * 18 + p.ovr * 0.06;
    b.owner = null;
    b.lastTouch = p;
    b.noPickup = 0.3;
    b.passFrom = null;
    b.x = p.x + (dx / d) * 0.65;
    b.y = p.y + (dy / d) * 0.65;
    b.z = 0.2;
    b.vx = (dx / d) * spd;
    b.vy = (dy / d) * spd;
    b.vz = 1.3 + power * 3.4;
    p.shots++;
    if (p.team === "home") game.stats.shotsMy++;
    else game.stats.shotsOpp++;
    game.events.push({ minute: Math.round(game.clock), text: `${p.name}의 ${power > 0.7 ? "강력한 " : ""}슈팅!` });
  }

  function doTackle(p) {
    if (!game || game.state !== "play" || game.paused || !p) return;
    p.slide = 0.32;
    const b = game.ball;
    if (b.owner && b.owner.team !== p.team && dist(p.x, p.y, b.owner.x, b.owner.y) < 3.2) {
      const win = clamp(0.42 + (p.ovr - b.owner.ovr) * 0.02, 0.16, 0.86);
      if (Math.random() < win) {
        const victim = b.owner;
        b.owner = monHasBall(p);
        p.tackles++;
        game.stats.tackles++;
        game.events.push({ minute: Math.round(game.clock), text: `${p.name}, 깔끔한 태클로 ${victim.name}에게서 볼을 뺏습니다!` });
      } else {
        const spot = { x: b.owner.x, y: b.owner.y };
        game.events.push({ minute: Math.round(game.clock), text: `${p.name}의 태클이 늦었습니다. 파울!` });
        setDead("foul", 1.1, spot.x, spot.y, b.owner.team);
      }
    }
  }

  function monHasBall(p) {
    const b = game.ball;
    b.owner = p;
    b.vx = b.vy = b.vz = 0;
    b.z = 0.11;
    b.noPickup = 0.05;
    b.lastTouch = p;
    if (p.team === "home" && game.mode === "manager") game.controlled = p;
    return p;
  }

  /* ─────────────────────────── 룰 / 데드볼 ─────────────────────────── */
  function setDead(type, duration, x, y, team) {
    const b = game.ball;
    b.owner = null;
    b.vx = b.vy = b.vz = 0;
    b.z = 0;
    b.x = clamp(x, -HALF_L + 1, HALF_L - 1);
    b.y = clamp(y, -HALF_W + 0.8, HALF_W - 0.8);
    game.state = "dead";
    const thrower = nearestToBall(team, type === "goalkick");
    if (thrower) {
      thrower.x = b.x - (thrower.team === "home" ? 0.9 : -0.9);
      thrower.y = b.y;
      thrower.vx = thrower.vy = 0;
    }
    game.dead = { type, timer: duration, duration, team, thrower };
  }

  function throwIn() {
    const b = game.ball;
    const last = b.lastTouch;
    const team = last ? (last.team === "home" ? "away" : "home") : "home";
    setDead("throwin", 1.0, clamp(b.x, -HALF_L + 3, HALF_L - 3), Math.sign(b.y || 1) * (HALF_W - 0.6), team);
  }

  function restartBehind() {
    const b = game.ball;
    const last = b.lastTouch;
    const attackingSide = b.x > 0 ? "home" : "away";
    if (!last) {
      setDead("goalkick", 1.2, (b.x > 0 ? 1 : -1) * (HALF_L - 5.5), 0, attackingSide === "home" ? "away" : "home");
      return;
    }
    if (last.team === attackingSide) {
      // 골키퍼가 잡았거나 골킥
      const defTeam = attackingSide === "home" ? "away" : "home";
      setDead("goalkick", 1.2, (b.x > 0 ? 1 : -1) * (HALF_L - 5.5), 0, defTeam);
    } else {
      // 코너킥
      setDead("corner", 1.3, (b.x > 0 ? 1 : -1) * (HALF_L - 0.8), Math.sign(b.y || 1) * (HALF_W - 0.8), attackingSide);
    }
  }

  function scoreGoal(team) {
    const b = game.ball;
    const last = b.lastTouch;
    const ownGoal = !last || last.team !== team;
    const scorer = last;
    if (team === "home") {
      game.score.my++;
      game.stats.onTargetMy++;
    } else {
      game.score.opp++;
      game.stats.onTargetOpp++;
    }
    if (scorer && !ownGoal) scorer.goals++;
    game.goals.push({
      team: team === "home" ? "my" : "opp",
      playerId: scorer?.playerId || null,
      name: scorer?.name || "선수",
      ownGoal,
      minute: Math.max(1, Math.round(game.clock)),
    });
    game.events.push({
      minute: Math.round(game.clock),
      text: ownGoal ? `${scorer?.name || "선수"}의 자책골!` : `${scorer?.name || "선수"} 득점!`,
    });
    const scoringName = team === "home" ? game.myName : game.oppName;
    showBanner("⚽ GOAL!", `${scoringName} · ${ownGoal ? "자책골" : scorer?.name || ""}  (${game.score.my} : ${game.score.opp})`, 2.6);
    const conceding = team === "home" ? "away" : "home";
    game.dead = { type: "goal", timer: 3.4, duration: 3.4, team: conceding, thrower: null, kickoff: conceding };
    game.state = "dead";
    game.ball.vx = game.ball.vy = game.ball.vz = 0;
    game.ball.owner = null;
    updateRadar();
    updateHUD(true);
  }

  function updateDead(dt) {
    const d = game.dead;
    if (!d) {
      game.state = "play";
      return;
    }
    d.timer -= dt;
    for (const p of game.players) {
      if (p === d.thrower) continue;
      const a = anchorOf(p, game.ball);
      const dx = a.x - p.x;
      const dy = a.y - p.y;
      const len = Math.hypot(dx, dy);
      const spd = Math.min(3.6, len * 2.2);
      p.vx = lerp(p.vx, (dx / (len || 1)) * spd, 1 - Math.exp(-5 * dt));
      p.vy = lerp(p.vy, (dy / (len || 1)) * spd, 1 - Math.exp(-5 * dt));
      p.x = clamp(p.x + p.vx * dt, -HALF_L - 3, HALF_L + 3);
      p.y = clamp(p.y + p.vy * dt, -HALF_W - 3, HALF_W + 3);
      p.moving = Math.hypot(p.vx, p.vy);
      p.anim += dt * (3 + p.moving * 1.4);
    }
    if (d.timer > 0) return;

    if (d.type === "goal") {
      resetPositions(game, d.kickoff || "home");
      game.state = "play";
      game.dead = null;
      return;
    }
    const thrower = d.thrower;
    if (thrower) {
      game.ball.owner = thrower;
      game.ball.lastTouch = thrower;
      game.ball.z = 0.11;
      if (thrower.team === "home" && (game.mode === "manager" || !game.focus)) game.controlled = thrower;
    }
    game.state = "play";
    game.dead = null;
  }

  /* ─────────────────────────── AI ─────────────────────────── */
  function updateChasers() {
    for (const team of ["home", "away"]) {
      if (game.ball.owner && game.ball.owner.team === team) {
        game.chaser[team] = null;
        continue;
      }
      game.chaser[team] = nearestToBall(team, true);
    }
  }

  function nearestOpponent(p) {
    let best = null;
    let bestD = Infinity;
    for (const o of game.players) {
      if (o.team === p.team) continue;
      const d = dist(p.x, p.y, o.x, o.y);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  function aiTarget(p) {
    const b = game.ball;
    const myTeamHas = b.owner && b.owner.team === p.team;
    const anchor = anchorOf(p, b);

    if (p.role === "GK") {
      const gx = (p.team === "home" ? -1 : 1) * (HALF_L - 2.4);
      const gy = clamp(b.y * 0.34, -2.8, 2.8);
      return { x: gx, y: gy };
    }

    if (!myTeamHas && game.chaser[p.team] === p) {
      const lead = clamp(dist(p.x, p.y, b.x, b.y) * 0.06, 0.05, 0.45);
      return { x: b.x + b.vx * lead, y: b.y + b.vy * lead };
    }

    if (myTeamHas) {
      if (b.owner === p) return { x: p.x + (p.team === "home" ? 3 : -3), y: p.y };
      const carrier = b.owner;
      if (p.role === "ATT") {
        const run = 10 + Math.sin(game.time * 0.8 + p.slotIdx) * 3.5;
        return {
          x: clamp(anchor.x + (p.team === "home" ? run : -run), -46, 46),
          y: clamp(anchor.y + Math.sin(game.time * 0.9 + p.slotIdx * 2) * 2.6, -30, 30),
        };
      }
      if (p.role === "MID") {
        return {
          x: clamp(lerp(anchor.x, carrier.x - (p.team === "home" ? 12 : -12), 0.45), -46, 46),
          y: clamp(lerp(anchor.y, carrier.y, 0.4), -30, 30),
        };
      }
    }

    if (b.owner) {
      if (p.role === "DEF") {
        const target = nearestOpponent(p);
        if (target) {
          const goalX = (p.team === "home" ? -1 : 1) * HALF_L;
          const gx = goalX - target.x;
          const gy = -target.y;
          const gl = Math.hypot(gx, gy) || 1;
          return { x: target.x + (gx / gl) * 2.1, y: target.y + (gy / gl) * 2.1 };
        }
      }
      return {
        x: anchor.x + (b.owner.x - anchor.x) * 0.14,
        y: anchor.y + (b.owner.y - anchor.y) * 0.2,
      };
    }
    return anchor;
  }

  function aiWithBall(p, dt) {
    p.decisionTimer -= dt;
    if (p.decisionTimer > 0) return;
    p.decisionTimer = rand(0.45, 1.15);
    const goalX = p.team === "home" ? HALF_L : -HALF_L;
    const dGoal = dist(p.x, p.y, goalX, 0);
    if (dGoal < 34 && Math.random() < 0.8) {
      shootBall(p, rand(0.48, 0.95));
      return;
    }
    const mate = pickPassTarget(p);
    if (mate && Math.random() < 0.82) {
      doPass(p, true);
      return;
    }
  }

  /* ─────────────────────────── 업데이트 ─────────────────────────── */
  function updatePlayers(dt) {
    const b = game.ball;
    updateChasers();

    for (const p of game.players) {
      if (p.dive > 0) p.dive -= dt;
      if (p.slide > 0) p.slide -= dt;
      if (p.stun > 0) {
        p.stun -= dt;
        continue;
      }

      if (p === game.controlled && game.state === "play") {
        const inp = readMoveInput();
        const wantSprint = isSprinting() && p.stamina > 6;
        const spd = p.speed * (wantSprint ? 1.3 : 1) * (p.slide > 0 ? 0.42 : 1);
        const k = 1 - Math.exp(-15 * dt);
        p.vx = lerp(p.vx, inp.x * spd, k);
        p.vy = lerp(p.vy, inp.y * spd, k);
        if (wantSprint && (inp.x || inp.y)) {
          p.stamina = clamp(p.stamina - 12 * dt, 4, 100);
        } else {
          p.stamina = clamp(p.stamina + 3.6 * dt, 4, 100);
        }
        if (Math.abs(inp.x) > 0.2) p.facing = inp.x > 0 ? 1 : -1;
        // 아무 입력이 없을 때는 AI가 이어서 플레이해 경기가 멈추지 않게 한다.
        p.idle = !inp.x && !inp.y ? (p.idle || 0) + dt : 0;
        if (b.owner === p && p.idle > 2.2) aiWithBall(p, dt);
      } else {
        const t = aiTarget(p);
        const dx = t.x - p.x;
        const dy = t.y - p.y;
        const d = Math.hypot(dx, dy);
        let spd = p.speed;
        if (b.owner === p) spd *= 0.9;
        else if (game.chaser[p.team] === p) spd *= 1.14;
        if (p.slide > 0) spd *= 0.4;
        const desired = d > 0.5 ? Math.min(spd, d * 2.4) : 0;
        const k = 1 - Math.exp(-7.5 * dt);
        p.vx = lerp(p.vx, (dx / (d || 1)) * desired, k);
        p.vy = lerp(p.vy, (dy / (d || 1)) * desired, k);
        if (Math.abs(p.vx) > 0.35) p.facing = p.vx > 0 ? 1 : -1;
        p.stamina = clamp(p.stamina + (d < 0.6 ? 6 : 1.4) * dt, 4, 100);
        if (b.owner === p) aiWithBall(p, dt);
      }

      p.x = clamp(p.x + p.vx * dt, -HALF_L - 3, HALF_L + 3);
      p.y = clamp(p.y + p.vy * dt, -HALF_W - 3, HALF_W + 3);
      p.moving = Math.hypot(p.vx, p.vy);
      p.anim += dt * (3.4 + p.moving * 1.5);
    }

    // 간단한 몸싸움 분리
    for (let i = 0; i < game.players.length; i++) {
      const a = game.players[i];
      for (let j = i + 1; j < game.players.length; j++) {
        const c = game.players[j];
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001 && d < 1.15) {
          const push = (1.15 - d) * 0.5;
          a.x -= (dx / d) * push;
          a.y -= (dy / d) * push;
          c.x += (dx / d) * push;
          c.y += (dy / d) * push;
        }
      }
    }
  }

  function updateBall(dt) {
    const b = game.ball;
    if (b.noPickup > 0) b.noPickup -= dt;

    if (b.owner) {
      const o = b.owner;
      const sp = Math.hypot(o.vx, o.vy);
      const ahead = 0.62;
      const tx = o.x + (sp > 0.25 ? (o.vx / sp) * ahead : (o.team === "home" ? 0.42 : -0.42));
      const ty = o.y + (sp > 0.25 ? (o.vy / sp) * ahead : 0);
      b.x = lerp(b.x, tx, 1 - Math.exp(-17 * dt));
      b.y = lerp(b.y, ty, 1 - Math.exp(-17 * dt));
      b.z = 0.11;
      b.vx = o.vx;
      b.vy = o.vy;
      b.vz = 0;
      b.rot += sp * dt * 1.5;
      if (dist(b.x, b.y, o.x, o.y) > 2.6) {
        b.owner = null;
        b.lastTouch = o;
      }
      return;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vz -= 12 * dt;
    if (b.z <= 0) {
      b.z = 0;
      if (Math.abs(b.vz) > 1.4) {
        b.vz = -b.vz * 0.48;
        b.vx *= 0.94;
        b.vy *= 0.94;
      } else {
        b.vz = 0;
        const fr = Math.exp(-2.0 * dt);
        b.vx *= fr;
        b.vy *= fr;
      }
    }
    b.rot += Math.hypot(b.vx, b.vy) * dt * 1.1;
    b.trail = b.trail || [];
    if (Math.hypot(b.vx, b.vy) > 6) {
      b.trail.push({ x: b.x, y: b.y, z: b.z });
      if (b.trail.length > 8) b.trail.shift();
    } else if (b.trail.length) {
      b.trail.shift();
    }

    // 골키퍼 선방
    for (const p of game.players) {
      if (p.role !== "GK") continue;
      const toward = p.team === "home" ? b.vx < -6 : b.vx > 6;
      if (!toward) continue;
      if (dist(p.x, p.y, b.x, b.y) < 1.9 && b.z < 2.6) {
        const chance = clamp(0.28 + p.ovr * 0.003, 0.32, 0.58);
        if (Math.random() < chance) {
          p.dive = 0.5;
          p.saves++;
          if (p.team === "home") game.stats.savesMy++;
          else game.stats.savesOpp++;
          b.vx *= -0.32;
          b.vy = rand(-7, 7);
          b.vz = 2.6;
          b.noPickup = 0.15;
          game.events.push({ minute: Math.round(game.clock), text: `${p.name} 골키퍼의 환상적인 선방!` });
          continue;
        }
      }
    }

    if (b.noPickup <= 0) {
      let best = null;
      let bestD = 1.4;
      for (const p of game.players) {
        if (b.passFrom === p) continue;
        const d = dist(p.x, p.y, b.x, b.y);
        if (d < bestD && b.z < 1.2) {
          bestD = d;
          best = p;
        }
      }
      if (best) {
        const fromMate = b.passFrom && b.passFrom.team === best.team && b.passFrom !== best;
        if (fromMate) {
          b.passFrom.completed++;
          if (best.team === "home") game.stats.completedMy++;
          else game.stats.completedOpp++;
        }
        monHasBall(best);
        b.passFrom = null;
        // 동료의 패스를 받는 순간에는 조작권을 뻈지 않아 패스 연결이 끊기지 않게 한다.
        if (game.mode === "player") {
          if (!game.manualSwitch && game.focus) game.controlled = game.focus;
        } else if (best.team === "home" && !fromMate) {
          game.controlled = best;
        }
      }
    }

    checkBounds();
  }

  function checkBounds() {
    const b = game.ball;
    if (b.owner) return;
    const inMouth = Math.abs(b.y) < GOAL_HALF - 0.05 && b.z < GOAL_H - 0.02;
    if (b.x > HALF_L && inMouth) return scoreGoal("home");
    if (b.x < -HALF_L && inMouth) return scoreGoal("away");
    if (Math.abs(b.y) > HALF_W + 0.25) return throwIn();
    if (b.x > HALF_L + 0.25 || b.x < -HALF_L - 0.25) return restartBehind();
  }

  function updateCamera(dt) {
    const b = game.ball;
    const tx = clamp(b.x * 0.5, -34, 34);
    const ty = -95 + b.y * 0.16;
    const k = 1 - Math.exp(-3.0 * dt);
    game.cam.x = lerp(game.cam.x, tx, k);
    game.cam.y = lerp(game.cam.y, ty, k);
    game.cam.z = lerp(game.cam.z, 34, k);
    game.cam.lx = lerp(game.cam.lx, b.x * 0.8, k);
    game.cam.ly = lerp(game.cam.ly, b.y * 0.55 + 2.5, k);
    game.cam.lz = 1.4;
  }

  function update(dt) {
    if (!game) return;
    game.time += dt;
    updateCamera(dt);

    if (game.banner.until && game.time > game.banner.until) {
      hideBanner();
    }

    if (game.charging) {
      game.charge = clamp((game.time - game.chargeStart) / 0.85, 0.2, 1);
    }

    if (game.paused || game.state === "finished") {
      updateHUD(false);
      return;
    }

    const step = dt * game.speed;

    if (game.state === "halftime") {
      game.halfTimer -= step;
      if (game.halfTimer <= 0) startSecondHalf();
      updateHUD(false);
      return;
    }

    if (game.state === "dead") {
      updateDead(step);
      updateHUD(false);
      return;
    }

    // 경기 시계
    game.clock += step * (90 / MATCH_SECONDS);
    if (game.half === 1 && game.clock >= 45) {
      startHalftime();
      return;
    }
    if (game.half === 2 && game.clock >= 90) {
      game.clock = 90;
      finishMatch();
      return;
    }

    if (game.ball.owner) {
      game.possession[game.ball.owner.team] += step;
    }

    updatePlayers(step);
    updateBall(step);
    updateHUD(false);

    if (game.charging) {
      updatePowerBar();
    }
  }

  function startHalftime() {
    game.state = "halftime";
    game.halfTimer = 2.8;
    game.clock = 45;
    const b = game.ball;
    b.owner = null;
    b.vx = b.vy = b.vz = 0;
    showBanner("HALF TIME", `${game.score.my} : ${game.score.opp} · 후반전을 준비합니다`, 2.6);
  }

  function startSecondHalf() {
    game.half = 2;
    game.clock = 45;
    hideBanner();
    resetPositions(game, "away");
    game.state = "play";
  }

  /* ─────────────────────────── 렌더링 ─────────────────────────── */
  function makeProj() {
    const cam = game.cam;
    const norm = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const fwd = norm([cam.lx - cam.x, cam.ly - cam.y, cam.lz - cam.z]);
    const right = norm(cross(fwd, [0, 0, 1]));
    const up = cross(right, fwd);
    const fov = game.W * 1.32;

    return (wx, wy, wz = 0) => {
      const dx = wx - cam.x;
      const dy = wy - cam.y;
      const dz = wz - cam.z;
      const cx = dx * right[0] + dy * right[1] + dz * right[2];
      const cy = dx * up[0] + dy * up[1] + dz * up[2];
      const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      const depth = Math.max(6, cz);
      return {
        sx: game.W / 2 + (cx / depth) * fov,
        sy: game.H / 2 - (cy / depth) * fov,
        scale: fov / depth,
        depth,
      };
    };
  }

  function poly3(proj, pts, fill, stroke, lw) {
    const p2 = pts.map((p) => proj(p[0], p[1], p[2] || 0));
    ctx.beginPath();
    p2.forEach((p, i) => (i === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw || 1.5;
      ctx.stroke();
    }
  }

  function line3(proj, a, b, stroke, lw) {
    const pa = proj(a[0], a[1], a[2] || 0);
    const pb = proj(b[0], b[1], b[2] || 0);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw || 1.4;
    ctx.beginPath();
    ctx.moveTo(pa.sx, pa.sy);
    ctx.lineTo(pb.sx, pb.sy);
    ctx.stroke();
  }

  function drawSky() {
    const W = game.W;
    const H = game.H;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#04070e");
    g.addColorStop(0.3, "#0a1524");
    g.addColorStop(0.62, "#0d2a24");
    g.addColorStop(1, "#081711");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (const fx of [W * 0.14, W * 0.5, W * 0.86]) {
      const rg = ctx.createRadialGradient(fx, H * 0.03, 4, fx, H * 0.03, W * 0.4);
      rg.addColorStop(0, "rgba(226,242,255,0.24)");
      rg.addColorStop(0.35, "rgba(200,232,255,0.10)");
      rg.addColorStop(1, "rgba(200,232,255,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(fx - W * 0.4, 0, W * 0.8, H * 0.72);
    }
  }

  function buildCrowd() {
    const crowd = [];
    const palette = ["#e2e8f0", "#fbbf24", "#38bdf8", "#f43f5e", "#94a3b8", "#22c55e", "#a78bfa", "#fb923c"];
    for (let row = 0; row < 6; row++) {
      for (let i = 0; i < 31; i++) {
        crowd.push({
          x: -66 + i * 4.4 + (row % 2 ? 1.8 : 0),
          y: 38.6 + row * 4.2,
          z: 2.7 + row * 3.8,
          c: palette[(i * 3 + row * 5) % palette.length],
          h: 0.85 + ((i * 11) % 3) * 0.2,
        });
      }
    }
    return crowd;
  }

  function drawStadium(proj) {
    // 원경 스탠드 (계단식 2층 구조)
    poly3(proj, [[-62, 36, 0], [62, 36, 0], [80, 66, 27], [-80, 66, 27]], "#1a2434", null);
    for (let i = 0; i < 6; i++) {
      const y0 = 37.2 + i * 4.2;
      const z0 = 1.7 + i * 3.8;
      poly3(
        proj,
        [[-70, y0, z0], [70, y0, z0], [71.5, y0 + 4.2, z0 + 3.8], [-71.5, y0 + 4.2, z0 + 3.8]],
        i % 2 ? "#243248" : "#1d293c",
        null
      );
      line3(proj, [-70, y0, z0 + 0.1], [70, y0, z0 + 0.1], "rgba(148, 180, 214, 0.16)", 1);
    }
    // 관중
    const crowd = game.crowd || (game.crowd = buildCrowd());
    for (const c of crowd) {
      const p = proj(c.x, c.y, c.z);
      if (p.depth < 8) continue;
      const s = clamp(p.scale * 0.42, 0.7, 3.4);
      ctx.fillStyle = c.c;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(p.sx, p.sy - s * (c.h || 1), s, s * (c.h || 1) * 1.7);
    }
    ctx.globalAlpha = 1;

    // 지붕 & 플러드라이트
    poly3(proj, [[-80, 66, 27], [80, 66, 27], [82, 72, 34], [-82, 72, 34]], "#0b1220", null);
    line3(proj, [-80, 66, 27.1], [80, 66, 27.1], "rgba(186, 230, 253, 0.5)", 1.6);
    for (const sx of [-1, 1]) {
      const pole = proj(sx * 74, 70, 30);
      if (pole.depth > 10) {
        const g = ctx.createRadialGradient(pole.sx, pole.sy, 1, pole.sx, pole.sy, Math.max(26, pole.scale * 4));
        g.addColorStop(0, "rgba(224, 242, 254, 0.55)");
        g.addColorStop(1, "rgba(224, 242, 254, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(pole.sx - pole.scale * 5, pole.sy - pole.scale * 5, pole.scale * 10, pole.scale * 10);
        ctx.fillStyle = "rgba(240, 250, 255, 0.9)";
        for (let i = 0; i < 3; i++) {
          for (let j = 0; j < 2; j++) {
            ctx.fillRect(pole.sx + (i - 1) * pole.scale * 0.9, pole.sy + (j - 0.5) * pole.scale * 0.7, pole.scale * 0.55, pole.scale * 0.4);
          }
        }
      }
    }

    // 스탠드 하단 벽 + 광고판
    poly3(proj, [[-60, 36, 0], [60, 36, 0], [60, 36, 1.5], [-60, 36, 1.5]], "#0c1524", null);
    poly3(proj, [[-56, 35.4, 0], [56, 35.4, 0], [56, 35.4, 1.35], [-56, 35.4, 1.35]], "#0b1a2c", "#1e3a5f", 1);
    const mid = proj(0, 35.4, 0.72);
    if (mid.depth > 20 && game.W > 640) {
      ctx.fillStyle = "rgba(125, 211, 252, 0.85)";
      ctx.font = `800 ${clamp(mid.scale * 0.55, 7, 16)}px Pretendard, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`KICKRU STADIUM  ·  ${shorten(game.myName, 12)} vs ${shorten(game.oppName, 12)}`, mid.sx, mid.sy);
    }

    // 코너 플래그
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        line3(proj, [sx * (HALF_L - 0.5), sy * (HALF_W - 0.5), 0], [sx * (HALF_L - 0.5), sy * (HALF_W - 0.5), 1.5], "rgba(255,255,255,0.7)", 1.4);
      }
    }
  }

  function drawPitch(proj) {
    const ground = "#155e33";
    poly3(proj, [[-60, -38, 0], [60, -38, 0], [60, 40, 0], [-60, 40, 0]], "#0d3c22", null);
    const stripes = 18;
    const sw = (HALF_L * 2) / stripes;
    for (let i = 0; i < stripes; i++) {
      const x0 = -HALF_L + i * sw;
      const x1 = x0 + sw;
      poly3(
        proj,
        [[x0, -HALF_W, -0.01], [x1, -HALF_W, -0.01], [x1, HALF_W, -0.01], [x0, HALF_W, -0.01]],
        i % 2 === 0 ? "#1a6b3c" : "#1e7a44",
        null
      );
    }

    const lineColor = "rgba(255,255,255,0.78)";
    poly3(proj, [[-HALF_L, -HALF_W, 0.02], [HALF_L, -HALF_W, 0.02], [HALF_L, HALF_W, 0.02], [-HALF_L, HALF_W, 0.02]], null, lineColor, 2);
    line3(proj, [0, -HALF_W, 0.02], [0, HALF_W, 0.02], lineColor, 1.8);

    // 센터 서클
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * TAU;
      const p = proj(Math.cos(a) * 9.15, Math.sin(a) * 9.15, 0.02);
      if (i === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.stroke();

    for (const s of [-1, 1]) {
      poly3(proj, [[s * HALF_L, -20.16, 0.02], [s * 36, -20.16, 0.02], [s * 36, 20.16, 0.02], [s * HALF_L, 20.16, 0.02]], null, lineColor, 1.7);
      poly3(proj, [[s * HALF_L, -9.16, 0.02], [s * 47, -9.16, 0.02], [s * 47, 9.16, 0.02], [s * HALF_L, 9.16, 0.02]], null, lineColor, 1.4);
      // 페널티 아크
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = -0.95 + (i / 24) * 1.9;
        const p = proj(s * 41.5 + Math.cos(a) * 9.15 * s * -1, Math.sin(a) * 9.15, 0.02);
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawGoals(proj) {
    for (const s of [-1, 1]) {
      const gx = s * HALF_L;
      const bx = s * (HALF_L + 2.1);
      const gw = GOAL_HALF;
      const gh = GOAL_H;
      const netColor = "rgba(226,240,255,0.42)";
      // 네트
      poly3(proj, [[gx, -gw, 0], [bx, -gw, 0], [bx, -gw, gh], [gx, -gw, gh]], "rgba(255,255,255,0.06)", netColor, 1);
      poly3(proj, [[gx, gw, 0], [bx, gw, 0], [bx, gw, gh], [gx, gw, gh]], "rgba(255,255,255,0.06)", netColor, 1);
      poly3(proj, [[bx, -gw, 0], [bx, gw, 0], [bx, gw, gh], [bx, -gw, gh]], "rgba(255,255,255,0.1)", netColor, 1);
      poly3(proj, [[gx, -gw, gh], [bx, -gw, gh], [bx, gw, gh], [gx, gw, gh]], "rgba(255,255,255,0.05)", netColor, 1);
      for (let i = 1; i < 5; i++) {
        const y = -gw + (gw * 2 * i) / 5;
        line3(proj, [gx, y, 0], [gx, y, gh], "rgba(255,255,255,0.16)", 1);
        line3(proj, [gx, y, gh], [bx, y, gh], "rgba(255,255,255,0.16)", 1);
      }
      for (let i = 1; i < 4; i++) {
        const z = (gh * i) / 4;
        line3(proj, [gx, -gw, z], [bx, -gw, z], "rgba(255,255,255,0.14)", 1);
        line3(proj, [gx, gw, z], [bx, gw, z], "rgba(255,255,255,0.14)", 1);
      }
      // 포스트
      line3(proj, [gx, -gw, 0], [gx, -gw, gh + 0.06], "#ffffff", 3.2);
      line3(proj, [gx, gw, 0], [gx, gw, gh + 0.06], "#ffffff", 3.2);
      line3(proj, [gx, -gw, gh], [gx, gw, gh], "#ffffff", 3.4);
    }
  }

  function rr(x, y, w, h, r) {
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    ctx.beginPath();
    ctx.rect(x, y, w, h);
  }

  function shade(hex, amt) {
    const h = String(hex).replace("#", "");
    const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
    const n = parseInt(full, 16);
    let r = (n >> 16) + amt;
    let g = ((n >> 8) & 255) + amt;
    let b = (n & 255) + amt;
    r = clamp(r, 0, 255);
    g = clamp(g, 0, 255);
    b = clamp(b, 0, 255);
    return `rgb(${r},${g},${b})`;
  }

  function drawPlayer(p, pr) {
    const isMe = p.team === "home";
    const isGK = p.role === "GK";
    const kit = isGK ? (isMe ? game.kits.myGk : game.kits.oppGk) : isMe ? game.kits.my : game.kits.opp;
    const h = clamp(pr.scale * 1.84, 9, 210);
    const sx = pr.sx;
    const sy = pr.sy;
    const spd = clamp((p.moving || 0) / 8, 0, 1);
    const swing = Math.sin(p.anim) * h * (0.045 + 0.115 * spd);
    const bob = Math.abs(Math.cos(p.anim)) * h * 0.014 * spd;
    const hipY = sy - h * 0.47 - bob;
    const shoulderY = sy - h * 0.79 - bob;
    const headR = h * 0.088;
    const headY = sy - h * 0.905 - bob;
    const lean = clamp(p.moving * 0.01, 0, 0.07) * h * p.facing;

    // 그림자
    ctx.fillStyle = "rgba(2, 10, 6, 0.38)";
    ctx.beginPath();
    ctx.ellipse(sx, sy + h * 0.012, h * 0.2, h * 0.055, 0, 0, TAU);
    ctx.fill();

    // 컨트롤 마커
    if (p === game.controlled) {
      ctx.strokeStyle = "rgba(253, 224, 71, 0.95)";
      ctx.lineWidth = Math.max(1.5, h * 0.032);
      ctx.beginPath();
      ctx.ellipse(sx, sy, h * 0.21, h * 0.07, 0, 0, TAU);
      ctx.stroke();
    }

    const leg = (side, phase) => {
      const sw = Math.sin(p.anim + phase) * h * (0.045 + 0.12 * spd) * 1.05;
      const lift = Math.max(0, Math.sin(p.anim + phase)) * h * 0.055 * spd;
      const hip = { x: sx + side * h * 0.055, y: hipY };
      const knee = { x: hip.x + sw * 0.55, y: sy - h * 0.245 - bob - lift * 0.35 };
      const ankle = { x: knee.x + sw * 0.7, y: sy - h * 0.035 - lift };
      return { hip, knee, ankle };
    };
    const arm = (side, phase) => {
      const sw = Math.sin(p.anim + phase + Math.PI) * h * (0.035 + 0.09 * spd) * 0.9;
      const sh = { x: sx + side * h * 0.14 + lean * 0.6, y: shoulderY + h * 0.02 };
      const elbow = { x: sh.x + side * h * 0.045 + sw * 0.2, y: shoulderY + h * 0.135 };
      const hand = { x: elbow.x + sw * 0.6, y: shoulderY + h * 0.27 };
      return { sh, elbow, hand };
    };

    const strokeLimb = (a, b, w, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };

    const skin = p.skin;
    const darkSkin = shade(skin, -26);

    // 뒤쪽 다리 / 팔
    const legB = leg(-1, Math.PI);
    strokeLimb(legB.hip, legB.knee, Math.max(2, h * 0.075), darkSkin);
    strokeLimb(legB.knee, legB.ankle, Math.max(1.8, h * 0.068), shade(kit.socks, -22));
    // 뒤쪽 스터드
    ctx.fillStyle = "#12161d";
    rr(legB.ankle.x - h * 0.035, legB.ankle.y - h * 0.012, h * 0.085, h * 0.032, h * 0.012);
    ctx.fill();

    const armB = arm(-1, Math.PI);
    strokeLimb(armB.sh, armB.elbow, Math.max(1.6, h * 0.052), shade(kit.shirt, -24));
    strokeLimb(armB.elbow, armB.hand, Math.max(1.4, h * 0.042), darkSkin);

    // 반바지
    const shortsTop = hipY - h * 0.075;
    const shortsH = h * 0.13;
    ctx.fillStyle = kit.shorts;
    rr(sx - h * 0.112, shortsTop, h * 0.224, shortsH, h * 0.028);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(sx - h * 0.012, shortsTop, h * 0.024, shortsH);

    // 앞쪽 다리
    const legF = leg(1, 0);
    strokeLimb(legF.hip, legF.knee, Math.max(2, h * 0.078), skin);
    strokeLimb(legF.knee, legF.ankle, Math.max(1.9, h * 0.07), kit.socks);
    ctx.fillStyle = "#161b23";
    rr(legF.ankle.x - h * 0.035, legF.ankle.y - h * 0.012, h * 0.085, h * 0.034, h * 0.012);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.fillRect(legF.ankle.x - h * 0.03, legF.ankle.y + h * 0.016, h * 0.08, Math.max(0.8, h * 0.006));

    // 상체 (저지)
    const grad = ctx.createLinearGradient(sx, shoulderY - h * 0.05, sx, hipY);
    grad.addColorStop(0, shade(kit.shirt, 26));
    grad.addColorStop(0.55, kit.shirt);
    grad.addColorStop(1, shade(kit.shirt, -22));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(sx - h * 0.138 + lean, shoulderY + h * 0.012);
    ctx.quadraticCurveTo(sx - h * 0.16 + lean, shoulderY + h * 0.14, sx - h * 0.107, hipY + h * 0.015);
    ctx.lineTo(sx + h * 0.107, hipY + h * 0.015);
    ctx.quadraticCurveTo(sx + h * 0.16 + lean, shoulderY + h * 0.14, sx + h * 0.138 + lean, shoulderY + h * 0.012);
    ctx.quadraticCurveTo(sx + lean * 0.5, shoulderY - h * 0.048, sx - h * 0.138 + lean, shoulderY + h * 0.012);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(8, 12, 20, 0.32)";
    ctx.lineWidth = Math.max(0.6, h * 0.008);
    ctx.stroke();

    // 유니폼 패턴
    if (h > 18) {
      ctx.save();
      ctx.clip();
      if (kit.shirt2 && kit.shirt2 !== kit.shirt) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = kit.shirt2;
        for (let i = -3; i <= 3; i++) {
          ctx.fillRect(sx + i * h * 0.055 + lean * 0.4, shoulderY - h * 0.06, h * 0.022, hipY - shoulderY + h * 0.08);
        }
        ctx.globalAlpha = 1;
      }
      // 어깨 하이라이트
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.beginPath();
      ctx.ellipse(sx - h * 0.06, shoulderY + h * 0.03, h * 0.085, h * 0.028, -0.25, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // 등번호
    if (h > 15) {
      ctx.fillStyle = kit.num;
      ctx.font = `900 ${Math.max(5, h * 0.185)}px Pretendard, "Malgun Gothic", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(p.num), sx + lean * 0.5, shoulderY + h * 0.155);
    }

    // 앞쪽 팔
    const armF = arm(1, 0);
    strokeLimb(armF.sh, armF.elbow, Math.max(1.7, h * 0.055), kit.shirt);
    strokeLimb(armF.elbow, armF.hand, Math.max(1.4, h * 0.044), skin);

    // 목 & 머리
    ctx.strokeStyle = skin;
    ctx.lineWidth = Math.max(1.4, h * 0.045);
    ctx.beginPath();
    ctx.moveTo(sx + lean * 0.5, shoulderY + h * 0.005);
    ctx.lineTo(sx + lean * 0.5, headY + headR * 0.6);
    ctx.stroke();

    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(sx + lean * 0.5, headY, headR, 0, TAU);
    ctx.fill();

    // 머리카락
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.arc(sx + lean * 0.5, headY - headR * 0.12, headR * 1.02, Math.PI * 1.02, Math.PI * 2.02);
    ctx.fill();
    if (h > 24) {
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.arc(sx + lean * 0.5 + headR * 0.35 * p.facing, headY + headR * 0.15, headR * 0.28, 0, TAU);
      ctx.fill();
    }

    // 주변 선수 이름 (볼 소유자 / 내 선수)
    if ((p === game.controlled || p === game.focus || p === game.ball.owner) && h > 14) {
      const label = shorten(p.name, 8);
      ctx.font = `800 ${Math.max(7, h * 0.135)}px Pretendard, sans-serif`;
      const tw = ctx.measureText(label).width;
      const pad = h * 0.05;
      const bx = sx - tw / 2 - pad;
      const by = headY - headR - h * 0.2;
      ctx.fillStyle = p === game.controlled ? "rgba(180, 132, 0, 0.92)" : "rgba(10, 18, 28, 0.82)";
      rr(bx, by, tw + pad * 2, h * 0.155, h * 0.04);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, sx, by + h * 0.08);
    }

    if (p === game.controlled) {
      const ay = headY - headR - h * 0.25;
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.moveTo(sx, ay + h * 0.055);
      ctx.lineTo(sx - h * 0.042, ay);
      ctx.lineTo(sx + h * 0.042, ay);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawBall(pr, ground) {
    const b = game.ball;
    const r = clamp(ground.scale * 0.42, 2, 14);
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.ellipse(ground.sx, ground.sy, r * 1.15, r * 0.5, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(pr.sx, pr.sy);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.72, "#f1f5f9");
    g.addColorStop(1, "#b9c2cf");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#1f2937";
    for (let i = 0; i < 5; i++) {
      const a = i * (TAU / 5) + b.rot * 0.22;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52, r * 0.2, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.19, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(15,23,42,0.6)";
    ctx.lineWidth = Math.max(0.6, r * 0.09);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawVignette() {
    const W = game.W;
    const H = game.H;
    const rg = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.25, W / 2, H * 0.55, Math.max(W, H) * 0.85);
    rg.addColorStop(0, "rgba(0,0,0,0)");
    rg.addColorStop(1, "rgba(0,0,0,0.46)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }

  function drawScene() {
    if (!game || !ctx || !dom) return;
    const W = game.W;
    const H = game.H;
    ctx.clearRect(0, 0, W, H);
    const proj = makeProj();

    drawSky();
    drawStadium(proj);
    drawPitch(proj);
    drawGoals(proj);

    const items = [];
    for (const p of game.players) {
      items.push({ kind: "player", p, pr: proj(p.x, p.y, 0) });
    }
    const b = game.ball;
    items.push({
      kind: "ball",
      pr: proj(b.x, b.y, b.z + 0.12),
      ground: proj(b.x, b.y, 0),
    });
    items.sort((a, c) => c.pr.depth - a.pr.depth);

    // 볼 트레일
    if (b.trail && b.trail.length > 1) {
      ctx.beginPath();
      b.trail.forEach((t, i) => {
        const tp = proj(t.x, t.y, t.z + 0.1);
        if (i === 0) ctx.moveTo(tp.sx, tp.sy);
        else ctx.lineTo(tp.sx, tp.sy);
      });
      ctx.strokeStyle = "rgba(226, 240, 255, 0.35)";
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    for (const it of items) {
      if (it.pr.depth < 5) continue;
      if (it.kind === "ball") drawBall(it.pr, it.ground);
      else drawPlayer(it.p, it.pr);
    }

    drawVignette();
  }

  /* ─────────────────────────── HUD ─────────────────────────── */
  function updateHUD(force) {
    if (!game || !dom) return;
    const now = game.time;
    if (!force && now - game.lastHud < 0.08) return;
    game.lastHud = now;

    dom.score.textContent = `${game.score.my} : ${game.score.opp}`;
    const minute = game.state === "finished" ? 90 : Math.min(90, Math.floor(game.clock));
    dom.clock.textContent = `${minute}'`;
    dom.half.textContent = game.state === "finished" ? "종료" : game.half === 1 ? "전반" : "후반";

    const c = game.controlled;
    if (c) {
      dom.focusName.textContent = c.name;
      dom.focusNum.textContent = c.num;
      dom.focusPos.textContent = `${c.pos} · OVR ${c.ovr}`;
      dom.stamina.style.width = `${Math.round(c.stamina)}%`;
      dom.stamina.style.background = c.stamina > 55 ? "#34d399" : c.stamina > 30 ? "#fbbf24" : "#f87171";
    }
    if (!game.charging) dom.power.style.width = "0%";

    updateRadar();
  }

  function updatePowerBar() {
    if (!dom) return;
    dom.power.style.width = `${Math.round(game.charge * 100)}%`;
    dom.power.style.background = game.charge > 0.75 ? "#f97316" : "#38bdf8";
  }

  let radarCtx = null;
  function updateRadar() {
    if (!dom) return;
    if (!radarCtx) radarCtx = dom.radar.getContext("2d");
    const rc = radarCtx;
    const W = dom.radar.width;
    const H = dom.radar.height;
    rc.clearRect(0, 0, W, H);
    rc.fillStyle = "rgba(6, 20, 14, 0.72)";
    rc.fillRect(0, 0, W, H);
    const pad = 8;
    const sx = (W - pad * 2) / (HALF_L * 2);
    const sy = (H - pad * 2) / (HALF_W * 2);
    const px = (x) => pad + (x + HALF_L) * sx;
    const py = (y) => H / 2 - y * sy;
    rc.strokeStyle = "rgba(255,255,255,0.35)";
    rc.lineWidth = 1;
    rc.strokeRect(pad, pad, W - pad * 2, H - pad * 2);
    rc.beginPath();
    rc.moveTo(px(0), pad);
    rc.lineTo(px(0), H - pad);
    rc.stroke();
    rc.beginPath();
    rc.arc(px(0), py(0), sy * 9.15, 0, TAU);
    rc.stroke();

    for (const p of game.players) {
      rc.fillStyle = p.team === "home" ? game.kits.my.shirt : game.kits.opp.shirt;
      rc.beginPath();
      rc.arc(px(p.x), py(p.y), p === game.controlled ? 4.2 : 3, 0, TAU);
      rc.fill();
      if (p === game.controlled) {
        rc.strokeStyle = "#fde047";
        rc.lineWidth = 1.6;
        rc.stroke();
      }
    }
    rc.fillStyle = "#fff";
    rc.beginPath();
    rc.arc(px(game.ball.x), py(game.ball.y), 2.4, 0, TAU);
    rc.fill();
  }

  let bannerTimer = null;
  function showBanner(title, sub, seconds) {
    if (!dom) return;
    dom.banner.querySelector("strong").textContent = title;
    dom.banner.querySelector("span").textContent = sub || "";
    dom.banner.classList.add("is-show");
    game.banner.until = game.time + (seconds || 2.2);
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, (seconds || 2.2) * 1000);
  }

  function hideBanner() {
    if (!dom) return;
    dom.banner.classList.remove("is-show");
    if (game) game.banner.until = 0;
  }

  /* ─────────────────────────── 모달 / 결과 ─────────────────────────── */
  function togglePause() {
    if (!game || game.state === "finished") return;
    if (game.paused) closePanel();
    else openPausePanel();
  }

  function openPausePanel() {
    if (!game || game.state === "finished") return;
    game.paused = true;
    dom.panel.innerHTML = `
      <h2>⏸ 일시정지</h2>
      <p>${shorten(game.myName, 14)} ${game.score.my} : ${game.score.opp} ${shorten(game.oppName, 14)} · ${Math.floor(game.clock)}'</p>
      <div class="arc-panel-actions">
        <button type="button" class="arc-btn is-primary" data-panel="resume">▶ 계속 뛰기</button>
        <button type="button" class="arc-btn" data-panel="restart">🔁 처음부터</button>
        <button type="button" class="arc-btn is-ghost" data-panel="quit">✕ 경기 나가기</button>
      </div>
      <div class="arc-panel-help">
        <b>WASD/방향키</b> 이동 · <b>Shift</b> 질주 · <b>Space</b> 패스 · <b>J/X</b> 슛(홀드) · <b>K/C</b> 태클 · <b>Q</b> 선수 전환
      </div>
    `;
    dom.modal.classList.add("is-show");
    dom.panel.querySelectorAll("[data-panel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.panel;
        if (act === "resume") closePanel();
        else if (act === "restart") restartMatch();
        else if (act === "quit") quitMatch();
      });
    });
  }

  function closePanel() {
    if (!game) return;
    game.paused = false;
    dom.modal.classList.remove("is-show");
  }

  function restartMatch() {
    const cfg = game.cfg;
    closeOverlay();
    open(cfg);
  }

  function quitMatch() {
    const cfg = game.cfg;
    closeOverlay();
    if (cfg.onCancel) cfg.onCancel();
  }

  function buildResult() {
    const my = game.score.my;
    const opp = game.score.opp;
    const homeScore = game.mySide === "away" ? opp : my;
    const awayScore = game.mySide === "away" ? my : opp;
    const focus = game.focus;
    const totalPoss = Math.max(1, game.possession.home + game.possession.away);
    const ratingBase = 6.1 + (my > opp ? 0.45 : my === opp ? 0.12 : -0.25);
    const focusRating = clamp(
      ratingBase +
        (focus ? focus.goals * 1.15 + focus.shots * 0.05 + focus.tackles * 0.06 + focus.completed * 0.012 : 0),
      4.6,
      10
    );
    return {
      myScore: my,
      oppScore: opp,
      homeScore,
      awayScore,
      goals: game.goals.slice(),
      events: game.events.slice(-12),
      mySide: game.mySide,
      stats: {
        shotsMy: game.stats.shotsMy,
        shotsOpp: game.stats.shotsOpp,
        onTargetMy: game.stats.onTargetMy,
        onTargetOpp: game.stats.onTargetOpp,
        passesMy: game.stats.passesMy,
        completedMy: game.stats.completedMy,
        tacklesMy: game.stats.tackles,
        savesMy: game.stats.savesMy,
        possessionMy: Math.round((game.possession.home / totalPoss) * 100),
      },
      focusGoals: focus ? focus.goals : 0,
      focusStats: focus
        ? { goals: focus.goals, shots: focus.shots, passes: focus.passes, completed: focus.completed, tackles: focus.tackles }
        : null,
      rating: Math.round(focusRating * 10) / 10,
      minutes: 90,
    };
  }

  function finishMatch() {
    if (game.state === "finished") return;
    game.state = "finished";
    game.paused = false;
    game.ball.owner = null;
    const res = buildResult();
    game.result = res;
    const totalPoss = Math.max(1, game.possession.home + game.possession.away);
    const poss = Math.round((game.possession.home / totalPoss) * 100);

    dom.panel.innerHTML = `
      <h2>경기 종료</h2>
      <div class="arc-final">
        <div><b>${shorten(game.myName, 12)}</b></div>
        <strong>${res.myScore} : ${res.oppScore}</strong>
        <div><b>${shorten(game.oppName, 12)}</b></div>
      </div>
      <div class="arc-final-grid">
        <div><span>점유율</span><b>${poss}%</b></div>
        <div><span>슈팅</span><b>${res.stats.shotsMy} / ${res.stats.shotsOpp}</b></div>
        <div><span>유효 슈팅</span><b>${res.stats.onTargetMy} / ${res.stats.onTargetOpp}</b></div>
        <div><span>패스 성공</span><b>${res.stats.completedMy} / ${res.stats.passesMy}</b></div>
        <div><span>태클</span><b>${res.stats.tacklesMy}</b></div>
        <div><span>${game.focus ? "내 선수 평점" : "팀 평점"}</span><b>${res.rating.toFixed(1)}</b></div>
      </div>
      ${
        game.goals.length
          ? `<div class="arc-goal-list">${game.goals
              .map(
                (g) =>
                  `<div class="${g.team === "my" ? "is-my" : "is-opp"}"><b>${g.minute}'</b> ${g.ownGoal ? "자책골" : ""} ${g.name}</div>`
              )
              .join("")}</div>`
          : ""
      }
      <div class="arc-panel-actions">
        <button type="button" class="arc-btn is-primary" data-panel="apply">✅ 결과 반영</button>
        <button type="button" class="arc-btn" data-panel="restart">🔁 다시 뛰기</button>
      </div>
    `;
    dom.modal.classList.add("is-show");
    dom.panel.querySelectorAll("[data-panel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.panel;
        if (act === "restart") {
          restartMatch();
          return;
        }
        applyResult();
      });
    });
    updateRadar();
  }

  function applyResult() {
    if (!game || !game.result || game.applied) return;
    game.applied = true;
    const res = game.result;
    const cb = game.cfg.onFinish;
    closeOverlay();
    if (cb) {
      try {
        cb(res);
      } catch (err) {
        console.error("[arcade] onFinish error", err);
      }
    }
  }

  /* ─────────────────────────── 생명주기 ─────────────────────────── */
  function open(cfg) {
    if (game) closeOverlay();
    game = buildGame(cfg);
    buildDOM();
    bindInput();
    resetPositions(game, "home");
    game.controlled = game.mode === "player" && game.focus ? game.focus : game.ball.owner || game.players[9];
    lastTs = 0;
    const loop = (ts) => {
      if (!game) return;
      if (!lastTs) lastTs = ts;
      // 프레임이 끊기는 환경에서도 실제 시간만큼 경기가 진행되도록 서브스텝으로 나눠 계산한다.
      const frameDt = clamp((ts - lastTs) / 1000, 0.001, 0.5);
      lastTs = ts;
      const steps = Math.min(10, Math.max(1, Math.ceil(frameDt / 0.05)));
      const dt = frameDt / steps;
      for (let i = 0; i < steps; i++) update(dt);
      drawScene();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    updateHUD(true);
    showBanner(game.competition, `${shorten(game.myName, 12)} vs ${shorten(game.oppName, 12)}`, 2.2);
  }

  function closeOverlay() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    clearTimeout(bannerTimer);
    unbindInput();
    window.removeEventListener("resize", resizeCanvas);
    if (dom && dom.overlay && dom.overlay.parentNode) dom.overlay.remove();
    document.body.classList.remove("is-arcade-open");
    dom = null;
    ctx = null;
    radarCtx = null;
    game = null;
  }

  /* ─────────────────────────── 선수 모드 연동 ─────────────────────────── */
  function careerToast(msg) {
    const bridge = window.__KICKRU_BRIDGE__;
    try {
      if (bridge?.notify) {
        bridge.notify(msg);
        return;
      }
    } catch (e) {}
    let el = document.getElementById("arc-career-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "arc-career-toast";
      el.className = "arc-career-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("is-show");
    clearTimeout(careerToast._t);
    careerToast._t = setTimeout(() => el.classList.remove("is-show"), 3200);
  }

  function careerOvr(life) {
    const bridge = window.__KICKRU_BRIDGE__;
    const p = life?.core?.player;
    if (!p) return 68;
    try {
      if (bridge?.r5?.overall) return clamp(Math.round(bridge.r5.overall(p)), 40, 99);
      if (window.__KICKRU_EDITOR__?.calcOvr) return clamp(Math.round(window.__KICKRU_EDITOR__.calcOvr(p)), 40, 99);
    } catch (e) {}
    const a = p.attributes || {};
    const vals = Object.values(a).filter((v) => typeof v === "number");
    if (vals.length) return clamp(Math.round(vals.reduce((s, v) => s + v, 0) / vals.length), 40, 99);
    return 68;
  }

  function buildCareerLineup(life, player, ovr) {
    const strength = clamp(ovr - 2, 52, 90);
    const names = [];
    for (let i = 0; i < 11; i++) {
      names.push(
        i % 4 === 3
          ? pickOne(MATE_INTL)
          : `${pickOne(MATE_FIRST)}${pickOne(MATE_LAST)}`
      );
    }
    const lineup = SLOTS.map((slot, i) => ({
      name: names[i],
      pos: slot.pos,
      ovr: clamp(Math.round(strength + rand(-6, 5)), 45, 92),
      stamina: 100,
      playerId: null,
    }));
    const focusIdx = lineup.findIndex((p) => p.pos === (player.position || "ST"));
    const idx = focusIdx >= 0 ? focusIdx : 9;
    lineup[idx] = {
      name: player.name || "내 선수",
      pos: player.position || "ST",
      ovr,
      stamina: 100,
      playerId: "focus",
    };
    return { lineup, idx };
  }

  function hashString(s) {
    let h = 0;
    const str = String(s || "club");
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return h;
  }

  function applyCareerResult(life, res) {
    const bridge = window.__KICKRU_BRIDGE__;
    try {
      if (!bridge?.setLife) {
        careerToast("직접 경기 결과가 저장되지 않았습니다. 로컬 앱에서 실행해 주세요.");
        return;
      }
      const next = typeof structuredClone === "function" ? structuredClone(life) : JSON.parse(JSON.stringify(life));
      const s = next.core?.stats;
      if (s) {
        const add = (k, v) => {
          if (typeof s[k] === "number") s[k] = Math.max(0, s[k] + v);
          else s[k] = Math.max(0, v);
        };
        add("apps", 1);
        add("starts", 1);
        add("minutes", res.minutes || 90);
        add("goals", res.focusGoals || 0);
        add("shots", res.focusStats?.shots || 0);
        add("onTarget", 0);
        add("passes", res.focusStats?.passes || 0);
        add("completed", res.focusStats?.completed || 0);
        add("tackles", res.focusStats?.tackles || 0);
        add("ratingSum", res.rating || 6);
      }
      bridge.setLife(next);
      const winTxt = res.myScore > res.oppScore ? "승리" : res.myScore === res.oppScore ? "무승부" : "패배";
      careerToast(
        `🎮 직접 뛴 경기 결과 반영! ${res.myScore} : ${res.oppScore} ${winTxt} · 평점 ${res.rating.toFixed(1)}`
      );
    } catch (err) {
      console.error("[arcade] career result error", err);
      careerToast("경기 결과 반영 중 오류가 발생했습니다.");
    }
  }

  function openCareerMatch() {
    const bridge = window.__KICKRU_BRIDGE__;
    const life = bridge?.life;
    const player = life?.core?.player;
    if (!player) {
      careerToast("먼저 선수 커리어를 시작해 주세요!");
      return;
    }
    const clubId = life?.core?.clubId;
    const club = clubId && bridge?.r6?.clubMap ? bridge.r6.clubMap[clubId] : null;
    if (!club) {
      careerToast("프로 구단 소속 선수만 직접 경기를 뛸 수 있어요. 데뷔 후 이용해 주세요!");
      return;
    }

    const ovr = careerOvr(life);
    const { lineup, idx } = buildCareerLineup(life, player, ovr);

    const pool = (bridge.r6?.clubs || []).filter(
      (c) => c.id !== club.id && !c.isNational && Math.abs((c.strength || 70) - (club.strength || 70)) <= 8
    );
    const opp = pool.length ? pickOne(pool) : null;
    const seed = hashString(club.id);
    const myKit = KIT_PALETTE[seed % KIT_PALETTE.length];
    const oppKit = KIT_PALETTE[(seed + 1 + (seed % 3)) % KIT_PALETTE.length];

    const leagueName = bridge.r6?.leagueMap?.[life.core.leagueId]?.name || "리그";
    open({
      mode: "player",
      competition: `${leagueName} · 직접 플레이`,
      myName: club.localName || "우리 팀",
      oppName: opp?.localName || "상대 팀",
      mySide: "home",
      myPlayers: lineup,
      myStrength: club.strength || ovr,
      oppStrength: opp?.strength || club.strength || ovr,
      myColors: myKit,
      oppColors: oppKit,
      colorSeed: 0,
      focusName: lineup[idx].name,
      focusPosition: lineup[idx].pos,
      focusOvr: ovr,
      focusPlayerId: "focus",
      onFinish: (res) => applyCareerResult(life, res),
      onCancel: () => careerToast("직접 경기를 취소했습니다."),
    });
  }

  function mountCareerFab() {
    if (!document.body) return;
    const bridge = window.__KICKRU_BRIDGE__;
    const hasCareer = !!(bridge?.life?.core?.player && bridge?.life?.core?.clubId);
    let fab = document.getElementById("arc-career-fab");
    if (!hasCareer) {
      if (fab) fab.remove();
      return;
    }
    if (!fab) {
      fab = document.createElement("button");
      fab.type = "button";
      fab.id = "arc-career-fab";
      fab.className = "arc-career-fab";
      fab.innerHTML = "🎮<span>직접 뛰기</span>";
      fab.title = "내 선수로 직접 경기를 뛰어보세요";
      fab.addEventListener("click", openCareerMatch);
      document.body.appendChild(fab);
    }
    const inManager = document.body.classList.contains("is-manager-mode");
    const overlayOpen = !!document.getElementById("arc-overlay");
    fab.style.display = inManager || overlayOpen ? "none" : "inline-flex";
  }

  function startFabWatcher() {
    if (fabTimer) return;
    const tick = () => {
      mountCareerFab();
      if (game) {
        const fab = document.getElementById("arc-career-fab");
        if (fab) fab.style.display = "none";
      }
    };
    tick();
    fabTimer = setInterval(tick, 1200);
    if (document.body) {
      const observer = new MutationObserver(() => mountCareerFab());
      observer.observe(document.body, { childList: true, subtree: false, attributes: true, attributeFilter: ["class"] });
    }
  }

  /* ─────────────────────────── 공개 API ─────────────────────────── */
  window.__KICKRU_ARCADE__ = {
    open,
    close: closeOverlay,
    openCareerMatch,
    isOpen: () => !!game,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startFabWatcher);
  } else {
    startFabWatcher();
  }
})();
