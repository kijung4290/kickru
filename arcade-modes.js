/* 경기 화면(arcade.js)에 얹는 놀이 규칙: 선수 특성·컨디션, 승부차기 판정, 킥루 컵 대진, 도전 과제와 별.
   화면·경기 상태를 건드리지 않는 계산만 모았다. window.KickruArcadeModes 로 쓴다. */
(() => {
  "use strict";
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const hash = (s) => [...String(s || "")].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

  /* ── 선수 특성: 이름으로 정하므로 같은 선수는 늘 같은 특성을 갖는다 ── */
  const TRAITS = {
    speedster: { icon: "⚡", name: "스피드스터", desc: "달리기 5% 빠름" },
    finesse: { icon: "🌀", name: "감아차기 장인", desc: "감아차기가 훨씬 정확함" },
    cannon: { icon: "💥", name: "대포알 슛", desc: "슛이 7% 빠름" },
    playmaker: { icon: "🎯", name: "패스 마스터", desc: "패스가 빠르고 정확함" },
    dribbler: { icon: "🪄", name: "드리블러", desc: "개인기에 수비가 잘 속고 공을 덜 뺏김" },
    wall: { icon: "🧱", name: "철벽 수비", desc: "태클 성공률 +10%p" },
    aerial: { icon: "🦅", name: "공중전", desc: "헤딩 경합에 강함" },
    engine: { icon: "🔋", name: "강철 체력", desc: "체력이 40% 덜 줄어듦" },
    cat: { icon: "🧤", name: "거미손", desc: "슛에 더 빨리 반응함" },
  };
  const TRAIT_POOL = {
    GK: ["cat"],
    DEF: ["wall", "aerial", "engine", "speedster"],
    MID: ["playmaker", "engine", "dribbler", "cannon", "finesse"],
    ATT: ["speedster", "finesse", "cannon", "dribbler", "aerial"],
  };
  // 능력치가 높을수록 특성을 가진 선수가 많다 (60 → 25%, 90 → 85%). always면 반드시 하나 준다.
  function traitFor(name, role, ovr, always = false) {
    const h = hash(name);
    if (!always && (h >>> 8) % 100 >= 25 + (ovr - 60) * 2) return null;
    const pool = TRAIT_POOL[role] || TRAIT_POOL.MID;
    return pool[h % pool.length];
  }

  /* ── 컨디션: 경기마다 다르다 ── */
  const CONDITIONS = [
    { ovr: -3, icon: "⬇", name: "난조", weight: 1 },
    { ovr: -1, icon: "↘", name: "조금 나쁨", weight: 3 },
    { ovr: 0, icon: "➡", name: "보통", weight: 6 },
    { ovr: 1, icon: "↗", name: "좋음", weight: 3 },
    { ovr: 3, icon: "⬆", name: "최상", weight: 1 },
  ];
  function rollCondition() {
    let r = Math.random() * CONDITIONS.reduce((s, c) => s + c.weight, 0);
    return CONDITIONS.find((c) => (r -= c.weight) < 0) || CONDITIONS[2];
  }

  /* ── 승부차기: 5번씩 차고, 남은 킥으로 따라잡을 수 없으면 바로 끝난다. 그 뒤로는 한 번씩 번갈아 (서든데스) ── */
  const createShootout = (first = "home") => ({ first, turn: first, kicks: { home: [], away: [] }, winner: null });
  const made = (kicks) => kicks.filter(Boolean).length;
  function recordKick(s, scored) {
    if (s.winner) return s;
    s.kicks[s.turn].push(!!scored);
    s.turn = s.turn === "home" ? "away" : "home";
    const h = made(s.kicks.home), a = made(s.kicks.away), nh = s.kicks.home.length, na = s.kicks.away.length;
    const leftH = Math.max(0, 5 - nh), leftA = Math.max(0, 5 - na);
    if (nh <= 5 && na <= 5) {
      if (h > a + leftA) s.winner = "home";
      else if (a > h + leftH) s.winner = "away";
    } else if (nh === na && h !== a) s.winner = h > a ? "home" : "away";
    return s;
  }

  /* ── 킥루 컵: 8팀 토너먼트. bracket은 남은 팀 번호이고 앞에서부터 둘씩 붙는다. 0번이 우리 팀 ── */
  const CUP_ROUNDS = ["8강", "4강", "결승"];
  const CUP_CLUBS = ["한강 시티", "동해 유나이티드", "백두 FC", "남산 로버스", "제주 웨이브", "설악 원더러스", "낙동강 셀틱", "인천 마리너스", "대구 스파크", "울산 하버", "전주 레인저스", "부산 스톰"];
  function createCup(me, rivals = []) {
    const names = new Set([me.name]);
    const teams = [{ name: me.name, strength: me.strength }];
    const extra = CUP_CLUBS.slice().sort(() => Math.random() - 0.5).map((name) => ({ name, strength: me.strength + Math.round(Math.random() * 10 - 5) }));
    for (const t of [...rivals, ...extra]) {
      if (teams.length === 8) break;
      if (!t?.name || names.has(t.name)) continue;
      names.add(t.name);
      teams.push({ name: t.name, strength: Math.max(45, Math.min(95, Math.round(t.strength || me.strength))) });
    }
    return { teams, bracket: teams.map((_, i) => i).sort(() => Math.random() - 0.5), round: 0, results: [], status: "play" };
  }
  function currentTie(cup) {
    if (!cup || cup.status !== "play") return null;
    const i = cup.bracket.indexOf(0);
    const opp = cup.teams[cup.bracket[i ^ 1]];
    // 올라갈수록 상대가 강해진다
    return { round: cup.round, name: CUP_ROUNDS[cup.round], opp, strength: Math.min(95, opp.strength + cup.round * 2) };
  }
  const poisson = (mean) => { let k = 0, p = Math.random(); const l = Math.exp(-mean); while (p > l && k < 7) { k++; p *= Math.random(); } return k; };
  function reportTie(cup, my, opp, pens = null) {
    if (cup.status !== "play") return cup;
    const won = my > opp || (my === opp && !!pens && pens.my > pens.opp);
    const next = [], list = [];
    for (let i = 0; i < cup.bracket.length; i += 2) {
      const a = cup.bracket[i], b = cup.bracket[i + 1];
      let ga, gb, note = "", win;
      if (a === 0 || b === 0) {
        [ga, gb] = a === 0 ? [my, opp] : [opp, my];
        win = won ? 0 : a === 0 ? b : a;
        if (pens) note = a === 0 ? `승부차기 ${pens.my}:${pens.opp}` : `승부차기 ${pens.opp}:${pens.my}`;
      } else {
        const d = (cup.teams[a].strength - cup.teams[b].strength) * 0.06;
        ga = poisson(Math.max(0.3, 1.3 + d)); gb = poisson(Math.max(0.3, 1.3 - d));
        win = ga > gb ? a : gb > ga ? b : Math.random() < 0.5 ? a : b;
        if (ga === gb) note = win === a ? "승부차기 4:3" : "승부차기 3:4";
      }
      list.push({ a, b, ga, gb, note, win });
      next.push(win);
    }
    cup.results.push(list);
    cup.bracket = next;
    cup.round++;
    if (!won) cup.status = "lost";
    else if (next.length === 1) cup.status = "won";
    return cup;
  }

  /* ── 도전 과제: 경기마다 쉬움·보통·어려움 하나씩. c = { my, opp, stats, tally } (my·opp는 이 화면에서 넣은 점수) ── */
  const MISSIONS = [
    { id: "win", star: 1, text: "경기에서 승리하기", check: (c) => c.won },
    { id: "ontarget", star: 1, text: "유효 슈팅 4개 이상", check: (c) => c.stats.onTargetMy >= 4 },
    { id: "tackle", star: 1, text: "태클 6번 성공", check: (c) => c.stats.tacklesMy >= 6 },
    { id: "possession", star: 1, text: "점유율 55% 이상", check: (c) => c.stats.possessionMy >= 55 },
    { id: "first", star: 1, text: "선제골 넣기", check: (c) => c.tally.first === "home" },
    { id: "pass", star: 2, text: "패스 성공률 85% 이상 (20번 넘게)", check: (c) => c.stats.passesMy >= 20 && c.stats.completedMy / c.stats.passesMy >= 0.85 },
    { id: "clean", star: 2, text: "무실점", check: (c) => c.opp === 0 },
    { id: "assist", star: 2, text: "도움이 있는 골 2개", check: (c) => c.tally.assisted >= 2 },
    { id: "timed", star: 2, text: "타이밍 슛으로 골", check: (c) => c.tally.timed >= 1 },
    { id: "skill", star: 2, text: "개인기 5번 쓰고 승리", check: (c) => c.tally.skills >= 5 && c.won },
    { id: "curl", star: 3, text: "감아차기로 골", check: (c) => c.tally.curl >= 1 },
    { id: "header", star: 3, text: "헤딩으로 골", check: (c) => c.tally.header >= 1 },
    { id: "long", star: 3, text: "20m 밖에서 골", check: (c) => c.tally.long >= 1 },
    { id: "three", star: 3, text: "3골 차 이상 승리", check: (c) => c.my - c.opp >= 3 },
  ];
  const pickMissions = () => [1, 2, 3].map((star) => pick(MISSIONS.filter((m) => m.star === star)));

  /* ── 별로 여는 공 ── */
  const BALLS = [
    { id: "classic", name: "기본", color: "#ffffff", need: 0 },
    { id: "winter", name: "겨울 주황", color: "#ff9a3c", need: 10 },
    { id: "mint", name: "민트", color: "#7af0d0", need: 25 },
    { id: "gold", name: "황금", color: "#ffd24a", need: 50 },
  ];

  /* ── 이 브라우저에 저장 ── */
  const STORE = { cup: "kickru-arcade-cup", stars: "kickru-arcade-stars", trophies: "kickru-arcade-trophies", ball: "kickru-arcade-ball" };
  const read = (key, fallback) => { try { const v = localStorage.getItem(STORE[key]); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } };
  const write = (key, v) => { try { if (v == null) localStorage.removeItem(STORE[key]); else localStorage.setItem(STORE[key], JSON.stringify(v)); } catch (e) {} };
  const loadCup = () => { const c = read("cup", null); return c && Array.isArray(c.teams) && c.teams.length === 8 && Array.isArray(c.bracket) ? c : null; };
  const stars = () => Math.max(0, Number(read("stars", 0)) || 0);
  const addStars = (n) => { write("stars", stars() + n); return stars(); };
  const trophies = () => Math.max(0, Number(read("trophies", 0)) || 0);
  const ball = () => { const b = BALLS.find((x) => x.id === read("ball", "classic")); return b && b.need <= stars() ? b : BALLS[0]; };

  window.KickruArcadeModes = {
    TRAITS, traitFor, CONDITIONS, rollCondition, createShootout, recordKick, made,
    CUP_ROUNDS, createCup, currentTie, reportTie, loadCup, saveCup: (c) => write("cup", c),
    MISSIONS, pickMissions, BALLS, ball, setBall: (id) => write("ball", id), stars, addStars, trophies, addTrophy: () => write("trophies", trophies() + 1),
  };
})();
