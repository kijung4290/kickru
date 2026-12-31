/* 경기(arcade.js)에서 쓰는 고정 데이터: 경기장 크기·물리 상수, 조작 배치, 유니폼 색, 포지션 자리, 선수 이름,
   개인기·킥 시간, 난이도, 세트피스·리플레이·해설 규칙, 연습 종류. window.KickruArcadeData 로 쓴다.
   (규칙·동작 코드는 arcade.js, 화면은 stadium.js) */
(() => {
  "use strict";
  const HALF_L = 52.5;          // 하프 라인 기준 골라인까지 (m)

  const HALF_W = 34;            // 사이드라인 (m)

  const GOAL_HALF = 3.66;       // 골대 폭 절반

  const GOAL_H = 2.44;          // 골대 높이

  const MATCH_LENGTHS = [[150, "2.5분"], [240, "4분"], [360, "6분"], [600, "10분"]]; // 90분 경기의 실제 길이(초)

  const GRAVITY = 9.81;

  // 땅볼 구르기: 감속 = 구름 저항 ROLL_C(m/s², 일정) + 공기·잔디 끌림 ROLL_K·v² (빠른 공일수록 크게)
  // 빠르게 찬 공은 처음에 빨리 느려지고, 느리게 구르는 공은 오래 굴러간다.
  const ROLL_C = 1.8, ROLL_K = 0.012;

  // 키는 물리 키(e.code)로 읽는다. 한글 입력 상태에서도 S가 "ㄴ"으로 바뀌지 않는다.
  const LAYOUTS = {
    fc: {
      name: "FC 온라인 (방향키)",
      keys: {
        ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
        KeyS: "pass", KeyW: "through", KeyA: "lob", KeyD: "shoot",
        KeyE: "sprint", KeyC: "protect", KeyQ: "mod", KeyZ: "finesse", KeyX: "skill",
      },
      help: `
        <b>방향키</b> 이동 · <b>E</b> 질주 · <b>Shift+E</b> 치고 달리기 · <b>C</b> 볼 보호 · <b>V</b> 시점 바꾸기<br>
        <b>공격</b> S 패스 · W 스루 · A 로빙/크로스 (길게 누를수록 멀리) · D 슛 (길게 = 강하게)<br>
        Z+D 감아차기 (휘는 쪽에 따라 인사이드/아웃프런트) · Z+Q+D 파워 슛 · Q+D 칩슛 · Q+W 로빙 스루 · 슛 모으는 중 S 페이크<br>
        <b>개인기 X</b> +앞 치고 달리기 · +옆 헛다리 · +뒤 드래그백 · E+X+옆 마르세유 턴<br>
        공이 나에게 오는 중에 S·W·A·D를 미리 누르면 받자마자 원터치 패스·슛<br>
        Q+X +앞 레인보우 · +옆 플립플랩 · +뒤 크루이프 턴 · 방향 없이 공 띄우기 · 뜬 공에 D 발리/헤딩/오버헤드킥<br>
        Q 침투 요청 (공격수들이 수비 뒤로 뜀) · 슛 방향: 위·아래 = 왼쪽·오른쪽, 골문 쪽 = 낮게, 뒤로 = 높게 (골문 9구역 표시)<br>
        <b>타이밍 슛</b> 슛 게이지의 초록 구간에서 놓으면 훨씬 정확<br>
        <b>수비</b> S 선수 변경 · D 태클 (길게 = 압박) · A 슬라이딩 · Q 협력 수비 · C 버티기 (길목 막기) · W 골키퍼 호출<br>
        <b>게임패드</b> A 패스 · B 슛 · X 로빙/슬라이딩 · Y 스루/골키퍼 · RT 질주 · RB 감아차기 · LB 보조 · LT 보호 · 오른쪽 스틱 개인기 · 십자키 전술
      `,
    },
    wasd: {
      name: "WASD + 오른손",
      keys: {
        KeyA: "left", KeyD: "right", KeyW: "up", KeyS: "down",
        ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
        KeyJ: "pass", KeyL: "through", KeyI: "lob", KeyK: "shoot",
        ShiftLeft: "sprint", ShiftRight: "sprint", Space: "protect", KeyO: "mod", KeyU: "finesse", KeyH: "skill",
      },
      help: `
        <b>WASD</b> 이동 · <b>Shift</b> 질주 · <b>Shift+E</b> 치고 달리기 · <b>Space</b> 볼 보호 · <b>V</b> 시점 바꾸기<br>
        <b>공격</b> J 패스 · L 스루 · I 로빙/크로스 (길게 누를수록 멀리) · K 슛 (길게 = 강하게)<br>
        U+K 감아차기 (휘는 쪽에 따라 인사이드/아웃프런트) · U+O+K 파워 슛 · O+K 칩슛 · O+L 로빙 스루 · 슛 모으는 중 J 페이크<br>
        <b>개인기 H</b> +앞 치고 달리기 · +옆 헛다리 · +뒤 드래그백 · Shift+H+옆 마르세유 턴<br>
        공이 나에게 오는 중에 J·L·I·K를 미리 누르면 받자마자 원터치 패스·슛<br>
        O+H +앞 레인보우 · +옆 플립플랩 · +뒤 크루이프 턴 · 방향 없이 공 띄우기 · 뜬 공에 K 발리/헤딩/오버헤드킥<br>
        O 침투 요청 (공격수들이 수비 뒤로 뜀) · 슛 방향: 위·아래 = 왼쪽·오른쪽, 골문 쪽 = 낮게, 뒤로 = 높게 (골문 9구역 표시)<br>
        <b>타이밍 슛</b> 슛 게이지의 초록 구간에서 놓으면 훨씬 정확<br>
        <b>수비</b> J 선수 변경 · K 태클 (길게 = 압박) · I 슬라이딩 · O 협력 수비 · Space 버티기 (길목 막기) · L 골키퍼 호출<br>
        <b>게임패드</b> A 패스 · B 슛 · X 로빙/슬라이딩 · Y 스루/골키퍼 · RT 질주 · RB 감아차기 · LB 보조 · LT 보호 · 오른쪽 스틱 개인기 · 십자키 전술
      `,
    },
  };

  const COMMON_KEYS = { Escape: "pause", KeyP: "pause", KeyV: "camera", Enter: "skip", NumpadEnter: "skip" };

  const CAMERA_VIEWS = [["close", "근접"], ["wide", "중계"], ["pro", "선수 뒤"]];

  const PASS_ACTIONS = ["pass", "through", "lob"];

  const TAU = Math.PI * 2;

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

  // 난이도: 상대 팀(AI)의 움직임 속도·판단 속도·태클·패스 정확도·골키퍼·슛 정확도를 바꾼다.
  const DIFFS = [
    { name: "아마추어", speed: 0.94, react: 1.35, tackle: -0.12, pass: 1.6, gk: -0.1, shot: 1.3 },
    { name: "프로", speed: 1, react: 1, tackle: 0, pass: 0.5, gk: 0, shot: 1 },
    { name: "월드클래스", speed: 1.05, react: 0.75, tackle: 0.08, pass: 0, gk: 0.08, shot: 0.85 },
  ];

  // 드리블: 툭 치는 동작 시간(초). 드리블 중인 공도 땅볼과 같은 방식(ROLL_C·ROLL_K)으로 구른다.

  const TAP_TIME = 0.22;

  // 터치 종류별 동작 시간: 양발 툭툭(close) · 밀기(push) · 질주 중 길게(knock) · 인사이드/아웃사이드 컷 · 발바닥 세우기(sole)
  const TAP_TIMES = { close: 0.18, push: 0.22, knock: 0.24, inside: 0.26, outside: 0.26, sole: 0.3 };

  // 킥 동작 길이(초): 강한 슛·로빙은 팔로스루가 길고, 짧은 패스·터치는 짧다.
  const KICK_DURATION = { shot: 0.55, power: 0.62, finesse: 0.55, trivela: 0.55, chip: 0.5, lob: 0.5, cross: 0.5, pass: 0.36, touch: 0.25 };

  const SKILLS = {
    knockon: { name: "치고 달리기", dur: 0.22 },
    stepover: { name: "헛다리", dur: 0.44 },
    dragback: { name: "드래그백", dur: 0.36 },
    roulette: { name: "마르세유 턴", dur: 0.56 },
    elastico: { name: "플립플랩", dur: 0.34 },
    rainbow: { name: "레인보우 플릭", dur: 0.5 },
    cruyff: { name: "크루이프 턴", dur: 0.42 },
    flickup: { name: "공 띄우기", dur: 0.36 },
  };

  // 공을 발에서 떼어 놓는 기술: 기술 도중 공을 갖고 있지 않아도 끝까지 동작한다.
  const RELEASE_SKILLS = new Set(["knockon", "rainbow", "flickup"]);

  const HEAD_HEIGHT = 1.7;

  const SET_NAMES = { goalkick: "골킥", freekick: "프리킥", penalty: "페널티킥", corner: "코너킥" };

  // 리플레이에 쓰는 선수 상태 값 (화면 동작에 쓰이는 것들)
  const REPLAY_FIELDS = ["x", "y", "vx", "vy", "heading", "moving", "stride", "gaitPhase", "kickAnim", "kickDur", "kickPower", "slide", "tackle", "dive", "diveDur", "diveDir",
    "diveHeight", "diveReach", "holding", "jump", "jumpTop", "highSave", "header", "chest", "bicycle", "fall", "fallDur", "backward", "lean", "acceleration", "jockey", "windup", "windupDur", "kickHigh",
    "tapT", "tapDur", "tapHit", "tapFoot", "tapType", "tapStyle", "tapVar", "shielding"];

  // ── 실황 해설: 경기 기록(events)을 해설 문장으로 바꿔 화면 아래에 띄운다 ──
  const COMM_RULES = [
    [/득점!/, 3, ["고오오올! ", "들어갑니다! ", "골망을 흔듭니다! "]],
    [/자책골/, 3, ["아, 자책골입니다! "]],
    [/선방|잡아냅니다|쳐 냅니다/, 2, ["골키퍼가 막아 냅니다! ", "좋은 선방! ", ""]],
    [/슛을 막아/, 2, ["", "육탄 방어! "]],
    [/넘어갑니다|빗나갑니다/, 2, ["아, 아쉽습니다! ", ""]],
    [/오버헤드킥|헤딩슛|원터치 슛/, 2, ["", "과감합니다! "]],
    [/파워 슛/, 2, ["대포알 같은 ", "있는 힘껏! ", "강하게 때립니다! "]],
    [/아웃프런트/, 2, ["바깥발로! ", "트리벨라! "]],
    [/감아차기/, 2, ["감아서! ", "휘어져 들어갑니다! ", ""]],
    [/슈팅|칩슛/, 2, ["때립니다! ", "슈팅! ", ""]],
    [/페널티킥/, 3, ["페널티킥이 선언됩니다! "]],
    [/퇴장/, 3, ["레드카드! ", "주심이 레드카드를 꺼냅니다! "]],
    [/경고/, 2, ["옐로카드! ", ""]],
    [/오프사이드/, 2, ["부심의 깃발이 올라갑니다. ", ""]],
    [/어드밴티지/, 1, [""]],
    [/어깨싸움/, 1, ["", "힘으로 이겨 냅니다! "]],
    [/반칙|파울|위험한 플레이/, 2, ["휘슬이 울립니다. ", ""]],
    [/크로스/, 1, ["", "올라갑니다! "]],
    [/스루 패스|롱패스|패스를 길게/, 1, [""]],
    [/태클|뺏습니다|경합/, 1, ["", "좋은 수비! "]],
  ];

  // 연습 모드 종류
  const DRILLS = { shoot: "슛 연습", freekick: "프리킥 연습", duel: "1대1 연습" };

  // 양발이 한 번씩 디디는 거리(m). 속도가 오르면 보폭과 분당 걸음 수가 함께 늘어난다.
  // 조깅과 질주 사이에도 박자가 느려지지 않도록 초당 주기 수를 먼저 정한다.
  function gaitCycleLen(speed) {
    if (speed <= 1.8) return 1.45;
    const rate = 1.8 / 1.45 + .105 * (speed - 1.8);
    return speed / Math.min(2.25, rate);
  }

  window.KickruArcadeData = { gaitCycleLen, HALF_L, HALF_W, GOAL_HALF, GOAL_H, MATCH_LENGTHS, GRAVITY, ROLL_C, ROLL_K, LAYOUTS, COMMON_KEYS, CAMERA_VIEWS, PASS_ACTIONS, TAU, SKIN_TONES, HAIR_COLORS, SLOTS, MATE_FIRST, MATE_LAST, MATE_INTL, KIT_PALETTE, DIFFS, TAP_TIME, TAP_TIMES, KICK_DURATION, SKILLS, RELEASE_SKILLS, HEAD_HEIGHT, SET_NAMES, REPLAY_FIELDS, COMM_RULES, DRILLS };
})();
