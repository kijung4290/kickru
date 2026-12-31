/*
 * 벤치에서 발롱까지 · 직접 플레이 매치 엔진 (arcade)
 * 선수 키우기 / 팀 키우기에서 사용자가 직접 경기에 개입할 수 있는
 * FIFA · 위닝일레븐 스타일의 3D 축구 경기 화면 + 조작 엔진입니다.
 */
(function () {
  "use strict";
  // 고정 데이터는 arcade-data.js에 있다.
  const { gaitCycleLen, HALF_L, HALF_W, GOAL_HALF, GOAL_H, MATCH_LENGTHS, GRAVITY, ROLL_C, ROLL_K, LAYOUTS, COMMON_KEYS, CAMERA_VIEWS, PASS_ACTIONS, TAU, SKIN_TONES, HAIR_COLORS, SLOTS, MATE_FIRST, MATE_LAST, MATE_INTL, KIT_PALETTE, DIFFS, TAP_TIME, TAP_TIMES, KICK_DURATION, SKILLS, RELEASE_SKILLS, HEAD_HEIGHT, SET_NAMES, REPLAY_FIELDS, COMM_RULES, DRILLS } = window.KickruArcadeData;
  // 특성·컨디션·승부차기·컵·도전 과제의 규칙 계산은 arcade-modes.js에 있다.
  const Modes = window.KickruArcadeModes;

  /* ─────────────────────────── 기본 상수 ─────────────────────────── */
  const LENGTH_STORE = "kickru-arcade-length";
  const MODEL_STORE = "kickru-arcade-model"; // 선수 모형: 실사(기본) / 가벼운
  const LAYOUT_STORE = "kickru-arcade-layout";

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // 공격 방향(+1 = +x 쪽 골문 공격). 홈은 전반에 +x 쪽을 공격하고, 후반에는 진영을 바꾼다.
  const dirOf = (team) => (team === "home" ? 1 : -1) * (game?.sideSign || 1);
  const teamAttacking = (sign) => (dirOf("home") === sign ? "home" : "away");
  const goalXOf = (team) => dirOf(team) * HALF_L; // 그 팀이 공격하는 골라인 x
  const otherTeam = (team) => (team === "home" ? "away" : "home");
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];





  /* ─────────────────────────── 모듈 상태 ─────────────────────────── */
  let game = null;
  let dom = null;
  let ctx = null;
  let stadium = null;
  let rafId = null;
  let lastTs = 0;
  const pressed = new Set(); // 지금 눌린 물리 키(e.code)
  const touchInput = { x: 0, y: 0, active: false };
  let fabTimer = null;
  let layoutId = loadLayout();

  const DIFF_STORE = "kickru-arcade-difficulty";
  function loadDifficulty() {
    try { const v = Number(localStorage.getItem(DIFF_STORE)); if (v >= 0 && v <= 2 && localStorage.getItem(DIFF_STORE) !== null) return v; } catch (e) {}
    return 1;
  }
  const diff = () => DIFFS[game?.difficulty ?? 1];
  const aiMul = (p, key) => (p.team === "away" ? diff()[key] : key === "tackle" || key === "gk" ? 0 : 1);

  // 소리 효과(sound.js)와 해설 음성(브라우저 내장 한국어 음성)
  const sfx = (type, ...a) => window.KickruSound?.play(type, ...a);
  const VOICE_STORE = "kickru-arcade-voice", WEATHER_STORE = "kickru-arcade-weather", TIME_STORE = "kickru-arcade-time";
  const loadPref = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch (e) { return fallback; } };
  const savePref = (key, v) => { try { localStorage.setItem(key, v); } catch (e) {} };
  let lastVoiceAt = -9;
  function speak(text, prio) {
    if (!game || game.voice !== "on" || !window.speechSynthesis) return;
    // 너무 자주 읽지 않는다: 중요한 말(우선순위 2 이상)이거나 3초가 지났을 때만
    if (prio < 2 && game.time - lastVoiceAt < 3) return;
    const clean = text.replace(/[\u{1F000}-\u{1FFFF}\u2600-\u27BF]/gu, "").replace(/\(.*?\)/g, "").trim();
    if (!clean) return;
    try {
      if (prio >= 3 || window.speechSynthesis.speaking && prio >= 2) window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = "ko-KR"; u.rate = 1.12; u.pitch = 1; u.volume = 0.95;
      const ko = window.speechSynthesis.getVoices().find((v) => v.lang && v.lang.startsWith("ko"));
      if (ko) u.voice = ko;
      window.speechSynthesis.speak(u);
      lastVoiceAt = game.time;
    } catch (e) {}
  }

  function loadSkinnedPref() {
    try { return localStorage.getItem(MODEL_STORE) !== "light"; } catch (e) { return true; }
  }

  function loadMatchLength() {
    try {
      const v = Number(localStorage.getItem(LENGTH_STORE));
      if (MATCH_LENGTHS.some(([sec]) => sec === v)) return v;
    } catch (e) {}
    return 360;
  }

  function loadLayout() {
    try {
      const saved = localStorage.getItem(LAYOUT_STORE);
      if (LAYOUTS[saved]) return saved;
    } catch (e) {}
    return "fc";
  }

  function actionOf(code) {
    return LAYOUTS[layoutId].keys[code] || COMMON_KEYS[code] || null;
  }

  const touchHeld = new Set(); // 터치 화면에서 누르고 있는 보조 버튼 (감아차기·Q·버티기)
  function held(action) {
    if (touchHeld.has(action) || padHeld.has(action)) return true;
    for (const code of pressed) if (actionOf(code) === action) return true;
    return false;
  }

  // 2D 화면(WebGL 없음)은 시점이 하나뿐이라 V 안내를 뺀다.
  const controlsHelp = () => {
    let help = LAYOUTS[layoutId].help;
    // 선수 모드는 다른 선수로 바꾸지 않고 동료에게 압박을 요청한다.
    if (game?.mode === "player") help = help.replace(/([SJ]) 선수 변경/, "$1 동료 압박 요청");
    return game && !stadium ? help.replace(" · <b>V</b> 시점 바꾸기", "") : help;
  };
  const hintHtml = () => `${controlsHelp()} · <b>Esc</b> 일시정지 (조작 방식 바꾸기)`;

  const shorten = (s, n) => (String(s || "").length > n ? String(s).slice(0, n - 1) + "…" : String(s || ""));

  /* ─────────────────────────── 게임 데이터 구성 ─────────────────────────── */
  function slotForPos(pos) {
    const exact = SLOTS.findIndex(slot => slot.pos === pos);
    if (exact >= 0) return exact;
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
        shape: s?.shape,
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
      role: info.shape?.role || slot.role,
      pos: info.pos || slot.pos,
      name: info.name,
      num: idx + 1,
      ovr: info.ovr,
      stamina: info.stamina,
      baseX: info.shape?.x ?? slot.x,
      baseY: info.shape?.y ?? slot.y,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      facing: dirOf(team),
      heading: (dirOf(team) > 0 ? 0 : Math.PI),
      stride: Math.random() * TAU,
      anim: Math.random() * TAU,
      lean: 0,
      acceleration: 0,
      kick: 0,
      tackle: 0,
      moving: 0,
      skin: isFocus ? "#eec49c" : SKIN_TONES[(idx * 5 + (team === "home" ? 1 : 4)) % SKIN_TONES.length],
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
      foot: (idx * 7 + (team === "home" ? 3 : 1)) % 5 === 0 ? 1 : -1,
      jockey: 0,
      diveDir: 1,
      cheer: null,
      // 동작 타이머(초): 점프·헤딩·가슴 트래핑·오버헤드킥·넘어짐
      jump: 0, jumpTop: 0, header: 0, chest: 0, bicycle: 0, fall: 0, fallDur: 1, kickHigh: 0,
      colors,
    };
  }

  // 특성·컨디션·체력을 입힌다. 교체로 들어온 선수도 같은 함수를 쓴다.
  function preparePlayer(p, always = false) {
    p.trait = Modes.traitFor(p.name, p.role, p.ovr, always);
    p.cond = Modes.rollCondition();
    p.baseOvr = p.ovr;
    p.ovr = clamp(p.ovr + p.cond.ovr, 40, 99);
    p.energy = p.stamina; // 경기 내내 줄어드는 체력 (stamina는 질주할 때 쓰고 다시 차는 힘)
    p.baseSpeed = (5.7 + (p.baseOvr - 50) * 0.042) * (p.trait === "speedster" ? 1.05 : 1) * (1 + p.cond.ovr * 0.006);
    p.speed = p.baseSpeed;
    p.pace = 1; // 지쳐서 느려진 비율 (updateEnergy)
    return p;
  }
  const has = (p, trait) => p?.trait === trait;
  // 골문을 지키는 선수: 골키퍼, 또는 골키퍼가 퇴장당한 팀에서 승부차기 때 대신 선 선수
  const isKeeper = (p) => p.role === "GK" || p === game.shootout?.keeper;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // 지친 정도 0~1: 체력 60 아래부터 느려지고 슛이 흔들린다.
  const tiredness = (p) => clamp((60 - (p.energy ?? 100)) / 60, 0, 1);

  // 후보 5명: 감독 모드는 실제 명단(cfg.myBench), 없으면 만들어 채운다.
  function buildBench(list, strength, start) {
    const src = Array.isArray(list) ? list.slice(0, 9) : ["GK", "CB", "CM", "RW", "ST"].map((pos) => ({ pos, ovr: (strength || 72) + rand(-6, 1) }));
    return src.map((s, i) => ({
      name: s.name || `${pickOne(MATE_FIRST)}${pickOne(MATE_LAST)}`,
      pos: s.pos || "CM",
      role: SLOTS[slotForPos(s.pos)].role,
      ovr: clamp(Math.round(Number(s.ovr) || strength || 72), 40, 99),
      stamina: clamp(Math.round(Number(s.stamina) || 100), 25, 100),
      playerId: s.playerId || null,
      num: start + i,
      skin: SKIN_TONES[(start + i * 5) % SKIN_TONES.length],
      hair: HAIR_COLORS[(start + i * 3) % HAIR_COLORS.length],
    }));
  }

  function buildGame(cfg) {
    const mySide = cfg.mySide === "away" ? "away" : "home";
    const startMy = clamp(Number(cfg.startScore?.my) || 0, 0, 40);
    const startOpp = clamp(Number(cfg.startScore?.opp) || 0, 0, 40);
    const startMinute = clamp(Number(cfg.startMinute) || 0, 0, 89.99);

    const myColors = Object.assign({}, KIT_PALETTE[(cfg.colorSeed || 0) % KIT_PALETTE.length], cfg.myColors || {});
    const oppColors = Object.assign({}, KIT_PALETTE[((cfg.colorSeed || 0) + 1) % KIT_PALETTE.length], cfg.oppColors || {});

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
    for (const p of players) preparePlayer(p, p.isFocus);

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
      tactic: 0,
      cameraView: cfg.mode === "player" ? "close" : "wide",
      ball: {
        x: 0, y: 0, z: 0.11,
        vx: 0, vy: 0, vz: 0,
        owner: null,
        lastTouch: null,
        noPickup: 0,
        passFrom: null,
        passTarget: null,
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
      support: null,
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
      passCharge: null,   // { key, type, start, power } 패스 키를 누르고 있는 동안
      passPreview: null,  // 지금 놓으면 받을 동료
      nextPreview: 0,
      viewForward: { x: 0, y: 1 }, // 화면 위쪽이 가리키는 경기장 방향
      netHit: null,       // 골망 출렁임 { side, y, z, t }
      sideSign: 1,        // 후반에 -1로 바꿔 진영 교체
      matchSeconds: loadMatchLength(),
      useSkinned: loadSkinnedPref(),
      difficulty: loadDifficulty(),
      voice: loadPref(VOICE_STORE, "on"),
      weather: loadPref(WEATHER_STORE, "clear"),   // clear | rain
      timeOfDay: loadPref(TIME_STORE, "day"),       // day | night
      bench: { home: buildBench(cfg.myBench, cfg.myStrength, 12), away: buildBench(null, cfg.oppStrength, 12) },
      subsLeft: { home: clamp(Number(cfg.subsLeft ?? 5), 0, 5), away: 5 },
      subs: [],           // 교체 기록 { team, outId, inId, out, in, minute }
      subbedOff: [],      // 교체로 나간 선수의 기록 (평점용)
      autoSubAt: { home: 0, away: 0 },
      knockout: !!cfg.knockout, // 무승부면 연장전·승부차기로 승부를 가린다
      shootout: null,     // 승부차기 진행 상태
      pens: null,         // 승부차기 결과 { my, opp }
      sweet: null,        // 타이밍 슛 구간 { from, to }
      keeperCall: 0,      // 골키퍼 호출이 끝나는 시각
      missions: cfg.practice || cfg.shootoutOnly ? [] : Modes.pickMissions(),
      tally: { first: null, assisted: 0, timed: 0, curl: 0, header: 0, long: 0, skills: 0 }, // 도전 과제용 우리 팀 기록
      ballColor: Modes.ball().color,
      highlights: [],     // 골 장면 다시보기 (경기 뒤 하이라이트)
      runCalls: {},       // 팀별 침투 요청 {at, until}
      advantage: null,    // 어드밴티지 진행 중 {team, fouler, spot, start, until}
      sentOff: [],        // 퇴장당한 선수 (경기장에서 빠짐)
      passStreak: { home: 0, away: 0 },
      replayBuf: [],      // 최근 6초 기록 (골 리플레이용)
      replay: null,
      introT: 0,
      comm: { until: 0, prio: 0, seen: 0 },
      stoppage: { 1: 0, 2: 0, 3: 0, 4: 0 }, // 전·후반 중단 시간(분): 골·반칙·세트피스로 쌓여 추가시간이 된다
      added: null,        // 이번 하프의 추가시간(분), 45·90분에 정해진다
      setPiece: null,
      cam:{ x: 0, y: -95, z: 34, lx: 0, ly: 2.5, lz: 1.4 },
      banner: { text: "", sub: "", until: 0 },
      result: null,
      applied: false,
      lastHud: 0,
    };

    g.officials = [createOfficial("REF", 0), createOfficial("AR", 1), createOfficial("AR", -1)];
    resetPositions(g, "home");
    return g;
  }

  // 심판: 주심은 공과 대각선으로 12m쯤 떨어져 따라가고, 부심은 양쪽 터치라인에서 오프사이드 라인을 따라간다.
  function createOfficial(role, side) {
    return {
      id: `ref-${role}-${side}`, team: "ref", role, side, slotIdx: 30 + side, num: "", name: "",
      x: 0, y: 0, vx: 0, vy: 0, heading: Math.PI / 2, facing: 1, stride: 0, anim: 0, lean: 0, acceleration: 0,
      kick: 0, tackle: 0, moving: 0, slide: 0, stun: 0, dive: 0, speed: role === "REF" ? 6.4 : 6.8, ovr: 70,
      skin: SKIN_TONES[(side + 3) % SKIN_TONES.length], hair: HAIR_COLORS[(side + 4) % HAIR_COLORS.length],
      foot: -1, jockey: 0, jump: 0, header: 0, chest: 0, bicycle: 0, fall: 0, fallDur: 1, kickHigh: 0,
      colors: { shirt: "#111827", shirt2: "#facc15", shorts: "#0b0f17", socks: "#111827", num: "#facc15" },
    };
  }

  function placeOfficials(g) {
    for (const o of g.officials || []) {
      o.x = o.role === "REF" ? -6 : o.side * 18;
      o.y = o.role === "REF" ? 10 : o.side * (HALF_W + 1.3);
      o.vx = o.vy = 0;
      o.heading = o.role === "REF" ? Math.PI / 2 : -o.side * Math.PI / 2;
    }
  }

  function updateOfficials(dt) {
    const b = game.ball;
    for (const o of game.officials || []) {
      let tx, ty;
      if (o.role === "REF") {
        tx = clamp(b.x * 0.85 - 4, -42, 42);
        ty = clamp(b.y + (b.y < 8 ? 11 : -11), -27, 27); // 카메라(가까운 쪽)를 가리지 않게 공 너머에 선다
      } else {
        // 부심: 오른쪽(+x) 절반은 먼 쪽 터치라인, 왼쪽 절반은 가까운 쪽 터치라인을 맡는다.
        const line = o.side > 0 ? Math.max(b.x, offsideLine(teamAttacking(1))) : Math.min(b.x, offsideLine(teamAttacking(-1)));
        tx = o.side > 0 ? clamp(line, 0, HALF_L) : clamp(line, -HALF_L, 0);
        ty = o.side * (HALF_W + 1.3);
      }
      const d = Math.hypot(tx - o.x, ty - o.y);
      if (d < 0.8) o.settled = true;
      else if (d > 3) o.settled = false;
      const v = o.settled ? { vx: 0, vy: 0 } : seekVelocity(o, tx, ty, o.speed, 0.8);
      advancePlayer(o, v.vx, v.vy, dt, Math.atan2(b.y - o.y, b.x - o.x));
    }
  }

  function anchorOf(p, ball, tactic = 0) {
    const dir = dirOf(p.team);
    const push = clamp(ball.x * dir, -46, 46);
    let ax;
    if (p.role === "GK") {
      ax = -46.6;
    } else {
      ax = clamp(p.baseX + push * 0.5 + tactic * 7, -47, 33);
    }
    const ay = clamp(p.baseY * (1 + tactic * 0.16) + ball.y * 0.22, -30.5, 30.5);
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
    ball.passFrom = ball.passTarget = null;
    ball.spin = 0;
    ball.chip = false;
    g.charging = false;
    g.passCharge = g.passPreview = null;
    g.queued = null;
    g.callPressUntil = 0;
    g.switchSkip = [];
    g.receiveInput = null;
    for (const p of g.players) {
      const a = anchorOf(p, ball);
      p.x = a.x;
      p.y = a.y;
      p.vx = p.vy = 0;
      p.heading = (dirOf(p.team) > 0 ? 0 : Math.PI);
      p.facing = dirOf(p.team);
      p.moving = p.lean = p.acceleration = p.kick = p.tackle = p.slide = p.dive = p.stun = 0;
      p.jockey = 0;
      p.cheer = null;
      p.skill = null;
      p.burstUntil = 0;
      p.idle = 0;
      p.settled = false;
      p.backward = 0;
      p.jump = p.header = p.chest = p.bicycle = p.fall = 0;
      p.windup = 0;
      p.windupAction = null;
      p.kickAnim = 0;
      p.tapT = 0;
      p.shielding = false;
      p.highSave = null;
      p.diveFly = null;
      p.strafe = false;
      p.holding = false;
    }
    placeOfficials(g);
    const starter =
      (g.focus?.team === teamWithBall && g.focus.role === "ATT" ? g.focus : null) ||
      g.players.find((p) => p.team === teamWithBall && p.role === "ATT") ||
      g.players.find((p) => p.team === teamWithBall && p.role === "MID") ||
      g.players.find((p) => p.team === teamWithBall);
    if (starter) {
      starter.x = -1.1 * (dirOf(teamWithBall));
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
        <canvas id="arc-stadium" aria-label="3D 축구 경기장"></canvas>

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
            <button type="button" class="arc-mini" id="arc-camera"></button>
            ${game.mode === "manager" ? '<button type="button" class="arc-mini" id="arc-tactic" title="수비 · 균형 · 공격 전술 전환">전술 · 균형</button>' : ""}
            <button type="button" class="arc-mini" id="arc-speed">1x</button>
            ${document.fullscreenEnabled ? '<button type="button" class="arc-mini" id="arc-full" title="전체 화면 (F)" aria-label="전체 화면">⛶</button>' : ""}
            <button type="button" class="arc-mini" id="arc-pause">⏸</button>
            <button type="button" class="arc-mini arc-exit" id="arc-exit">✕</button>
          </div>
        </div>

        <div class="arc-pens" id="arc-pens" hidden></div>
        <div class="arc-banner" id="arc-banner"><strong></strong><span></span></div>
        <div class="arc-comm" id="arc-comm" aria-live="polite"></div>

        <div class="arc-tag" id="arc-tag" hidden>
          <b id="arc-tag-name"></b>
          <span class="arc-tag-gauge"><i id="arc-tag-fill"></i><em id="arc-tag-sweet" hidden></em></span>
        </div>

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
          ${hintHtml()}
        </div>

        <div class="arc-touch" id="arc-touch">
          <div class="arc-pad" id="arc-pad"><span class="arc-stick" id="arc-stick"></span></div>
          <div class="arc-touch-actions">
            <button type="button" class="arc-tbtn is-lob" data-arc-act="lob">로빙</button>
            <button type="button" class="arc-tbtn is-through" data-arc-act="through">스루</button>
            <button type="button" class="arc-tbtn is-shoot" data-arc-act="shoot">슛</button>
            <button type="button" class="arc-tbtn is-pass" data-arc-act="pass">${game.mode === "player" ? "패스/요청" : "패스"}</button>
            <button type="button" class="arc-tbtn is-tackle" data-arc-act="tackle">태클</button>
            <button type="button" class="arc-tbtn is-switch" data-arc-act="switch">${game.mode === "player" ? "압박 요청" : "전환"}</button>
            <button type="button" class="arc-tbtn is-mod" data-arc-hold="finesse" title="누른 채 슛 = 감아차기 (Q와 함께 = 파워 슛)">감아</button>
            <button type="button" class="arc-tbtn is-mod" data-arc-hold="mod" title="공격 중 = 침투 요청, 누른 채 슛 = 칩슛">Q 침투</button>
            <button type="button" class="arc-tbtn is-mod" data-arc-hold="protect" title="공격 = 볼 보호, 수비 = 버티기">버티기</button>
            <button type="button" class="arc-tbtn is-skill" data-arc-act="skill">개인기</button>
            <button type="button" class="arc-tbtn is-knock" data-arc-act="knock">치고 달리기</button>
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
      cameraBtn: overlay.querySelector("#arc-camera"),
      tag: overlay.querySelector("#arc-tag"),
      comm: overlay.querySelector("#arc-comm"),
      tagName: overlay.querySelector("#arc-tag-name"),
      tagFill: overlay.querySelector("#arc-tag-fill"),
      tagSweet: overlay.querySelector("#arc-tag-sweet"),
      pens: overlay.querySelector("#arc-pens"),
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
    const surface = overlay.querySelector("#arc-stadium");
    const useCanvas = () => {
      stadium?.dispose();
      stadium = null;
      surface.hidden = true;
      dom.cameraBtn.hidden = true;
      dom.canvas.hidden = false;
      setCameraView(game.mode === "player" ? "close" : "wide");
      dom.hint.innerHTML = hintHtml();
    };
    try {
      stadium = window.KickruStadium.create(surface, game);
      dom.canvas.hidden = true;
      surface.addEventListener("webglcontextlost", () => {
        if (dom?.overlay === overlay && stadium) useCanvas();
      }, { once: true });
      setCameraView(game.cameraView);
      dom.cameraBtn.onclick = cycleCamera;
    } catch (error) {
      console.warn("[kickru] 3D 경기장 초기화 실패", error);
      useCanvas();
    }
    dom.hint.innerHTML = hintHtml(); // 3D 생성 성공 여부에 맞춰 V 안내를 다시 그린다.
    const tacticButton = overlay.querySelector("#arc-tactic");
    if (tacticButton) tacticButton.onclick = () => {
      if (game.state !== "play" || game.paused) return;
      setTactic(game.tactic === 1 ? -1 : game.tactic + 1);
    };
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    dom.overlay.addEventListener("contextmenu", (e) => e.preventDefault());
    bindDOMEvents();
    setTimeout(() => overlay.querySelector("#arc-hint")?.classList.add("is-faded"), 9000);
  }

  function resizeCanvas() {
    if (!game || !dom) return;
    const rect = dom.stage.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || 960));
    const h = Math.max(240, Math.round(rect.height || 600));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    stadium?.resize(w,h);
    game.W = w;
    game.H = h;
    dom.canvas.width = Math.round(w * dpr);
    dom.canvas.height = Math.round(h * dpr);
    dom.canvas.style.width = w + "px";
    dom.canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function setCameraView(view) {
    game.cameraView = view;
    // 선수 뒤 시점은 화면 위쪽이 공격 방향(+x)이라 방향키도 그 기준으로 돌린다.
    game.viewForward = view === "pro" ? { x: dirOf("home"), y: 0 } : { x: 0, y: 1 };
    const label = CAMERA_VIEWS.find(([id]) => id === view)?.[1] || "중계";
    if (dom?.cameraBtn) dom.cameraBtn.textContent = `시점 · ${label}`;
  }

  function cycleCamera() {
    if (!game || !stadium) return;
    const i = CAMERA_VIEWS.findIndex(([id]) => id === game.cameraView);
    setCameraView(CAMERA_VIEWS[(i + 1) % CAMERA_VIEWS.length][0]);
  }

  /* ─────────────────────────── 입력 ─────────────────────────── */
  function bindDOMEvents() {
    // 마우스로 누른 상단 버튼에 포커스가 남으면 Space(볼 보호)가 그 버튼을 다시 누른다.
    dom.overlay.querySelectorAll(".arc-mini").forEach((btn) => btn.addEventListener("click", () => btn.blur()));
    dom.pauseBtn.addEventListener("click", () => togglePause());
    dom.overlay.querySelector("#arc-full")?.addEventListener("click", toggleFullscreen);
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
        touchInput.y = Math.abs(dy) < 0.16 ? 0 : -dy;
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

    bindHoldButtons();
    dom.overlay.querySelectorAll("[data-arc-act]").forEach((btn) => {
      const act = btn.dataset.arcAct;
      btn.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        try { btn.setPointerCapture?.(ev.pointerId); } catch (e) {}
        window.KickruSound?.resume();
        if (act === "tackle") doTackle(game.controlled, true);
        else if (act === "switch") switchControlled();
        else if (act === "knock") knockOn();
        else pressAction(act);
      });
      if (act === "shoot" || act === "pass" || act === "through" || act === "lob") {
        btn.addEventListener("pointerup", (ev) => {
          ev.preventDefault();
          releaseAction(act);
        });
        btn.addEventListener("pointercancel", () => {
          game.charging = false;
          game.passCharge = null;
        });
      }
    });
  }

  // 누르고 있는 동안만 켜지는 보조 버튼 (터치)
  function bindHoldButtons() {
    dom.overlay.querySelectorAll("[data-arc-hold]").forEach((btn) => {
      const name = btn.dataset.arcHold;
      const on = (ev) => {
        ev.preventDefault();
        try { btn.setPointerCapture?.(ev.pointerId); } catch (e) {}
        touchHeld.add(name);
        btn.classList.add("is-held");
        if (name === "mod") pressAction("mod"); // 공격 중이면 침투 요청
      };
      const off = () => { touchHeld.delete(name); btn.classList.remove("is-held"); };
      btn.addEventListener("pointerdown", on);
      for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) btn.addEventListener(t, off);
    });
  }

  // 키보드와 터치가 같은 동작 함수를 쓴다.
  function passTypeOf(action) {
    return action === "pass" ? "short" : action === "lob" ? "lob" : held("mod") ? "lobthrough" : "through";
  }

  // 지금 사용자가 공을 찰 수 있는가: 경기 중이거나, 내가 세트피스 키커일 때
  function canAct() {
    return game.state === "play" || (game.state === "setpiece" && game.setPiece?.taker === game.controlled);
  }

  // 골 세리머니·하프타임은 Enter나 패스·슛·개인기 키(터치 버튼 포함)로 건너뛴다.
  function trySkip(action) {
    if (!game || game.paused) return false;
    const skipping = action === "skip" || PASS_ACTIONS.includes(action) || action === "shoot" || action === "skill";
    if (!skipping) return false;
    if (game.state === "dead" && game.dead?.type === "goal") { game.dead.timer = Math.min(game.dead.timer, 0.01); game.dead.skipped = true; return true; }
    if (game.state === "replay") { endReplay(); return true; }
    if (game.state === "intro") { game.introT = 0; return true; }
    if (game.state === "halftime") { game.halfTimer = 0; return true; }
    return false;
  }

  function pressAction(action) {
    if (trySkip(action)) return;
    if (!game || game.paused || !canAct()) return;
    if (game.state === "setpiece" && (action === "skill" || action === "sprint")) return;
    const player = game.controlled;
    const owner = game.ball.owner;
    const onBall = owner === player;
    const mateHasBall = !!owner && owner.team === player.team && !onBall;

    if (PASS_ACTIONS.includes(action)) {
      // 슛을 모으는 중에 어떤 패스 키든 누르면 페이크. 모으던 슛은 취소된다.
      if (onBall && game.charging) {
        fakeShot(player);
      } else if (onBall) {
        game.passCharge = { key: action, type: passTypeOf(action), start: game.time, power: 0 };
        game.nextPreview = 0;
      } else if (!owner && game.ball.passTarget?.player === player) {
        // 나에게 오는 공: 지금 눌러 두면 받는 순간 원터치 패스.
        game.passCharge = { key: action, type: passTypeOf(action), start: game.time, power: 0, queued: true };
        game.nextPreview = 0;
      } else if (mateHasBall) {
        if (action !== "lob") userPass(action === "pass" ? "short" : "through");
      } else if (action === "through" && owner && owner.team !== player.team) {
        // 수비 중 스루 키: 골키퍼가 공 쪽으로 뛰쳐나온다. 골문이 비니 칩슛을 조심해야 한다.
        if (game.time > game.keeperCall) say("골키퍼가 뛰쳐나옵니다!", 2);
        game.keeperCall = game.time + 1.3;
      } else if (action === "pass") {
        switchControlled();
      } else if (action === "lob") {
        doTackle(player, true);
      }
    } else if (action === "shoot") {
      const b = game.ball;
      const upright = player.stun <= 0 && player.fall <= 0 && player.dive <= 0;
      if (!owner && b.z >= 1.25 && b.z < 2.7 && dist(player.x, player.y, b.x, b.y) < 1.6) { if (upright) aerialShot(player); }
      else if (onBall || (!owner && canShoot(player))) startCharge();
      else if (!owner && b.passTarget?.player === player) startCharge(true); // 받는 순간 원터치 슛
      else if (!mateHasBall) doTackle(player, false);
    } else if (action === "skill" && onBall) {
      doSkill(player, readMoveInput(), isSprinting(), held("mod"));
    } else if (action === "mod" && (onBall || mateHasBall)) {
      callRuns(player);
    }
  }

  // 침투 요청(Q): 2.6초 동안 공격수들이 수비 라인 뒤로 대각선으로 뛰어 들어간다. 그사이 스루 패스(W)를 넣으면 된다.
  function callRuns(player) {
    const prev = game.runCalls[player.team];
    if (prev && game.time - prev.at < 0.8) return;
    game.runCalls[player.team] = { at: game.time, until: game.time + 2.6 };
    if (player.team === "home") say("침투! 공격수들이 수비 뒷공간으로 뜁니다", 2);
  }

  function releaseAction(action) {
    if (!game) return;
    if (action === "shoot") releaseShot(held("finesse"), held("mod"));
    else if (PASS_ACTIONS.includes(action)) releasePass(action);
  }

  function onKeyDown(e) {
    if (!game || e.altKey || e.ctrlKey || e.metaKey) return;
    window.KickruSound?.resume();
    if (e.code === "KeyF" && !e.repeat && !actionOf(e.code)) { e.preventDefault(); return toggleFullscreen(); }
    const shiftCode = e.code === "ShiftLeft" || e.code === "ShiftRight";
    if (!e.repeat && ((e.code === "KeyE" && e.shiftKey) || (shiftCode && pressed.has("KeyE")))) {
      if (knockOn()) { e.preventDefault(); pressed.add(e.code); return; }
    }
    const action = actionOf(e.code);
    if (!action || game.state === "finished") return;
    if (game.paused && action !== "pause") return;
    e.preventDefault();
    pressed.add(e.code);
    if (e.repeat) return;
    if (action === "pause") return togglePause();
    if (action === "camera") return cycleCamera();
    if (trySkip(action)) return;
    if (action !== "skip") pressAction(action);
  }

  // 치고 달리기: 공을 앞으로 길게 차 놓고 가속해 따라간다 (방향키를 누르고 있으면 그쪽으로).
  function knockOn() {
    const p = game?.controlled;
    if (!p || game.ball.owner !== p || !canAct() || game.paused) return false;
    const input = readMoveInput();
    const dir = Math.hypot(input.x, input.y) > 0.3 ? input : { x: Math.cos(p.heading), y: Math.sin(p.heading) };
    doSkill(p, dir, true, false, "knockon");
    return !!p.skill;
  }

  // 전체 화면: 휴대폰에서는 가로로 고정도 시도한다 (지원하지 않으면 조용히 넘어감).
  function toggleFullscreen() {
    if (!dom?.overlay || !document.fullscreenEnabled) return;
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
    dom.overlay.requestFullscreen({ navigationUI: "hide" }).then(() => {
      if (isTouch() && screen.orientation?.lock) screen.orientation.lock("landscape").catch(() => {});
    }).catch(() => {});
  }
  const isTouch = () => window.matchMedia?.("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;

  function onKeyUp(e) {
    if (!pressed.delete(e.code)) return;
    e.preventDefault(); // Space가 포커스된 버튼을 누르지 않게 막는다.
    const action = actionOf(e.code);
    if (action && !held(action)) releaseAction(action);
  }

  /* 게임패드 (표준 배치: Xbox · PlayStation). 키보드와 같은 동작 이름을 쓰므로 경기 규칙은 그대로다. */
  const PAD_BUTTONS = { 0: "pass", 1: "shoot", 2: "lob", 3: "through", 4: "mod", 5: "finesse", 6: "protect", 7: "sprint", 8: "camera", 9: "pause" };
  const padHeld = new Set(), padInput = { x: 0, y: 0 };
  let padPrev = [], padFlick = false;
  function clearPad() { padHeld.clear(); padInput.x = padInput.y = 0; }
  const activePad = () => { try { return [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected && g.buttons.length >= 10) || null; } catch (e) { return null; } };
  function pollGamepad() {
    const gp = activePad();
    if (!gp) { if (padPrev.length) { clearPad(); padPrev = []; } return; }
    const axis = (i) => (Math.abs(gp.axes[i] || 0) < 0.22 ? 0 : gp.axes[i]);
    padInput.x = axis(0);
    padInput.y = -axis(1);
    const down = gp.buttons.map((b) => b.pressed || b.value > 0.5);
    const was = padPrev;
    padPrev = down;
    down.forEach((on, i) => {
      if (on === !!was[i]) return;
      const action = PAD_BUTTONS[i];
      if (!on) {
        if (action && padHeld.delete(action) && !held(action)) releaseAction(action);
        return;
      }
      window.KickruSound?.resume();
      // 패스를 연타하다 결과 화면이 바로 닫히지 않게 잠깐 기다린다
      if (game.state === "finished") { if (i === 0 && game.time - game.finishedAt > 1.2) dom.panel.querySelector(".is-primary")?.click(); return; }
      if (action === "pause") return togglePause();
      if (game.paused) { if (i === 0) closePanel(); return; }
      if (action === "camera") return cycleCamera();
      if ((i === 12 || i === 13) && game.mode === "manager") return setTactic(game.tactic + (i === 12 ? 1 : -1)); // 십자키 위·아래: 공격·수비 전술
      if (!action) return;
      padHeld.add(action);
      if (!trySkip(action)) pressAction(action);
    });
    if (!game || game.paused) return;
    // 오른쪽 스틱을 튕기면 그 방향으로 개인기
    const rx = axis(2), ry = -axis(3), flick = Math.hypot(rx, ry) > 0.65;
    if (flick && !padFlick && canAct() && game.state === "play" && game.ball.owner === game.controlled) doSkill(game.controlled, viewToPitch(rx, ry), isSprinting(), held("mod"));
    padFlick = flick;
  }
  // 진동: 슛·골에서만 짧게
  function rumble(strength, ms) {
    try { activePad()?.vibrationActuator?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: clamp(strength, 0, 1), weakMagnitude: clamp(strength * 0.6, 0, 1) })?.catch?.(() => {}); } catch (e) {}
  }

  function setTactic(v) {
    game.tactic = clamp(v, -1, 1);
    const btn = dom?.overlay.querySelector("#arc-tactic");
    const name = ["수비", "균형", "공격"][game.tactic + 1];
    if (btn) btn.textContent = "전술 · " + name;
    say(`전술을 '${name}'(으)로 바꿉니다`, 1);
  }

  function onBlur() {
    if (!game || game.state === "finished") return;
    pressed.clear();
    clearPad();
    touchInput.x = touchInput.y = 0;
    game.charging = false;
    game.passCharge = null;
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
    if (held("left")) x -= 1;
    if (held("right")) x += 1;
    if (held("up")) y += 1;
    if (held("down")) y -= 1;
    x += touchInput.x + padInput.x;
    y += touchInput.y + padInput.y;
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    return viewToPitch(x, y);
  }

  // 화면 기준 입력을 경기장 좌표로 돌린다. 오른쪽 = 화면 위쪽을 시계 방향으로 90° 돌린 방향.
  function viewToPitch(x, y) {
    const f = game?.viewForward || { x: 0, y: 1 };
    return { x: x * f.y + y * f.x, y: -x * f.x + y * f.y };
  }

  function isSprinting() {
    return held("sprint") || Math.hypot(touchInput.x, touchInput.y) > 0.9;
  }

  /* ─────────────────────────── 선수 액션 ─────────────────────────── */
  function nearestToBall(team, excludeGK, excludePlayer = null) {
    let best = null;
    let bestD = Infinity;
    for (const p of game.players) {
      if (p.team !== team || p === excludePlayer) continue;
      if (excludeGK && p.role === "GK") continue;
      const d = dist(p.x, p.y, game.ball.x, game.ball.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  // 공이 0.4초 뒤 있을 자리에 가장 빨리 닿는 우리 선수. 공보다 우리 골문 쪽에 선 선수를 더 쳐준다.
  function bestDefender(exclude = []) {
    const b = game.ball;
    const bx = b.x + b.vx * 0.4, by = b.y + b.vy * 0.4;
    let best = null, bestScore = Infinity;
    for (const p of game.players) {
      if (p.team !== "home" || p.role === "GK" || exclude.includes(p)) continue;
      const score = dist(p.x, p.y, bx, by) / p.speed - ((p.x - bx) * dirOf("home") < 0 ? 0.35 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  function setControlled(p) {
    if (!p || p === game.controlled) return;
    game.controlled = p;
    game.charging = false;
    game.passCharge = game.passPreview = null;
    game.switchedAt = game.time;
    game.queued = null;
    game.switchSkip = []; // 자동 전환 뒤 S를 눌러도 지난 순환 기록에 막히지 않게 한다.
    game.receiveInput = null;
    updateHUD(true);
  }

  function switchControlled() {
    if (!game || game.paused || game.state !== "play") return;
    if (game.mode === "player") {
      // 선수 모드는 내 선수만 조작한다. 대신 가까운 동료에게 압박을 요청한다.
      game.callPressUntil = game.time + 2.5;
      return;
    }
    // 0.7초 안에 다시 누르면 방금 거친 선수를 건너뛰고 다음 후보로 넘어간다.
    const recent = game.time - (game.switchedAt ?? -9) < 0.7 ? game.switchSkip || [] : [];
    const exclude = [game.controlled, ...recent];
    const target = bestDefender(exclude) || bestDefender([game.controlled]);
    if (!target) return;
    setControlled(target);
    game.switchSkip = exclude.slice(0, 3);
  }

  const isLobbed = (type) => type === "lob" || type === "lobthrough";
  const isThrough = (type) => type === "through" || type === "lobthrough";

  // power가 있으면(사용자가 키를 누른 길이) 그만큼 먼 동료를 고른다.
  function idealPassLength(type, power) {
    if (power == null) return type === "short" ? 11 : 27;
    return type === "short" ? 7 + power * 22 : 16 + power * 32;
  }

  function pickPassTarget(p, type = "short", aim = { x: 0, y: 0 }, power = null) {
    let best = null;
    let bestScore = -Infinity;
    const forward = dirOf(p.team);
    const aimLength = Math.hypot(aim.x, aim.y);
    const ideal = idealPassLength(type, power);
    for (const mate of game.players) {
      if (mate.team !== p.team || mate === p) continue;
      const dx = mate.x - p.x;
      const dy = mate.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 2 || d > (isLobbed(type) ? 58 : 46)) continue;
      const forwardWeight = isThrough(type) ? 5 : 2;
      let score = (dx / d) * forward * (aimLength > 0.3 ? (aim.soft ? 1.4 : 0.6) : forwardWeight);
      if (aimLength > 0.3) {
        // 노린 방향 ±70° 안의 동료에게만 보낸다. 그 밖의 동료는 크게 감점해서,
        // 콘 안에 아무도 없을 때만 각도가 가장 가까운 동료가 고른다 (빈 공간으로는 보내지 않는다).
        // 콘 안에서는 각도보다 패스 길이 열렸는지를 더 크게 본다.
        const cos = (dx * aim.x + dy * aim.y) / (d * aimLength);
        score += aim.soft ? cos * 7 - (cos < 0.5 ? 6 : 0) : cos * 9 - (cos < 0.34 ? 30 : 0);
      }
      score -= Math.abs(d - ideal) * (aimLength > 0.3 ? 0.06 : 0.09);
      if (mate.role === "ATT") score += 0.7;
      if (mate.role === "DEF") score -= 0.8;
      if (mate.isFocus) score += 3.2;
      // 패스 길목: 공보다 상대가 먼저 닿을 수 있는 자리가 있으면 크게 감점한다.
      // (공은 평균 14m/s, 상대는 반응 0.25초 뒤 자기 속도로 달려온다고 본다)
      let marked = Infinity, risk = 0, blocked = false;
      for (const opp of game.players) {
        if (opp.team === p.team) continue;
        marked = Math.min(marked, dist(opp.x, opp.y, mate.x, mate.y));
        if (isLobbed(type)) continue;
        const t = ((opp.x - p.x) * dx + (opp.y - p.y) * dy) / (d * d);
        if (t < 0.05 || t > 1) continue;
        const lane = dist(p.x + dx * t, p.y + dy * t, opp.x, opp.y);
        if (lane < 0.9 && t > 0.08 && t < 0.92) blocked = true; // 상대가 패스 길 위에 서 있다
        const ballTime = (d * t) / 14;
        const oppTime = 0.25 + lane / opp.speed;
        if (oppTime < ballTime) risk = Math.max(risk, 5);
        else if (lane < 2.4) risk = Math.max(risk, 1.6);
      }
      score -= risk;
      // 사용자 패스: 길이 막힌 동료보다는 방향이 조금 달라도 열린 동료에게 보낸다.
      if (blocked && aimLength > 0.3) score -= 35;
      if (marked < 1.8) score -= 1.5; // 받을 동료에게 상대가 바짝 붙어 있으면 감점
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  function userPass(type = "short") {
    if (!game || game.state !== "play" || game.paused) return;
    const player = game.controlled;
    const owner = game.ball.owner;
    if (owner === player) {
      doPass(owner, type, null, readMoveInput());
    } else if (game.mode === "player" && owner?.team === player.team &&
      dist(owner.x, owner.y, player.x, player.y) <= 46) {
      doPass(owner, type, player);
    }
  }


  // force(0~1): 얼마나 세게 찼는지. 킥 동작의 크기와 화면 흔들림에 쓴다.
  function kickBall(p, dx, dy, speed, lift, spin = 0, force = 0.5, kind = "pass") {
    const b = game.ball;
    const length = Math.hypot(dx, dy) || 1;
    // 발리: 떠 있는 공을 그대로 차면 그 높이에서 날아간다 (화면에서는 다리를 높이 든다).
    const airZ = !b.owner && b.z > 0.35 ? Math.min(b.z, 1.3) : 0.11;
    p.kickHigh = airZ > 0.35 ? airZ : 0;
    p.holding = false;
    p.heading = Math.atan2(dy, dx);
    p.kickType = kind;
    p.kickDur = KICK_DURATION[kind] || 0.36;
    p.kickAnim = p.kickDur; // 화면 동작 (팔로스루)
    p.kick = 0.32;          // 경기: 방향 전환·개인기가 묶이는 시간은 그대로
    p.kickPower = force;
    p.windup = 0;
    b.owner = null;
    b.lastTouch = p;
    b.passFrom = b.passTarget = null;
    b.assist = false;
    b.noPickup = 0.13;
    b.x = p.x + dx / length * 0.46;
    b.y = p.y + dy / length * 0.46;
    b.z = airZ;
    b.vx = dx / length * speed;
    b.vy = dy / length * speed;
    b.vz = lift;
    b.spin = spin;
    b.kickKind = kind; // 화면 효과(공 궤적 색 등)에 쓴다
    sfx("kick", force, kind);
    b.chip = false;
    b.read = null;
    b.shot = null;
    b.hard = force > 0.75;
    b.kickT = game.time;
    b.skipHead = null;
    b.penalty = null;
    b.indirectTaker = null;
    if (game.state === "setpiece") {
      const sp = game.setPiece;
      game.state = "play";
      game.setPiece = null;
      if (sp?.indirect) b.indirectTaker = p; // 간접 프리킥: 다른 선수가 닿기 전에는 골이 아니다.
      if (sp?.kind === "penalty") b.penalty = penaltyGuess(sp.team); // 골키퍼가 미리 고른 방향
    }
    // 다음 정기 기록을 기다리면 빠른 슛은 발동작이 시작되기 전에 이미 1m 이상 날아간다.
    if (game.state === "play" && !game.shootout && !game.practice) recordReplay(true);
  }

  // ── 땅볼 구르기 (실제 공처럼) ──
  // 잔디 위 공의 감속 dv/dt = −(c + k·v²): c는 구름 저항, k·v²는 공기·잔디 끌림.
  // v = s·tan(θ), s = √(c/k) 로 두면 θ가 일정한 빠르기(√(c·k))로 줄어들어 식이 딱 떨어진다.
  // 비 오는 날 젖은 잔디는 구름 저항이 줄어 공이 미끄러지듯 더 굴러간다.
  const rollC = () => ROLL_C * (game.weather === "rain" ? 0.78 : 1);
  const rollDecel = (v) => rollC() + ROLL_K * v * v;
  // 속도 v인 공이 dt초 구른 뒤의 속도
  function rollSpeedAfter(v, dt) {
    const c = rollC(), s = Math.sqrt(c / ROLL_K);
    return Math.max(0, s * Math.tan(Math.atan(v / s) - Math.sqrt(c * ROLL_K) * dt));
  }
  // L m 굴러가서 arrive 속도로 도착하려면 처음에 몇 m/s로 차야 하나: v0² = (arrive² + c/k)·e^(2kL) − c/k
  function rollLaunch(L, arrive) {
    const q = rollC() / ROLL_K;
    return Math.sqrt((arrive * arrive + q) * Math.exp(2 * ROLL_K * L) - q);
  }
  // 처음 속도 v0인 공이 arrive 속도가 될 때까지 걸리는 시간
  function rollTime(v0, arrive) {
    const c = rollC(), s = Math.sqrt(c / ROLL_K);
    return (Math.atan(v0 / s) - Math.atan(arrive / s)) / Math.sqrt(c * ROLL_K);
  }

  // 땅볼 패스가 받는 선수에게 도착할 때의 속도(m/s). 사용자 패스(어시스트)는 더 빠르고 또렷하다.
  const isAssisted = (p, mate) => p === game.controlled && p.team === "home" && !!mate;
  function groundArrive(type, power, assisted) {
    if (assisted) return power == null ? 9.5 : 8 + power * 5;
    return power == null ? (isThrough(type) ? 5.6 : 5) : 3.5 + power * 7.5;
  }

  // 패스가 향할 지점: 받는 동료가 공이 도착할 때 있을 자리 (스루 패스는 그 앞 공간).
  function passAimPoint(p, type, mate, aim, power) {
    const forward = dirOf(p.team);
    const ax = aim?.x || 0, ay = aim?.y || 0;
    // 공이 날아가는 시간 동안 동료가 움직일 거리만큼 앞에 보낸다 (두 번 계산해 앞당긴 거리까지 반영).
    const flightTime = (x, y) => {
      const L = dist(p.x, p.y, x, y);
      const force = power ?? 0.4;
      if (isLobbed(type)) {
        const apex = type === "lob" ? clamp(L * 0.12, 2.2, 7) + force * 2.5 : clamp(L * 0.07, 1.4, 4) + force * 1.2;
        return clamp(2 * Math.sqrt(2 * GRAVITY * apex) / GRAVITY, 0.3, 3);
      }
      const arrive = groundArrive(type, power, isAssisted(p, mate));
      return clamp(rollTime(rollLaunch(L, arrive), arrive), 0.15, 3);
    };
    let lead = 0;
    if (mate) {
      lead = flightTime(mate.x, mate.y);
      lead = flightTime(mate.x + mate.vx * lead, mate.y + mate.vy * lead);
      const sp = Math.hypot(mate.vx, mate.vy);
      if (sp * lead > 7) lead = 7 / sp;
    }
    // 스루 패스는 받는 선수가 뛰어갈 공간(전방 + 방향키 쪽)에 찔러 준다.
    let runX = 0, runY = 0;
    if (isThrough(type)) {
      const rx = forward + ax * 0.6, ry = ay * 0.6;
      const rl = Math.hypot(rx, ry) || 1;
      const reach = 3.5 + (power ?? 0.4) * 8;
      runX = rx / rl * reach;
      runY = ry / rl * reach;
    }
    const empty = Math.hypot(ax, ay) > 0.3 ? 12 + (power ?? 0.3) * 22 : 18;
    const tx = clamp(mate ? mate.x + mate.vx * lead + runX : p.x + (ax || (ay ? 0 : forward)) * empty, -51, 51);
    const ty = clamp(mate ? mate.y + mate.vy * lead + runY : p.y + ay * empty, -33, 33);
    return { tx, ty };
  }

  function doPass(p, type = "short", requestedTarget = null, aim, power = null) {
    const b = game.ball;
    if (b.owner !== p) return;
    const mate = requestedTarget || pickPassTarget(p, type, aim, power);
    let { tx, ty } = passAimPoint(p, type, mate, aim, power);
    // 난이도: 상대 팀의 패스는 조금씩 빗나간다.
    if (p.team === "away" && diff().pass > 0) { const miss = diff().pass * (has(p, "playmaker") ? 0.4 : 1); tx += rand(-1, 1) * miss; ty += rand(-1, 1) * miss; }
    // 오프사이드: 패스하는 순간 오프사이드 위치에 있던 동료가 받으면 반칙 (세트피스는 제외)
    const offside = game.state === "play" ? offsidePlayers(p) : null;
    // 어시스트 패스: 사용자가 찬 패스는 동료에게 닿도록 도와준다 (빠른 땅볼, 상대가 끊기 어려움, 첫 터치 안정).
    const assisted = isAssisted(p, mate);
    const dx = tx - p.x, dy = ty - p.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.1) return;
    let speed, lift = 0;
    const force = power ?? 0.4;
    if (isLobbed(type)) {
      // 띄우는 패스: 세게 찰수록 높이(정점) 올라간다. 정점 높이로 체공 시간을 정하고, 목표에 떨어지게 앞으로의 속도를 맞춘다.
      const apex = type === "lob"
        ? clamp(length * 0.12, 2.2, 7) + force * 2.5
        : clamp(length * 0.07, 1.4, 4) + force * 1.2;
      lift = Math.sqrt(2 * GRAVITY * apex);
      // 상대 박스 안 동료에게 띄우는 크로스는 발밑이 아니라 머리 높이(1.7m)로 도착하게 한다.
      const cross = type === "lob" && mate && Math.abs(mate.x - (dirOf(p.team) * HALF_L)) < 16.5 && Math.abs(mate.y) < 20;
      const arriveZ = cross && apex > HEAD_HEIGHT + 0.5 ? HEAD_HEIGHT : 0.11;
      const fall = Math.sqrt(Math.max(0, lift * lift - 2 * GRAVITY * (arriveZ - 0.11)));
      speed = clamp(length / ((lift + fall) / GRAVITY), 2, 30);
    } else {
      // 땅볼 패스: 세게 찰수록 빠르게 도착한다. 아주 세게 찬 패스(80% 이상)는 살짝 튀며 간다.
      const arrive = groundArrive(type, power, assisted) + (has(p, "playmaker") ? 1.2 : 0);
      speed = rollLaunch(length, arrive);
      if (!assisted && power != null && power > 0.8) lift = (power - 0.8) * 6;
    }
    // 상대 박스 안으로 띄우면 크로스, 그 밖 로빙은 로빙 동작
    const kind = !isLobbed(type) ? "pass" : Math.abs(tx - dirOf(p.team) * HALF_L) < 18 ? "cross" : "lob";
    kickBall(p, dx, dy, speed, lift, 0, force * 0.8, kind);
    if (kind === "cross") narrate(`${p.name}, 박스 안으로 크로스!`);
    else if (isThrough(type) && mate) narrate(`${p.name}의 스루 패스, ${mate.name} 침투!`);
    else if (length > 32) narrate(`${p.name}의 롱패스.`);
    b.passFrom = p;
    b.passTarget = mate && { player: mate, x: tx, y: ty };
    b.offside = offside;
    b.assist = assisted;
    if (assisted) b.hard = false;
    p.passes++;
    if (p.team === "home") game.stats.passesMy++;
    else game.stats.passesOpp++;
    if (p.team === "away" && length > 12) autoSwitchToward(tx, ty);
    // 감독 모드: 패스를 보내는 순간 받는 동료로 조작을 넘겨 받으러 뛰는 움직임을 직접 잡게 한다.
    else if (p.team === "home" && mate && game.mode === "manager") {
      const aimHeld = readMoveInput();
      setControlled(mate);
      // 패스 방향으로 누르던 키를 그대로 두면 받는 동료가 그쪽으로 달아나 버린다.
      // 누르는 키가 바뀌기 전까지는 공을 받으러 자동으로 달려간다.
      game.receiveInput = aimHeld;
    }
  }

  // 감독 모드 수비: 상대가 길게 보낸 공에 가장 가까운 우리 선수로 조작을 넘긴다.
  function autoSwitchToward(x, y) {
    if (game.mode !== "manager") return;
    if (held("protect") || held("shoot")) return; // 버티기·압박 중에는 조작 선수를 바꾸지 않는다
    let best = null, bestD = Infinity;
    for (const p of game.players) {
      if (p.team !== "home" || p.role === "GK") continue;
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) { bestD = d; best = p; }
    }
    const current = game.controlled;
    if (best && best !== current && (!current || dist(current.x, current.y, x, y) > bestD + 4)) setControlled(best);
  }

  // 사용자 패스 방향: 방향키를 누르면 그쪽. 안 누르면 뛰는 중엔 뛰는 방향, 서 있으면 바라보는 쪽.
  // 원터치(oneTouch)는 공을 받으려고 패스한 쪽을 보고 있으므로 공격 방향을 쓴다.
  // soft: 방향키 없이 정한 방향이라 콘 밖의 더 좋은 동료도 고를 수 있게 한다.
  function userAim(p, oneTouch = false) {
    const input = readMoveInput();
    if (Math.hypot(input.x, input.y) > 0.3) return input;
    if (oneTouch) return { x: dirOf(p.team), y: 0, soft: true };
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 1.5) return { x: p.vx / sp, y: p.vy / sp, soft: true };
    return { x: Math.cos(p.heading), y: Math.sin(p.heading), soft: true };
  }

  function passPower(pc) {
    return clamp((game.time - pc.start) / 0.8, 0, 1);
  }

  function releasePass(key) {
    const pc = game.passCharge;
    if (!pc || pc.key !== key) return;
    game.passCharge = game.passPreview = null;
    const p = game.controlled;
    if (!canAct() || game.paused) return;
    // 짧게 톡 치면 자동 거리, 길게 누를수록 멀리 보낸다.
    const power = passPower(pc);
    if (pc.queued && game.ball.owner !== p) {
      // 공이 오는 중에 미리 누른 패스: 받는 순간 원터치로 보낸다.
      if (!game.ball.owner && game.ball.passTarget?.player === p) game.queued = { kind: "pass", type: pc.type, power: power < 0.12 ? null : power, until: game.time + 4 };
      return;
    }
    if (game.ball.owner !== p) return;
    doPass(p, pc.type, null, userAim(p), power < 0.12 ? null : power);
  }

  /* ─────────────────────────── 개인기 ─────────────────────────── */

  // input: 경기장 기준 방향(readMoveInput). 몸이 향한 쪽 기준으로 앞·옆·뒤를 나눠 기술을 고른다.
  // mod: 보조 키(Q/O)를 함께 누르면 두 번째 기술 묶음 (플립플랩·레인보우·크루이프·공 띄우기).
  // force: AI가 쓸 기술을 직접 고를 때.
  function doSkill(p, input, sprinting = false, mod = false, force = null) {
    const b = game.ball;
    if (!game || game.state !== "play" || game.paused || b.owner !== p || p.skill) return;
    if (game.time < (p.skillReadyAt || 0) || p.kick > 0 || p.stun > 0) return;
    const fx = Math.cos(p.heading), fy = Math.sin(p.heading);
    const il = Math.hypot(input.x, input.y);
    let type = "dragback", side = 1;
    if (il > 0.3) {
      const ix = input.x / il, iy = input.y / il;
      const along = ix * fx + iy * fy;
      side = fx * iy - fy * ix >= 0 ? 1 : -1; // +1 = 몸 기준 왼쪽
      type = mod
        ? (along > 0.7 ? "rainbow" : along < -0.5 ? "cruyff" : "elastico")
        : (along > 0.7 ? "knockon" : along < -0.5 ? "dragback" : sprinting ? "roulette" : "stepover");
    } else if (mod) {
      type = "flickup";
    }
    if (force) type = force;
    const info = SKILLS[type];
    game.charging = false;
    if (p === game.controlled) game.passCharge = game.passPreview = null;
    p.skill = { type, t: 0, dur: info.dur, side, done: false };
    p.skillReadyAt = game.time + info.dur + 0.45;
    if (type === "knockon") {
      // 공을 6~7m 앞으로 툭 차 놓고 전력으로 따라간다.
      kickBall(p, il > 0.3 ? input.x : fx, il > 0.3 ? input.y : fy, 9.5, 0, 0, 0.3, "touch");
      p.kick = 0.2;
      b.noPickup = 0.28;
      p.burstUntil = game.time + 0.9;
      p.skill.done = true;
    } else if (type === "rainbow") {
      // 레인보우 플릭: 뒤꿈치로 공을 머리 위로 넘겨 7~8m 앞에 떨어뜨리고 따라 뛴다.
      redirectBall(p, fx, fy, 7.2, 5.4);
      b.x = p.x - fx * 0.15;
      b.y = p.y - fy * 0.15;
      b.z = 0.3;
      b.noPickup = 0.55;
      p.burstUntil = game.time + 1.1;
      foolDefenders(p, 3.2, 0.5);
      p.skill.done = true;
    } else if (type === "flickup") {
      // 공 띄우기: 발등으로 공을 무릎 높이로 띄워 발리·헤딩으로 이어 갈 수 있게 한다.
      const ux = p.vx * 0.85 + fx * 0.7, uy = p.vy * 0.85 + fy * 0.7;
      redirectBall(p, ux, uy, Math.hypot(ux, uy), 4.6);
      p.heading = Math.atan2(fy, fx);
      b.x = p.x + fx * 0.35;
      b.y = p.y + fy * 0.35;
      b.z = 0.25;
      b.noPickup = 0.6;
      p.skill.done = true;
    }
    if (p.team === "home") {
      if (p === game.controlled) game.tally.skills++;
      game.events.push({ minute: matchMinute(), text: `${p.name}의 ${info.name}!` });
    }
  }

  // 가까운 수비수를 속여 잠깐 멈춰 서게 한다. 능력치 차이가 확률에 반영된다.
  function foolDefenders(p, radius, chance) {
    for (const o of game.players) {
      if (o.team === p.team || o.role === "GK" || dist(o.x, o.y, p.x, p.y) > radius) continue;
      // 연타로 같은 수비수를 계속 묶어 두지 못하게, 한 번 겨룬 뒤 1.8초는 속지 않는다.
      if (game.time < (o.foolImmuneUntil || 0)) continue;
      o.foolImmuneUntil = game.time + 1.8;
      if (Math.random() < clamp(chance + (p.ovr - o.ovr) * 0.012 + (has(p, "dribbler") ? 0.15 : 0), 0.15, 0.9)) {
        o.stun = 0.5;
        o.vx *= 0.3;
        o.vy *= 0.3;
      }
    }
  }

  // 개인기 중 이동. 기술이 끝나는 순간 방향을 꺾고 수비를 속인다.
  function updateSkill(p, dt) {
    const sk = p.skill;
    const owns = game.ball.owner === p;
    if (!owns && !RELEASE_SKILLS.has(sk.type)) {
      p.skill = null;
      advancePlayer(p, 0, 0, dt);
      return;
    }
    sk.t += dt;
    const fx = Math.cos(p.heading), fy = Math.sin(p.heading);
    let vx = 0, vy = 0;
    if (sk.type === "stepover") {
      vx = fx * p.speed * 0.35;
      vy = fy * p.speed * 0.35;
      if (!sk.done && sk.t >= sk.dur * 0.85) {
        sk.done = true;
        // 속인 반대쪽이 아니라 마지막에 디딘 쪽(side)으로 50° 꺾어 치고 나간다.
        const cut = p.heading + sk.side * 0.9;
        p.heading = cut;
        p.vx = Math.cos(cut) * 6.2;
        p.vy = Math.sin(cut) * 6.2;
        if (owns) foolDefenders(p, 3, 0.55);
      }
    } else if (sk.type === "dragback") {
      if (!sk.done && sk.t >= sk.dur * 0.5) {
        sk.done = true;
        p.heading += Math.PI;
        p.vx = Math.cos(p.heading) * 2.6;
        p.vy = Math.sin(p.heading) * 2.6;
        if (owns) foolDefenders(p, 2.4, 0.35);
      }
    } else if (sk.type === "elastico") {
      // 플립플랩: 바깥발로 밀었다 안쪽으로 순식간에 접어 70° 꺾는다. 헛다리보다 빠르고 날카롭다.
      vx = fx * p.speed * 0.3;
      vy = fy * p.speed * 0.3;
      if (!sk.done && sk.t >= sk.dur * 0.7) {
        sk.done = true;
        const cut = p.heading + sk.side * 1.2;
        p.heading = cut;
        p.vx = Math.cos(cut) * 6.6;
        p.vy = Math.sin(cut) * 6.6;
        if (owns) foolDefenders(p, 2.6, 0.68);
      }
    } else if (sk.type === "cruyff") {
      // 크루이프 턴: 패스하는 척 디딤발 뒤로 공을 끌어 150° 돌아 나간다.
      if (!sk.done && sk.t >= sk.dur * 0.55) {
        sk.done = true;
        p.heading += sk.side * 2.6;
        p.vx = Math.cos(p.heading) * 3.4;
        p.vy = Math.sin(p.heading) * 3.4;
        if (owns) foolDefenders(p, 2.6, 0.45);
      }
    } else if (sk.type === "roulette") {
      const lat = p.heading + sk.side * Math.PI / 2;
      vx = Math.cos(lat) * 3.2;
      vy = Math.sin(lat) * 3.2;
      if (!sk.done && sk.t >= sk.dur * 0.9) {
        sk.done = true;
        const out = p.heading + sk.side * 0.6;
        p.heading = out;
        p.vx = Math.cos(out) * 5;
        p.vy = Math.sin(out) * 5;
        if (owns) foolDefenders(p, 2.8, 0.6);
      }
    }
    if (!RELEASE_SKILLS.has(sk.type) && !sk.done) {
      // 옆으로 움직여도 몸은 원래 방향을 유지한다 (마르세유 턴의 회전은 화면에서만 돈다).
      const h = p.heading;
      advancePlayer(p, vx, vy, dt);
      p.heading = h;
    } else advancePlayer(p, p.vx, p.vy, dt);
    if (sk.t >= sk.dur) p.skill = null;
  }

  // 슛을 모으다가 패스 키: 슛하는 척 접어서 수비를 속인다.
  function fakeShot(p) {
    game.charging = false;
    game.charge = 0;
    const input = readMoveInput();
    const turn = input.x || input.y
      ? Math.atan2(input.y, input.x)
      : p.heading + (Math.random() < 0.5 ? 1 : -1) * Math.PI * 0.55;
    p.kick = 0.14;
    p.kickAnim = 0.14;
    p.kickDur = 0.14;
    p.kickType = "touch";
    p.kickPower = 0.3;
    p.kickHigh = 0;
    p.heading = turn;
    p.vx = Math.cos(turn) * 3;
    p.vy = Math.sin(turn) * 3;
    // 연타로 수비를 계속 묶어 두지 못하게 1.5초에 한 번만 속는다.
    if (game.time < (p.fakeReadyAt || 0)) return;
    p.fakeReadyAt = game.time + 1.5;
    let fooled = 0;
    for (const o of game.players) {
      if (o.team === p.team || o.role === "GK" || dist(o.x, o.y, p.x, p.y) > 3.4) continue;
      if (Math.random() < 0.65) {
        o.stun = 0.5;
        fooled++;
      }
    }
    if (fooled) game.events.push({ minute: matchMinute(), text: `${p.name}의 페이크 슛에 수비가 속았습니다!` });
  }

  function canShoot(p) {
    const b = game.ball;
    return b.owner === p || (!b.owner && b.z < 1.25 && dist(p.x, p.y, b.x, b.y) < 1.3);
  }

  function startCharge(queued = false) {
    if (!canAct() || game.paused || (!queued && !canShoot(game.controlled))) return;
    game.chargeQueued = queued;
    // 타이밍 슛: 게이지의 초록 구간에서 놓으면 훨씬 정확하다. 자리는 거리와 찰 때마다 조금씩 달라지고, 능력치가 높을수록 넓다.
    const c = game.controlled;
    const mid = clamp(0.5 + dist(c.x, c.y, dirOf(c.team) * HALF_L, 0) * 0.01 + rand(-0.06, 0.06), 0.48, 0.78);
    const half = 0.03 + clamp((c.ovr - 60) * 0.0004, 0, 0.014);
    game.sweet = { from: mid - half, to: mid + half };
    game.charging = true;
    game.chargeStart = game.time;
    game.charge = 0.2;
  }

  // 감아차기(Z)와 보조 키(Q)를 함께 누르면 파워 슛.
  function releaseShot(curved = false, chip = false) {
    if (!game?.charging) return;
    game.charging = false;
    const power = clamp(game.charge, 0.22, 1);
    const timed = !!game.sweet && game.charge >= game.sweet.from && game.charge <= game.sweet.to;
    game.charge = 0;
    const p = game.controlled;
    if (!canAct() || game.paused) return;
    const powerShot = curved && chip;
    if (powerShot) curved = chip = false;
    if (canShoot(p)) shootBall(p, power, curved, chip, null, powerShot, timed);
    else if (game.chargeQueued && !game.ball.owner && game.ball.passTarget?.player === p) game.queued = { kind: "shot", power, curved, chip, powerShot, timed, until: game.time + 4 };
  }

  // 미리 입력한 원터치 동작을 공을 받은 순간 실행한다.
  function runQueued(p) {
    const q = game.queued;
    game.queued = null;
    if (!q || game.time > q.until) return;
    if (q.kind === "shot") {
      shootBall(p, q.power, q.curved, q.chip, null, q.powerShot, q.timed);
      const last = game.events[game.events.length - 1];
      if (last) last.text = `${p.name}의 원터치 슛!`;
    } else {
      doPass(p, q.type, null, userAim(p, true), q.power);
      if (p.team === "home") game.events.push({ minute: matchMinute(), text: `${p.name}의 원터치 패스.` });
    }
  }

  // 슛을 노리는 골문 위 가로 위치: 방향키 위·아래(화면 기준)로 양쪽 골대 안쪽을 고르고,
  // 방향을 안 누르면 골키퍼에게서 먼 쪽(반대편 골대 쪽)을 노린다.
  function shotAimY(p, aim) {
    if (Math.abs(aim) > 0.2) return clamp(aim * 3.05, -3.1, 3.1);
    return clamp(-Math.sign(p.y || 1) * 1.5 + p.y * 0.04, -3.1, 3.1);
  }
  // 사용자 슛 구역: 방향키 위·아래(화면) = 왼쪽·가운데·오른쪽, 골문 쪽으로 밀기 = 낮게, 뒤로 당기기 = 높게(구석 위).
  // 방향을 안 누르면 먼 쪽 골대 · 중간 높이.
  function shotZone(p, input) {
    const dir = dirOf(p.team);
    const has = Math.hypot(input.x, input.y) > 0.3;
    const lat = input.y, fwd = input.x * dir;
    const hz = has ? (Math.abs(lat) > 0.35 ? Math.sign(lat) : 0) : Math.sign(shotAimY(p, 0));
    const vz = has ? (fwd > 0.35 ? -1 : fwd < -0.35 ? 1 : 0) : 0;
    return { hz, vz, y: has ? hz * 2.45 : shotAimY(p, 0) };
  }
  // 구역 높이(골라인에서): 낮게 = 땅볼에 가깝게, 높게 = 크로스바 아래 구석, 중간 = 세기에 따라
  const zoneHeight = (vz, power) => (vz < 0 ? 0.3 + power * 0.15 : vz > 0 ? 1.95 + (power - 0.5) * 0.3 : 0.55 + power * 0.9);
  // 골라인에서의 높이 (조준 표시용, 흔들림 제외)
  function shotAimZ(power, curved, chip, powerShot) {
    if (chip) return 2.1;
    let h = 0.3 + power * 1.35;
    if (curved) h = Math.min(h, 1.8) + 0.2;
    if (powerShot) h = 0.25 + (h - 0.3) * 0.8;
    return Math.min(2.3, Math.max(0.25, h));
  }

  // 슛이 노린 곳에서 벗어나는 정도(m): 능력치가 낮고, 멀고, 세게 찰수록 커진다.
  // 전력 질주하며 차거나, 상대가 붙었거나, 몸이 골문을 등졌거나, 원터치로 차면 더 흔들린다.
  function shotSpread(p, power, { curved = false, chip = false, powerShot = false } = {}) {
    const goalX = dirOf(p.team) * HALF_L;
    const goalDist = Math.hypot(goalX - p.x, p.y);
    const opp = nearestOpponent(p);
    const turn = Math.abs(angleDiff(Math.atan2(-p.y, goalX - p.x), p.heading));
    let s = (2.7 - p.ovr * 0.021) * (0.4 + goalDist / 28) * (0.5 + power);
    s *= powerShot ? 1.5 : curved ? (has(p, "finesse") ? 0.5 : 0.8) : chip ? 0.8 : 1;
    s *= 1 + tiredness(p) * 0.3;
    if (game.state !== "setpiece") {
      s *= 1 + 0.35 * clamp((p.moving - 5.5) / 2.5, 0, 1) + 0.35 * clamp((turn - 0.9) / 1.2, 0, 1);
      if (opp && opp.role !== "GK" && dist(p.x, p.y, opp.x, opp.y) < 1.6) s *= 1.25;
      if (game.ball.owner !== p) s *= 1.15;
    } else s *= 0.8; // 세워 놓고 차는 공은 더 정확하다
    return s * aiMul(p, "shot");
  }
  // 가운데(0)가 가장 잦고 ±1.7을 넘지 않는 흔들림 (표준편차 약 0.7)
  const wobble = () => (rand(-1, 1) + rand(-1, 1)) * 0.85;

  // 옆으로 휘는 거리 = 회전 × spinDrift(비행 시간): 회전이 만드는 옆 가속도가 초당 1.2배씩 줄어드는 것까지 적분한 값
  const spinDrift = (t) => t / 1.2 - (1 - Math.exp(-1.2 * t)) / 1.44;

  function shootBall(p, power, curved = false, chip = false, aimOverride = null, powerShot = false, timed = false) {
    const fromSpot = game.state === "setpiece"; // 차면 경기가 재개되므로 미리 기억한다
    const fkWall = game.state === "setpiece" && game.setPiece?.kind === "freekick" ? game.setPiece.wall : null; // 차기 전에 확인 (차면 경기가 재개됨)
    const goalX = dirOf(p.team) * HALF_L;
    const aim = aimOverride ?? (p === game.controlled ? readMoveInput().y : 0);
    const goalDist = Math.hypot(goalX - p.x, p.y);
    const spread = shotSpread(p, power, { curved, chip, powerShot }) * (timed ? 0.5 : 1);
    const zone = p === game.controlled && aimOverride == null ? shotZone(p, readMoveInput()) : null;
    const aimY = (zone ? zone.y : shotAimY(p, aim)) + wobble() * spread;
    const dx = goalX - p.x;
    const dy = aimY - p.y;
    if (chip) {
      // 칩슛: 골라인 1.5m 뒤에 떨어지도록 높이 띄운다. 정확하지 않으면 길거나 짧다.
      const range = Math.max(4, Math.hypot(dx, dy) + 1.5 + wobble() * (0.8 + spread * 1.5));
      const speed = clamp(range * 0.55 + power * 2, 10, 21);
      kickBall(p, dx, dy, speed, clamp(GRAVITY * range / (2 * speed), 4, 10), 0, 0.45, "chip");
      game.ball.chip = true;
    } else {
      // 파워 슛: 더 빠르고(+15%), 낮고 곧게 날아간다.
      const speed = (14 + power * 19 + p.ovr * 0.05) * (curved ? 0.86 : powerShot ? 1.15 : 1) * (has(p, "cannon") ? 1.07 : 1);
      const spin = curved ? Math.sign(dx) * Math.sign(aimY - p.y || 1) * 6.5 : 0;
      // 감아차기는 휘는 방향과 주발로 인사이드/아웃프런트(트리벨라)가 정해진다.
      // 오른발 인사이드는 공이 왼쪽으로 휜다 (진행 방향 기준). 반대로 휘어야 하면 바깥발로 찬다.
      const f = Math.sign(dx) || 1;
      const bendLeft = spin * f > 0;
      const rightFoot = p.foot !== 1;
      const shotKind = curved ? (bendLeft === rightFoot ? "finesse" : "trivela") : powerShot ? "power" : "shot";
      // 골라인에서의 높이: 약하게 = 낮게 깔리는 슛, 세게 = 높게 뜨는 슛.
      let height = zone ? zoneHeight(zone.vz, power) : 0.3 + power * 1.35;
      // 게이지 85%를 넘기면 공이 떠서 크로스바(2.44m)를 넘길 수 있다. 멀고 능력치가 낮을수록 더 뜬다.
      if (power > 0.85) height += (power - 0.85) / 0.15 * rand(0.2, 1.5) * (1.3 - p.ovr / 100) * (0.7 + goalDist / 25);
      if (curved) height = Math.min(height, 1.8) + 0.2;
      if (powerShot) height = 0.25 + (height - 0.3) * 0.8;
      height = Math.max(0.12, height + wobble() * spread * 0.4); // 높이도 흔들린다: 구석 위를 노리면 크로스바를 넘길 수 있다
      const flight = Math.hypot(dx, dy) / speed;
      const startZ = !game.ball.owner && game.ball.z > 0.35 ? Math.min(game.ball.z, 1.3) : 0.11;
      const needed = (height - startZ + 0.5 * GRAVITY * flight * flight) / flight;
      // 멀리서 약하게 찬 슛은 포물선 대신 낮게 튀며 굴러간다 (정점을 노린 높이 +1m로 제한).
      const lift = clamp(Math.min(needed, Math.sqrt(2 * GRAVITY * (Math.max(height, 0.5) + 1))), 0.3, 9);
      // 휘는 만큼 반대쪽으로 겨눠 차서, 골라인에서 노린 곳에 닿게 한다 (휘는 거리는 비행 시간에 따라 다르다).
      kickBall(p, dx, dy - f * spin * spinDrift(flight), speed, lift, spin, powerShot ? Math.min(1, power + 0.15) : power, shotKind);
      // 아주 세게 찬 슛은 화면이 살짝 흔들린다. 파워 슛은 더 크게.
      if (powerShot) game.shake = { t: game.time, amp: 0.12 + power * 0.18 };
      else if (power > 0.75 && p.team === "home") game.shake = { t: game.time, amp: (power - 0.75) * 0.6 };
      game.kickFx = { t: game.time, x: p.x, y: p.y, kind: shotKind, power };
    }
    game.ball.shot = { p, team: p.team, d: goalDist, kind: chip ? "chip" : curved ? "curl" : powerShot ? "power" : "shot", timed, fromSpot };
    if (timed) {
      game.timedFx = game.time;
      say("완벽한 타이밍!", 2);
      rumble(0.7, 160);
    } else if (p === game.controlled) rumble(0.25 + power * 0.3, 90);
    if (fkWall) for (const w of fkWall) { w.jump = 0.6; w.jumpTop = 0.42; } // 직접 프리킥 슛이면 수비벽이 뛰어오른다
    p.shots++;
    if (game.practice && p.team === "home") game.practice.shots++;
    if (p.team === "home") game.stats.shotsMy++;
    else game.stats.shotsOpp++;
    const kind = chip ? "칩슛" : powerShot ? "파워 슛" : game.ball.kickKind === "trivela" ? "아웃프런트 감아차기" : curved ? "감아차기" : power > 0.7 ? "강력한 슈팅" : "슈팅";
    game.events.push({ minute: matchMinute(), text: `${p.name}의 ${kind}!` });
  }

  // auto: 압박하다 자동으로 발을 뻗은 경우 (반칙으로 보지 않는다)
  function doTackle(p, sliding, auto = false) {
    if (!game || game.state !== "play" || game.paused || !p || p.tackle > 0 || p.slide > 0) return;
    p.tackle = 0.38;
    if (sliding) p.slide = 0.62;
    const b = game.ball;
    if (b.owner?.holding) return; // 골키퍼가 손에 든 공은 뺏을 수 없다.
    if (b.owner && b.owner.team !== p.team && dist(p.x, p.y, b.owner.x, b.owner.y) < (sliding ? 2.35 : 1.65)) {
      const win = clamp(0.42 + (p.ovr - b.owner.ovr) * 0.02 + aiMul(p, "tackle") + (has(p, "wall") ? 0.1 : 0) - (has(b.owner, "dribbler") ? 0.08 : 0), 0.16, 0.86);
      if (Math.random() < win) {
        const victim = b.owner;
        knockDown(victim, sliding ? 0.95 : 0.6);
        b.owner = monHasBall(p);
        p.tackles++;
        game.stats.tackles++;
        game.events.push({ minute: matchMinute(), text: `${p.name}, 깔끔한 태클로 ${victim.name}에게서 볼을 뺏습니다!` });
      } else if (sliding) {
        const victim = b.owner;
        knockDown(victim, 1.0);
        game.events.push({ minute: matchMinute(), text: `${p.name}의 태클이 늦었습니다. 파울!` });
        commitFoul(p, victim, true);
      } else if (!auto && Math.random() < 0.12) {
        // 서서 하는 태클도 가끔 발을 걸어 반칙이 된다.
        const victim = b.owner;
        knockDown(victim, 0.7);
        game.events.push({ minute: matchMinute(), text: `${p.name}의 반칙!` });
        commitFoul(p, victim, false);
      }
    }
  }

  function monHasBall(p) {
    const b = game.ball;
    if (b.indirectTaker && b.indirectTaker !== p) b.indirectTaker = null;
    if (b.owner && b.owner !== p) {
      b.owner.skill = null; // 공을 뺏긴 선수는 하던 개인기를 멈춘다.
      b.owner.holding = false;
    }
    b.owner = p;
    if (p.drib) p.drib.recv = null;
    b.read = null;
    b.shot = null;
    b.spin = 0;
    b.chip = false;
    b.passTarget = null;
    b.vx = b.vy = b.vz = 0;
    b.z = 0.11;
    b.noPickup = 0.05;
    b.lastTouch = p;
    if (game.mode === "manager" && game.state === "play") {
      if (p.team === "home") {
        setControlled(p);
      } else {
        // 공을 뺏기면 방향키를 안 누르고 있을 때만 막기 좋은 수비수로 넘긴다.
        const input = readMoveInput();
        const c = game.controlled;
        const d = !input.x && !input.y && !held("protect") && !held("shoot") ? bestDefender() : null;
        if (d && c && dist(c.x, c.y, b.x, b.y) > dist(d.x, d.y, b.x, b.y) + 3) setControlled(d);
      }
    }
    return p;
  }

  /* ─────────────────────────── 공중볼 (점프·헤딩·경합·가슴 트래핑) ─────────────────────────── */

  function inOwnBox(p, x = p.x, y = p.y) {
    const goalX = (-dirOf(p.team)) * HALF_L;
    return Math.abs(x - goalX) < 16.5 && Math.abs(y) < 20.16;
  }

  // 떠 있는 공이 머리 높이(1.7m)까지 내려오는 자리와 시간. 아직 그 높이 아래면 null.
  function aerialSpot(b, h = HEAD_HEIGHT) {
    if (b.owner) return null;
    // 막 차서 아직 낮더라도 머리 위로 뜰 공이면 처음부터 떨어질 자리를 계산한다.
    const apex = b.z + Math.max(0, b.vz) ** 2 / (2 * GRAVITY);
    if (b.z < 1.2 && apex < HEAD_HEIGHT + 0.3) return null;
    const disc = b.vz * b.vz + 2 * GRAVITY * (b.z - h);
    if (disc < 0) return null;
    const t = (b.vz + Math.sqrt(disc)) / GRAVITY;
    if (t < 0) return null; // 이미 그 높이 아래로 내려온 공
    return { x: clamp(b.x + b.vx * t, -HALF_L, HALF_L), y: clamp(b.y + b.vy * t, -HALF_W, HALF_W), t };
  }

  // 넘어뜨리기: 잠깐 움직이지 못하고 넘어졌다가 일어난다.
  function knockDown(p, seconds) {
    if (!p || p.role === "GK") return;
    p.fall = seconds;
    p.fallDur = seconds;
    p.stun = Math.max(p.stun, seconds * 0.9);
    p.skill = null;
  }

  // 정면 높은 공은 점프 정점에서 두 손으로 막는다. 쳐 낸 뒤에는 공을 따라 팔이 꺾이지 않게 목표를 고정한다.
  function reachHighBall(p, y, z, time) {
    p.jump = .6;
    p.jumpTop = clamp(z - 1.91, .08, .65);
    p.highSave = { y, z: Math.min(z, 2.6), rise: clamp(time - .02, .06, .19) };
  }

  function heldBallHeight(p) {
    if (!p.highSave || !p.jump) return 1.05;
    // 잡은 높이에서 착지할 때까지 공을 가슴으로 당긴다.
    const u = clamp(p.jump / .32, 0, 1);
    return lerp(1.05, p.highSave.z, u*u*(3-2*u));
  }

  function gkCatch(p, text) {
    const b = game.ball;
    monHasBall(p);
    p.holding = true;
    p.decisionTimer = rand(0.8, 1.4);
    b.z = heldBallHeight(p);
    if (text) game.events.push({ minute: matchMinute(), text: `${p.name} ${text}` });
  }

  // 공을 맞히는 순간 공의 속도만 바꾼다 (위치·높이는 그대로).
  function redirectBall(p, dx, dy, speed, vz) {
    const b = game.ball;
    if (b.indirectTaker && b.indirectTaker !== p) b.indirectTaker = null;
    const l = Math.hypot(dx, dy) || 1;
    b.vx = dx / l * speed;
    b.vy = dy / l * speed;
    b.vz = vz;
    b.owner = null;
    b.lastTouch = p;
    b.passFrom = b.passTarget = null;
    b.noPickup = 0.2;
    b.spin = 0;
    b.chip = false;
    b.read = null;
    b.shot = null;
    b.hard = speed > 15;
    b.kickT = game.time;
    b.skipHead = null;
    p.holding = false;
    p.heading = Math.atan2(dy, dx);
  }

  // 헤딩: intent = "shot" | "pass" | "auto"
  function headBall(p, intent = "auto") {
    const b = game.ball;
    const dir = dirOf(p.team);
    const goalX = dir * HALF_L;
    const dGoal = dist(p.x, p.y, goalX, 0);
    const opp = nearestOpponent(p);
    const pressure = opp ? dist(p.x, p.y, opp.x, opp.y) : 99;
    const user = p === game.controlled;
    p.header = 0.35;
    // 상대 골문 앞(15m·정면)에서 머리에 닿으면 키를 안 눌러도 헤딩슛을 한다.
    const shot = intent === "shot" || (intent === "auto" && dGoal < 15 && Math.abs(p.y) < 11);
    // 낮게 온 공을 아무도 붙지 않았을 때는 가슴으로 받아 발밑에 떨군다.
    if (intent === "auto" && !shot && b.z < 1.6 && pressure > 1.7 && Math.hypot(b.vx - p.vx, b.vy - p.vy) < 18) {
      p.header = 0;
      p.chest = 0.42;
      const fx = p.vx * 0.5 + Math.cos(p.heading), fy = p.vy * 0.5 + Math.sin(p.heading);
      redirectBall(p, fx, fy, Math.hypot(fx, fy), 0.6);
      b.noPickup = 0.12;
      game.events.push({ minute: matchMinute(), text: `${p.name}의 가슴 트래핑.` });
      return;
    }
    if (shot && dGoal < 22) {
      // 헤딩슛: 골문 구석 아래로 내리꽂는다. 능력치가 낮을수록 빗나간다.
      const aim = user ? readMoveInput().y : (Math.random() < 0.5 ? -1 : 1);
      const miss = (1.45 - p.ovr / 100) * (0.6 + dGoal / 14) * aiMul(p, "shot");
      const ty = clamp(aim * 2.4, -2.8, 2.8) + wobble() * miss * 1.7;
      const dx = goalX - p.x, dy = ty - p.y;
      const speed = 11 + p.ovr * 0.08;
      const t = Math.hypot(dx, dy) / speed;
      redirectBall(p, dx, dy, speed, clamp((Math.max(0.15, 0.7 + wobble() * miss) - b.z + 0.5 * GRAVITY * t * t) / t, -6, 5));
      b.shot = { p, team: p.team, d: dGoal, kind: "header" };
      p.shots++;
      if (p.team === "home") game.stats.shotsMy++;
      else game.stats.shotsOpp++;
      game.events.push({ minute: matchMinute(), text: `${p.name}의 헤딩슛!` });
      return;
    }
    const nearOwnGoal = dist(p.x, p.y, -goalX, 0) < 26;
    if (nearOwnGoal && intent !== "pass") {
      // 걷어내기: 우리 골문 반대쪽 측면으로 높고 멀리.
      const side = Math.sign(p.y || rand(-1, 1));
      redirectBall(p, dir * rand(14, 20), side * rand(4, 12), 15, 6.5);
      game.events.push({ minute: matchMinute(), text: `${p.name}, 헤딩으로 걷어냅니다.` });
      return;
    }
    // 헤딩 패스: 가까운 동료에게 떨궈 준다. 없으면 앞으로 툭 떨어뜨린다.
    const mate = pickPassTarget(p, "short", user ? userAim(p, true) : { x: dir, y: 0 });
    if (mate && dist(p.x, p.y, mate.x, mate.y) < 20) {
      const dx = mate.x - p.x, dy = mate.y - p.y;
      const l = Math.hypot(dx, dy);
      const speed = clamp(l * 0.8, 6, 13);
      redirectBall(p, dx, dy, speed, clamp(GRAVITY * l / (2 * speed) * 0.5, 1, 4));
      b.passFrom = p;
      b.passTarget = { player: mate, x: mate.x, y: mate.y };
      p.passes++;
      if (p.team === "home") game.stats.passesMy++;
      else game.stats.passesOpp++;
    } else {
      redirectBall(p, dir * 8, 0, 8, 2);
    }
  }

  // 공중에 뜬 공에 슛 키: 골문을 등지고 있으면 오버헤드킥, 아니면 헤딩슛.
  function aerialShot(p) {
    const b = game.ball;
    const goalX = dirOf(p.team) * HALF_L;
    const toGoal = Math.atan2(-p.y, goalX - p.x);
    const facing = Math.abs(Math.atan2(Math.sin(toGoal - p.heading), Math.cos(toGoal - p.heading)));
    if (facing > 1.9 && b.z < 2.3 && dist(p.x, p.y, goalX, 0) < 24) {
      p.bicycle = 0.8;
      p.jump = 0.6;
      p.jumpTop = 0.55;
      const miss = 1.6 - p.ovr / 100;
      const ty = clamp(readMoveInput().y * 2.4, -3, 3) + wobble() * miss * 1.6;
      const dx = goalX - p.x, dy = ty - p.y;
      const speed = 17 + p.ovr * 0.08;
      const t = Math.hypot(dx, dy) / speed;
      redirectBall(p, dx, dy, speed, clamp((Math.max(0.2, 1.2 + wobble() * miss) - b.z + 0.5 * GRAVITY * t * t) / t, -4, 6));
      b.shot = { p, team: p.team, d: dist(p.x, p.y, goalX, 0), kind: "bicycle" };
      p.heading = Math.atan2(-dy, -dx); // 몸은 골문 반대쪽을 본 채 뒤로 넘어간다.
      p.shots++;
      if (p.team === "home") game.stats.shotsMy++;
      else game.stats.shotsOpp++;
      game.events.push({ minute: matchMinute(), text: `${p.name}의 오버헤드킥!!` });
      if (p.team === "home") game.shake = { t: game.time, amp: 0.12 };
      p.stun = 0.85; // 등으로 떨어졌다 일어난다.
      return;
    }
    p.jump = Math.max(p.jump, 0.5);
    p.jumpTop = Math.max(p.jumpTop || 0, clamp(b.z - HEAD_HEIGHT, 0.1, 0.6));
    headBall(p, "shot");
  }

  // 매 프레임 공중볼 처리: 점프 준비 → 골키퍼 캐치 → 머리에 닿은 선수 중 경합 승자가 헤딩
  function updateAerial(dt) {
    const b = game.ball;
    if (b.owner || b.z < 1.0 || game.state !== "play") return;
    // 방금 공을 찬(헤딩한) 선수는 0.45초 동안 자기 공에 다시 닿지 않는다.
    const free = (p) => p.stun <= 0 && p.dive <= 0 && p.fall <= 0 && !(b.lastTouch === p && game.time - (b.kickT ?? -9) < 0.45) &&
      !(b.skipHead?.player === p && game.time < b.skipHead.until) && !(b.passTarget && b.passFrom === p) &&
      !(b.read?.p === p && !b.read.loose); // 슛을 막는 중인 골키퍼는 머리로 걷어내거나 높은 공처럼 잡지 않는다
    // 0.22초 뒤 공이 머리 위 높이로 지나갈 선수는 미리 뛰어오른다.
    const t = 0.22;
    const fx = b.x + b.vx * t, fy = b.y + b.vy * t, fz = b.z + b.vz * t - 0.5 * GRAVITY * t * t;
    for (const p of game.players) {
      if (p.jump > 0 || !free(p) || (p.role === "GK" && inOwnBox(p))) continue;
      if (fz > 1.9 && fz < 2.95 && dist(p.x, p.y, fx, fy) < 1.7) {
        p.jump = 0.6;
        p.jumpTop = clamp(fz - HEAD_HEIGHT, 0.15, 0.62);
      }
    }
    if (b.noPickup > 0) return;
    // 골키퍼는 자기 박스 안 높은 공을 손으로 잡는다 (우리 편이 보낸 공은 제외).
    for (const p of game.players) {
      if (p.role !== "GK" || !inOwnBox(p) || !free(p) || b.lastTouch?.team === p.team) continue;
      if (b.z < 2.9 && dist(p.x, p.y, b.x, b.y) < 1.5) {
        if (b.z > 2.1) reachHighBall(p, b.y, b.z, .18);
        // 상대 공격수가 붙어 경합하면 잡지 못하고 주먹으로 쳐 내기도 한다.
        const rival = game.players.some((o) => o.team !== p.team && dist(o.x, o.y, b.x, b.y) < 1.5);
        if (rival && Math.random() < 0.4) {
          const away = dirOf(p.team);
          redirectBall(p, away * rand(8, 14), rand(-8, 8), 13, 5);
          p.header = 0.35;
          game.events.push({ minute: matchMinute(), text: `${p.name} 골키퍼가 주먹으로 쳐 냅니다.` });
        } else gkCatch(p, "골키퍼가 높은 공을 잡아냅니다.");
        return;
      }
    }
    // 머리가 닿는 선수: 서서 1.05~1.95m, 뛰면 점프 높이만큼 더 높이 닿는다.
    const reachTop = (p) => 1.95 + (p.jump > 0 ? (p.jumpTop || 0.4) : 0) + 0.25;
    const canReach = (p, r) => free(p) && b.z > 1.05 && b.z < reachTop(p) && dist(p.x, p.y, b.x, b.y) < r;
    if (!game.players.some((p) => canReach(p, 1.25))) return;
    // 누군가 머리에 닿는 순간, 1.7m 안에서 함께 뛰어오른 선수들이 모두 경합한다.
    const contenders = game.players.filter((p) => canReach(p, 1.7));
    // 경합: 능력치·거리·점프·노린 선수 여부·우리 박스 수비에 운을 더해 승자를 정한다.
    let winner = null, best = -Infinity;
    for (const p of contenders) {
      const score = p.ovr * 0.5 - dist(p.x, p.y, b.x, b.y) * 12 + (p.jump > 0 ? 8 : 0) +
        (b.passTarget?.player === p ? 6 : 0) + (has(p, "aerial") ? 7 : 0) + (p.role !== "GK" && inOwnBox(p) ? 8 : 0) + rand(0, 22);
      if (score > best) { best = score; winner = p; }
    }
    const teams = new Set(contenders.map((p) => p.team));
    for (const p of contenders) {
      if (p !== winner && p.team !== winner.team && Math.random() < 0.3) {
        knockDown(p, 0.6); // 몸싸움에서 밀려 넘어진다.
        // 가끔은 위험한 플레이(높은 발·밀기)로 간접 프리킥이 선언된다.
        if (Math.random() < 0.22) {
          game.events.push({ minute: matchMinute(), text: `${winner.name}의 위험한 플레이!` });
          awardFoul(winner, p, true);
          return;
        }
      }
    }
    if (teams.size > 1) game.events.push({ minute: matchMinute(), text: `공중볼 경합에서 ${winner.name} 승리!` });
    const user = winner === game.controlled;
    let intent = user ? (held("shoot") ? "shot" : held("pass") || held("through") || held("lob") ? "pass" : "auto") : "auto";
    const queuedHeader = user && game.queued && intent === "auto";
    if (queuedHeader) intent = game.queued.kind === "shot" ? "shot" : "pass";
    const intended = b.passTarget?.player === winner;
    // 빠른 공(슛 등)은 받는 선수 기준 상대 속도가 클수록 머리·가슴으로 다 막지 못한다: 그냥 지나가거나 굴절된다.
    const rel = Math.hypot(b.vx - winner.vx, b.vy - winner.vy);
    if (rel > 15 && !intended) {
      const control = clamp(1.45 - rel / 22 + (winner.ovr - 70) * 0.01, 0.15, 0.85);
      if (Math.random() > control) {
        if (Math.random() < 0.5) {
          b.skipHead = { player: winner, until: game.time + 0.35 }; // 머리 위로 스쳐 지나간다.
        } else {
          const a = Math.atan2(b.vy, b.vx) + rand(-0.4, 0.4);
          const sp = Math.hypot(b.vx, b.vy) * 0.75;
          b.vx = Math.cos(a) * sp;
          b.vy = Math.sin(a) * sp;
          b.vz += 1.5;
          b.lastTouch = winner;
          b.kickT = game.time;
          b.passFrom = b.passTarget = null;
          b.read = null; // 방향이 바뀐 공은 골키퍼가 처음부터 다시 읽는다
          game.events.push({ minute: matchMinute(), text: `${winner.name}의 몸에 맞고 굴절됩니다.` });
        }
        return;
      }
    }
    // 혼자 받는 높은 공은 머리로 건드리지 않고 가슴 높이까지 기다렸다 트래핑한다.
    const dir = dirOf(winner.team);
    const inShotZone = dist(winner.x, winner.y, dir * HALF_L, 0) < 15 && Math.abs(winner.y) < 11;
    if (intent === "auto" && intended && contenders.length === 1 && b.z > 1.6 && !inShotZone) {
      const opp = nearestOpponent(winner);
      if (!opp || dist(opp.x, opp.y, winner.x, winner.y) > 2.5) return;
    }
    if (queuedHeader) game.queued = null; // 실제로 머리에 맞힐 때 미리 입력을 쓴다.
    headBall(winner, intent);
  }

  /* ─────────────────────────── 세트피스 (골킥·프리킥·페널티킥·코너킥) ─────────────────────────── */

  function nearestTo(list, x, y) {
    let best = null, bd = Infinity;
    for (const p of list) {
      const d = dist(p.x, p.y, x, y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  function pickTaker(kind, team) {
    const mates = game.players.filter((p) => p.team === team);
    if (kind === "goalkick") return mates.find((p) => p.role === "GK");
    // 선수 모드에서는 내 선수가 프리킥·페널티킥을 찬다.
    if (game.mode === "player" && team === "home" && game.focus && game.focus.role !== "GK" && (kind === "freekick" || kind === "penalty")) return game.focus;
    const field = mates.filter((p) => p.role !== "GK");
    if (kind === "penalty") return field.reduce((a, p) => (p.ovr > a.ovr ? p : a));
    const pool = field.filter((p) => (kind === "corner" ? p.role === "MID" : p.role !== "DEF"));
    return nearestTo(pool.length ? pool : field, game.ball.x, game.ball.y);
  }

  // 키커가 공을 보낼 기본 방향
  function setPieceAim(sp) {
    const goalX = goalXOf(sp.team), dir = dirOf(sp.team);
    if (sp.kind === "goalkick") return { x: -goalX + dir * 30, y: sp.y * 0.5 };
    if (sp.kind === "corner") return { x: goalX - dir * 10, y: 0 };
    return { x: goalX, y: 0 };
  }

  // 반칙: 상대 박스 안이면 페널티킥, 아니면 직접(또는 간접) 프리킥
  // 반칙: 카드를 정하고, 우리 팀이 공격 중이면 어드밴티지(경기를 이어 감), 아니면 바로 프리킥.
  function commitFoul(fouler, victim, hard) {
    const card = decideCard(fouler, victim, hard);
    const b = game.ball;
    const team = victim.team, dir = dirOf(team);
    const spot = { team, x: victim.x, y: victim.y };
    const mateNear = game.players.some((m) => m.team === team && m !== victim && dist(m.x, m.y, b.x, b.y) < 7);
    if (!inOwnBox(fouler, victim.x, victim.y) && victim.x * dir > 0 && mateNear && card !== "red") {
      // 공은 흘러가고, 2.6초 안에 우리 팀이 공을 잡으면 그대로 진행한다.
      if (b.owner === victim) {
        b.owner = null;
        b.vx = victim.vx * 0.5 + Math.cos(victim.heading) * 2.5;
        b.vy = victim.vy * 0.5 + Math.sin(victim.heading) * 2.5;
        b.lastTouch = victim; b.noPickup = 0.15; b.passFrom = b.passTarget = null;
      }
      game.advantage = { team, fouler, spot, start: game.time, until: game.time + 2.6 };
      if (card) giveCard(fouler, card);
      say("어드밴티지! 주심이 경기를 이어 갑니다", 2);
      return;
    }
    if (card) game.cardNote = giveCard(fouler, card);
    awardFoul(fouler, spot);
  }

  // 카드: 결정적인 득점 기회를 반칙으로 막으면(피해자 앞에 막을 수비가 없음) 퇴장 위험이 크다.
  function decideCard(fouler, victim, hard) {
    if (fouler.role === "GK" && !hard) return null;
    const dir = dirOf(victim.team), goalX = dir * HALF_L;
    const toGoal = dist(victim.x, victim.y, goalX, 0);
    const cover = game.players.some((o) => o.team === fouler.team && o !== fouler && o.role !== "GK"
      && (goalX - o.x) * dir < (goalX - victim.x) * dir && Math.abs(o.y - victim.y) < 8);
    const dogso = toGoal < 26 && !cover;
    const r = Math.random();
    let card = dogso ? (r < 0.55 ? "red" : "yellow") : hard ? (r < 0.04 ? "red" : r < 0.42 ? "yellow" : null) : (r < 0.15 ? "yellow" : null);
    if (card === "yellow" && fouler.yellow) card = "red"; // 경고 누적
    return card;
  }

  // 카드 주기: 선수 모드의 내 선수는 퇴장 대신 경고만 받는다 (경기를 끝까지 뛸 수 있게).
  function giveCard(p, card) {
    if (card === "red" && game.mode === "player" && p === game.focus) card = "yellow";
    const second = card === "red" && p.yellow;
    if (card === "yellow") p.yellow = (p.yellow || 0) + 1;
    p.cardShow = { kind: card, until: game.time + 3 };
    const label = card === "yellow" ? "🟨 경고" : second ? "🟨🟥 경고 누적 퇴장" : "🟥 퇴장";
    game.events.push({ minute: matchMinute(), text: `${p.name} ${card === "yellow" ? "경고" : "퇴장"}!` });
    if (card === "red") sendOff(p);
    return `${label} ${p.name}`;
  }

  // 퇴장: 경기장에서 빼고 남은 선수로 뛴다.
  function sendOff(p) {
    const i = game.players.indexOf(p);
    if (i < 0) return;
    game.players.splice(i, 1);
    game.sentOff.push(p);
    p.sentOff = true;
    p.skill = null; p.windup = 0; p.windupAction = null;
    const b = game.ball;
    if (b.owner === p) { b.owner = null; b.lastTouch = p; }
    if (b.passTarget?.player === p) b.passTarget = null;
    game.replayBuf = []; // 선수 수가 바뀌었으니 리플레이 기록을 새로 시작한다
    if (game.controlled === p) {
      const mate = game.players.filter((m) => m.team === p.team && m.role !== "GK").sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y))[0];
      if (mate) setControlled(mate);
    }
  }

  // 어드밴티지: 우리 팀이 다시 공을 잡으면 그대로 진행, 상대가 잡거나 시간이 지나면 반칙 자리로 돌아가 프리킥.
  function updateAdvantage() {
    const a = game.advantage;
    if (!a) return;
    if (game.state !== "play") { game.advantage = null; return; }
    const o = game.ball.owner;
    if (o && o.team === a.team && game.time - a.start > 0.25) {
      game.advantage = null;
      game.events.push({ minute: matchMinute(), text: "어드밴티지 적용, 경기가 이어집니다." });
    } else if ((o && o.team !== a.team) || game.time > a.until) {
      game.advantage = null;
      awardFoul(a.fouler, a.spot);
    }
  }

  // 오프사이드 위치: 상대 진영에서 공보다 앞, 그리고 뒤에서 두 번째 상대(골키퍼 다음 마지막 수비)보다 앞에 있는 동료
  function offsidePlayers(passer) {
    const dir = dirOf(passer.team), b = game.ball;
    const line = offsideLine(passer.team);
    const set = new Set();
    for (const m of game.players) {
      if (m.team !== passer.team || m === passer || m.role === "GK") continue;
      if (m.x * dir > 0 && (m.x - b.x) * dir > 0.3 && (m.x - line) * dir > 0.35) set.add(m);
    }
    return set;
  }

  function callOffside(player) {
    const def = player.team === "home" ? "away" : "home";
    // 가까운 부심이 깃발을 든다
    const ar = (game.officials || []).filter((o) => o.role === "AR").sort((a, c) => Math.abs(a.x - player.x) - Math.abs(c.x - player.x))[0];
    if (ar) ar.flagUntil = game.time + 2.2;
    game.events.push({ minute: matchMinute(), text: `오프사이드! ${player.name}` });
    game.offsideNote = "🚩 오프사이드";
    awardSetPiece("freekick", def, player.x, player.y, { indirect: true });
  }

  function awardFoul(fouler, victim, indirect = false) {
    const team = victim.team;
    const dir = dirOf(team);
    if (!indirect && inOwnBox(fouler, victim.x, victim.y)) {
      awardSetPiece("penalty", team, goalXOf(team) - dir * 11, 0);
      return;
    }
    let x = victim.x, y = victim.y;
    // 간접 프리킥이 골 에어리어 안이면 골 에어리어 선으로 뺀다.
    if (Math.abs(goalXOf(team) - x) < 5.5 && Math.abs(y) < 9.16) x = goalXOf(team) - dir * 5.5;
    awardSetPiece("freekick", team, x, y, { indirect });
  }

  function awardSetPiece(kind, team, x, y, opts = {}) {
    const b = game.ball;
    stopActions();
    game.charging = false;
    b.owner = null;
    b.vx = b.vy = b.vz = 0;
    b.z = 0.11;
    b.spin = 0;
    b.x = clamp(x, -HALF_L + 0.3, HALF_L - 0.3);
    b.y = clamp(y, -HALF_W + 0.3, HALF_W - 0.3);
    b.passFrom = b.passTarget = null;
    b.indirectTaker = null;
    b.penalty = null;
    const sp = { kind, team, x: b.x, y: b.y, taker: pickTaker(kind, team), indirect: !!opts.indirect, targets: new Map() };
    planSetPiece(sp);
    game.state = "dead";
    game.dead = { type: kind, timer: 1.6, duration: 1.6, team, thrower: null, setPiece: sp };
    addStoppage(kind === "penalty" ? 0.6 : kind === "freekick" ? 0.3 : 0.08);
    const note = [game.offsideNote, game.cardNote].filter(Boolean).join(" · ");
    game.offsideNote = game.cardNote = null;
    const name = (note ? note + " → " : "") + (sp.indirect ? "간접 프리킥" : SET_NAMES[kind]);
    const userTakes = team === "home" && (game.mode === "manager" || sp.taker === game.focus);
    const hint = kind === "penalty" && team === "away" ? "방향키로 골키퍼가 뛸 쪽을 고르세요" : userTakes ? (kind === "penalty" ? "방향키로 노리고 D(K) 슛" : "S·W·A(J·L·I) 패스 · D(K) 슛") : (team === "home" ? game.myName : game.oppName);
    showBanner(name, hint, 2);
    if (kind === "freekick" || kind === "penalty") sfx("whistle", kind === "penalty", kind === "penalty" ? 1 : 2);
    if (kind !== "goalkick" && kind !== "corner") game.events.push({ minute: matchMinute(), text: `${name} (${team === "home" ? game.myName : game.oppName})` });
  }

  // 수비벽·코너킥 자리 배정 (선수 → 목표 지점)
  function planSetPiece(sp) {
    const goalX = goalXOf(sp.team), dir = dirOf(sp.team);
    const def = otherTeam(sp.team);
    const dGoal = dist(sp.x, sp.y, goalX, 0);
    if (sp.kind === "freekick" && !sp.indirect && dGoal < 32) {
      // 수비벽: 공과 골문 사이 9.15m 지점에 3~4명이 나란히 선다 (가까운 골대 쪽을 가린다).
      const aimY = Math.sign(sp.y || 1) * 1.6;
      const ux = (goalX - sp.x) / Math.hypot(goalX - sp.x, aimY - sp.y), uy = (aimY - sp.y) / Math.hypot(goalX - sp.x, aimY - sp.y);
      const cx = sp.x + ux * 9.15, cy = sp.y + uy * 9.15;
      const n = dGoal < 22 ? 4 : 3;
      const wall = game.players.filter((p) => p.team === def && p.role !== "GK")
        .sort((a, b) => dist(a.x, a.y, cx, cy) - dist(b.x, b.y, cx, cy)).slice(0, n);
      sp.wall = wall;
      wall.forEach((p, i) => {
        const off = (i - (n - 1) / 2) * 0.62;
        sp.targets.set(p, { x: cx - uy * off, y: cy + ux * off });
      });
    }
    if (sp.kind === "corner") {
      // 공격수 넷은 박스 안 가까운 골대·페널티 스폿·먼 골대·박스 끝에, 수비는 한 명씩 붙는다.
      const side = Math.sign(sp.y || 1);
      const spots = [[6, side * 2.5], [11, 0], [8, -side * 3.5], [15, side * 1]];
      const atts = game.players.filter((p) => p.team === sp.team && p !== sp.taker && p.role !== "GK" && p.role !== "DEF")
        .sort((a, b) => (a.role === "ATT" ? 0 : 1) - (b.role === "ATT" ? 0 : 1)).slice(0, 4);
      const defs = game.players.filter((p) => p.team === def && p.role !== "GK");
      atts.forEach((p, i) => {
        const t = { x: goalX - dir * spots[i][0], y: spots[i][1] };
        sp.targets.set(p, t);
        const marker = nearestTo(defs.filter((d) => !sp.targets.has(d)), t.x, t.y);
        if (marker) sp.targets.set(marker, { x: t.x + dir * 0.9, y: t.y + 0.4 });
      });
      const post = nearestTo(defs.filter((d) => !sp.targets.has(d)), goalX, side * 3);
      if (post) sp.targets.set(post, { x: goalX - dir * 1.2, y: side * 3.2 });
    }
  }

  // 세트피스 동안 각 선수가 설 자리
  function setPieceTarget(p, sp) {
    const goalX = goalXOf(sp.team), dir = dirOf(sp.team);
    if (p === sp.taker) {
      const aim = setPieceAim(sp);
      const l = Math.hypot(aim.x - sp.x, aim.y - sp.y) || 1;
      return { x: sp.x - (aim.x - sp.x) / l * 0.75, y: sp.y - (aim.y - sp.y) / l * 0.75 };
    }
    if (game.shootout?.spots.has(p)) return game.shootout.spots.get(p);
    if (sp.targets.has(p)) return sp.targets.get(p);
    const attacking = p.team === sp.team;
    let a = anchorOf(p, game.ball);
    if (sp.kind === "penalty") {
      if (!attacking && p.role === "GK") return { x: goalX - dir * 0.4, y: 0 };
      // 나머지는 모두 페널티 박스와 아크 밖
      const lineX = goalX - dir * 19;
      return { x: dir > 0 ? Math.min(a.x, lineX) : Math.max(a.x, lineX), y: clamp(a.y, -20, 20) };
    }
    if (sp.kind === "goalkick" && !attacking && p.role !== "GK") {
      // 골킥: 상대는 키커 팀 페널티 박스 밖으로
      const ownGoal = -goalX;
      if (Math.abs(a.x - ownGoal) < 17.5 && Math.abs(a.y) < 21) a = { x: ownGoal + dir * 18.5, y: a.y };
    }
    if (!attacking && p.role !== "GK") {
      // 수비팀은 공에서 9.15m 밖
      const d = dist(a.x, a.y, sp.x, sp.y);
      if (d < 9.3) {
        const ux = (a.x - sp.x) / (d || 1), uy = (a.y - sp.y) / (d || 1);
        a = { x: sp.x + ux * 9.4, y: sp.y + uy * 9.4 };
      }
    }
    return a;
  }

  // 걸어 들어가기가 끝나면 키커에게 공을 주고 찰 때까지 기다린다.
  function enterSetPiece(sp) {
    const b = game.ball;
    const t = sp.taker;
    const spot = setPieceTarget(t, sp);
    t.x = spot.x;
    t.y = spot.y;
    t.vx = t.vy = 0;
    const aim = setPieceAim(sp);
    t.heading = Math.atan2(aim.y - sp.y, aim.x - sp.x);
    sp.baseHeading = t.heading;
    game.dead = null;
    monHasBall(t);
    game.state = "setpiece";
    game.setPiece = sp;
    // 감독 모드에서는 우리 팀 키커를 직접 조작한다 (선수 모드는 내 선수가 키커일 때만).
    if (t.team === "home" && (game.mode === "manager" || game.shootout)) setControlled(t);
    if (sp.kind === "penalty" && !(t.team === "home" && t === game.controlled)) {
      // 상대·동료 키커: 찰 곳을 미리 정하고 몸을 살짝 그쪽으로 튼다. 열 번 중 세 번은 속임수다.
      sp.aim = pickOne([-1, -0.7, 0.7, 1]);
      sp.baseHeading = t.heading += Math.sign(sp.aim) * dirOf(sp.team) * (Math.random() < 0.7 ? 0.3 : -0.3);
    }
    b.x = sp.x;
    b.y = sp.y;
    sp.userTakes = t === game.controlled && t.team === "home";
    // 페널티킥: 아직 박스 안에 남은 선수는 바로 박스 밖 자리로 옮긴다.
    if (sp.kind === "penalty") {
      for (const p of game.players) {
        if (p === t || p.role === "GK") continue;
        const a = setPieceTarget(p, sp);
        if (Math.abs(p.x - goalXOf(sp.team)) < 19 && Math.abs(p.y) < 21) { p.x = a.x; p.y = a.y; p.vx = p.vy = 0; }
      }
    }
    sp.aiAt = game.time + rand(1.1, 1.9);
    sp.userUntil = game.time + 10;
  }

  function updateSetPiece(dt) {
    const sp = game.setPiece;
    const b = game.ball;
    if (!sp) { game.state = "play"; return; }
    updateOfficials(dt);
    for (const p of game.players) {
      if (p === sp.taker) { advancePlayer(p, 0, 0, dt); continue; }
      const a = setPieceTarget(p, sp);
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      const v = d > 0.3 ? seekVelocity(p, a.x, a.y, Math.min(p.speed, 4.5), 0.3) : { vx: 0, vy: 0 };
      advancePlayer(p, v.vx, v.vy, dt, Math.atan2(b.y - p.y, b.x - p.x));
    }
    // 공은 제자리에, 키커는 방향키로 노리는 쪽을 본다 (기본 방향 ±40°).
    b.x = sp.x; b.y = sp.y; b.z = 0.11; b.vx = b.vy = b.vz = 0;
    const t = sp.taker;
    if (sp.userTakes && game.controlled === t) {
      const input = readMoveInput();
      if (Math.hypot(input.x, input.y) > 0.3) {
        const want = Math.atan2(input.y, input.x);
        t.heading = sp.baseHeading + clamp(Math.atan2(Math.sin(want - sp.baseHeading), Math.cos(want - sp.baseHeading)), -0.7, 0.7);
      }
      if (game.time < sp.userUntil) return; // 10초 안에 안 차면 대신 찬다.
    } else if (game.time < sp.aiAt) return;
    aiTakeSetPiece(sp);
  }

  // AI 키커: 페널티킥은 구석으로, 가까운 직접 프리킥은 벽을 감아서, 코너킥은 박스 안 공격수에게 크로스
  function aiTakeSetPiece(sp) {
    const p = sp.taker;
    const goalX = goalXOf(sp.team);
    const dGoal = dist(p.x, p.y, goalX, 0);
    if (sp.kind === "penalty") return shootBall(p, rand(0.6, 0.84), false, false, sp.aim ?? pickOne([-1, -0.7, 0.7, 1]));
    if (sp.kind === "freekick" && !sp.indirect && dGoal < 28 && Math.abs(p.y) < 18) {
      return shootBall(p, rand(0.66, 0.8), true, false, pickOne([-0.9, 0.9]));
    }
    if (sp.kind === "corner") {
      const target = [...sp.targets.keys()].find((q) => q.team === sp.team && q.role === "ATT") || null;
      return doPass(p, "lob", target, null, 0.5);
    }
    if (sp.kind === "goalkick") return doPass(p, Math.random() < 0.6 ? "lob" : "short");
    doPass(p, sp.indirect && dGoal < 35 ? "lob" : "short");
  }

  /* ─────────────────────────── 룰 / 데드볼 ─────────────────────────── */
  // 기록용 분: 추가시간 중에는 45·90으로 고정한다.
  function matchMinute() {
    return Math.max(1, Math.min(HALF_END[game.half] || 120, Math.round(game.clock)));
  }


  function recordReplay(contact = false) {
    const buf = game.replayBuf;
    if (buf.length) {
      const age = game.time - buf[buf.length - 1].t;
      if (age > .3) buf.length = 0;
      else if (!contact && age < .05) return;
      else if (age === 0) buf.pop(); // 같은 시각에 키를 놓았으면 공을 찬 순간으로 갱신한다.
    }
    const b = game.ball;
    buf.push({
      t: game.time,
      ball: [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.spin],
      owner: b.owner, kickKind: b.kickKind, netHit: game.dead?.type === "goal" ? game.netHit : null,
      players: game.players.map((p) => REPLAY_FIELDS.map((k) => p[k] || 0)),
      kinds: game.players.map((p) => p.kickType || "pass"),
    });
    while (buf.length > 120) buf.shift(); // 최근 6초
  }

  function startReplay(kickoff) {
    const frames = game.replayBuf.slice(-100);
    game.replayBuf = [];
    if (frames.length < 10) return false;
    const list = game.players.slice(); // 나중에 선수가 퇴장해도 같은 선수에게 다시 입히도록 함께 기억한다
    game.replay = { frames, list, t: 0, kickoff, angle: rand(-0.6, 0.6), goalSide: Math.sign(game.ball.x) || 1 };
    if (game.highlights.length < 8) game.highlights.push({ frames, list, goalSide: game.replay.goalSide, label: game.goals[game.goals.length - 1] });
    game.state = "replay";
    for (const p of game.players) p.cheer = null;
    showBanner("REPLAY", "중계 각도 → 골대 뒤 각도 · Enter 건너뛰기", 99);
    return true;
  }

  // 경기 뒤 하이라이트: 골 장면을 차례로 보여 준다.
  function playHighlights(i = 0) {
    const h = game.highlights[i];
    if (!h) { game.state = "finished"; showFinishPanel(); return; }
    dom.modal.classList.remove("is-show");
    game.state = "replay";
    game.replay = { frames: h.frames, list: h.list, t: 0, angle: rand(-0.6, 0.6), goalSide: h.goalSide, highlight: i };
    const g = h.label;
    showBanner(`하이라이트 ${i + 1}/${game.highlights.length}`, g ? `${g.minute}' ${g.ownGoal ? "자책골" : g.name}${g.assist ? " (도움 " + g.assist + ")" : ""} · Enter 다음` : "Enter 다음", 99);
  }

  // 정기 기록과 킥·득점 순간 사이를 연결하되 동작 시작 신호는 앞당기지 않는다.
  const replayFlags = new Set(["holding", "diveDir", "diveHeight", "diveReach", "kickDur", "kickPower", "diveDur", "jumpTop", "highSave", "fallDur", "windupDur", "kickHigh",
    "tapDur", "tapHit", "tapFoot", "tapType", "tapStyle", "tapVar", "shielding"]);
  const replayTimers = new Set(["kickAnim", "tackle", "slide", "dive", "jump", "header", "chest", "bicycle", "fall", "windup", "tapT"]);
  function updateReplay(dt) {
    const r = game.replay;
    r.t += dt * 0.55; // 느린 화면
    const frames = r.frames;
    const t0 = frames[0].t + r.t;
    let i = 0;
    while (i < frames.length - 1 && frames[i + 1].t <= t0) i++;
    const fr = frames[i], next = frames[i + 1] || fr;
    const u = next.t > fr.t ? clamp((t0-fr.t)/(next.t-fr.t), 0, 1) : 0;
    (r.list || game.players).forEach((p, j) => {
      if (!fr.players[j]) return;
      const from = fr.players[j], to = next.players[j] || from;
      REPLAY_FIELDS.forEach((k, n) => {
        const a = from[n], b = to[n];
        if (a === b || replayFlags.has(k) || (replayTimers.has(k) && b > a)) p[k] = a;
        else if (k === "heading") p[k] = a + angleDiff(b,a)*u;
        else if (k === "gaitPhase") p[k] = (a + ((b-a+1.5)%1-.5)*u + 1)%1;
        else p[k] = lerp(a,b,u);
      });
      p.kickType = fr.kinds[j];
    });
    r.u = (i + u) / Math.max(1, frames.length - 1);
    r.netHit = fr.netHit;
    r.frameTime = t0;
    const b = game.ball;
    // 공이 발을 떠난 뒤의 속도와 회전을 앞선 드리블 장면에 섞지 않는다.
    b.owner = fr.owner || null;
    b.kickKind = fr.kickKind;
    b.vx = fr.ball[3] || 0;
    b.vy = fr.ball[4] || 0;
    b.vz = fr.ball[5] || 0;
    b.spin = fr.ball[6] || 0;
    b.x = lerp(fr.ball[0], next.ball[0], u);
    b.y = lerp(fr.ball[1], next.ball[1], u);
    b.z = lerp(fr.ball[2], next.ball[2], u);
    if (i >= frames.length - 1) endReplay();
  }

  function endReplay() {
    const r = game.replay;
    game.replay = null;
    hideBanner();
    if (r && r.highlight != null) { playHighlights(r.highlight + 1); return; }
    resetPositions(game, r?.kickoff || "home");
    game.state = "play";
    say("킥오프로 경기가 다시 시작됩니다.", 1);
  }

  /* ─────────────────────────── 선수 교체 ─────────────────────────── */

  // 경기장 위 선수 자리(p)에 후보(info)를 넣는다. 나간 선수의 기록은 평점용으로 따로 남긴다.
  function substitute(p, info) {
    const bench = game.bench[p.team];
    const i = bench.indexOf(info);
    if (i < 0 || game.subsLeft[p.team] <= 0 || p === game.focus || p.sentOff || game.shootout || (game.setPiece?.taker === p) || game.dead?.setPiece?.taker === p) return false;
    bench.splice(i, 1);
    game.subsLeft[p.team]--;
    game.subbedOff.push({ ...p });
    game.subs.push({ team: p.team, outId: p.playerId, inId: info.playerId, out: p.name, in: info.name, minute: matchMinute(), energy: Math.round(p.energy) });
    Object.assign(p, {
      name: info.name, num: info.num, ovr: info.ovr, stamina: info.stamina, playerId: info.playerId, skin: info.skin, hair: info.hair,
      goals: 0, assists: 0, shots: 0, passes: 0, completed: 0, tackles: 0, saves: 0, yellow: 0, lastPass: null,
      skill: null, stun: 0, fall: 0, windup: 0, windupAction: null, foolImmuneUntil: 0,
    });
    preparePlayer(p);
    // 나간 선수가 한 패스가 새 선수의 도움으로 남지 않게 한다
    if (game.ball.shot?.p === p) game.ball.shot = null;
    if (game.ball.passFrom === p) game.ball.passFrom = null;
    for (const q of game.players) if (q.lastPass?.from === p) q.lastPass = null;
    stadium?.refreshPlayer?.(p);
    const last = game.subs[game.subs.length - 1];
    game.events.push({ minute: last.minute, text: `${p.team === "home" ? game.myName : game.oppName} 선수 교체: ${last.out} ↔ ${last.in}` });
    addStoppage(0.3);
    updateHUD(true);
    return true;
  }

  // 감독 AI: 공이 멈춘 사이 58·70·80분(연장은 100분)에 가장 지친 선수를 바꾼다. 선수 모드는 우리 팀도 알아서 바꾼다.
  const AUTO_SUB_AT = [58, 70, 80, 100];
  function autoSubs() {
    if (game.practice || game.shootout) return;
    for (const team of game.mode === "player" ? ["away", "home"] : ["away"]) {
      const at = AUTO_SUB_AT[game.autoSubAt[team]];
      if (at == null || game.clock < at) continue;
      game.autoSubAt[team]++;
      const out = game.players.filter((p) => p.team === team && p.role !== "GK" && p !== game.focus && p.energy < 72).sort((a, c) => a.energy - c.energy)[0];
      const field = out && game.bench[team].filter((s) => s.role !== "GK");
      const info = field && (field.find((s) => s.role === out.role) || field[0]);
      if (info) substitute(out, info);
    }
  }

  function addStoppage(minutes) {
    game.stoppage[game.half] = (game.stoppage[game.half] || 0) + minutes;
  }

  function stopActions() {
    for (const p of game.players) { p.skill = null; p.windup = 0; p.windupAction = null; }
    game.ball.read = null;
    game.queued = null;
    game.passCharge = game.passPreview = null;
    game.chargeQueued = false;
  }

  function setDead(type, duration, x, y, team) {
    const b = game.ball;
    stopActions();
    b.owner = null;
    b.vx = b.vy = b.vz = 0;
    b.z = 0;
    b.x = clamp(x, -HALF_L + 1, HALF_L - 1);
    b.y = clamp(y, -HALF_W + 0.8, HALF_W - 0.8);
    game.state = "dead";
    game.charging = false;
    b.passFrom = b.passTarget = null;
    b.spin = 0;
    const thrower = nearestToBall(team, type === "goalkick");
    if (thrower) {
      thrower.x = b.x - (dirOf(thrower.team) * 0.9);
      thrower.y = b.y;
      thrower.vx = thrower.vy = 0;
    }
    game.dead = { type, timer: duration, duration, team, thrower };
  }

  function throwIn() {
    if (game.shootout) return shootoutResult(false);
    const b = game.ball;
    const last = b.lastTouch;
    const team = last ? (last.team === "home" ? "away" : "home") : "home";
    setDead("throwin", 1.0, clamp(b.x, -HALF_L + 3, HALF_L - 3), Math.sign(b.y || 1) * (HALF_W - 0.6), team);
  }

  function restartBehind() {
    if (game.shootout) return shootoutResult(false);
    const b = game.ball;
    if (["shot", "power", "finesse", "trivela", "chip"].includes(b.kickKind) && game.time - (b.kickT || 0) < 3) sfx("ooh"); // 아쉽게 빗나간 슛
    const last = b.lastTouch;
    if (b.shot && last === b.shot.p) {
      const over = b.z > GOAL_H && Math.abs(b.y) < GOAL_HALF + 0.6;
      game.events.push({ minute: matchMinute(), text: `${last.name}의 슛이 ${over ? "크로스바를 넘어갑니다." : "골문을 빗나갑니다."}` });
    }
    const attackingSide = teamAttacking(b.x > 0 ? 1 : -1);
    const sx = b.x > 0 ? 1 : -1, sy = Math.sign(b.y || 1);
    if (!last || last.team === attackingSide) {
      // 공격팀이 골라인 밖으로 내보냄 → 수비팀 골킥 (골 에어리어 모서리에서 골키퍼가 찬다)
      awardSetPiece("goalkick", otherTeam(attackingSide), sx * (HALF_L - 5.5), sy * 5);
    } else {
      // 수비팀이 내보냄 → 공격팀 코너킥
      awardSetPiece("corner", attackingSide, sx * (HALF_L - 0.5), sy * (HALF_W - 0.5));
    }
  }

  function scoreGoal(team) {
    const b = game.ball;
    if (game.shootout) {
      game.netHit = { side: Math.sign(b.x), y: b.y, z: b.z, t: game.time, power: clamp(Math.hypot(b.vx, b.vy) / 25, 0.4, 1.4) };
      b.vx *= 0.45; b.vy *= 0.45; b.vz = Math.min(b.vz, 1.5); b.spin = 0;
      return shootoutResult(true);
    }
    if (b.indirectTaker && b.lastTouch === b.indirectTaker) {
      game.events.push({ minute: matchMinute(), text: "간접 프리킥이 아무도 맞지 않고 들어가 골로 인정되지 않습니다." });
      showBanner("노골", "간접 프리킥은 다른 선수가 닿아야 합니다", 1.8);
      const conceding = otherTeam(team);
      awardSetPiece("goalkick", conceding, Math.sign(b.x) * (HALF_L - 5.5), Math.sign(b.y || 1) * 5);
      return;
    }
    const last = b.lastTouch;
    // 슛이 수비에 맞고 굴절돼 들어가면 자책골이 아니라 슛한 선수의 골이다.
    const deflected = last && last.team !== team && b.shot?.team === team;
    const scorer = deflected ? b.shot.p : last;
    const ownGoal = !deflected && (!last || last.team !== team);
    if (team === "home") game.score.my++;
    else game.score.opp++;
    if (!ownGoal) { if (team === "home") game.stats.onTargetMy++; else game.stats.onTargetOpp++; }
    if (scorer && !ownGoal) scorer.goals++;
    if (game.practice && team === "home") game.practice.goals++;
    const lp = scorer && !ownGoal ? scorer.lastPass : null;
    const assister = lp && game.time - lp.t < 15 && lp.from && lp.from !== scorer && lp.from.team === scorer.team ? lp.from : null;
    if (assister) assister.assists = (assister.assists || 0) + 1;
    const tally = game.tally;
    tally.first = tally.first || team;
    if (team === "home" && !ownGoal) {
      const shot = b.shot?.p === scorer ? b.shot : null;
      if (assister) tally.assisted++;
      if (shot?.timed) tally.timed++;
      if (shot?.kind === "curl") tally.curl++;
      if (shot?.kind === "header") tally.header++;
      if (shot?.d > 20) tally.long++;
    }
    rumble(team === "home" ? 1 : 0.4, 350);
    game.goals.push({
      team: team === "home" ? "my" : "opp",
      playerId: scorer?.playerId || null,
      name: scorer?.name || "선수",
      ownGoal,
      assist: assister?.name || null,
      assistId: assister?.playerId || null,
      minute: matchMinute(),
    });
    game.events.push({
      minute: matchMinute(),
      text: ownGoal ? `${scorer?.name || "선수"}의 자책골!` : `${scorer?.name || "선수"} 득점!`,
    });
    const scoringName = team === "home" ? game.myName : game.oppName;
    showBanner("⚽ GOAL!", `${scoringName} · ${ownGoal ? "자책골" : scorer?.name || ""}  (${game.score.my} : ${game.score.opp}) · Enter 건너뛰기`, 2.6);
    addStoppage(0.5);
    const conceding = team === "home" ? "away" : "home";
    game.dead = { type: "goal", timer: 3.4, duration: 3.4, team: conceding, thrower: null, kickoff: conceding, scorer, ownGoal, celebration: pickOne(["plane", "kneeslide", "jump"]) };
    game.state = "dead";
    game.charging = false;
    game.passCharge = game.passPreview = null;
    stopActions();
    sfx("net"); sfx("roar", team === "home" ? 1 : 0.65);
    // 공은 바로 멈추지 않고 골망 안으로 들어가 출렁이게 한다.
    game.netHit = { side: Math.sign(b.x), y: b.y, z: b.z, t: game.time, power: clamp(Math.hypot(b.vx, b.vy) / 25, 0.4, 1.4) };
    // 직전 기록과 0.05초보다 가까워도 골라인을 넘은 순간은 반드시 남긴다.
    recordReplay(true);
    b.vx *= 0.45;
    b.vy *= 0.45;
    b.vz = Math.min(b.vz, 1.5);
    b.spin = 0;
    b.owner = null;
    updateRadar();
    updateHUD(true);
  }

  // 골 직후 공을 골망 안쪽(깊이 1.85m)에서 튕기다 멈추게 한다.
  function settleInNet(dt) {
    const b = game.ball;
    const side = game.netHit?.side || Math.sign(b.x) || 1;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vz -= GRAVITY * dt;
    const back = side * (HALF_L + 1.7);
    if ((b.x - back) * side > 0) {
      b.x = back;
      b.vx *= -0.12;
      b.vy *= 0.5;
    }
    if (Math.abs(b.y) > GOAL_HALF - 0.2) {
      b.y = Math.sign(b.y) * (GOAL_HALF - 0.2);
      b.vy *= -0.2;
    }
    if (b.z > GOAL_H - 0.15) {
      b.z = GOAL_H - 0.15;
      b.vz = -Math.abs(b.vz) * 0.2;
    }
    if (b.z <= 0.11) {
      b.z = 0.11;
      b.vz = Math.abs(b.vz) > 1.2 ? -b.vz * 0.35 : 0;
      const roll = Math.exp(-3 * dt);
      b.vx *= roll;
      b.vy *= roll;
    }
    b.rot += Math.hypot(b.vx, b.vy) * dt / 0.11;
  }

  function updateDead(dt) {
    const d = game.dead;
    if (!d) {
      game.state = "play";
      return;
    }
    d.timer -= dt;
    if (d.type !== "goal") autoSubs();
    if (d.type === "goal") settleInNet(dt);
    updateOfficials(dt);
    const scorer = d.type === "goal" ? d.scorer : null;
    const celebrating = scorer && !d.ownGoal;
    for (const p of game.players) {
      if (p === d.thrower) continue;
      let a = d.setPiece ? setPieceTarget(p, d.setPiece) : anchorOf(p, game.ball);
      let cap = d.setPiece && (p === d.setPiece.taker || d.setPiece.targets.has(p)) ? p.speed : 3.6;
      if (celebrating) p.cheer = p === scorer ? d.celebration || "plane" : p.team === scorer.team && p.role !== "GK" && dist(p.x, p.y, scorer.x, scorer.y) < 22 ? "fists" : null;
      if (celebrating && p === scorer) {
        // 득점자는 코너 깃발 쪽으로 달려가 세리머니를 한다.
        const side = dirOf(p.team);
        a = { x: side * (HALF_L - 6), y: Math.sign(p.y || 1) * (HALF_W - 5) };
        cap = p.speed * 1.15;
      } else if (celebrating && p.team === scorer.team && p.role !== "GK" && dist(p.x, p.y, scorer.x, scorer.y) < 22) {
        a = { x: scorer.x - dirOf(p.team) * 1.6, y: scorer.y + (p.slotIdx % 3 - 1) * 1.4 };
        cap = p.speed;
      }
      const dx = a.x - p.x;
      const dy = a.y - p.y;
      const len = Math.hypot(dx, dy);
      const spd = Math.min(cap, len * 2.2);
      p.vx = lerp(p.vx, (dx / (len || 1)) * spd, 1 - Math.exp(-5 * dt));
      p.vy = lerp(p.vy, (dy / (len || 1)) * spd, 1 - Math.exp(-5 * dt));
      advancePlayer(p, p.vx, p.vy, dt);
    }
    // 골망 안에서 튕기는 구간까지 담고 긴 세리머니는 다시 재생하지 않는다.
    if (d.type === "goal" && d.duration - d.timer <= .4) recordReplay();
    if (d.timer > 0) return;

    if (d.setPiece) {
      enterSetPiece(d.setPiece);
      return;
    }
    if (d.type === "goal") {
      game.dead = null;
      // 세리머니가 끝나면 골 장면을 느린 화면으로 다시 보여 준다 (건너뛰면 바로 킥오프).
      if (!d.skipped && startReplay(d.kickoff || "home")) return;
      resetPositions(game, d.kickoff || "home");
      game.state = "play";
      return;
    }
    const thrower = d.thrower;
    if (thrower) {
      game.ball.owner = thrower;
      game.ball.lastTouch = thrower;
      game.ball.z = 0.11;
      if (thrower.team === "home" && (game.mode === "manager" || !game.focus)) setControlled(thrower);
    }
    game.state = "play";
    game.dead = null;
  }

  /* ─────────────────────────── AI ─────────────────────────── */
  function updateChasers() {
    game.support = null;
    const calling = held("mod") || game.time < (game.callPressUntil || 0);
    if (calling && game.ball.owner?.team === "away") {
      const backup = nearestToBall("home", true, game.controlled);
      if (backup && dist(backup.x, backup.y, game.ball.x, game.ball.y) <= 22) game.support = backup;
    }
    const b = game.ball;
    game.second = { home: null, away: null };
    for (const team of ["home", "away"]) {
      if (b.owner && b.owner.team === team) {
        game.chaser[team] = null;
        continue;
      }
      // 비슷한 거리의 두 선수가 번갈아 뛰었다 멈췄다 하지 않게, 새 선수가 2.5m 이상 가까울 때만 바꾼다.
      // 우리 편에게 가는 패스가 날아가는 중이면 받는 선수만 공을 쫓는다 (찬 선수가 자기 공을 따라가지 않게).
      const receiver = b.passTarget?.player;
      if (!b.owner && receiver && receiver.team === team) {
        game.chaser[team] = receiver;
        continue;
      }
      const next = nearestToBall(team, true);
      const prev = game.chaser[team];
      game.chaser[team] = prev && next && prev !== next && prev !== game.controlled &&
        dist(prev.x, prev.y, b.x, b.y) < dist(next.x, next.y, b.x, b.y) + 2.5 ? prev : next;
      // 우리 진영에 공이 들어오면 두 번째로 가까운 선수가 뒤를 받친다.
      if (b.owner && b.x * dirOf(team) < 0) {
        const c = game.chaser[team];
        const second = nearestTo(game.players.filter((p) => p.team === team && p.role !== "GK" && p !== c && p !== game.controlled), b.x, b.y);
        if (second && dist(second.x, second.y, b.x, b.y) < 15) game.second[team] = second;
      }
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

  // 패스를 받을 자리: 공이 빠르게 오는 중이면 패스 목표점, 느려졌으면 공 자체.
  // 높이 뜬 공은 머리 높이로 내려오는 자리에서 받는다 (헤딩·가슴 트래핑으로 이어진다).
  function receiveSpot(b) {
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < 3) return { x: b.x, y: b.y };
    const drop = aerialSpot(b);
    if (drop) {
      const receiver = b.passTarget?.player;
      const contested = receiver && game.players.some((o) => o.team !== receiver.team && o.role !== "GK" && dist(o.x, o.y, drop.x, drop.y) < 4);
      // 상대가 붙으면 공이 오는 쪽으로 1m 마중 나가 먼저 머리를 대고, 혼자면 가슴 높이로 떨어질 자리에서 기다린다.
      if (contested) return { x: drop.x - b.vx / sp, y: drop.y - b.vy / sp };
      return aerialSpot(b, 1.2) || drop;
    }
    return b.passTarget;
  }

  // 한 점으로 달려가는 속도. 가까워질수록 줄이고 eps 안이면 멈춘다.
  function seekVelocity(p, tx, ty, speed, eps = 0.45) {
    const dx = tx - p.x, dy = ty - p.y;
    const d = Math.hypot(dx, dy);
    const k = d > eps ? Math.min(speed / d, 2.4) : 0;
    return { vx: dx * k, vy: dy * k };
  }

  function aiTarget(p) {
    const b = game.ball;
    const myTeamHas = b.owner && b.owner.team === p.team;
    const tactic = p.team === "home" ? game.tactic : 0;
    const anchor = anchorOf(p, b, tactic);

    if (isKeeper(p)) {
      if (b.owner === p) return { x: clamp(p.x, 1.5 - HALF_L, HALF_L - 1.5), y: p.y };
      // 슛을 읽는 중: 반응할 때까지는 자세를 잡고, 그다음 공이 올 자리로 옆걸음.
      const read = b.read?.p === p && !b.read.done ? b.read : null;
      if (read) return read.wait > 0 || read.wrong ? { x: p.x, y: p.y } : { x: read.x, y: read.y, pace: read.back ? 5.5 : 4.2 };
      // 골키퍼 호출: 사용자가 부르면 공 가진 상대에게 달려든다 (우리 골문 24m 안).
      if (p.team === "home" && game.time < game.keeperCall && b.owner?.team === "away") {
        const own = -dirOf(p.team) * HALF_L, c = b.owner;
        const reach = dist(own, 0, c.x, c.y) || 1, k = Math.min(1, 24 / reach);
        return { x: own + (c.x + c.vx * 0.2 - own) * k, y: (c.y + c.vy * 0.2) * k, sprint: true };
      }
      // 우리 페널티 박스로 떨어지는 높은 공은 나와서 잡는다.
      const drop = aerialSpot(b);
      // 골라인에서 9m·좌우 11m 안(골 에어리어 근처)으로 떨어지는 공만 나와서 잡는다.
      const goalX = (-dirOf(p.team)) * HALF_L;
      const claimable = drop && Math.abs(drop.x - goalX) < 9 && Math.abs(drop.y) < 11;
      if (claimable && dist(p.x, p.y, drop.x, drop.y) < 10 && b.lastTouch?.team !== p.team) return drop;
      // 일대일: 공 가진 상대 앞에 막을 수비가 없고 20m 안이면 각을 좁히러 앞으로 나온다.
      const rival = b.owner && b.owner.team !== p.team ? b.owner : null;
      if (rival) {
        const ogx = (-dirOf(p.team)) * HALF_L;
        const dC = dist(rival.x, rival.y, ogx, 0);
        const covered = game.players.some((o) => o.team === p.team && o.role !== "GK"
          && Math.abs(o.x - ogx) < Math.abs(rival.x - ogx) - 0.5 && Math.abs(o.y - rival.y) < 5);
        if (dC < 20 && !covered) {
          const out = clamp(2.5 + (20 - dC) * 0.45, 1.5, Math.max(1.5, dC - 2));
          return { x: ogx + (rival.x - ogx) / dC * out, y: rival.y / dC * out };
        }
      }
      return keeperSpot(p, b);
    }

    if (!b.owner && b.passTarget?.player === p) return receiveSpot(b);
    if (!myTeamHas && (game.chaser[p.team] === p || game.support === p)) {
      // 뜬 공은 떨어질 자리로 먼저 간다. 상대 공격수에게 가는 공이면 그 선수 어깨 옆(우리 골문 쪽)에 붙어 함께 뛰어오른다.
      const drop = aerialSpot(b);
      const rival = b.passTarget?.player;
      if (drop && rival && rival.team !== p.team) {
        const own = -dirOf(p.team);
        const sp = Math.hypot(b.vx, b.vy) || 1;
        return { x: drop.x - b.vx / sp + own * 0.6, y: drop.y - b.vy / sp };
      }
      if (drop) return drop;
      const lead = clamp(dist(p.x, p.y, b.x, b.y) * 0.06, 0.05, 0.45);
      return { x: b.x + b.vx * lead, y: b.y + b.vy * lead };
    }

    if (myTeamHas) {
      if (b.owner === p) return dribbleTarget(p);
      const carrier = b.owner;
      const dir = dirOf(p.team);
      const side = Math.sign(p.baseY || 0);
      if (p.role === "ATT") {
        const run = 10 + Math.sin(game.time * 0.8 + p.slotIdx) * 3.5;
        // 오프사이드에 걸리지 않게 최종 수비 라인 바로 앞에서 기다린다.
        const line = offsideLine(p.team) - dir * 0.6;
        const x = anchor.x + dir * run;
        // 윙어는 터치라인 가까이 넓게 벌려 폭을 만들고, 스트라이커는 가운데에서 대각선으로 움직인다.
        const wing = Math.abs(p.baseY) > 12;
        const goalX = dir * HALF_L;
        const crossing = Math.abs(carrier.y) > 12 && Math.abs(goalX - carrier.x) < 30;
        if (crossing && Math.abs(carrier.y) > 12 && carrier !== p) {
          // 공 반대쪽 윙어는 먼 포스트, 가운데 공격수는 가까운 포스트·페널티 스폿 사이로 침투한다.
          const far = wing && Math.sign(p.baseY) !== Math.sign(carrier.y);
          if (!wing || far) {
            const ty = far ? -Math.sign(carrier.y) * 5 : Math.sign(carrier.y) * 2;
            const bx = goalX - dir * (far ? 7 : 9);
            // 오프사이드 라인(또는 공)보다 앞서지 않는다.
            const lim = dir > 0 ? Math.max(line, carrier.x) : Math.min(line, carrier.x);
            return { x: clamp(dir > 0 ? Math.min(bx, lim) : Math.max(bx, lim), -49, 49), y: ty };
          }
        }
        const y = wing
          ? side * clamp(24 + Math.sin(game.time * 0.7 + p.slotIdx) * 3, 18, 29)
          : clamp(carrier.y * 0.3 + Math.sin(game.time * 0.9 + p.slotIdx * 2) * 5, -11, 11);
        // 뒷공간 침투: 동료가 앞을 보고 공을 잡고 있으면 가끔 수비 라인 뒤로 대각선으로 뛰어 들어간다 (스루 패스 타이밍).
        const behind = HALF_L - Math.abs(line);
        const runWin = Math.sin(game.time * 0.55 + p.slotIdx * 2.1) > 0.72;
        // 사용자가 Q로 침투를 요청하면 언제든(공을 가진 위치와 상관없이) 모두 뛴다.
        const rc = game.runCalls[p.team];
        const called = rc && game.time < rc.until;
        // 침투: 수비 라인 바로 앞까지 전력으로 대각선으로 붙어 달린다 (패스가 나오는 순간 라인 뒤 공간으로 받으러 감 → 오프사이드 아님).
        if (called && behind > 4 && p.stamina > 8) {
          const cut = wing ? side * 11 : clamp(p.y, -8, 8) * 0.5;
          return { x: clamp(line - dir * 0.3, -49, 49), y: cut, sprint: true };
        }
        if (runWin && behind > 10 && carrier.role !== "DEF" && carrier.role !== "GK" && (line - carrier.x) * dir < 30 && p.stamina > 25) {
          const cut = wing ? side * 13 : clamp(p.y, -9, 9) * 0.6;
          return { x: clamp(line - dir * 0.3, -48, 48), y: cut, sprint: true };
        }
        return { x: clamp(dir > 0 ? Math.min(x, Math.max(line, carrier.x)) : Math.max(x, Math.min(line, carrier.x)), -48, 48), y };
      }
      if (p.role === "MID") {
        // 공 가진 동료 주변에 삼각형으로 패스 길을 만든다 (뒤 받쳐 주기 · 양옆 대각선).
        const k = ((p.slotIdx % 3) + 3) % 3;
        const sx = carrier.x + [-9, -4, -4][k] * dir, sy = carrier.y + [0, -10, 10][k];
        return { x: clamp(lerp(anchor.x, sx, 0.6), -46, 46), y: clamp(lerp(anchor.y, sy, 0.55), -30, 30) };
      }
      if (p.role === "DEF") {
        // 풀백 오버래핑: 상대 진영 우리 쪽 측면에서 공을 가지면 바깥으로 돌아 올라간다 (반대쪽은 남아 대비).
        const full = Math.abs(p.baseY) > 15;
        if (full && carrier.x * dir > 5 && Math.sign(carrier.y || side) === side && p.stamina > 35) {
          return { x: clamp(carrier.x + dir * 6, -46, 46), y: side * 29 };
        }
        return { x: clamp(anchor.x + dir * 4, -46, 46), y: anchor.y };
      }
    }
    // 두 번째 압박: 우리 진영에서는 한 명이 공과 골문 사이를 막아 준다.
    if (!myTeamHas && game.second?.[p.team] === p) {
      const own = -dirOf(p.team) * HALF_L;
      const gl = Math.hypot(own - b.x, -b.y) || 1;
      return { x: b.x + (own - b.x) / gl * 3.5, y: b.y + (-b.y) / gl * 3.5 };
    }

    if (b.owner) {
      if (p.role === "DEF" && !myTeamHas && tactic === 0) {
        const target = nearestOpponent(p);
        if (target) {
          const goalX = (-dirOf(p.team)) * HALF_L;
          const gx = goalX - target.x;
          const gy = -target.y;
          const gl = Math.hypot(gx, gy) || 1;
          return { x: target.x + (gx / gl) * 2.1, y: target.y + (gy / gl) * 2.1 };
        }
      }
      // 수비 블록: 공 쪽으로 좁히고(가로 0.35) 라인을 공과 우리 골문 사이로 맞춘다.
      return {
        x: anchor.x + (b.owner.x - anchor.x) * 0.18,
        y: anchor.y + (b.owner.y - anchor.y) * 0.35,
      };
    }
    return anchor;
  }

  // 준비 동작 진행: 끝나면 예약한 킥을 실행한다. 공을 잃으면 취소. 처리했으면 true.
  function tickWindup(p, dt) {
    if (!(p.windup > 0)) return false;
    if (game.ball.owner !== p) { p.windup = 0; p.windupAction = null; return false; }
    p.windup -= dt;
    if (p.windup <= 0) { const act = p.windupAction; p.windupAction = null; act?.(); }
    return true;
  }

  // AI 준비 동작: windup초 동안 발을 뒤로 뺐다가 찬다 (그사이 공을 뺏기면 취소).
  function aiWindup(p, seconds, action) {
    p.windup = seconds;
    p.windupDur = seconds;
    p.windupAction = action;
  }

  function aiWithBall(p, dt) {
    if (p.windup > 0) return; // 이미 차려고 발을 빼는 중
    if (p.holding) {
      // 공을 잡은 골키퍼: 1초쯤 들고 있다가 가까운 동료에게 던지거나 멀리 찬다.
      p.decisionTimer -= dt;
      if (p.decisionTimer > 0) return;
      // 배급: 가까이 비어 있는 동료가 있으면 손으로 던져 주고, 없으면 멀리 찬다.
      const free = game.players.filter((m) => m.team === p.team && m !== p && dist(m.x, m.y, p.x, p.y) < 30
        && game.players.every((o) => o.team === p.team || dist(o.x, o.y, m.x, m.y) > 6));
      if (free.length && Math.random() < 0.75) {
        doPass(p, "short", free.sort((a, c) => dist(a.x, a.y, p.x, p.y) - dist(c.x, c.y, p.x, p.y))[0]);
        game.events.push({ minute: matchMinute(), text: `${p.name} 골키퍼가 손으로 굴려 줍니다.` });
      } else doPass(p, "lob");
      return;
    }
    const opp = nearestOpponent(p);
    const pressure = opp ? dist(p.x, p.y, opp.x, opp.y) : 99;
    const goalX = dirOf(p.team) * HALF_L;
    const dGoal = dist(p.x, p.y, goalX, 0);
    // 붙으면 서둘러 결정한다. 박스 근처에서 공을 잡으면 지체 없이 마무리를 노린다.
    p.decisionTimer -= dt * (pressure < 2.2 ? 2.5 : 1) * (dGoal < 20 ? 2.5 : 1);
    if (p.decisionTimer > 0) return;
    p.decisionTimer = (dGoal < 28 ? rand(0.3, 0.7) : rand(0.5, 1.2)) * aiMul(p, "react");
    // 실제 경기처럼 가까울수록, 골문 정면일수록 슛한다. 34m 밖에서는 차지 않는다.
    // 앞이 비어 있으면(압박 없음) 중거리 슛을 더 자주 노린다.
    const range = dGoal < 12 ? 0.97 : dGoal < 18 ? 0.88 : dGoal < 24 ? 0.72 : dGoal < 30 ? 0.3 : dGoal < 34 ? 0.1 : 0;
    const angle = clamp(1.1 - Math.abs(p.y) / (Math.abs(goalX - p.x) + 5), 0.15, 1);
    const space = pressure > 5 ? 1.3 : 1;
    if (Math.random() < range * angle * space) {
      const power = clamp(rand(0.55, 0.84) + (dGoal - 15) * 0.006, 0.5, 0.9);
      // 슛 종류: 골키퍼가 나와 있으면 칩슛, 멀면 감아차기나 파워 슛, 노리는 곳은 먼 쪽 골대
      const keeper = game.players.find((g) => g.role === "GK" && g.team !== p.team);
      const keeperOut = keeper && Math.abs(goalX - keeper.x) > 4;
      const pick = Math.random();
      const chip = keeperOut && dGoal < 24 && pick < 0.35;
      const curved = !chip && dGoal > 16 && pick < 0.32;
      const powerShot = !chip && !curved && dGoal > 18 && pressure > 4 && pick < 0.5;
      const aimSide = -Math.sign(p.y || 1) * rand(0.65, 0.95);
      aiWindup(p, powerShot ? 0.28 : 0.22, () => shootBall(p, power, curved, chip, aimSide, powerShot));
      return;
    }
    const attackingHalf = p.x * (dirOf(p.team)) > 0;
    if (opp && pressure < 2.6 && Math.random() < (attackingHalf ? 0.28 : 0.12)) {
      const s = Math.sin(Math.atan2(opp.y - p.y, opp.x - p.x) - p.heading) > 0 ? -1 : 1; // 상대 반대쪽
      const a = p.heading + s * Math.PI / 2;
      const pick = Math.random();
      const kind = pick < 0.38 ? "stepover" : pick < 0.58 ? "elastico" : pick < 0.73 ? "roulette" : pick < 0.86 ? "cruyff" : "dragback";
      doSkill(p, { x: Math.cos(a), y: Math.sin(a) }, false, false, kind);
      if (p.skill) return;
    }
    // 측면 깊숙이(골라인 34m 안, 터치라인 쪽)에서는 박스 안 동료에게 크로스를 올린다. 멀수록(얼리 크로스) 덜 올린다.
    const toLine = Math.abs(goalX - p.x);
    const deepWide = Math.abs(p.y) > 12 && toLine < 34;
    // 그 앞 측면에서 공을 받은 윙어는 압박이 없으면 패스하지 않고 골라인 쪽으로 치고 들어간다.
    if (p.role === "ATT" && attackingHalf && Math.abs(p.y) > 14 && !deepWide && pressure > 3.5) return;
    if (deepWide && Math.random() < (toLine < 26 ? 0.75 : 0.5)) {
      // 박스 근처에 있거나, 박스로 달려 들어오는 공격수 (공이 날아가는 동안 도착한다)
      const inBox = game.players.filter((m) => m.team === p.team && m !== p && m.role !== "GK" && Math.abs(m.y) < 18
        && (Math.abs(m.x - goalX) < 24 || (m.role === "ATT" && m.moving > 4 && Math.abs(m.x - goalX) < 32 && (m.vx * dirOf(p.team)) > 2)));
      const target = inBox.sort((a, c) => Math.abs(a.y) - Math.abs(c.y))[0];
      if (target) {
        aiWindup(p, 0.16, () => doPass(p, "lob", target, null, 0.45));
        return;
      }
    }
    // 상대 진영에서는 수비 뒷공간으로 뛰는 공격수에게 스루 패스를 찔러 준다.
    const running = game.players.some((m) => m.team === p.team && m.role === "ATT" && m.vx * dirOf(p.team) > 4.5);
    if ((attackingHalf || running) && dGoal > 16 && Math.random() < (running ? 0.75 : 0.4)) {
      // 앞으로 뛰는 공격수 가운데 공간이 열린 선수를 고른다 (더 빨리 뛰는 선수부터).
      const runner = game.players
        .filter((m) => m.team === p.team && m !== p && m.role === "ATT" && (m.x - p.x) * dirOf(p.team) > -2)
        .sort((a, c) => c.vx * dirOf(p.team) - a.vx * dirOf(p.team))
        .find((m) => throughIsOn(p, m, 0.45));
      if (runner) {
        aiWindup(p, 0.14, () => doPass(p, "through", runner, null, 0.45));
        return;
      }
    }
    if (attackingHalf && Math.abs(p.y) < 14 && dGoal > 22 && Math.random() < 0.3) {
      const wing = game.players.find((m) => m.team === p.team && m.role === "ATT" && Math.abs(m.y) > 16
        && (m.x - p.x) * dirOf(p.team) > 2 && dist(p.x, p.y, m.x, m.y) < 40
        && game.players.every((o) => o.team === p.team || dist(o.x, o.y, m.x, m.y) > 4.5));
      if (wing) {
        aiWindup(p, 0.12, () => doPass(p, dist(p.x, p.y, wing.x, wing.y) > 26 ? "lob" : "short", wing, null, 0.5));
        return;
      }
    }
    // 상대 진영 가까이에서 미드필더가 공을 잡으면 가끔 공격수들에게 침투를 시킨다.
    if (p.role === "MID" && p.x * dirOf(p.team) > -10 && Math.random() < 0.12) callRuns(p);
    const mate = pickPassTarget(p);
    // 슈팅 거리 안에서 압박이 약하면 패스보다 골문 쪽으로 몰고 들어간다.
    const inZone = dGoal < 24;
    const passChance = pressure < 3 ? (inZone ? 0.6 : 0.9) : pressure < 7 ? (inZone ? 0.25 : 0.55) : (inZone ? 0.08 : 0.22);
    if (mate && Math.random() < passChance) doPass(p);
  }

  // AI 스루 패스 판단: 공이 떨어질 공간에 받는 선수가 어느 상대보다 먼저 닿을 수 있을 때만 찌른다.
  function throughIsOn(p, runner, power) {
    const { tx, ty } = passAimPoint(p, "through", runner, null, power);
    if (Math.abs(tx) > HALF_L - 2 || dist(p.x, p.y, tx, ty) > 34) return false; // 골라인 밖으로 나가거나 너무 먼 공
    const ballTime = dist(p.x, p.y, tx, ty) / 12;
    const mine = Math.max(ballTime, dist(runner.x, runner.y, tx, ty) / runner.speed);
    for (const o of game.players) {
      if (o.team === p.team) continue;
      const reachO = o.role === "GK" ? 1.8 : 1.1; // 골키퍼는 손을 뻗어 더 멀리 닿는다
      const t = 0.3 + Math.max(0, dist(o.x, o.y, tx, ty) - reachO) / o.speed;
      if (t < mine - 0.25) return false; // 달려오는 선수는 가속이 붙어 있어 조금 늦어도 경합이 된다
      // 공 길목에 가까이 선 상대도 끊을 수 있다.
      const lx = tx - p.x, ly = ty - p.y, L2 = lx * lx + ly * ly || 1;
      const u = ((o.x - p.x) * lx + (o.y - p.y) * ly) / L2;
      if (u > 0.08 && u < 0.92 && dist(p.x + lx * u, p.y + ly * u, o.x, o.y) < 1.6) return false;
    }
    return true;
  }

  // 드리블 방향: 상대 골문 쪽으로 가되 앞을 막는 상대가 있으면 옆으로 비켜 간다.
  function dribbleTarget(p) {
    const dir = dirOf(p.team);
    // 측면 선수는 상대 진영에서 터치라인을 따라 골라인 쪽으로 파고든다 (그 뒤 크로스).
    const wideRun = Math.abs(p.y) > 14 && p.x * dir > 0;
    let fy = wideRun ? 0 : -p.y * 0.02, brake = 0, blocked = 0;
    for (const o of game.players) {
      if (o.team === p.team) continue;
      const ox = o.x - p.x, oy = o.y - p.y;
      const ahead = ox * dir;
      const d = Math.hypot(ox, oy);
      if (ahead < -0.5 || d > 7) continue;
      const push = (7 - d) / 7;
      fy -= Math.sign(oy || (p.y > 0 ? 1 : -1)) * push * 1.4;
      brake += push * 0.35;
      blocked += push;
    }
    if (blocked > 0.6 && Math.abs(fy) < 0.4) fy += (p.y > 0 ? -1 : 1) * 0.9;
    const fx = dir * Math.max(0.25, 1 - brake);
    const l = Math.hypot(fx, fy) || 1;
    return { x: clamp(p.x + fx / l * 4, -50, 50), y: clamp(p.y + fy / l * 4, -32, 32) };
  }

  // 상대 최종 수비 라인 x (오프사이드 라인). 공격수는 이 선 근처에서 기다리다 뒷공간으로 뛴다.
  function offsideLine(team) {
    const dir = dirOf(team);
    let line = 0;
    for (const o of game.players) {
      if (o.team === team || o.role === "GK") continue;
      if (o.x * dir > line * dir) line = o.x;
    }
    return line;
  }

  /* ─────────────────────────── 업데이트 ─────────────────────────── */
  const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

  // look: 천천히 움직이거나 서 있을 때 바라볼 방향(보통 공). 없으면 가는 방향을 본다.
  const TRAP_PRE = 0.32, TRAP_POST = 0.3; // 공 받기 동작: 닿기 전 발 드는 시간, 닿은 뒤 받아 죽이고 내리는 시간(초)
  const DRIB_REACH = 0.85;
  // 드리블 터치의 보이는 모양(공 움직임은 type이 정한다): 달리며 미는 터치는 발등 55%·아웃사이드 25%·인사이드 20%,
  // 질주 치고 나가기는 발등·아웃사이드, 천천히 몰 때는 인사이드·아웃사이드 툭툭에 가끔 발바닥으로 굴리기.
  function tapStyleFor(o, type) {
    const r = Math.random();
    if (type === "push") return r < 0.55 ? "push" : r < 0.8 ? "outfoot" : "infoot";
    if (type === "knock") return r < 0.7 ? "knock" : "outfoot";
    if (type === "close") return o.moving < 0.8 || r < 0.5 ? "close" : r < 0.78 ? "outfoot" : "roll";
    return type;
  } // 드리블 중 방향을 틀며 공을 건드릴 수 있는 거리(m, 몸 중심에서)
  function advancePlayer(p, targetVx, targetVy, dt, look = null) {
    const previousSpeed = p.moving;
    // 드리블 중: 가려는 방향(p.wantDir)을 기억해 두면 다음 터치가 그쪽으로 공을 보낸다.
    // 공이 가려는 쪽에 있지 않은데 발도 닿지 않으면(공이 다른 쪽으로 굴러가는 중) 먼저 공으로 달려간다 → 공을 두고 혼자 꺾지 않는다.
    const ball = game.ball;
    if (ball.owner === p) {
      const want = Math.hypot(targetVx, targetVy);
      p.wantDir = want > 0.5 ? Math.atan2(targetVy, targetVx) : null;
      p.wantSpeed = want > 0.5 ? want : 0;
    }
    if (ball.owner === p && p.drib?.active && !p.drib.recv && !p.holding && !p.skill && p.kick <= 0 && p.slide <= 0) {
      const want = Math.hypot(targetVx, targetVy);
      const rx = ball.x - p.x, ry = ball.y - p.y;
      if (want > 0.5) {
        const wx = targetVx / want, wy = targetVy / want;
        const ahead = rx * wx + ry * wy, side = -rx * wy + ry * wx;
        if (Math.hypot(rx, ry) > DRIB_REACH && (ahead < 0.3 || Math.abs(side) > 0.7)) {
          const tx = ball.x + ball.vx * 0.2 - wx * 0.3, ty = ball.y + ball.vy * 0.2 - wy * 0.3;
          const tl = Math.hypot(tx - p.x, ty - p.y) || 1;
          const sp = Math.max(want, Math.hypot(ball.vx, ball.vy) + 1);
          targetVx = (tx - p.x) / tl * sp;
          targetVy = (ty - p.y) / tl * sp;
        } else if (Math.hypot(rx, ry) <= DRIB_REACH && ahead < 0.15 && Math.abs(side) < 0.35) {
          // 공보다 앞서 달려 나가지 않는다: 가는 길 위의 공이 발끝 밑(15cm 안)으로 오면 공보다 빨리 가지 않게 늦춰서 공이 다시 발 앞으로 나오게 한다.
          // (방향을 틀어 공이 옆에 있을 때는 늦추지 않는다 — 그때는 컷 터치가 공을 앞으로 보낸다)
          const vb = ball.vx * wx + ball.vy * wy;
          const cap = clamp(vb + (ahead - 0.05) * 8, 0, want);
          targetVx = wx * cap;
          targetVy = wy * cap;
        }
      } else {
        // 방향키를 놓아도 굴러가는 공을 두고 혼자 서지 않는다: 공 뒤 발 앞 자리(0.5m)로 따라가며 발바닥으로 세운다.
        const bs = Math.hypot(ball.vx, ball.vy);
        if (bs > 0.8) {
          const ux = ball.vx / bs, uy = ball.vy / bs;
          const along = rx * ux + ry * uy, side = -rx * uy + ry * ux;
          // 길게 쳐 놓은 공(0.9m 넘게 앞)은 전력으로 따라간다
          const follow = clamp(bs + (along - 0.5) * 3, 0, p.speed * (along > 0.9 ? 1.28 : 1.05));
          targetVx = ux * follow - uy * side * 2;
          targetVy = uy * follow + ux * side * 2;
        }
      }
    } else if (ball.owner !== p) { p.wantDir = null; p.wantSpeed = 0; }
    const wanted = Math.hypot(targetVx, targetVy);
    // 감속이 가속보다 빠르다. 조작 선수는 반응성을 위해 조금 더 민첩하다.
    const agile = p === game.controlled ? 1.15 : 1;
    let turn = 0;
    let facingBall = false;
    if (p.kick <= 0 && p.slide <= 0) {
      let direction = wanted > 0.24 ? Math.atan2(targetVy, targetVx) : null;
      // 조깅 이하로 거의 바로 뒤쪽 자리를 잡을 때는 몸을 돌리지 않고 공을 보며 뒷걸음질한다.
      const backstep = look != null && direction != null && wanted < 4.2 && Math.abs(angleDiff(direction, look)) > 2.45;
      // 멈추는 중(아직 빠른 속도)에는 공 쪽으로 돌지 않고, 속도가 줄어든 뒤에 돈다.
      // 골키퍼(p.strafe)는 옆으로 자리를 옮길 때도 공을 마주 본다 → 몸을 던지는 방향이 뒤집히지 않는다.
      facingBall = look != null && (p.strafe || backstep || (direction == null && previousSpeed < 1.6));
      if (facingBall) direction = look;
      else if (direction != null && previousSpeed > 2) {
        // 달리는 중에는 몸이 실제 이동 방향보다 45° 넘게 먼저 돌지 않는다 (몸과 발이 함께 돈다).
        const moveDir = Math.atan2(p.vy, p.vx);
        direction = moveDir + clamp(angleDiff(direction, moveDir), -0.8, 0.8);
      }
      if (direction != null) {
        turn = angleDiff(direction, p.heading);
        const turnRate = lerp(22, 9, clamp(previousSpeed / p.speed, 0, 1)) * agile * (facingBall ? 0.55 : 1);
        p.heading += clamp(turn, -turnRate * dt, turnRate * dt);
        if (facingBall) turn = 0; // 몸만 공 쪽으로 돌리는 것은 속도를 깎지 않는다.
      }
    }

    if (p.slide > 0) {
      const slideSpeed = p.slide * 7.5;
      targetVx = Math.cos(p.heading) * slideSpeed;
      targetVy = Math.sin(p.heading) * slideSpeed;
    } else if (p.kick <= 0) {
      // 크게 방향을 틀수록 감속하고, 몸이 향한 쪽과 반대로 걸을 때(뒷걸음)는 느리게 걷는다.
      const forward = wanted > 0.01 ? (targetVx * Math.cos(p.heading) + targetVy * Math.sin(p.heading)) / wanted : 1;
      // 빠르게 달리다 크게 꺾을 때는 한 번 멈칫하듯 크게 감속한다 (발과 공이 벌어지지 않게).
      const throttle = (1 - Math.abs(turn) / Math.PI * 0.5) * (forward < -0.3 ? 0.62 : 1) * (previousSpeed > 5 && Math.abs(turn) > 1.1 ? 0.55 : 1);
      targetVx *= throttle;
      targetVy *= throttle;
      // 빠르게 달릴 때는 몸이 향한 쪽에서 35° 넘게 벗어나 미끄러지지 않고, 몸을 돌리며 곡선으로 돈다.
      const speedNow = Math.hypot(targetVx, targetVy);
      if (!facingBall && speedNow > 3 && previousSpeed > 2.5) {
        const dir = Math.atan2(targetVy, targetVx);
        const off = angleDiff(dir, p.heading);
        if (Math.abs(off) > 0.6 && Math.abs(off) < 2.2) {
          const bent = p.heading + Math.sign(off) * 0.6;
          targetVx = Math.cos(bent) * speedNow;
          targetVy = Math.sin(bent) * speedNow;
        }
      }
    }
    const braking =Math.hypot(targetVx, targetVy) < previousSpeed || Math.abs(turn) > 0.8;
    const acceleration = (braking ? 32 : 21) * agile;
    const dx = targetVx - p.vx, dy = targetVy - p.vy;
    const impulse = Math.min(1, dt * acceleration / (Math.hypot(dx, dy) || 1));
    p.vx += dx * impulse;
    p.vy += dy * impulse;
    p.x = clamp(p.x + p.vx * dt, -HALF_L - 3, HALF_L + 3);
    p.y = clamp(p.y + p.vy * dt, -HALF_W - 3, HALF_W + 3);
    p.moving = Math.hypot(p.vx, p.vy);
    p.facing = Math.cos(p.heading) < 0 ? -1 : 1;
    p.lean = lerp(p.lean, clamp(turn * p.moving * 0.034, -0.25, 0.25), 1 - Math.exp(-10 * dt));
    p.acceleration = lerp(p.acceleration, (p.moving - previousSpeed) / dt, 1 - Math.exp(-9 * dt));
    // 몸이 향한 쪽 기준 이동 방향: 뒷걸음이면 다리를 거꾸로 움직인다.
    const along = p.moving > 0.3 ? (p.vx * Math.cos(p.heading) + p.vy * Math.sin(p.heading)) / p.moving : 1;
    p.backward = lerp(p.backward || 0, along < -0.3 ? 1 : 0, 1 - Math.exp(-8 * dt));
    p.stride += (along < -0.3 ? -1 : 1) * p.moving * dt * TAU / lerp(1.55, 3.35, clamp(p.moving / 8, 0, 1));
    // 걸음 박자(0~1): 왼발은 0, 오른발은 0.5일 때 가장 앞으로 뻗는다 (화면의 모션 캡처 다리도 이 값으로 움직인다).
    p.gaitPhase = ((p.gaitPhase || 0) + dt * Math.max(p.moving, 0.4) / gaitCycleLen(p.moving)) % 1;
    p.anim += dt * (3 + p.moving * 1.2);
    p.dive = Math.max(0, p.dive - dt);
    p.slide = Math.max(0, p.slide - dt);
    p.tackle = Math.max(0, p.tackle - dt);
    p.tapT = Math.max(0, (p.tapT || 0) - dt);
    p.kick = Math.max(0, p.kick - dt);
    p.kickAnim = Math.max(0, (p.kickAnim || 0) - dt);
    p.stun = Math.max(0, p.stun - dt);
    p.jump = Math.max(0, (p.jump || 0) - dt);
    if (!p.jump && p.highSave) p.highSave = null;
    p.header = Math.max(0, (p.header || 0) - dt);
    p.chest = Math.max(0, (p.chest || 0) - dt);
    p.bicycle = Math.max(0, (p.bicycle || 0) - dt);
    p.fall = Math.max(0, (p.fall || 0) - dt);
  }

  // 다이빙: 공이 올 때까지 날아가고, 그 뒤에는 잔디에 미끄러지다 멈춘다.
  function diveMotion(p, dt) {
    if (p.diveFly == null) return;
    if (p.dive <= 0) { p.diveFly = null; return; }
    p.x = clamp(p.x + p.diveVx * dt, -HALF_L + 0.2, HALF_L - 0.2);
    p.y += p.diveVy * dt;
    p.diveFly -= dt;
    if (p.diveFly <= 0) { const k = Math.exp(-9 * dt); p.diveVx *= k; p.diveVy *= k; }
  }

  function updatePlayers(dt) {
    const b = game.ball;
    const controlled = game.controlled;
    const input = readMoveInput();
    updateChasers();

    for (const p of game.players) {
      if (p.stun > 0 || p.dive > 0) {
        p.skill = null;
        diveMotion(p, dt);
        advancePlayer(p, 0, 0, dt);
        continue;
      }
      if (game.shootout && p !== game.shootout.keeper) { // 승부차기: 골키퍼 말고는 제자리
        advancePlayer(p, 0, 0, dt, Math.atan2(b.y - p.y, b.x - p.x));
        continue;
      }
      if (p.skill) {
        updateSkill(p, dt);
        if (p === controlled) p.idle = 0;
        continue;
      }

      if (p === controlled && !game.shootout) {
        if (game.queued && b.owner === p && !p.drib?.recv) runQueued(p);
        const incoming = !b.owner && b.passTarget?.player === p;
        const ri = game.receiveInput;
        // 패스할 때 누르던 키에서 바뀌면 그때부터 사용자가 직접 움직인다.
        if (ri && (!incoming || Math.abs(ri.x - input.x) > 0.01 || Math.abs(ri.y - input.y) > 0.01)) game.receiveInput = null;
        // 원터치를 미리 입력했으면 방향키는 패스 방향으로만 쓰고, 선수는 계속 공을 받으러 간다.
        const aiming = incoming && (game.queued || game.passCharge?.queued || (game.charging && game.chargeQueued));
        const moving = !!(input.x || input.y) && !game.receiveInput && !aiming;
        const guarding = held("protect");
        const sprintKey = isSprinting() && p.stamina > 6;
        const carrier = b.owner && b.owner.team !== p.team ? b.owner : null;
        // 수비 중 슛 키를 누르고 있으면 압박: 상대와 우리 골문 사이로 자동으로 붙는다.
        const pressing = !!carrier && held("shoot") && !moving;
        // 버티기 수비(볼 보호 키): 상대와 우리 골문 사이 2m 앞에서 몸을 낮추고 따라 움직이며 길목을 막는다.
        const containing = !!carrier && guarding && !moving && !pressing;
        let dx = 0, dy = 0, gap = 0;
        if (pressing) {
          const goalX = -dirOf(p.team) * HALF_L;
          const gx = goalX - carrier.x, gy = -carrier.y;
          const gl = Math.hypot(gx, gy) || 1;
          dx = carrier.x + gx / gl * 0.9 - p.x;
          dy = carrier.y + gy / gl * 0.9 - p.y;
          gap = Math.hypot(dx, dy);
        }
        // 압박 중 상대 옆에 붙어 멈춰 있을 때는 질주로 치지 않아 체력이 줄지 않는다.
        const sprint = sprintKey && (moving || gap > 0.3 || aiming) && !guarding;
        let vx, vy;
        if (pressing) {
          const k = gap > 0.3 ? Math.min(p.speed * (sprint ? 1.22 : 0.98) / gap, 3) : 0;
          vx = dx * k;
          vy = dy * k;
          if (dist(p.x, p.y, carrier.x, carrier.y) < 1.5 && game.time >= (p.pressTackleAt || 0)) {
            p.pressTackleAt = game.time + 1.0;
            doTackle(p, false, true);
          }
        } else if (containing) {
          const goalX = -dirOf(p.team) * HALF_L;
          const gx = goalX - carrier.x, gy = -carrier.y, gl = Math.hypot(gx, gy) || 1;
          const tx = carrier.x + gx / gl * 2.1 + carrier.vx * 0.25, ty = carrier.y + gy / gl * 2.1 + carrier.vy * 0.25;
          const far = Math.hypot(tx - p.x, ty - p.y);
          ({ vx, vy } = seekVelocity(p, tx, ty, p.speed * (far > 1.5 ? 1.15 : 0.92), 0.2)); // 멀면 빠르게 따라붙고, 붙으면 거리를 유지
        } else if (moving && b.z < 1.2 && ((incoming && dist(p.x, p.y, b.x, b.y) < 5) || (b.owner === p && p.drib?.recv))) {
          // 공이 거의 다 왔을 때(5m 안) 누른 방향키는 "첫 터치 방향"이다: 선수는 공이 지나는 길로 마중 나가고, 받으면 그쪽으로 친다.
          // (방향키대로 달려가 버리면 공이 옆으로 지나가 버린다)
          p.touchDir = Math.atan2(input.y, input.x);
          const bs = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / bs, uy = b.vy / bs;
          const ahead = Math.max(0, (p.x - b.x) * ux + (p.y - b.y) * uy - 0.5);
          ({ vx, vy } = seekVelocity(p, b.x + ux * ahead, b.y + uy * ahead, p.speed * 0.8, 0.25));
          vx += input.x * 1.2; vy += input.y * 1.2; // 첫 터치 방향으로 살짝 몸을 열며 받는다
        } else if (!moving && incoming) {
          // 방향키를 안 누르고 있으면 나에게 오는 패스를 받으러 알아서 달려간다.
          const spot = receiveSpot(b);
          ({ vx, vy } = seekVelocity(p, spot.x, spot.y, p.speed * (sprint ? 1.28 : 1)));
        } else {
          if (!p.drib?.recv) p.touchDir = null;
          const burst = (game.time < (p.burstUntil || 0) ? 1.12 : 1) * (p.holding ? 0.6 : 1);
          p.ownMul = lerp(p.ownMul ?? 1, b.owner === p ? 0.91 : 1, 1 - Math.exp(-3 * dt));
          const speed = p.speed * (sprint ? 1.28 : guarding ? 0.52 : 1) * p.ownMul * burst;
          vx = input.x * speed;
          vy = input.y * speed;
        }
        // 가만히 서 있을 때는 공 쪽으로 몸을 돌린다.
        const idleLook = !moving && !pressing && (b.owner !== p || p.drib?.recv) ? Math.atan2(b.y - p.y, b.x - p.x) : null; // 받는 중에도 오는 공을 본다
        advancePlayer(p, vx, vy, dt, idleLook);
        p.shielding = guarding && b.owner === p; // 볼 보호 자세 (화면용)
        if (p.holding) {
          // 손으로 들고 박스 밖으로 나갈 수는 없다: 박스를 벗어나면 공을 발밑에 내려놓는다.
          if (!inOwnBox(p)) p.holding = false;
          // 6초 넘게 들고만 있으면 자동으로 가까운 동료에게 던진다.
          else if ((p.holdT = (p.holdT || 0) + dt) > 6) doPass(p, "short");
        } else p.holdT = 0;
        p.stamina = clamp(p.stamina + (sprint ? -10 : 3.6) * dt, 4, 100);
        p.idle = moving || guarding || pressing || game.charging || game.passCharge ? 0 : p.idle + dt;
        if (moving && p.windup > 0) { p.windup = 0; p.windupAction = null; } // 사용자가 움직이면 대신 차던 동작 취소
        if (!tickWindup(p, dt) && b.owner === p && p.idle > 2.2 && !game.practice) aiWithBall(p, dt); // 연습 중에는 대신 차지 않는다
      } else {
        p.shielding = false;
        const target = aiTarget(p);
        const dx = target.x - p.x, dy = target.y - p.y;
        const distance = Math.hypot(dx, dy);
        let speed = p.speed * aiMul(p, "speed");
        const chasing = game.chaser[p.team] === p || game.support === p;
        if (b.owner === p) speed *= 0.9;
        else if (chasing) speed *= 1.12;
        if (target.sprint) speed *= 1.15;
        if (target.pace) speed = target.pace;
        const marking = p.role === "DEF" && b.owner && b.owner.team !== p.team;
        const urgent = b.owner === p || chasing || b.passTarget?.player === p || p.role === "GK" || marking || !!target.sprint;
        let vel;
        if (urgent) {
          vel = seekVelocity(p, target.x, target.y, speed);
          p.settled = false;
        } else {
          // 자리 잡기: 가까우면 서 있다가 1.6m 넘게 벌어질 때만 조깅으로 다시 움직인다.
          // (목표가 조금씩 움직일 때마다 아주 느리게 미끄러지는 모습을 없앤다)
          if (distance < 0.6) p.settled = true;
          else if (distance > 1.6) p.settled = false;
          const pace = p.settled ? 0 : Math.min(speed, Math.max(2.2, distance * 2.4)) / distance;
          vel = { vx: dx * pace, vy: dy * pace };
        }
        const look = b.owner === p || chasing ? null : Math.atan2(b.y - p.y, b.x - p.x);
        p.strafe = isKeeper(p) && b.owner !== p && Math.hypot(vel.vx, vel.vy) < 5;
        advancePlayer(p, vel.vx, vel.vy, dt, look);
        p.stamina = clamp(p.stamina + (distance < 0.6 ? 6 : 1.4) * dt, 4, 100);

        if (tickWindup(p, dt)) { /* 차기 직전 */ }
        else if (b.owner === p) aiWithBall(p, dt);
        else if (b.owner && b.owner.team !== p.team && (p === game.chaser[p.team] || p === game.support)
          && game.time >= (p.challengeAfter || 0) && dist(p.x, p.y, b.x, b.y) < 1.4 && !b.owner.holding) {
          p.challengeAfter = game.time + 1.45;
          p.tackle = 0.38;
          const protectedBall = b.owner === controlled && held("protect");
          // 1:1 경합은 능력치 차이로 갈린다. 볼 보호 중이면 훨씬 어렵다.
          const duel = clamp(0.3 + (p.ovr - b.owner.ovr) * 0.012 + (has(p, "wall") ? 0.07 : 0) - (has(b.owner, "dribbler") ? 0.07 : 0), 0.12, 0.52);
          if (Math.random() < 0.06) {
            // 무리한 몸싸움은 반칙이 된다.
            const victim = b.owner;
            knockDown(victim, 0.6);
            game.events.push({ minute: matchMinute(), text: `${p.name}의 반칙!` });
            awardFoul(p, victim);
            continue;
          }
          if (Math.random() < (protectedBall ? duel * 0.45 : duel)) {
            // 몸싸움에서 진 선수는 절반쯤 중심을 잃고 넘어졌다 일어난다.
            if (Math.random() < 0.5) knockDown(b.owner, 0.55);
            else b.owner.stun = 0.23;
            p.tackles++;
            if (p.team === "home") game.stats.tackles++;
            monHasBall(p);
          }
        }
      }
    }

    // 공 가진 상대에게 4m 안으로 붙은 수비수는 몸을 낮춰 견제 자세를 잡는다 (화면 애니메이션용).
    const carrier = b.owner;
    for (const p of game.players) {
      const close = carrier && carrier.team !== p.team && p.role !== "GK" && p.moving < 5.5 &&
        dist(p.x, p.y, carrier.x, carrier.y) < 4;
      p.jockey = lerp(p.jockey || 0, close ? 1 : 0, 1 - Math.exp(-8 * dt));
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
          const push = (1.15 - d) * 0.4;
          // 공을 안은 골키퍼는 밀리지 않고 상대만 밀려난다 (골문 안으로 밀려 들어가 자책골이 되지 않게).
          if (!a.holding) { a.x -= (dx / d) * push; a.y -= (dy / d) * push; }
          if (!c.holding) { c.x += (dx / d) * push; c.y += (dy / d) * push; }
        }
      }
    }
  }

  // 떠 있거나 구르는 공을 dt초만큼 움직인다 (휨 · 중력 · 튐 · 잔디 구르기). 골키퍼가 궤적을 내다볼 때도 같은 식을 쓴다.
  function flyBall(b, dt) {
    const speed = Math.hypot(b.vx, b.vy);
    if (b.spin && speed > 1) {
      const bend = b.spin * dt / speed;
      const vx = b.vx;
      b.vx = vx * Math.cos(bend) - b.vy * Math.sin(bend);
      b.vy = vx * Math.sin(bend) + b.vy * Math.cos(bend);
      b.spin *= Math.exp(-1.2 * dt);
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt - GRAVITY * dt * dt / 2;
    b.vz -= GRAVITY * dt;
    if (b.z <= 0.11) {
      b.z = 0.11;
      if (b.vz < -1.5) {
        b.vz *= -0.43;
        b.vx *= 0.82;
        b.vy *= 0.82;
      } else {
        b.vz = 0;
        // 땅에서 구르는 공: 구름 저항 + 속도² 끌림 (비 오는 날은 덜 느려진다)
        const roll = speed > 0 ? rollSpeedAfter(speed, dt) / speed : 0;
        b.vx *= roll;
        b.vy *= roll;
      }
    }
  }

  /* ─────────────────────────── 골키퍼 선방 ─────────────────────────── */

  // 공이 앞으로 날아가 x = planeX를 지날 때의 시간·위치 (휨·튐·구르기 포함). 거기까지 못 가면 null.
  function ballAt(planeX, maxT = 2.5) {
    const { x, y, z, vx, vy, vz, spin } = game.ball;
    const f = { x, y, z, vx, vy, vz, spin }, side = Math.sign(planeX - x), h = 1 / 60;
    for (let t = 0; t < maxT; t += h) {
      const px = f.x, py = f.y, pz = f.z;
      flyBall(f, h);
      if ((planeX - f.x) * side <= 0) {
        const u = clamp((planeX - px) / ((f.x - px) || 1), 0, 1);
        return { t: t + h * u, y: lerp(py, f.y, u), z: lerp(pz, f.z, u) };
      }
      if (f.vx * side < 1) return null;
    }
    return null;
  }

  // 각 좁히기: 공과 두 골대를 잇는 각의 한가운데 선 위에 선다. 가까운 쪽으로 쏠리면 먼 쪽 골대가 통째로 빈다.
  function keeperSpot(p, b) {
    const gx = -dirOf(p.team) * HALF_L;
    const dx = Math.max(1, Math.abs(gx - b.x));
    const dTop = Math.hypot(dx, b.y - GOAL_HALF), dBot = Math.hypot(dx, b.y + GOAL_HALF);
    const my = GOAL_HALF - 2 * GOAL_HALF * dTop / (dTop + dBot); // 각의 이등분선이 골라인과 만나는 점
    const d = Math.hypot(dx, b.y - my);
    const out = Math.min(clamp(0.9 + d * 0.09, 1.2, 3), d * 0.5);
    // 골라인 근처 측면에서는 가까운 골대에 붙어 버리지 않게 한다 (크로스·컷백에 먼 쪽이 비지 않게).
    return { x: gx - Math.sign(gx) * Math.max(0.8, dx / d * out), y: clamp(my + (b.y - my) / d * out, -2.7, 2.7) };
  }

  // 슛을 읽는다: 반응 시간을 뺀 나머지 시간에 손이 닿는 거리(cover)와 공이 지나갈 곳까지의 거리(need)를 비교해 막을지 정한다.
  // 그래서 멀리서 약하게 찬 슛은 잘 막고, 가까이서 구석으로 빠르게 찬 슛은 막기 어렵다.
  // loose: 슛이 아닌데 골문으로 흘러오는 공(패스·크로스). 따라가서 막되, 평소처럼 줍거나 잡을 수 있고 선방·유효 슈팅으로 세지 않는다.
  function readShot(p) {
    const b = game.ball, side = -dirOf(p.team), goalX = side * HALF_L;
    const goal = ballAt(goalX), penalty = b.penalty != null;
    const onTarget = !!goal && Math.abs(goal.y) <= GOAL_HALF + 0.3 && goal.z <= GOAL_H + 0.25;
    if (!onTarget && !penalty) return null; // 골문을 벗어나는 공은 보내 준다
    let planeX = p.x, at = (p.x - b.x) * side > 0.2 ? ballAt(p.x) : null;
    if (!at) return null; // 이미 골키퍼 뒤로 넘어간 공
    let back = 0;
    if (at.z > 2.5) { // 키를 넘기는 공: 골라인으로 물러나며 막는다
      planeX = goalX - side * 0.35;
      back = Math.abs(planeX - p.x);
      at = ballAt(planeX) || goal;
    }
    const speed = Math.hypot(b.vx, b.vy);
    const gk = aiMul(p, "gk") + (has(p, "cat") ? 0.03 : 0);
    const shooter = b.shot?.p;
    const closeUp = shooter ? clamp(1 - (dist(shooter.x, shooter.y, p.x, p.y) - 5) / 7, 0, 1) : 0;
    let react = clamp(0.28 - (p.ovr - 60) * 0.0028, 0.16, 0.32) - gk * 0.6 + rand(-0.03, 0.03);
    // 앞에 선수가 서 있으면 공이 늦게 보인다.
    for (const o of game.players) {
      if (o === p || o === shooter) continue;
      const u = (o.x - b.x) / ((p.x - b.x) || 1);
      if (u > 0.05 && u < 0.9 && Math.abs(lerp(b.y, p.y, u) - o.y) < 0.7) { react += 0.05; break; }
    }
    // 가까운 슛은 차는 자세를 보고 미리 움직이기도 한다.
    if (Math.random() < 0.22 + closeUp * 0.25 + (p.ovr - 70) * 0.006) react *= 0.3;
    react += Math.max(p.dive, p.stun); // 아직 넘어져 있으면 일어난 다음에야 반응한다 (쳐 낸 공을 다시 차면 막기 어렵다)
    if (b.shot?.timed) react += 0.04; // 제대로 맞은 슛은 읽기 어렵다
    let need = Math.abs(at.y - p.y), save, wrong = 0;
    if (b.penalty != null) {
      // 페널티킥: 골키퍼는 미리 고른 방향(왼쪽·가운데·오른쪽)으로 뛴다. 틀리면 막을 수 없다.
      const ballSide = Math.abs(at.y) < 0.9 ? 0 : Math.sign(at.y);
      react = 0.05;
      if (!onTarget) save = false; // 골문을 벗어나는 공: 몸은 던지지만 선방으로 세지 않는다
      if (b.penalty !== ballSide) { save = false; wrong = b.penalty || 9; }
      b.penalty = null;
    }
    // 키를 넘긴 공은 뒷걸음질로 골라인까지 돌아가는 시간이 먼저 든다 → 골키퍼가 나와 있을수록 칩슛이 잘 통한다.
    const time = Math.max(0, at.t - react - (back ? back / 5 + 0.1 : 0));
    const cover = 0.6 + closeUp * 0.5 + 0.8 * Math.min(1, time / 0.3) + (4.6 + (p.ovr - 70) * 0.03) * Math.max(0, time - 0.06);
    const hard = need + Math.max(0, at.z - 1.75) * 0.9 + (at.z < 0.35 ? 0.12 : 0) + Math.abs(b.spin || 0) * 0.075; // 휘는 공은 읽기 어렵다
    const quality = clamp(0.84 + (p.ovr - 72) * 0.006 + gk + (need < 0.7 ? 0.08 : 0) + clamp(time - 0.35, 0, 0.4) * 0.3, 0.6, 0.98) - clamp((speed - 29) * 0.012, 0, 0.14);
    if (save == null) save = Math.random() < quality / (1 + Math.exp((hard - cover) / 0.35));
    return { p, back, loose: !b.shot && !penalty, x: planeX, y: at.y, z: at.z, t: at.t, need, save, wrong, short: save ? 0 : clamp(hard - cover, 0.25, 1.1),
      wait: Math.min(react, at.t * 0.7), dived: false, done: false };
  }

  // 몸 던지기: 공이 도착하는 순간(r.t)에 손이 공까지 가도록 날아간다. 막지 못하는 슛이면 손끝이 모자란다.
  function keeperDive(p, r) {
    const HANDS = 1.45; // 몸을 다 뻗었을 때 몸 중심에서 손까지 (m)
    let dy = r.y - p.y;
    if (r.wrong) dy = (r.wrong === 9 ? 0 : r.wrong * 2.4) - p.y;
    const t = Math.max(0.1, r.t);
    const travel = clamp(Math.abs(dy) - HANDS - r.short, 0, 7 * t);
    r.dived = true;
    if (Math.abs(dy) < 0.3 && r.wrong) return; // 가운데를 지키기로 했다: 그대로 서 있는다
    p.heading = Math.atan2(game.ball.y - p.y, game.ball.x - p.x);
    p.diveDir = Math.sin(Math.atan2(dy, 0.01) - p.heading) >= 0 ? 1 : -1; // +1 = 골키퍼의 왼쪽
    // 손을 뻗을 높이와 거리만 기록한다. 빗나간 슛도 공을 따라 반대편으로 팔을 꺾지 않는다.
    p.diveHeight = clamp(r.z, .145, 2.5);
    p.diveReach = clamp(Math.abs(dy) - travel - r.short, .08, HANDS);
    p.dive = p.diveDur = clamp(r.t + 0.42, 0.5, 0.95);
    p.highSave = null;
    p.diveFly = t;
    p.diveVx = clamp((r.x - p.x) / t, -3, 3);
    p.diveVy = Math.sign(dy) * travel / t;
    p.vx = p.vy = 0;
    if (r.z > 1.2) { p.jump = 0.6; p.jumpTop = clamp((r.z - 0.9) * 0.7, 0.15, 0.95); } // 높은 공은 뛰어올라 손을 뻗는다
  }

  // 막은 공이 어디로 가는지: 품에 안기 · 크로스바 위로 · 골대 밖으로 · 옆으로 쳐 내기
  function resolveSave(p, r) {
    const b = game.ball, side = -dirOf(p.team);
    const speed = Math.hypot(b.vx, b.vy);
    if (r.loose) { gkCatch(p, "골키퍼가 공을 잡아냅니다."); return; }
    p.saves++;
    if (p.team === "home") { game.stats.savesMy++; game.stats.onTargetOpp++; }
    else { game.stats.savesOpp++; game.stats.onTargetMy++; }
    const catchable = r.need < 0.85 ? clamp(1.35 - (speed - 14) / 24 + (p.ovr - 70) * 0.008, 0.12, 0.97) : speed < 22 ? 0.3 : 0;
    if (b.z < 2.3 && Math.random() < catchable) {
      p.dive = Math.min(p.dive, 0.14); // 공을 안고 바로 일어난다
      gkCatch(p, "골키퍼가 슛을 잡아냅니다.");
      return;
    }
    const toLine = Math.max(0.3, HALF_L - Math.abs(b.x));
    const wide = Math.sign(r.dived ? r.y - p.y || b.y : b.y || rand(-1, 1)) || 1;
    let text;
    if (b.z > 1.75 && Math.random() < 0.7) {
      b.vx = side * Math.max(7, Math.abs(b.vx) * 0.3); b.vy *= 0.4;
      const t = toLine / Math.abs(b.vx);
      b.vz = Math.max(5.5, (GOAL_H + 0.45 - b.z) / t + GRAVITY * t / 2);
      text = "손끝으로 크로스바 위로 쳐 냅니다!";
    } else if (Math.abs(b.y) > 1.9 && Math.random() < 0.5) {
      const out = Math.sign(b.y);
      b.vx = side * Math.max(4, Math.abs(b.vx) * 0.2);
      b.vy = out * Math.max(rand(6, 9), (GOAL_HALF + 0.7 - Math.abs(b.y)) / (toLine / Math.abs(b.vx))); b.vz = 2;
      text = "몸을 날려 골대 밖으로 쳐 냅니다!";
    } else {
      // 골문 앞이 아니라 옆쪽으로 쳐 낸다. 아주 센 공은 앞으로 흐르기도 한다.
      b.vx *= -rand(0.12, 0.3); b.vy = wide * rand(3.5, 8.5); b.vz = rand(1.6, 3.2);
      text = pickOne(["골키퍼의 환상적인 선방!", "골키퍼가 주먹으로 쳐 냅니다!"]);
    }
    b.spin = 0;
    b.hard = false;
    b.noPickup = 0.15;
    b.passFrom = b.passTarget = null; // 막힌 공을 원래 패스 자리로 받으러 가지 않게 한다.
    b.lastTouch = p;
    b.shot = null;
    sfx("ooh");
    game.events.push({ minute: matchMinute(), text: `${p.name} ${text}` });
  }

  // 날아오는 슛마다: 반응 → 옆걸음으로 따라가기 → 몸 던지기 → 막기
  function updateKeepers(dt) {
    const b = game.ball;
    for (const p of game.players) {
      if (!isKeeper(p)) continue;
      let r = b.read?.p === p ? b.read : null;
      if (!r) {
        // 우리 편이 보낸 공(백패스)은 막지 않고 그냥 받는다. 상대 슛이 우리 수비에 맞고 굴절된 공은 막는다.
        const hostile = b.lastTouch?.team !== p.team || (b.shot && b.shot.team !== p.team);
        if (!hostile || b.vx * -dirOf(p.team) < 5) continue;
        r = readShot(p);
        if (!r) continue;
        b.read = r;
      }
      if (r.done) continue;
      r.t -= dt;
      r.wait -= dt;
      if (r.wait <= 0 && !r.dived) {
        const gap = Math.abs(r.y - p.y) - 1.45;
        // 거의 정면으로 오는 공은 서서 막는다.
        if ((r.wrong || r.need > 0.75) && (r.wrong || r.t <= clamp(Math.max(0, gap) / 5 + 0.18, 0.2, 0.45))) keeperDive(p, r);
        else if (r.need <= 0.75 && r.z > 1.7 && r.t <= 0.3 && !(p.jump > 0)) reachHighBall(p, r.y, r.z, r.t);
      }
      if ((b.x - r.x) * -dirOf(p.team) < -0.3 && r.t > 0) continue; // 아직 골키퍼 앞까지 오지 않았다
      r.done = true;
      // 물러나다 늦었거나 자리를 잡지 못해 손이 닿지 않으면 막지 못한다.
      if (r.save && (Math.abs(b.y - p.y) > (r.dived ? 2.2 : 1.1) || Math.abs(b.x - p.x) > 1.6)) r.save = false;
      if (r.save) { resolveSave(p, r); if (b.owner) return; }
    }
  }

  function updateBall(dt) {
    const b = game.ball;
    if (b.noPickup > 0) b.noPickup -= dt;

    if (b.owner) {
      const o = b.owner;
      const run = clamp(o.moving / 8, 0, 1);
      const forwardX = Math.cos(o.heading), forwardY = Math.sin(o.heading);
      const previousX = b.x, previousY = b.y;
      const hands = o.holding ? 1 : 0;
      const d = o.drib || (o.drib = { active: false, vx: 0, vy: 0, next: 0 });
      const footSpot = 0.4 + run * 0.12; // 공을 건드리는 발끝 자리 (몸 중심에서 앞으로)
      const lat = (o.foot || -1) * 0.09;  // 주발 쪽으로 살짝 (오른발이면 오른쪽)
      const spotX = o.x + forwardX * footSpot - forwardY * lat, spotY = o.y + forwardY * footSpot + forwardX * lat;
      const gap = dist(b.x, b.y, spotX, spotY);
      // 손에 든 공, 개인기, 거의 서 있을 때(공이 발 가까이)는 발밑에 붙여 다룬다.
      const close = hands || o.skill || game.state !== "play" || (o.moving < 1.6 && (gap < 0.9 || Math.hypot(d.vx, d.vy) < 0.4));
      if (d.recv && (hands || o.skill || game.state !== "play")) d.recv = null;
      if (d.recv) {
        // ── 받는 중: 공은 오던 힘 그대로 굴러오며 받는 발 쪽으로 살짝 휘어 들어온다. 발에 닿는 순간이 첫 터치. ──
        const r = d.recv;
        r.t += dt;
        // 공은 제 속도로 구르며(잔디에 느려짐) 도착할 때 발이 있을 자리 쪽으로만 조금씩(초당 4rad) 휜다. 선수 속도를 얹지 않는다.
        const gx = spotX - b.x, gy = spotY - b.y, gd = Math.hypot(gx, gy) || 0.001;
        let rs = Math.hypot(r.vx, r.vy);
        const tArr = Math.min(0.6, gd / Math.max(rs, 2));
        const aim = Math.atan2(spotY + o.vy * tArr - b.y, spotX + o.vx * tArr - b.x), cur = rs > 0.1 ? Math.atan2(r.vy, r.vx) : aim;
        const heading = cur + clamp(angleDiff(aim, cur), -4 * dt, 4 * dt);
        if (b.z <= 0.12) rs = rollSpeedAfter(rs, dt);
        rs = Math.max(rs, 2.5); // 거의 멈춘 공도 발까지는 굴러온다
        r.vx = Math.cos(heading) * rs; r.vy = Math.sin(heading) * rs;
        b.x += r.vx * dt; b.y += r.vy * dt;
        b.z += r.vz * dt - GRAVITY * dt * dt / 2; r.vz -= GRAVITY * dt;
        if (b.z <= 0.11) { b.z = 0.11; r.vz = r.vz < -1.5 ? -r.vz * 0.3 : 0; }
        b.vx = r.vx; b.vy = r.vy; b.vz = r.vz;
        // 받는 발 동작 시계: 공이 닿기 TRAP_PRE초 전부터 발을 들어 마중 자세를 잡고, 닿는 순간이 동작의 최고점이 된다.
        if (o.tapType === "trap") o.tapT = TRAP_POST + Math.min(TRAP_PRE, gd / Math.max(rs, 0.5));
        // 발에 가장 가까워진 순간(더 가까워지지 않거나 몸 쪽으로 파고들 때) 닿은 것으로 본다
        const nearest = gd < 0.16 + rs * dt || (r.gd != null && gd > r.gd && gd < 0.6) || dist(b.x, b.y, o.x, o.y) < 0.32;
        // 공에서 멀어지는 쪽으로 달려가 버리면 받지 못한다: 공은 그대로 굴러가는 빈 공이 된다.
        if (r.t > 0.15 && gd > 1.3 && r.gd != null && gd > r.gd) {
          d.recv = null;
          b.owner = null;
          b.shot = r.shot; // 못 받고 지나간 공은 여전히 상대의 슛이다 (골키퍼가 막으러 간다)
          b.noPickup = 0.25;
          b.lastTouch = o;
          return;
        }
        r.gd = gd;
        if ((nearest && b.z < 0.4) || r.t > 1.0) {
          // 첫 터치: 오던 공의 힘을 대부분 죽이고, 달리고 있으면 가는 쪽으로 살짝 밀어 둔다. 서 있으면 발밑에 세운다.
          d.recv = null;
          const dir = o.touchDir ?? o.wantDir ?? o.heading; // 받기 전에 누른 방향키가 있으면 그쪽으로 첫 터치
          const toward = o.touchDir != null;
          o.touchDir = null;
          if (o.moving > 1.6 || o.wantSpeed > 1.6 || toward) {
            d.active = true;
            const push = Math.max(o.moving, o.wantSpeed * 0.7, toward ? 2.2 : 0) + 1.0;
            d.vx = Math.cos(dir) * push + (r.vx - o.vx) * 0.08;
            d.vy = Math.sin(dir) * push + (r.vy - o.vy) * 0.08;
            d.next = game.time + 0.2;
          } else { d.active = false; d.vx = d.vy = 0; }
          if (o.tapType === "trap") o.tapT = TRAP_POST; // 닿은 순간 = 동작의 최고점, 이제 공을 받아 죽이며 발을 내린다
          sfx("kick", 0.25);
        }
      } else if (close) {
        d.active = false;
        d.pending = null;
        const touch = 0.5 + 0.5 * Math.cos(o.stride * 2);
        const ahead = 0.37 + run * (0.28 + 0.37 * touch);
        const lateral = Math.sin(o.stride) * run * 0.17;
        const reach = hands ? 0.3 : ahead;
        const k = 1 - Math.exp(-(gap > 0.6 && !hands ? 7 : 14) * dt);
        const tx = o.x + forwardX * reach - forwardY * lateral * (1 - hands), ty = o.y + forwardY * reach + forwardX * lateral * (1 - hands);
        if (hands) { b.x = lerp(b.x, tx, k); b.y = lerp(b.y, ty, k); }
        else {
          // 몸 중심 기준 각도·거리를 따로 옮긴다: 뒤에 있던 공은 몸을 가로지르지 않고 발로 끌어 둘레를 돌아 앞으로 온다.
          const ra = Math.atan2(b.y - o.y, b.x - o.x), rr = Math.hypot(b.x - o.x, b.y - o.y);
          const ta = Math.atan2(ty - o.y, tx - o.x), tr = Math.hypot(tx - o.x, ty - o.y);
          const da = angleDiff(ta, ra);
          const na = ra + clamp(da * k, -11 * dt, 11 * dt);
          const nr = Math.max(0.3, lerp(rr, tr, k));
          b.x = o.x + Math.cos(na) * nr;
          b.y = o.y + Math.sin(na) * nr;
        }
        b.vx = o.vx;
        b.vy = o.vy;
      } else {
        // 터치 사이에는 공이 혼자 굴러가며 잔디에 느려진다. 선수가 따라잡으면 주발로 다시 툭 친다.
        if (!d.active) {
          d.active = true; d.vx = o.vx; d.vy = o.vy;
          // 서 있다가 몰기 시작: 0.12초 뒤 주발로 공을 살짝 밀며 출발한다. 기다리면 선수가 빨리 붙어 공이 몸 밑으로 들어가
          // 급한 터치(발이 공으로 확 튐)가 나온다.
          if (!d.pending) {
            const st = 0.5 * gaitCycleLen(o.moving) / Math.max(o.moving, 0.4);
            o.tapType = "close"; o.tapStyle = tapStyleFor(o, "close"); o.tapVar = Math.random() * 2 - 1; o.tapFoot = o.foot || -1;
            o.tapDur = 0.3; o.tapHit = 0.12 / 0.3; o.tapT = o.tapDur;
            d.pending = { at: game.time + 0.12, type: "close", steps: 1, stepTime: st, footSpot, cut: false };
            d.next = game.time + 0.2;
          }
        }
        const sp = Math.hypot(d.vx, d.vy);
        const slow = sp > 0 ? rollSpeedAfter(sp, dt) / sp : 0;
        d.vx *= slow; d.vy *= slow;
        b.x += d.vx * dt;
        b.y += d.vy * dt;
        // 예약된 터치: 발이 공에 닿는 순간에 그때의 달리는 속도 기준으로 민다.
        if (d.pending && game.time >= d.pending.at) {
          const q = d.pending;
          d.pending = null;
          const wantDir = o.wantDir ?? o.heading;
          if (q.type === "sole") {
            // 발바닥으로 세우기: 방향키를 놓았으면 공 속도를 크게 죽이고(두어 번이면 선다), 속도만 줄이는 중이면 그 속도로 맞춘다.
            const bs = Math.hypot(d.vx, d.vy) || 1;
            const keep = o.wantDir == null ? bs * 0.4 : Math.min(bs, o.wantSpeed || 0);
            d.vx = d.vx / bs * keep; d.vy = d.vy / bs * keep;
          }
          else if (q.cut) {
            // 방향 전환 컷: 몸은 아직 덜 돌았어도 공은 가려는 쪽으로 보낸다. 선수는 공을 따라 몸을 튼다.
            // 두 걸음 뒤 선수가 있을 자리의 발 앞으로 공을 보낸다 → 옆으로 벌어진 공도 그 터치로 몸 앞 길 위에 들어온다.
            const wx = Math.cos(wantDir), wy = Math.sin(wantDir);
            const vNow = Math.max(0, o.vx * wx + o.vy * wy), vGoal = Math.max(o.wantSpeed || o.moving, 2);
            const T = clamp(2 * q.stepTime, 0.4, 0.9);
            const vAvg = vNow + (vGoal - vNow) * 0.5; // 두 걸음 동안의 평균 속도 (몸을 튼 뒤 다시 빨라지는 데 시간이 걸린다)
            const ahead = vAvg * T + q.footSpot + 0.1;
            const tx = o.x + wx * ahead + (o.vx - wx * vNow) * 0.08, ty = o.y + wy * ahead + (o.vy - wy * vNow) * 0.08;
            const dx = tx - b.x, dy = ty - b.y, L = Math.hypot(dx, dy) || 0.01;
            const cs = clamp(L / T + 0.5 * rollDecel(L / T) * T, 1.2, 10);
            d.vx = dx / L * cs;
            d.vy = dy / L * cs;
          } else {
            // 가려는 쪽이 몸 방향과 조금 다르면(0.55rad 안) 그쪽으로 민다.
            const dir = Math.abs(angleDiff(wantDir, o.heading)) < 0.55 ? wantDir : o.heading;
            const fx = Math.cos(dir), fy = Math.sin(dir);
            // N 걸음(T초) 뒤 공이 발 앞 자리(footSpot)에 오도록: 지금 몸 앞 a0 → footSpot까지 Δ = 세기·T − ½·감속·T²
            const a0 = (b.x - o.x) * fx + (b.y - o.y) * fy, T = q.steps * q.stepTime;
            // 옆으로 벗어난 공은 다음 터치 때(T초 뒤) 주발 앞(옆 0.09m)에 오도록 옆으로도 민다
            const sd = -(b.x - o.x) * fy + (b.y - o.y) * fx, lat = (o.foot || -1) * 0.09;
            const steer = clamp((lat - sd) / Math.max(T, 0.25), -2, 2);
            // 가속 중이면 그만큼 선수가 더 다가오므로 더 멀리 민다
            // 속도를 올리려는 중이면 곧 다가올 만큼 더 멀리 민다: 목표 속도까지 남은 차이 Δv를 금방 채우면 T초 동안 Δv·T 만큼 더 다가온다 (= ½·가속·T²)
            // (길게 치는 4걸음 터치는 그사이 가속을 다 채우지 못하는 일이 많아 덜 반영한다)
            const acc = clamp(2 * Math.max(0, (o.wantSpeed || o.moving) - o.moving) / Math.max(T, 0.2), 0, q.steps > 2 ? 1.5 : 10);
            const extra = clamp((q.footSpot - a0 + 0.5 * (rollDecel(o.moving + 0.6) + acc) * T * T) / T, 0.3, 6);
            // 선수 속도를 미는 방향(앞)과 옆으로 나눠: 앞은 조금 덜(0.96) + 세기, 옆은 선수와 같이 + 모으기
            const vf = o.vx * fx + o.vy * fy, vl = -o.vx * fy + o.vy * fx;
            d.vx = fx * (vf * 0.96 + extra) - fy * (vl + steer);
            d.vy = fy * (vf * 0.96 + extra) + fx * (vl + steer);
          }
        }
        const rx = b.x - o.x, ry = b.y - o.y;
        const along = rx * forwardX + ry * forwardY, side = -rx * forwardY + ry * forwardX;
        const ballDir = Math.atan2(d.vy, d.vx);
        // 가려는 방향(방향키) 기준으로 본다: 몸이 다 돌기 전에도 공이 다른 쪽으로 가고 있으면 바로 방향 전환 터치를 준비한다.
        const wantDir = o.wantDir ?? o.heading;
        const wantSide = -rx * Math.sin(wantDir) + ry * Math.cos(wantDir);
        const offCourse = sp > 1 && Math.abs(angleDiff(ballDir, wantDir)) > 0.55; // 몸을 틀었다 (방향 전환 터치)
        // ── 발 박자에 맞춘 터치 ──
        // 걸음 박자(p.gaitPhase)에서 왼발은 0, 오른발은 0.5일 때 가장 앞으로 뻗는다.
        // 다음에 뻗는 발이 0.16초 안에 오고, 그때 공이 그 발 앞에 있을 때만 그 순간에 맞춰 친다 → 발 움직임과 공이 함께 간다.
        const rate = Math.max(o.moving, 0.4) / gaitCycleLen(o.moving);     // 초당 걸음 주기
        const stepTime = 0.5 / rate;                                          // 한 걸음 시간
        const nextIn = (target) => ((((target - (o.gaitPhase || 0)) % 1) + 1) % 1) / rate;
        const relV = (d.vx * forwardX + d.vy * forwardY) - o.moving;         // 공이 선수보다 앞서 나가는 속도
        const strongFoot = o.foot || -1;
        // 멈추는 중인데 공이 계속 굴러가면 발을 뻗어 발바닥으로 세운다.
        // (방향키를 놓았거나 지금보다 느리게 가려 할 때만 — 속도를 올리는 중에 공을 세우지 않는다)
        const stopping = o.wantDir == null || (o.wantSpeed ?? 9) < o.moving - 0.5;
        const brakeStop = stopping && along < 1.6 && along > 0 && (o.wantDir == null ? sp > 0.8 : relV > 0.8);
        const turningNow = offCourse || Math.abs(wantSide) > 0.5;
        const reach = Math.hypot(rx, ry);
        const reachable = reach < DRIB_REACH; // 방향 전환·옆으로 벗어난 공은 다리가 닿을 때만
        const escaping = (rx * d.vx + ry * d.vy) / (reach || 1) - (rx * o.vx + ry * o.vy) / (reach || 1) > 0.8; // 공이 몸에서 멀어지는 중
        let plan = null;
        if (!d.pending && game.time >= d.next) {
          const tStrong = nextIn(strongFoot === 1 ? 0 : 0.5);
          const strongMiss = along + relV * tStrong - 0.5 * rollDecel(sp) * tStrong * tStrong <= footSpot - 0.28;
          for (const [foot, t] of [[1, nextIn(0)], [-1, nextIn(0.5)]]) {
            // 발이 공으로 가는 동작이 너무 급하지 않게 닿기 0.26초 전부터 미리 정한다.
            // 0.1초도 안 남은 박자는 (공이 몸 밑으로 들어오거나 방향 전환 중이 아니면) 건너뛰고 다음 박자를 쓴다 → 발이 공으로 확 튀지 않는다.
            if (t > 0.26) continue;
            const hurry = t < 0.1;
            const predAlong = along + relV * t - 0.5 * rollDecel(sp) * t * t; // 공은 잔디에 느려진다
            const behind = predAlong <= footSpot - 0.28;
            const inFront = !behind && predAlong < footSpot + 0.32;
            if (turningNow || brakeStop) {
              // 공이 있는 쪽 발을 먼저 고르되, 반대 발이 훨씬 빨리 오면 그 발로 (박자를 놓쳐 공이 멀어지지 않게)
              const ballSide = Math.abs(side) < 0.06 || (side > 0) === (foot === 1);
              const cost = t + (ballSide || behind ? 0 : 0.12);
              if (reachable && t <= 0.2 && (!plan || cost < plan.cost)) plan = { foot, t, cost };
              continue;
            }
            // 달릴 때는 주발로, 천천히 몰 때는 양발로 번갈아. 공이 몸 밑으로 들어오려 하면 어느 발이든.
            const footOK = foot === strongFoot || o.moving < 3.6 || behind || strongMiss;
            if (hurry && !behind) continue;
            if ((inFront || behind) && footOK && (!plan || t < plan.t)) plan = { foot, t };
          }
          if (!plan && along < 0.18) plan = { foot: side >= 0 ? 1 : -1, t: 0.05 }; // 공이 몸 밑: 박자와 상관없이 바로
          // 방향을 트는데 공이 발에서 벗어나려 한다: 박자를 기다리지 않고 공 쪽 발을 바로 뻗는다.
          if (!plan && turningNow && reachable && escaping && reach > 0.6) plan = { foot: side >= 0 ? 1 : -1, t: 0.05 };
        }
        if (plan) {
          // 터치 종류를 고른다:
          //  멈추는 중(공이 선수보다 빠름) → 발바닥으로 세우기 / 몸을 틀었다 → 인사이드·아웃사이드 컷
          //  천천히 → 양발로 번갈아 툭툭 / 달리며 → 발등으로 밀기 / 질주 → 길게 치고 달리기
          const charging = o === game.controlled && (game.charging || game.passCharge);
          const turning = turningNow;
          const braking = brakeStop && !offCourse;
          let type, foot = plan.foot;
          if (braking) type = "sole";
          else if (turning) {
            const turnLeft = angleDiff(wantDir, ballDir) > 0; // 공이 가던 쪽보다 왼쪽으로 몸을 틀었다
            // 방향 전환은 공이 있는 쪽 발(plan.foot)로 친다. 그 발로 어느 쪽으로 보내느냐에 따라 인사이드/아웃사이드.
            type = turnLeft === (foot === -1) ? "inside" : "outside"; // 오른발 인사이드는 공을 왼쪽으로 보낸다
          } else if (o.moving < 3.6) type = "close";
          else type = o.moving > 6.8 ? "knock" : "push";
          // 미는 세기: N 걸음 뒤에 공이 다시 발 앞으로 오도록 (선수 기준 공 위치 x(t) = 세기·t − ½·감속·t² 가 0이 되는 때 = N 걸음)
          // 천천히 1걸음마다 · 달리며 2걸음 · 질주 4걸음 · 슛·패스 모으는 중엔 1걸음
          const accel = (o.acceleration || 0) > 2 || (o.wantSpeed ?? 0) > o.moving + 1;
          const steps = charging || type === "close" || accel ? 1 : type === "knock" ? 4 : 2;
          const extra = 0; // 실제 세기는 미는 순간 공 위치로 정한다 (pending.steps)
          // 공을 발 쪽으로 당기지 않는다 (순간이동 없음). 옆으로 벗어난 공은 미는 터치가 옆으로도 모아 준다.
          // 화면: 그 발이 가장 앞으로 뻗는 순간(plan.t 뒤)이 터치 동작의 최고점이 되게 한다.
          const t = Math.max(0.04, plan.t);
          o.tapType = type; o.tapFoot = foot;
          // 보이는 터치 모양은 여러 가지 중에서 고른다 (공 움직임은 같다): 발등·아웃사이드·인사이드, 천천히 몰 때는 발바닥으로 굴리기도.
          // tapVar는 터치마다 발 각도·자리를 조금씩 다르게 하는 값 (똑같은 동작 반복이 기계적으로 보이지 않게).
          o.tapStyle = tapStyleFor(o, type);
          o.tapVar = Math.random() * 2 - 1;
          // 닿은 뒤 0.16초 넘게 걸쳐 달리기 동작으로 돌아간다
          o.tapDur = Math.max(TAP_TIMES[type], t + 0.16); o.tapHit = t / o.tapDur; o.tapT = o.tapDur;
          d.pending = { at: game.time + t, type, steps, stepTime, footSpot, cut: type === "inside" || type === "outside" };
          d.next = game.time + t + 0.08;
        }
        // 선수가 갑자기 서서 공이 멀어졌는데 공도 거의 멈췄으면 발로 끌어온다.
        if (o.moving < 1.6 && Math.hypot(d.vx, d.vy) < 0.4) { d.vx = d.vy = 0; }
        b.vx = d.vx;
        b.vy = d.vy;
      }
      if (!d.recv) { b.z = hands ? heldBallHeight(o) : 0.11; b.vz = 0; }
      if (hands) b.x = clamp(b.x, 0.3 - HALF_L, HALF_L - 0.3); // 손에 든 공은 골라인을 넘지 않는다
      b.rot += dist(b.x, b.y, previousX, previousY) / 0.11;
      if (Math.abs(b.x) > HALF_L || Math.abs(b.y) > HALF_W + 0.25) {
        b.owner = null;
        o.holding = false;
        b.lastTouch = o;
        checkBounds();
      } else if (dist(b.x, b.y, o.x, o.y) > 2.6) {
        b.owner = null;
        o.holding = false;
        b.lastTouch = o;
        b.read = null;
        if (d.recv) { b.shot = d.recv.shot; d.recv = null; } // 너무 빨라 받지 못한 슛: 상대의 슛으로 계속 친다
      }
      return;
    }

    const speed = Math.hypot(b.vx, b.vy);
    flyBall(b, dt);
    b.rot += speed * dt / 0.11;
    b.trail = b.trail || [];
    if (Math.hypot(b.vx, b.vy) > 6) {
      b.trail.push({ x: b.x, y: b.y, z: b.z });
      if (b.trail.length > 8) b.trail.shift();
    } else if (b.trail.length) {
      b.trail.shift();
    }

    updateKeepers(dt);
    if (b.owner) return;

    if (b.noPickup <= 0) {
      let best = null;
      let bestD = Infinity;
      // 어시스트 패스: 상대는 공 바로 옆(0.5m)까지 와야 끊을 수 있고, 노린 동료는 1.9m 안이면 받아 낸다.
      const shielded = b.assist && b.passFrom && b.passTarget && speed > 3.5;
      for (const p of game.players) {
        if (b.passFrom === p && speed > 1.5) continue;
        if (isKeeper(p) && (p.dive > 0 || (b.read?.p === p && !b.read.loose && speed > 7))) continue; // 날아오는 슛은 updateKeepers가 정한다
        const d = dist(p.x, p.y, b.x, b.y);
        if (shielded && p.team !== b.passFrom.team && d > 0.5) continue;
        const reach = b.assist && b.passTarget?.player === p ? 1.9 : 1.4;
        if (d < reach && d < bestD && b.z < 0.95) {
          bestD = d;
          best = p;
        }
      }
      // 빠른 공 받기: 받는 선수 기준 상대 속도가 빠를수록, 능력치가 낮을수록 첫 터치가 길어진다.
      // 세게 찬 공(75% 이상·슛)이거나 노린 선수가 아닌 선수가 가로챌 때만 놓칠 수 있다. 떨어지는 공은 받기 쉽다.
      const rel = best ? Math.hypot(b.vx - best.vx, b.vy - best.vy) * (b.z > 0.3 && b.vz < 0 ? 0.6 : 1) : 0;
      const intended = best && b.passTarget?.player === best;
      if (best && rel > 13 && (b.hard || !intended)) {
        const control = clamp(1.6 - rel / 18 + (best.ovr - 70) * 0.01 + (best.role === "GK" ? 0.25 : 0), 0.2, 1);
        if (Math.random() > control) {
          // 공은 오던 방향으로 힘이 죽은 채 흘러간다.
          const keep = 0.3;
          b.vx = b.vx * keep + rand(-1.5, 1.5);
          b.vy = b.vy * keep + rand(-1.5, 1.5);
          b.vz = Math.min(2.5, speed * 0.08);
          b.noPickup = 0.3;
          b.lastTouch = best;
          if (b.shot && b.shot.team !== best.team) game.events.push({ minute: matchMinute(), text: `${best.name}, 몸으로 슛을 막아 냅니다!` });
          const blocked = !!b.shot; // b.shot은 그대로 둔다: 맞고 굴절돼 들어가면 슛한 선수의 골
          b.passFrom = null;
          b.passTarget = null;
          b.read = null; // 튕겨 나간 공도 골키퍼가 다시 판단한다.
          b.hard = false;
          if (best.team === "home" && !blocked) game.events.push({ minute: matchMinute(), text: `${best.name}의 첫 터치가 길었습니다.` });
          best = null;
        }
      }
      if (best) {
        const fromMate = b.passFrom && b.passFrom.team === best.team && b.passFrom !== best;
        if (fromMate && b.offside?.has(best)) { b.offside = null; callOffside(best); return; }
        if (fromMate) best.lastPass = { from: b.passFrom, t: game.time }; // 골이 나면 도움으로 센다
        b.offside = null;
        if (fromMate) {
          // 패스가 길게 이어지면 해설한다.
          const n = (game.passStreak[best.team] = (game.passStreak[best.team] || 0) + 1);
          if (n === 6 || n === 10 || n === 15) narrate(`${best.team === "home" ? game.myName : game.oppName}, 패스를 길게 이어 갑니다 (${n}번째).`);
          b.passFrom.completed++;
          if (best.team === "home") game.stats.completedMy++;
          else game.stats.completedOpp++;
        }
        if (!fromMate) game.passStreak[best.team === "home" ? "away" : "home"] = 0;
        // 감독 모드의 조작 전환은 monHasBall이 맡는다. 선수 모드는 늘 내 선수만 조작한다.
        const inc = { vx: b.vx, vy: b.vy, vz: b.vz, z: b.z, shot: b.shot };
        monHasBall(best);
        b.assist = false;
        // 받기: 공을 발로 끌어오지 않는다. 공은 오던 대로 굴러와 발에 닿고, 그때 첫 터치를 한다 (updateBall의 d.recv).
        const d = best.drib || (best.drib = { active: false, vx: 0, vy: 0, next: 0 });
        d.active = false;
        const reachIn = dist(b.x, b.y, best.x, best.y);
        if (!best.holding && reachIn > 0.55) {
          d.recv = { vx: inc.vx, vy: inc.vy, vz: inc.vz, t: 0, shot: inc.shot };
          b.vx = inc.vx; b.vy = inc.vy; b.vz = inc.vz; b.z = inc.z;
          // 받는 동작(trap): 공이 오는 쪽 발로 받는다. 시작 시점은 updateBall이 공이 닿을 때까지 남은 시간으로 매 프레임 맞춘다.
          const sideIn = -(b.x - best.x) * Math.sin(best.heading) + (b.y - best.y) * Math.cos(best.heading);
          best.tapType = best.tapStyle = "trap"; best.tapVar = 0; best.tapFoot = Math.abs(sideIn) < 0.15 ? best.foot || -1 : sideIn > 0 ? 1 : -1;
          best.tapDur = TRAP_PRE + TRAP_POST; best.tapHit = TRAP_PRE / best.tapDur; best.tapT = best.tapDur;
        } else {
          if (best.moving > 1.6) {
            d.active = true;
            d.vx = best.vx + (inc.vx - best.vx) * 0.12 + Math.cos(best.heading) * 1.4;
            d.vy = best.vy + (inc.vy - best.vy) * 0.12 + Math.sin(best.heading) * 1.4;
            d.next = game.time + 0.25;
          }
          best.tapType = best.tapStyle = "close"; best.tapVar = 0; best.tapFoot = best.foot || -1; best.tapDur = TAP_TIME; best.tapHit = 0.45; best.tapT = TAP_TIME; // 첫 터치
        }
        b.passFrom = null;
      }
    }

    hitWoodwork();
    checkBounds();
  }

  // 골대·크로스바: 골라인을 지나는 순간 공이 기둥(반지름 0.06m) 가까이면 튕겨 나온다.
  function hitWoodwork() {
    const b = game.ball;
    if (b.owner) return;
    const ax = Math.abs(b.x);
    if (ax < HALF_L - 0.25 || ax > HALF_L + 0.2 || Math.abs(b.vx) < 2 || Math.sign(b.vx) !== Math.sign(b.x)) return;
    const R = 0.11 + 0.06;
    const ay = Math.abs(b.y);
    const postHit = Math.abs(ay - GOAL_HALF) < R && b.z < GOAL_H + 0.05;
    const barHit = Math.abs(b.z - GOAL_H) < R && ay < GOAL_HALF + 0.05;
    if (!postHit && !barHit) return;
    if (game.time - (b.woodAt || -9) < 0.3) return;
    b.woodAt = game.time;
    b.x = Math.sign(b.x) * (HALF_L - 0.3);
    b.vx *= -0.55;
    if (postHit) b.vy = -Math.sign(b.y) * Math.abs(b.vy) * 0.4 + rand(-2, 2);
    if (barHit) b.vz = -Math.abs(b.vz) * 0.4 - 1;
    b.spin = 0; b.passTarget = null; b.read = null;
    sfx("post"); sfx("ooh");
    game.events.push({ minute: matchMinute(), text: barHit ? "크로스바를 맞고 나옵니다!" : "골대를 맞고 나옵니다!" });
  }

  function checkBounds() {
    const b = game.ball;
    if (b.owner) return;
    const inMouth = Math.abs(b.y) < GOAL_HALF - 0.05 && b.z < GOAL_H - 0.02;
    if (b.x > HALF_L && inMouth) return scoreGoal(teamAttacking(1));
    if (b.x < -HALF_L && inMouth) return scoreGoal(teamAttacking(-1));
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
    // 슛 조준 표시: 모으는 동안 골문 위에 공이 갈 곳을 보여 준다.
    const cp = game.controlled;
    if (game.charging && cp && (game.ball.owner === cp || game.ball.passTarget?.player === cp)) {
      const fin = held("finesse"), mod = held("mod");
      const zone = shotZone(cp, readMoveInput());
      const chip = mod && !fin;
      let z = chip ? 2.1 : zoneHeight(zone.vz, game.charge);
      if (fin && !mod) z = Math.min(z, 1.8) + 0.2;
      game.shotAim = { x: dirOf(cp.team) * HALF_L, y: zone.y, z: Math.min(2.3, z), power: game.charge, hz: zone.hz, vz: zone.vz,
        spread: shotSpread(cp, game.charge, { curved: fin && !mod, chip, powerShot: fin && mod }), curve: fin && !mod ? Math.sign(zone.y - cp.y || 1) : 0, from: { x: game.ball.x, y: game.ball.y }, setPiece: game.state === "setpiece" };
    } else game.shotAim = null;
    // 미리 입력 취소: 시간 초과, 다른 선수가 공을 잡음, 공이 더 이상 나에게 오지 않음
    const comingToMe = (b) => b.owner === game.controlled || (!b.owner && b.passTarget?.player === game.controlled);
    if (game.queued && (game.time > game.queued.until || !comingToMe(game.ball))) game.queued = null;
    if (game.passCharge?.queued && !comingToMe(game.ball)) game.passCharge = game.passPreview = null;
    const pc = game.passCharge;
    if (pc) {
      const lost = pc.queued ? game.ball.owner && game.ball.owner !== game.controlled : game.ball.owner !== game.controlled;
      if (lost || !canAct()) {
        game.passCharge = game.passPreview = null;
      } else {
        pc.power = passPower(pc);
        // 받을 동료 미리보기는 0.1초마다만 다시 계산한다.
        if (game.time >= game.nextPreview) {
          game.nextPreview = game.time + 0.1;
          game.passPreview = pickPassTarget(game.controlled, pc.type, userAim(game.controlled), pc.power < 0.12 ? null : pc.power);
        }
      }
    }

    if (game.paused || game.state === "finished") {
      updateCommentary();
      updateHUD(false);
      return;
    }

    const step = dt * game.speed;

    if (game.state === "intro") {
      game.introT -= step;
      updateCommentary();
      if (game.introT <= 0) {
        hideBanner();
        if (game.cfg.shootoutOnly) { startShootout(); return; }
        game.state = "play";
        say("주심의 휘슬과 함께 킥오프!", 2);
        if (game.missions.length) setTimeout(() => game && say(`오늘의 도전 과제: ${game.missions.map((m) => m.text).join(" · ")}`, 2), 3200);
        sfx("whistle", false, 1);
        if (isTouch() && window.innerHeight > window.innerWidth) setTimeout(() => game && say("📱 가로로 돌리면 경기장이 더 넓게 보입니다", 1), 2800);
      }
      return;
    }
    if (game.shootout && !game.result && game.state !== "setpiece") { // 끝난 뒤의 하이라이트는 아래 replay가 맡는다
      updateShootout(step);
      updateCommentary();
      updateHUD(false);
      return;
    }
    if (game.practice && (game.state === "replay" || game.state === "dead")) { updatePractice(); if (game.state === "play") return; }
    if (game.state === "replay") {
      updateReplay(step);
      updateCommentary();
      return;
    }
    if (game.state === "halftime") {
      game.halfTimer -= step;
      if (game.halfTimer <= 0) startSecondHalf();
      updateCommentary();
      updateHUD(false);
      return;
    }

    if (game.state === "dead") {
      updateDead(step);
      updateCommentary();
      updateHUD(false);
      return;
    }
    if (game.state === "setpiece") {
      updateSetPiece(step);
      if (game.charging) updatePowerBar();
      updateHUD(false);
      return;
    }

    // 경기 시계: 45·90분이 되면 추가시간을 알리고, 추가시간까지 뛴다.
    if (!game.practice) game.clock += step * (90 / game.matchSeconds); // 연습 모드는 시계가 멈춘다
    const halfEnd = HALF_END[game.half];
    if (game.clock >= halfEnd && game.added == null) {
      const extra = game.half > 2;
      const base = extra ? rand(0, 1) : game.half === 1 ? rand(0.6, 2) : rand(1.2, 3);
      game.added = clamp(Math.round(base + game.stoppage[game.half]), extra ? 0 : 1, extra ? 3 : 7);
      if (game.added) {
        showBanner(`추가시간 +${game.added}분`, `${HALF_NAME[game.half]} 종료 전`, 1.8);
        game.events.push({ minute: halfEnd, text: `추가시간 ${game.added}분` });
      }
    }
    if (game.added != null && game.clock >= halfEnd + game.added) {
      endHalf();
      return;
    }

    if (game.ball.owner) {
      game.possession[game.ball.owner.team] += step;
    }

    updatePlayers(step);
    updateEnergy(step);
    if (held("through") && game.ball.owner?.team === "away" && game.time < game.keeperCall) game.keeperCall = Math.max(game.keeperCall, game.time + 0.2);
    if (game.state === "play") { updateDuels(step); updateKeeperRush(); updateAdvantage(); }
    // 관중 소리: 공이 골문에 가까울수록 커진다
    { const b = game.ball; const near = Math.max(0, 1 - (HALF_L - Math.abs(b.x)) / 30) * (Math.abs(b.y) < 20 ? 1 : 0.6); window.KickruSound?.setExcitement(near); }
    updateOfficials(step);
    if (game.state === "play") updateAerial(step);
    if (game.state === "play") updateBall(step);
    if (game.state === "play") recordReplay();
    updatePractice();
    updateCommentary();
    updateHUD(false);

    if (game.charging) {
      updatePowerBar();
    }
  }

  // 어깨싸움: 공 가진 선수와 상대가 나란히 달리면 서로 몸을 기울여 맞대고, 0.6초마다 힘겨루기를 한다.
  function updateDuels(dt) {
    for (const p of game.players) p.duelT = Math.max(0, (p.duelT || 0) - dt);
    const b = game.ball, c = b.owner;
    if (!c || c.holding || c.role === "GK" || c.moving < 2.5) return;
    const fx = Math.cos(c.heading), fy = Math.sin(c.heading);
    for (const d of game.players) {
      if (d.team === c.team || d.role === "GK" || d.stun > 0 || d.fall > 0 || d.moving < 2.5) continue;
      const rx = d.x - c.x, ry = d.y - c.y;
      const along = rx * fx + ry * fy, side = -rx * fy + ry * fx;
      if (Math.abs(along) > 0.7 || Math.abs(side) < 0.25 || Math.abs(side) > 1.05) continue;
      const sg = Math.sign(side);
      c.duelSide = sg; c.duelT = 0.35;
      d.duelSide = -sg; d.duelT = 0.35;
      // 겹치지 않게 살짝 밀어낸다
      const push = Math.max(0, 0.7 - Math.abs(side)) * 2.5 * dt;
      d.x += -fy * sg * push; d.y += fx * sg * push;
      if (game.time >= (c.duelAt || 0)) {
        c.duelAt = game.time + 0.6;
        const win = clamp(0.24 + (d.ovr - c.ovr) * 0.015 + aiMul(d, "tackle") * 0.5, 0.08, 0.55);
        if (Math.random() < win) {
          b.owner = null;
          b.vx = c.vx * 0.6 - fy * sg * 2.2; b.vy = c.vy * 0.6 + fx * sg * 2.2;
          b.lastTouch = d; b.noPickup = 0.12; b.passFrom = b.passTarget = null;
          c.stun = Math.max(c.stun, 0.25);
          game.events.push({ minute: matchMinute(), text: `어깨싸움에서 ${d.name}이(가) 이겨 냅니다!` });
        }
      }
      break;
    }
  }

  // 골키퍼 일대일: 공 가진 상대에게 1.5m 안으로 붙으면 발밑으로 몸을 던진다.
  function updateKeeperRush() {
    const b = game.ball, c = b.owner;
    if (!c || c.role === "GK") return;
    const gk = game.players.find((p) => p.role === "GK" && p.team !== c.team);
    if (!gk || gk === game.controlled || gk.dive > 0 || gk.stun > 0) return;
    if (dist(gk.x, gk.y, c.x, c.y) > 1.5 || game.time < (gk.smotherAt || 0)) return;
    gk.smotherAt = game.time + 1.4;
    gk.diveDir = Math.sin(Math.atan2(c.y - gk.y, c.x - gk.x) - gk.heading) >= 0 ? 1 : -1;
    gk.dive = gk.diveDur = 0.5;
    gk.diveHeight = .15;
    gk.diveReach = .86;
    gk.diveFly = null; // 제자리에서 발밑으로 (앞서 날아가던 속도가 남아 있지 않게)
    const win = clamp(0.38 + (gk.ovr - c.ovr) * 0.02 + aiMul(gk, "gk"), 0.15, 0.75);
    if (Math.random() < win) {
      if (inOwnBox(gk)) gkCatch(gk, "골키퍼가 발밑으로 몸을 던져 공을 잡아냅니다!");
      else { monHasBall(gk); game.events.push({ minute: matchMinute(), text: `${gk.name} 골키퍼가 뛰쳐나와 공을 걷어 냅니다!` }); }
    } else game.events.push({ minute: matchMinute(), text: `${c.name}, 골키퍼를 제칩니다!` });
  }

  const HALF_END = { 1: 45, 2: 90, 3: 105, 4: 120 };
  const HALF_NAME = { 1: "전반", 2: "후반", 3: "연장 전반", 4: "연장 후반", 5: "승부차기" };
  // 한 하프가 끝났을 때: 토너먼트 경기는 비기면 연장전(15분씩), 그래도 비기면 승부차기.
  function endHalf() {
    const level = game.score.my === game.score.opp;
    if (game.half === 1 || game.half === 3 || (game.half === 2 && game.knockout && level)) startHalftime();
    else if (game.half === 4 && level) startShootout();
    else finishMatch();
  }

  function startHalftime() {
    sfx("whistle", true, 2);
    stopActions();
    game.state = "halftime";
    game.charging = false;
    game.halfTimer = game.half === 1 ? 6.5 : 4.5;
    game.setPiece = null;
    game.clock = HALF_END[game.half];
    for (const p of game.players) p.energy = Math.min(100, p.energy + 6);
    const b = game.ball;
    b.owner = null;
    b.vx = b.vy = b.vz = 0;
    const total = Math.max(1, game.possession.home + game.possession.away);
    const poss = Math.round(game.possession.home / total * 100);
    const title = game.half === 1 ? "HALF TIME" : game.half === 2 ? "연장전" : "연장 전반 종료";
    showBanner(title, `${game.score.my} : ${game.score.opp} · 점유율 ${poss}% · 슈팅 ${game.stats.shotsMy}:${game.stats.shotsOpp} · Enter로 ${HALF_NAME[game.half + 1]} 시작 (진영 교체)`, game.halfTimer - 0.1);
  }

  function startSecondHalf() {
    sfx("whistle", false, 1);
    game.clock = HALF_END[game.half];
    game.half++;
    game.added = null;
    game.sideSign = game.half % 2 ? 1 : -1; // 하프마다 진영을 바꾼다.
    hideBanner();
    resetPositions(game, game.half % 2 ? "home" : "away");
    setCameraView(game.cameraView); // 선수 뒤 시점의 앞 방향도 바뀐다.
    game.state = "play";
    showBanner(HALF_NAME[game.half], "진영을 바꿔 시작합니다", 1.6);
  }

  // 체력: 뛴 만큼 줄어든다. 90분을 뛰면 40~50쯤 남고, 60 아래부터 느려진다. 교체로 새 다리를 넣을 수 있다.
  function updateEnergy(dt) {
    if (game.practice) return;
    const drain = 112 / game.matchSeconds;
    for (const p of game.players) {
      if (p.role === "GK") continue;
      const effort = clamp(p.moving / p.baseSpeed, 0, 1.3);
      p.energy = Math.max(15, p.energy - effort * effort * drain * dt * (has(p, "engine") ? 0.6 : 1));
      // 지친 비율이 바뀐 만큼만 곱한다 (다른 곳에서 정한 속도를 덮어쓰지 않게)
      const pace = 1 - tiredness(p) * 0.12;
      p.speed *= pace / p.pace;
      p.pace = pace;
      p.stamina = Math.min(p.stamina, 30 + p.energy * 0.7);
    }
  }

  /* ─────────────────────────── 승부차기 ─────────────────────────── */

  const SHOOTOUT_X = HALF_L - 11;
  function startShootout() {
    const g = game;
    sfx("whistle", true, 2);
    stopActions();
    Object.assign(g, { half: 5, added: null, setPiece: null, dead: null, replay: null, advantage: null, charging: false });
    const order = (team) => g.players.filter((p) => p.team === team && p.role !== "GK").sort((a, c) => c.ovr - a.ovr);
    const s = g.shootout = Object.assign(Modes.createShootout(Math.random() < 0.5 ? "home" : "away"), {
      order: { home: order("home"), away: order("away") }, wait: 2.4, flight: 0, keeper: null, spots: new Map(),
      // 승부차기의 슛·선방은 경기 기록에 넣지 않는다: 끝나면 이때 값으로 되돌린다.
      stats: { ...g.stats }, own: g.players.map((p) => [p, p.shots, p.saves]),
    });
    if (g.focus && g.focus.role !== "GK" && s.order.home.includes(g.focus)) s.order.home = [g.focus, ...s.order.home.filter((p) => p !== g.focus)];
    g.state = "shootout";
    placeShootout(s.turn);
    showBanner("승부차기", `${s.turn === "home" ? g.myName : g.oppName} 먼저 · 상대가 찰 때는 방향키로 골키퍼가 뛸 쪽을 고르세요`, 2.6);
    updateHUD(true);
  }

  // 다음 키커 준비: 늘 같은 골문(+x)을 쓰고, 나머지 선수는 센터서클에 늘어선다.
  function placeShootout(team) {
    const s = game.shootout, b = game.ball;
    game.sideSign = team === "home" ? 1 : -1; // 차는 팀이 +x 골문을 향하게 한다
    s.spots.clear();
    // 막는 팀 골키퍼. 퇴장당해 없으면 수비수가 대신 선다.
    const rest = game.players.filter((p) => p.team !== team);
    s.keeper = rest.find((p) => p.role === "GK") || rest.find((p) => p.role === "DEF") || rest[0];
    let i = 0;
    for (const p of game.players) {
      if (p === s.keeper) s.spots.set(p, { x: HALF_L - 0.4, y: 0 });
      else if (p.role === "GK") {
        s.spots.set(p, { x: SHOOTOUT_X - 2, y: 18 });
      } else {
        const side = p.team === "home" ? -1 : 1;
        s.spots.set(p, { x: 1.5 + side * 0.8, y: side * (2 + (i++ % 10) * 0.75) });
      }
    }
    for (const p of game.players) {
      const a = s.spots.get(p);
      Object.assign(p, { x: a.x, y: a.y, vx: 0, vy: 0, moving: 0, dive: 0, diveFly: null, jump: 0, highSave: null, stun: 0, fall: 0, holding: false, slide: 0, kick: 0, skill: null, cheer: null });
      p.heading = p === s.keeper ? Math.PI : 0;
    }
    Object.assign(b, { owner: null, x: SHOOTOUT_X, y: 0, z: 0.11, vx: 0, vy: 0, vz: 0, spin: 0, read: null, shot: null, penalty: null, passFrom: null, passTarget: null, trail: [] });
    game.netHit = null;
    setCameraView(game.cameraView);
  }

  function nextPenalty() {
    const s = game.shootout, team = s.turn;
    placeShootout(team);
    const list = s.order[team].filter((p) => !p.sentOff);
    const taker = list[s.kicks[team].length % list.length];
    s.flight = 0; s.shown = false;
    const sp = { kind: "penalty", team, x: SHOOTOUT_X, y: 0, taker, indirect: false, targets: new Map() };
    if (team === "away") game.controlled = s.keeper; // 상대가 찰 때는 우리 골키퍼가 되어 막는다
    enterSetPiece(sp);
    if (team === "away") sp.aiAt = game.time + rand(1.8, 2.8);
    const n = s.kicks[team].length + 1;
    showBanner(`${n > 5 ? "서든데스" : n + "번째 키커"} · ${taker.name}`, team === "home" ? "방향키로 노리고 D(K) 슛 · 초록 구간에서 놓으면 정확" : "방향키로 골키퍼가 뛸 쪽 선택 · 키커의 몸 방향을 보세요", 1.8);
  }

  function shootoutResult(scored) {
    const s = game.shootout;
    if (!s || s.shown) return;
    s.shown = true;
    const team = s.turn;
    Modes.recordKick(s, scored);
    s.wait = s.winner ? 3 : 1.7;
    game.state = "shootout";
    game.charging = false;
    game.setPiece = null;
    const mine = team === "home";
    if (scored) { sfx("net"); sfx("roar", mine ? 0.9 : 0.5); rumble(mine ? 0.8 : 0.3, 220); } else sfx("ooh");
    showBanner(scored ? "골!" : mine ? "실축!" : "막았습니다!", `승부차기 ${Modes.made(s.kicks.home)} : ${Modes.made(s.kicks.away)}`, 1.5);
    if (s.winner) say(`승부차기 끝에 ${s.winner === "home" ? game.myName : game.oppName}이(가) 이깁니다!`, 3);
    updateHUD(true);
  }

  function updateShootout(dt) {
    const s = game.shootout, b = game.ball;
    if (game.state === "play") {
      updatePlayers(dt);
      updateBall(dt);
      if (game.state !== "play") return; // 골이나 아웃으로 이미 판정했다
      s.flight += dt;
      // 골키퍼가 막았거나, 골대를 맞고 나왔거나, 멈춘 공은 실축. 다시 찰 수 없다.
      const back = s.flight > 0.25 && b.vx < 0.5;
      if (b.owner || b.lastTouch === s.keeper || back || s.flight > 3) shootoutResult(false);
      return;
    }
    // 결과를 보여 주는 동안에도 공과 골키퍼는 마저 움직인다.
    for (const p of game.players) { diveMotion(p, dt); advancePlayer(p, 0, 0, dt); }
    if (game.netHit) settleInNet(dt);
    else if (!b.owner && Math.hypot(b.vx, b.vy) > 0.2) flyBall(b, dt);
    s.wait -= dt;
    if (s.wait > 0) return;
    if (!s.winner) { nextPenalty(); return; }
    Object.assign(game.stats, s.stats);
    for (const [p, shots, saves] of s.own) { p.shots = shots; p.saves = saves; }
    game.pens = { my: Modes.made(s.kicks.home), opp: Modes.made(s.kicks.away) };
    finishMatch();
  }

  // 페널티킥 때 골키퍼가 뛸 쪽(-1·0·1). 상대가 차면 사용자가 누른 방향키를 따르고, 안 누르면 아무 쪽이나.
  function penaltyGuess(team) {
    if (team === "away") {
      const input = readMoveInput();
      if (Math.hypot(input.x, input.y) > 0.3) return Math.abs(input.y) > 0.35 ? Math.sign(input.y) : 0;
    }
    return pickOne([-1, 0, 1]);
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
      const label = shorten(p.name, 8) + (p === game.controlled && game.queued ? " · 원터치" : "");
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

  // 조작 중인 선수 머리 위 이름표 + 슛·패스 게이지 (FIFA식 표시)
  function updateTag(project) {
    const p = game.controlled;
    const tag = dom.tag;
    const gauge = game.charging ? game.charge : game.passCharge ? game.passCharge.power : -1;
    // 2D 화면은 캔버스에 이름표를 직접 그리므로 게이지를 모을 때만 띄운다.
    const show = p && !["finished", "intro", "replay"].includes(game.state) && (stadium || gauge >= 0);
    const pt = show && project(p.x, p.y, 2.35);
    if (!pt || !pt.visible) {
      tag.hidden = true;
      return;
    }
    tag.hidden = false;
    tag.style.transform = `translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px) translate(-50%, -100%)`;
    const label = shorten(p.name, 9) + (game.queued ? " · 원터치" : "");
    if (tag.dataset.label !== label) {
      tag.dataset.label = label;
      dom.tagName.textContent = label;
    }
    tag.classList.toggle("is-focus", p === game.focus);
    tag.classList.toggle("is-charging", gauge >= 0);
    tag.classList.toggle("is-shot", game.charging);
    tag.classList.toggle("is-over", game.charging && game.charge >= 0.85); // 공이 뜰 수 있는 구간
    dom.tagFill.style.width = `${Math.round(Math.max(0, gauge) * 100)}%`;
    const sweet = game.charging && game.sweet;
    dom.tagSweet.hidden = !sweet;
    if (sweet) { dom.tagSweet.style.left = `${sweet.from * 100}%`; dom.tagSweet.style.width = `${(sweet.to - sweet.from) * 100}%`; }
  }

  function drawScene() {
    if (!game || !ctx || !dom) return;
    if (stadium) {
      stadium.render();
      updateTag(stadium.project);
      return;
    }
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
    updateTag((x, y, z) => {
      const pr = proj(x, y, z);
      return { x: pr.sx, y: pr.sy, visible: pr.depth > 6 };
    });
  }

  /* ─────────────────────────── HUD ─────────────────────────── */
  function updateHUD(force) {
    if (!game || !dom) return;
    const now = game.time;
    if (!force && now - game.lastHud < 0.08) return;
    game.lastHud = now;

    dom.score.textContent = `${game.score.my} : ${game.score.opp}`;
    const full = game.half > 2 ? 120 : 90;
    const halfEnd = HALF_END[game.half] || 120;
    const minute = game.state === "finished" ? full : Math.min(halfEnd, Math.floor(game.clock));
    dom.clock.textContent = game.state !== "finished" && game.clock > halfEnd && game.state !== "halftime"
      ? `${halfEnd}+${Math.max(1, Math.ceil(game.clock - halfEnd))}'`
      : `${minute}'`;
    dom.half.textContent = game.state === "finished" ? "종료" : HALF_NAME[game.half];
    renderPens();
    if (game.added && game.state !== "finished" && game.state !== "halftime") dom.half.textContent += ` +${game.added}`;

    const c = game.controlled;
    if (c) {
      dom.focusName.textContent = c.name;
      dom.focusNum.textContent = c.num;
      const trait = Modes.TRAITS[c.trait];
      dom.focusPos.textContent = `${c.pos} · OVR ${c.ovr}${c.cond ? " " + c.cond.icon : ""}${trait ? ` · ${trait.icon} ${trait.name}` : ""}`;
      dom.stamina.style.width = `${Math.round(c.stamina)}%`;
      dom.stamina.style.background = c.stamina > 55 ? "#34d399" : c.stamina > 30 ? "#fbbf24" : "#f87171";
    }
    if (!game.charging) dom.power.style.width = "0%";

    updateRadar();
  }

  // 승부차기 현황: ● 성공 ✕ 실패 ○ 남은 킥
  function renderPens() {
    const s = game.shootout;
    dom.pens.hidden = !s;
    if (!s) return;
    const row = (k) => { const n = Math.max(5, s.kicks.home.length, s.kicks.away.length); return Array.from({ length: n }, (_, i) => `<i class="${k[i] == null ? "" : k[i] ? "is-in" : "is-out"}"></i>`).join(""); };
    const html = `<span>${row(s.kicks.home)}</span><b>${Modes.made(s.kicks.home)} : ${Modes.made(s.kicks.away)}</b><span>${row(s.kicks.away)}</span>`;
    if (dom.pens.dataset.html !== html) dom.pens.innerHTML = dom.pens.dataset.html = html;
  }

  function updatePowerBar() {
    if (!dom) return;
    dom.power.style.width = `${Math.round(game.charge * 100)}%`;
    dom.power.style.background = game.charge >= 0.85 ? "#ef4444" : game.charge > 0.6 ? "#f97316" : "#38bdf8";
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

  function say(text, prio = 1) {
    if (!dom?.comm || !text) return;
    const c = game.comm;
    if (game.time < c.until && prio < c.prio) return;
    c.until = game.time + 2.6;
    c.prio = prio;
    dom.comm.textContent = text;
    dom.comm.classList.add("is-show");
    speak(text, prio);
  }
  // 문장 종류에 맞는 말머리와 우선순위를 붙여 자막으로 띄운다.
  function narrate(text) {
    const rule = COMM_RULES.find(([re]) => re.test(text));
    say(rule ? pickOne(rule[2]) + text : text, rule ? rule[1] : 1);
  }
  function updateCommentary() {
    const c = game.comm;
    while (c.seen < game.events.length) narrate(game.events[c.seen++].text);
    if (dom?.comm && game.time > c.until) dom.comm.classList.remove("is-show");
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
    if (game.result) { // 하이라이트를 보던 중: 결과 화면으로 돌아간다 (진 경기를 나가기로 지울 수 없게)
      game.replay = null;
      hideBanner();
      game.state = "finished";
      showFinishPanel();
      return;
    }
    game.paused = true;
    window.KickruSound?.suspend();
    window.speechSynthesis?.cancel();
    game.charging = false;
    game.passCharge = game.passPreview = null;
    dom.panel.innerHTML = `
      <h2>⏸ 일시정지</h2>
      <p>${shorten(game.myName, 14)} ${game.score.my} : ${game.score.opp} ${shorten(game.oppName, 14)} · ${Math.floor(game.clock)}'</p>
      <div class="arc-panel-actions">
        <button type="button" class="arc-btn is-primary" data-panel="resume">▶ 계속 뛰기</button>
        ${canSub() ? `<button type="button" class="arc-btn" data-panel="subs">🔄 선수 교체 (${game.subsLeft.home}장 남음)</button>` : ""}
        ${game.cfg.noRestart ? "" : '<button type="button" class="arc-btn" data-panel="restart">🔁 처음부터</button>'}
        <button type="button" class="arc-btn is-ghost" data-panel="quit">✕ 경기 나가기</button>
      </div>
      ${missionList(game.missions)}
      <div class="arc-layouts" role="radiogroup" aria-label="조작 방식">
        <span>조작 방식</span>
        ${Object.entries(LAYOUTS).map(([id, l]) =>
          `<button type="button" class="arc-layout${id === layoutId ? " is-on" : ""}" role="radio" aria-checked="${id === layoutId}" data-layout="${id}">${l.name}</button>`
        ).join("")}
      </div>
      <div class="arc-layouts" role="radiogroup" aria-label="경기 시간">
        <span>경기 시간</span>
        ${MATCH_LENGTHS.map(([sec, label]) =>
          `<button type="button" class="arc-layout${sec === game.matchSeconds ? " is-on" : ""}" role="radio" aria-checked="${sec === game.matchSeconds}" data-length="${sec}">${label}</button>`
        ).join("")}
      </div>
      <div class="arc-layouts" role="group" aria-label="연습 모드" ${game.cfg.noRestart ? "hidden" : ""}>
        <span>연습</span>
        ${Object.entries(DRILLS).map(([k, l]) => `<button type="button" class="arc-layout${game.practice?.drill === k ? " is-on" : ""}" data-drill="${k}">${l}</button>`).join("")}
        ${game.practice ? '<button type="button" class="arc-layout" data-drill="">경기로 돌아가기</button>' : ""}
      </div>
      <div class="arc-layouts" role="group" aria-label="소리와 해설">
        <span>소리</span>
        <button type="button" class="arc-layout${window.KickruSound?.enabled !== false ? " is-on" : ""}" data-sound="toggle">${window.KickruSound?.enabled !== false ? "켜짐" : "꺼짐"}</button>
        <span>해설 음성</span>
        <button type="button" class="arc-layout${game.voice === "on" ? " is-on" : ""}" data-voice="toggle">${game.voice === "on" ? "켜짐" : "꺼짐"}</button>
      </div>
      <div class="arc-layouts" role="group" aria-label="날씨와 시간대">
        <span>날씨</span>
        ${[["clear", "맑음"], ["rain", "비"]].map(([v, l]) => `<button type="button" class="arc-layout${game.weather === v ? " is-on" : ""}" data-weather="${v}">${l}</button>`).join("")}
        <span>시간</span>
        ${[["day", "낮"], ["night", "밤"]].map(([v, l]) => `<button type="button" class="arc-layout${game.timeOfDay === v ? " is-on" : ""}" data-time="${v}">${l}</button>`).join("")}
      </div>
      <div class="arc-layouts" role="radiogroup" aria-label="난이도">
        <span>난이도</span>
        ${DIFFS.map((d, i) =>
          `<button type="button" class="arc-layout${i === game.difficulty ? " is-on" : ""}" role="radio" aria-checked="${i === game.difficulty}" data-diff="${i}">${d.name}</button>`
        ).join("")}
      </div>
      <div class="arc-layouts" role="radiogroup" aria-label="선수 모형">
        <span>선수 모형</span>
        ${[[true, "실사"], [false, "가볍게"]].map(([on, label]) =>
          `<button type="button" class="arc-layout${on === (game.useSkinned !== false) ? " is-on" : ""}" role="radio" aria-checked="${on === (game.useSkinned !== false)}" data-model="${on ? "real" : "light"}">${label}</button>`
        ).join("")}
      </div>
      <div class="arc-panel-help">
        ${controlsHelp()}
      </div>
    `;
    dom.modal.classList.add("is-show");
    dom.panel.querySelectorAll("[data-drill]").forEach((btn) => btn.addEventListener("click", () => {
      game.cfg.practice = btn.dataset.drill || null;
      restartMatch();
    }));
    dom.panel.querySelector("[data-sound]")?.addEventListener("click", () => { window.KickruSound?.setEnabled(!window.KickruSound.enabled); openPausePanel(); });
    dom.panel.querySelector("[data-voice]")?.addEventListener("click", () => {
      game.voice = game.voice === "on" ? "off" : "on"; savePref(VOICE_STORE, game.voice);
      if (game.voice === "off") window.speechSynthesis?.cancel();
      openPausePanel();
    });
    dom.panel.querySelectorAll("[data-weather]").forEach((btn) => btn.addEventListener("click", () => {
      game.weather = btn.dataset.weather; savePref(WEATHER_STORE, game.weather); stadium?.setAtmosphere?.(game.weather, game.timeOfDay); openPausePanel();
    }));
    dom.panel.querySelectorAll("[data-time]").forEach((btn) => btn.addEventListener("click", () => {
      game.timeOfDay = btn.dataset.time; savePref(TIME_STORE, game.timeOfDay); stadium?.setAtmosphere?.(game.weather, game.timeOfDay); openPausePanel();
    }));
    dom.panel.querySelectorAll("[data-diff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        game.difficulty = Number(btn.dataset.diff);
        try { localStorage.setItem(DIFF_STORE, String(game.difficulty)); } catch (e) {}
        openPausePanel();
      });
    });
    dom.panel.querySelectorAll("[data-model]").forEach((btn) => {
      btn.addEventListener("click", () => {
        game.useSkinned = btn.dataset.model === "real";
        try { localStorage.setItem(MODEL_STORE, btn.dataset.model); } catch (e) {}
        openPausePanel();
      });
    });
    dom.panel.querySelectorAll("[data-length]").forEach((btn) => {
      btn.addEventListener("click", () => {
        game.matchSeconds = Number(btn.dataset.length);
        try { localStorage.setItem(LENGTH_STORE, String(game.matchSeconds)); } catch (e) {}
        openPausePanel();
      });
    });
    dom.panel.querySelectorAll("[data-panel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.panel;
        if (act === "resume") closePanel();
        else if (act === "subs") openSubPanel();
        else if (act === "restart") restartMatch();
        else if (act === "quit") quitMatch();
      });
    });
    dom.panel.querySelectorAll("[data-layout]").forEach((btn) => {
      btn.addEventListener("click", () => {
        layoutId = btn.dataset.layout;
        pressed.clear();
        try { localStorage.setItem(LAYOUT_STORE, layoutId); } catch (e) {}
        dom.hint.innerHTML = hintHtml();
        openPausePanel();
      });
    });
  }

  const canSub = () => game.mode === "manager" && !game.practice && !game.shootout && game.subsLeft.home > 0 && game.bench.home.length > 0;

  // 교체 화면: 나갈 선수와 들어올 선수를 하나씩 고른다. 지친 선수가 위에 온다.
  function openSubPanel() {
    let out = null, inn = null;
    const field = game.players.filter((p) => p.team === "home").sort((a, c) => a.energy - c.energy);
    const label = (p) => { const t = Modes.TRAITS[p.trait]; return `${p.pos} ${esc(shorten(p.name, 8))} · ${p.ovr}${p.energy != null ? ` · 체력 ${Math.round(p.energy)}` : ""}${t ? " " + t.icon : ""}`; };
    const draw = () => {
      dom.panel.innerHTML = `
        <h2>🔄 선수 교체</h2>
        <p>${game.subsLeft.home}장 남음 · 나갈 선수와 들어올 선수를 고르세요</p>
        <div class="arc-subs">
          <div><h4>나갈 선수</h4>${field.map((p, i) => `<button type="button" class="arc-layout${out === p ? " is-on" : ""}" data-out="${i}">${label(p)}</button>`).join("")}</div>
          <div><h4>후보</h4>${game.bench.home.map((s, i) => `<button type="button" class="arc-layout${inn === s ? " is-on" : ""}" data-in="${i}">${label(s)}</button>`).join("")}</div>
        </div>
        <div class="arc-panel-actions">
          <button type="button" class="arc-btn is-primary" data-sub="ok" ${out && inn ? "" : "disabled"}>교체하기</button>
          <button type="button" class="arc-btn is-ghost" data-sub="back">← 돌아가기</button>
        </div>`;
      dom.panel.querySelectorAll("[data-out]").forEach((b) => b.addEventListener("click", () => { out = field[b.dataset.out]; draw(); }));
      dom.panel.querySelectorAll("[data-in]").forEach((b) => b.addEventListener("click", () => { inn = game.bench.home[b.dataset.in]; draw(); }));
      dom.panel.querySelector('[data-sub="back"]').addEventListener("click", openPausePanel);
      dom.panel.querySelector('[data-sub="ok"]').addEventListener("click", () => {
        // 골키퍼 자리에는 골키퍼만, 필드에는 필드 선수만
        if ((out.role === "GK") !== (inn.role === "GK")) { dom.panel.querySelector("p").textContent = "골키퍼는 골키퍼끼리만 바꿀 수 있습니다"; return; }
        if (!substitute(out, inn)) { dom.panel.querySelector("p").textContent = "지금은 이 선수를 바꿀 수 없습니다 (세트피스를 차는 선수)"; return; }
        if (canSub()) openSubPanel(); else openPausePanel();
      });
    };
    draw();
  }

  function closePanel() {
    if (!game) return;
    game.paused = false;
    window.KickruSound?.resume();
    dom.modal.classList.remove("is-show");
  }

  // 연습 모드: 시계가 멈추고, 한 번의 시도가 끝나면(골·아웃·선방·공을 뺏김) 자동으로 다시 놓는다.
  function setupPractice(drill) {
    game.practice = { drill, goals: 0, shots: 0, resetAt: 0 };
    const me = (game.mode === "player" && game.focus) || game.players.find((p) => p.team === "home" && p.role === "ATT");
    const gk = game.players.find((p) => p.team === "away" && p.role === "GK");
    const defs = game.players.filter((p) => p.team === "away" && p.role === "DEF");
    const keep = new Set([me, gk, ...(drill === "duel" ? defs.slice(0, 1) : drill === "freekick" ? defs.slice(0, 4) : [])]);
    game.benched = [];
    for (const p of [...game.players]) {
      if (keep.has(p)) continue;
      game.players.splice(game.players.indexOf(p), 1);
      p.sentOff = true; // 화면에서 숨김
      game.benched.push(p);
    }
    setControlled(me);
    practiceReset();
  }
  function practiceReset() {
    const pr = game.practice, b = game.ball, dir = dirOf("home"), me = game.controlled;
    stopActions();
    game.dead = null; game.replay = null; game.setPiece = null; game.advantage = null;
    game.state = "play"; game.charging = false; game.passCharge = game.passPreview = null;
    const goalX = dir * HALF_L;
    const gk = game.players.find((p) => p.team === "away" && p.role === "GK");
    if (gk) Object.assign(gk, { x: goalX - dir * 1.5, y: 0, vx: 0, vy: 0, holding: false, dive: 0, stun: 0, fall: 0 });
    Object.assign(b, { owner: null, vx: 0, vy: 0, vz: 0, z: 0.11, spin: 0, passTarget: null, passFrom: null, read: null, shot: null, offside: null });
    const score = `골 ${pr.goals} / 슛 ${pr.shots} · Esc로 다른 연습`;
    if (pr.drill === "freekick") {
      const d = rand(20, 30), y = rand(-14, 14);
      awardSetPiece("freekick", "home", goalX - dir * Math.sqrt(Math.max(1, d * d - y * y)), y);
      showBanner(DRILLS.freekick, score, 1.6);
      return;
    }
    const d0 = pr.drill === "duel" ? 34 : rand(18, 28), y = rand(-12, 12);
    Object.assign(me, { x: goalX - dir * d0, y, vx: 0, vy: 0, heading: dir > 0 ? 0 : Math.PI, stun: 0, fall: 0, skill: null });
    b.x = me.x + dir * 0.5; b.y = y;
    monHasBall(me);
    if (pr.drill === "duel") {
      const def = game.players.find((p) => p.team === "away" && p.role === "DEF");
      if (def) Object.assign(def, { x: me.x + dir * 9, y, vx: 0, vy: 0, stun: 0, fall: 0 });
    }
    showBanner(DRILLS[pr.drill], score, 1.6);
  }
  function updatePractice() {
    const pr = game.practice;
    if (!pr) return;
    const b = game.ball, me = game.controlled;
    const waitingKick = (game.state === "dead" && game.dead?.type === "freekick") || game.state === "setpiece";
    const over = !waitingKick && (game.state === "dead" || game.state === "replay" || (b.owner && b.owner.team === "away")
      || (!b.owner && Math.hypot(b.vx, b.vy) < 0.3 && me && dist(b.x, b.y, me.x, me.y) > 4));
    if (over && !pr.resetAt) pr.resetAt = game.time + 1.3;
    if (pr.resetAt && game.time >= pr.resetAt) { pr.resetAt = 0; practiceReset(); }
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

  // 선수별 평점 (4.0 ~ 10.0): 골·도움·슛·패스·태클·선방, 카드, 실점(수비·골키퍼), 경기 결과
  function playerRatings() {
    const all = [...game.players, ...game.sentOff, ...game.subbedOff].filter((p) => p.team === "home" || p.team === "away");
    const conceded = { home: game.score.opp, away: game.score.my };
    if (game.mySide === "away") { conceded.home = game.score.my; conceded.away = game.score.opp; }
    const pens = game.pens ? game.pens.my - game.pens.opp : 0;
    const won = { home: Math.sign(game.score.my - game.score.opp || pens) };
    won.away = -won.home;
    return all.map((p) => {
      const c = conceded[p.team];
      let r = 6.0 + (p.goals || 0) * 1.1 + (p.assists || 0) * 0.7 + (p.shots || 0) * 0.08 + (p.completed || 0) * 0.03
        - Math.max(0, (p.passes || 0) - (p.completed || 0)) * 0.04 + (p.tackles || 0) * 0.15 + (p.saves || 0) * 0.35
        - (p.yellow ? 0.4 : 0) - (p.sentOff ? 1.5 : 0) + (won[p.team] > 0 ? 0.4 : won[p.team] === 0 ? 0.1 : -0.2);
      if (p.role === "GK" || p.role === "DEF") r -= c * 0.25;
      if (p.role === "GK" && c === 0) r += 0.5;
      return { p, name: p.name, team: p.team, role: p.role, rating: Math.round(clamp(r, 4, 10) * 10) / 10 };
    }).sort((a, c) => c.rating - a.rating);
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
      ratings: playerRatings().map(({ name, team, role, rating }) => ({ name, team, role, rating })),
      minutes: game.half > 2 ? 120 : 90,
      pens: game.pens,
      won: my > opp || (my === opp && !!game.pens && game.pens.my > game.pens.opp),
      subs: game.subs.filter((s) => s.team === "home"),
      energy: [...game.players, ...game.sentOff].filter((p) => p.team === "home" && p.playerId).map((p) => ({ playerId: p.playerId, energy: Math.round(p.energy) })),
    };
  }

  // 도전 과제 판정: 직접 뛴 동안 넣고 내준 점수로만 본다 (이어받은 경기의 앞선 점수는 빼고).
  function judgeMissions(res) {
    const start = game.cfg.startScore || {};
    const ctx = { my: res.myScore - (Number(start.my) || 0), opp: res.oppScore - (Number(start.opp) || 0), won: res.won, stats: res.stats, tally: game.tally };
    return game.missions.map((m) => ({ text: m.text, star: m.star, done: !!m.check(ctx) }));
  }

  function finishMatch() {
    if (game.state === "finished" || game.result) return; // 별과 기록은 한 번만 정산한다
    sfx("whistle", true, 3);
    window.KickruSound?.setExcitement(0.2);
    game.state = "finished";
    game.finishedAt = game.time;
    game.paused = false;
    game.ball.owner = null;
    const res = buildResult();
    res.missions = judgeMissions(res);
    res.stars = res.missions.reduce((n, m) => n + (m.done ? m.star : 0), 0);
    if (res.stars) Modes.addStars(res.stars);
    game.result = res;
    showFinishPanel();
  }

  // 도전 과제 목록. 경기 중에는 과제만, 끝나면 성공 여부와 모은 별을 보여 준다.
  function missionList(list) {
    if (!list?.length) return "";
    const done = list[0].done != null, got = list.reduce((n, m) => n + (m.done ? m.star : 0), 0);
    return `<div class="arc-missions"><h4>도전 과제${done ? ` · 별 ${got}개 획득 (모두 ${Modes.stars()}개)` : ""}</h4>${list.map((m) =>
      `<div class="${m.done ? "is-done" : ""}"><span>${done ? (m.done ? "✅" : "▫️") : "🎯"} ${m.text}</span><b>${"★".repeat(m.star)}</b></div>`).join("")}</div>`;
  }

  function showFinishPanel() {
    const res = game.result;
    const totalPoss = Math.max(1, game.possession.home + game.possession.away);
    const poss = Math.round((game.possession.home / totalPoss) * 100);
    const motm = res.ratings[0];
    const top = (team) => res.ratings.filter((r) => r.team === team).slice(0, 3)
      .map((r) => `<div><span>${shorten(r.name, 8)}</span><b>${r.rating.toFixed(1)}</b></div>`).join("");

    dom.panel.innerHTML = `
      <h2>${game.pens ? (res.won ? "승부차기 승리" : "승부차기 패배") : res.minutes > 90 ? "연장전 끝에 경기 종료" : "경기 종료"}</h2>
      <div class="arc-final">
        <div><b>${shorten(game.myName, 12)}</b></div>
        <strong>${game.cfg.shootoutOnly ? `${res.pens.my} : ${res.pens.opp}` : `${res.myScore} : ${res.oppScore}`}${game.pens && !game.cfg.shootoutOnly ? `<small class="arc-pens-note">승부차기 ${res.pens.my} : ${res.pens.opp}</small>` : ""}</strong>
        <div><b>${shorten(game.oppName, 12)}</b></div>
      </div>
      ${missionList(res.missions)}
      <div class="arc-final-grid" ${game.cfg.shootoutOnly ? "hidden" : ""}>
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
                  `<div class="${g.team === "my" ? "is-my" : "is-opp"}"><b>${g.minute}'</b> ${g.ownGoal ? "자책골" : ""} ${g.name}${g.assist ? ` <small>(도움 ${g.assist})</small>` : ""}</div>`
              )
              .join("")}</div>`
          : ""
      }
      ${motm && !game.cfg.shootoutOnly ? `<div class="arc-motm">⭐ 최우수 선수 <b>${motm.name}</b> <span>평점 ${motm.rating.toFixed(1)} · ${motm.team === "home" ? shorten(game.myName, 10) : shorten(game.oppName, 10)}</span></div>
      <div class="arc-ratings"><div><h4>${shorten(game.myName, 10)}</h4>${top("home")}</div><div><h4>${shorten(game.oppName, 10)}</h4>${top("away")}</div></div>` : ""}
      <div class="arc-panel-actions">
        ${game.highlights.length ? '<button type="button" class="arc-btn" data-panel="highlights">⚽ 하이라이트 보기</button>' : ""}
        <button type="button" class="arc-btn is-primary" data-panel="apply">${game.cfg.onFinish ? "결과 반영" : "경기 마치기"}</button>
        ${game.cfg.noRestart ? "" : '<button type="button" class="arc-btn" data-panel="restart">🔁 다시 뛰기</button>'}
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
        if (act === "highlights") { playHighlights(0); return; }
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
      pollGamepad();
      if (!game) return; // 결과 화면에서 버튼으로 경기를 닫았을 때
      const steps = Math.min(32, Math.max(1, Math.ceil(frameDt * game.speed / 0.02)));
      const dt = frameDt / steps;
      for (let i = 0; i < steps; i++) update(dt);
      if (!game) return;
      drawScene();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    updateHUD(true);
    // 경기 시작 전 경기장을 한 바퀴 비춘다 (Enter·패스·슛 키로 건너뛰기).
    game.state = "intro";
    game.introT = cfg.practice ? 0.4 : 4;
    window.KickruSound?.resume();
    window.KickruSound?.startCrowd();
    stadium?.setAtmosphere?.(game.weather, game.timeOfDay);
    if (game.weather === "rain") setTimeout(() => game && say("비가 내리는 가운데 경기가 시작됩니다. 공이 빠르게 미끄러집니다.", 1), 1200);
    showBanner(game.competition, `${shorten(game.myName, 12)} vs ${shorten(game.oppName, 12)} · Enter 건너뛰기`, 4);
    if (cfg.practice && DRILLS[cfg.practice]) { game.state = "play"; game.introT = 0; setupPractice(cfg.practice); }
  }

  function closeOverlay() {
    window.KickruSound?.stopCrowd();
    window.speechSynthesis?.cancel();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    clearTimeout(bannerTimer);
    stadium?.dispose();
    stadium = null;
    pressed.clear();
    touchInput.x = touchInput.y = 0;
    clearPad();
    unbindInput();
    window.removeEventListener("resize", resizeCanvas);
    if (dom && dom.overlay && dom.overlay.parentNode) dom.overlay.remove();
    document.body.classList.remove("is-arcade-open");
    dom = null;
    ctx = null;
    radarCtx = null;
    game = null;
  }

  /* ─────────────────────────── 경기 고르기 · 킥루 컵 ─────────────────────────── */

  // 우리 팀: 커리어가 있으면 소속 구단과 내 선수, 없으면 기본 팀
  function myTeam() {
    const bridge = window.__KICKRU_BRIDGE__, life = bridge?.life, player = life?.core?.player;
    const club = life?.core?.clubId && bridge?.r6?.clubMap ? bridge.r6.clubMap[life.core.clubId] : null;
    if (!club || !player) return { name: "킥루 블루", strength: 75, rivals: [], colors: null, lineup: null };
    const near = (bridge.r6.clubs || []).filter((c) => c.id !== club.id && !c.isNational && Math.abs((c.strength || 70) - (club.strength || 70)) <= 10);
    return {
      name: club.localName || "우리 팀", strength: club.strength || 70,
      rivals: near.sort(() => Math.random() - 0.5).slice(0, 7).map((c) => ({ name: c.localName, strength: c.strength || 70 })),
      colors: KIT_PALETTE[hashString(club.id) % KIT_PALETTE.length], lineup: buildCareerLineup(life, player, careerOvr(life)).lineup,
    };
  }

  function teamConfig(me, oppName, oppStrength) {
    const mine = me.colors || KIT_PALETTE[0];
    const others = KIT_PALETTE.filter((k) => k.shirt !== mine.shirt);
    return { mode: "manager", myName: me.name, oppName, myStrength: me.strength, oppStrength, myPlayers: me.lineup || undefined, myColors: mine, oppColors: others[hashString(oppName) % others.length] };
  }

  function playCupTie() {
    const cup = Modes.loadCup(), tie = Modes.currentTie(cup);
    if (!tie) return openMenu();
    const me = myTeam();
    open({
      ...teamConfig({ ...me, name: cup.teams[0].name }, tie.opp.name, tie.strength),
      competition: `킥루 컵 ${tie.name}`, knockout: true, noRestart: true,
      onFinish: (res) => {
        Modes.reportTie(cup, res.myScore, res.oppScore, res.pens);
        Modes.saveCup(cup);
        if (cup.status === "won") { Modes.addTrophy(); Modes.addStars(5); }
        openMenu();
      },
      onCancel: () => openMenu(),
    });
  }

  function cupSummary(cup) {
    if (!cup) return "<p>8팀이 겨루는 토너먼트입니다. 비기면 연장전과 승부차기로 승부를 가립니다.</p>";
    const name = (i) => `<b class="${i === 0 ? "is-me" : ""}">${esc(shorten(cup.teams[i].name, 9))}</b>`;
    const done = cup.results.map((list, r) => `<div class="arc-cup-round"><h4>${Modes.CUP_ROUNDS[r]}</h4>${list.map((t) => `<div>${name(t.a)} ${t.ga} : ${t.gb} ${name(t.b)}${t.note ? ` <small>${t.note}</small>` : ""}</div>`).join("")}</div>`).join("");
    const tie = Modes.currentTie(cup);
    const head = cup.status === "won" ? "<p>🏆 우승했습니다! 별 5개를 받았습니다.</p>" : cup.status === "lost" ? "<p>아쉽게 탈락했습니다. 새 대회에 다시 도전하세요.</p>" : `<p>다음 경기: <b>${tie.name}</b> vs ${esc(tie.opp.name)} (전력 ${tie.strength})</p>`;
    return head + done;
  }

  function closeMenu() {
    document.getElementById("arc-menu")?.remove();
    window.removeEventListener("keydown", menuKey, true);
  }
  function menuKey(e) { if (e.code === "Escape") { e.preventDefault(); closeMenu(); } }

  // 첫 화면의 "직접 뛰기" 버튼이 여는 메뉴
  function openMenu() {
    closeMenu();
    const bridge = window.__KICKRU_BRIDGE__, career = !!(bridge?.life?.core?.player && bridge?.life?.core?.clubId);
    const cup = Modes.loadCup(), tie = Modes.currentTie(cup), stars = Modes.stars(), ball = Modes.ball();
    const el = document.createElement("div");
    el.id = "arc-menu";
    el.className = "arc-overlay arc-menu";
    el.innerHTML = `<div class="arc-modal is-show"><div class="arc-panel">
      <h2>🎮 직접 뛰기</h2>
      <p>⭐ 별 ${stars}개 · 🏆 컵 우승 ${Modes.trophies()}회 · 게임패드도 쓸 수 있습니다</p>
      <div class="arc-panel-actions">
        <button type="button" class="arc-btn is-primary" data-menu="match">${career ? "▶ 내 선수로 리그 경기 (커리어에 반영)" : "▶ 연습 경기"}</button>
        <button type="button" class="arc-btn" data-menu="cup">${tie ? `🏆 킥루 컵 이어하기 · ${tie.name}` : "🏆 킥루 컵 새로 시작"}</button>
        <button type="button" class="arc-btn" data-menu="pens">🥅 승부차기</button>
      </div>
      <div class="arc-cup">${cupSummary(cup)}${tie ? '<button type="button" class="arc-layout" data-menu="cup-new">대회 새로 시작</button>' : ""}</div>
      <div class="arc-layouts"><span>연습</span>${Object.entries(DRILLS).map(([k, l]) => `<button type="button" class="arc-layout" data-menu="drill" data-drill-id="${k}">${l}</button>`).join("")}</div>
      <div class="arc-layouts"><span>공</span>${Modes.BALLS.map((b) => `<button type="button" class="arc-layout${b.id === ball.id ? " is-on" : ""}" data-menu="ball" data-ball="${b.id}" ${b.need > stars ? "disabled" : ""}>${b.name}${b.need > stars ? ` (★${b.need})` : ""}</button>`).join("")}</div>
      <div class="arc-panel-actions"><button type="button" class="arc-btn is-ghost" data-menu="close">닫기</button></div>
    </div></div>`;
    document.body.appendChild(el);
    window.addEventListener("keydown", menuKey, true);
    el.addEventListener("click", (e) => {
      if (e.target.classList.contains("arc-modal")) return closeMenu();
      const btn = e.target.closest("[data-menu]");
      if (!btn || btn.disabled) return;
      const act = btn.dataset.menu;
      if (act === "ball") { Modes.setBall(btn.dataset.ball); return openMenu(); }
      if (act === "cup-new") { Modes.saveCup(null); return openMenu(); }
      closeMenu();
      if (act === "match") openCareerMatch();
      else if (act === "cup") {
        if (!tie) { const me = myTeam(); Modes.saveCup(Modes.createCup({ name: me.name, strength: me.strength }, me.rivals)); }
        playCupTie();
      } else if (act === "pens") {
        const me = myTeam(), rival = me.rivals[0] || { name: "킥루 레드", strength: me.strength };
        open({ ...teamConfig(me, rival.name, rival.strength), competition: "승부차기", shootoutOnly: true });
      } else if (act === "drill") open({ mode: "manager", competition: "연습", myName: "킥루 블루", oppName: "킥루 레드", practice: btn.dataset.drillId });
    });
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
    const idx = slotForPos(player.position || "ST");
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

    const clubId = life?.core?.clubId;
    const club = clubId && bridge?.r6?.clubMap ? bridge.r6.clubMap[clubId] : null;
    if (!club) {
      open({
        mode: "player", competition: "연습 경기", myName: "킥루 블루", oppName: "킥루 레드",
        focusName: player?.name || "내 선수", focusPosition: player?.position || "ST",
        focusOvr: player ? careerOvr(life) : 75,
      });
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

    if (!fab) {
      fab = document.createElement("button");
      fab.type = "button";
      fab.id = "arc-career-fab";
      fab.className = "arc-career-fab";
      fab.innerHTML = "🎮<span>직접 뛰기</span>";
      fab.title = "내 선수로 직접 경기를 뛰어보세요";
      fab.addEventListener("click", openMenu);
      document.body.appendChild(fab);
    }
    const label = hasCareer ? "직접 뛰기" : "연습 경기";
    if (fab.lastElementChild.textContent !== label) fab.lastElementChild.textContent = label;
    const inManager = document.body.classList.contains("is-manager-mode");
    const overlayOpen = !!document.getElementById("arc-overlay") || !!document.getElementById("arc-menu");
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
  // 자동 점검(tests/)용: 점검 도구가 켜 둔 경우(window.__KR_TEST__)에만 경기 상태와 내부 동작을 꺼내 볼 수 있다.
  const TEST_MODE = !!window.__KR_TEST__; // 점검 도구(tests/run.mjs)가 페이지를 열기 전에 켜 둔다
  window.__KICKRU_ARCADE__ = {
    get _testGame() { return TEST_MODE ? () => game : undefined; },
    get _testFn() { return TEST_MODE ? () => ({ commitFoul, doPass, doTackle, sendOff, shootBall, awardSetPiece, finishMatch, recordReplay, startReplay, update, setupPractice, startShootout, substitute, autoSubs, endHalf, playHighlights, pressAction, releaseAction }) : undefined; },
    open,
    close: closeOverlay,
    openCareerMatch,
    openMenu,
    isOpen: () => !!game,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startFabWatcher);
  } else {
    startFabWatcher();
  }
})();
