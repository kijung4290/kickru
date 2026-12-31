// mode: manager
// 타이밍 슛, 체력·자동 교체, 직접 교체, 골키퍼 호출, 게임패드, 도전 과제, 경기 고르기·킥루 컵
(async () => {
  const A = window.__KICKRU_ARCADE__, M = window.KickruArcadeModes, DT = 1 / 60, out = {};
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const cfg = { mode: "manager", myName: "킥루 블루", oppName: "킥루 레드", competition: "점검", myStrength: 75, oppStrength: 75 };
  const fresh = (extra = {}) => { A.close(); A.open({ ...cfg, ...extra }); const g = A._testGame(), F = A._testFn(); g.introT = 0; F.update(DT); return [g, F]; };
  localStorage.removeItem("kickru-arcade-cup"); localStorage.removeItem("kickru-arcade-stars");

  // 1) 타이밍 슛: 초록 구간에서 놓으면 골라인에서 흔들리는 폭이 절반쯤으로 준다
  {
    const [g, F] = fresh(); F.setupPractice("shoot");
    const me = g.controlled, b = g.ball, gk = g.players.find((p) => p.team === "away" && p.role === "GK"), gx = (g.sideSign || 1) * 52.5;
    me.trait = null;
    const spread = (timed) => {
      const ys = [];
      for (let i = 0; i < 150; i++) {
        g.state = "play"; g.dead = g.setPiece = null; g.practice.resetAt = 0; gk.y = 25; gk.x = gx;
        Object.assign(me, { x: gx - Math.sign(gx) * 20, y: 0, vx: 0, vy: 0, heading: gx > 0 ? 0 : Math.PI, kick: 0, stun: 0, fall: 0, ovr: 75 });
        Object.assign(b, { owner: me, x: me.x, y: 0, z: 0.11, shot: null, read: null });
        F.pressAction("shoot");
        const goal = timed ? (g.sweet.from + g.sweet.to) / 2 : g.sweet.from - 0.08;
        for (let k = 0; k < 260 && g.charge < goal; k++) { me.x = gx - Math.sign(gx) * 20; me.y = 0; F.update(1 / 240); }
        F.releaseAction("shoot");
        if (!b.shot || !!b.shot.timed !== timed) return -1;
        // 골라인 도착 y를 곧장 계산한다 (직선 슛)
        ys.push(b.y + b.vy * Math.abs((gx - b.x) / b.vx));
      }
      const mean = ys.reduce((a, c) => a + c, 0) / ys.length;
      return Math.sqrt(ys.reduce((a, c) => a + (c - mean) ** 2, 0) / ys.length);
    };
    out.timed = +spread(true).toFixed(2); out.normal = +spread(false).toFixed(2);
  }

  // 2) 90분을 AI끼리 돌려 체력 감소와 상대 감독의 교체를 본다
  {
    const [g, F] = fresh({ mode: "player", focusName: "손흥민", focusPosition: "ST", focusOvr: 80 });
    let i = 0;
    for (; i < 60000 && g.state !== "finished"; i++) {
      if (g.controlled) g.controlled.idle = 9; // 조작 선수도 알아서 움직이게
      if (g.state === "halftime") g.halfTimer = 0;
      if (g.state === "replay") g.replay.t = 99;
      if (g.dead?.type === "goal") { g.dead.timer = 0; g.dead.skipped = true; }
      F.update(1 / 50);
    }
    const starters = g.players.filter((p) => p.role !== "GK" && p.num <= 11);
    out.energy = Math.round(starters.reduce((a, p) => a + p.energy, 0) / starters.length);
    out.autoSubs = [g.subs.filter((s) => s.team === "home").length, g.subs.filter((s) => s.team === "away").length];
    out.focusStays = g.players.includes(g.focus) && g.focus.name === "손흥민";
    out.missions = g.result?.missions?.length; out.panel = /도전 과제/.test(document.querySelector("#arc-panel").textContent);
    out.stars = M.stars() === (g.result?.stars || 0);
    out.rated = g.result?.ratings.length === 22 + g.subs.length + g.sentOff.length;
  }

  // 3) 직접 교체: 일시정지 화면에서 고르면 이름·번호가 바뀌고 카드가 준다. 골키퍼 자리에 필드 선수는 못 들어간다
  {
    const [g] = fresh();
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape", bubbles: true })); await frame();
    document.querySelector('[data-panel="subs"]').click();
    const target = g.players.find((p) => p.team === "home" && p.role === "ATT"), before = target.name;
    const list = g.players.filter((p) => p.team === "home").sort((a, c) => a.energy - c.energy);
    const click = (sel) => document.querySelector(sel).click();
    const gkRow = list.findIndex((p) => p.role === "GK"), inField = g.bench.home.findIndex((s) => s.role !== "GK");
    click(`[data-out="${gkRow}"]`); click(`[data-in="${inField}"]`); click('[data-sub="ok"]');
    const blocked = g.subsLeft.home === 5;
    const inn = g.bench.home[inField];
    click(`[data-out="${list.indexOf(target)}"]`); click('[data-sub="ok"]');
    out.sub = blocked && g.subsLeft.home === 4 && target.name === inn.name && target.name !== before && target.num === inn.num && !g.bench.home.includes(inn) && g.subbedOff[0].name === before;
  }

  // 4) 골키퍼 호출: 상대가 몰고 올 때 부르면 앞으로 뛰어나온다
  {
    const run = (call) => {
      const [g, F] = fresh();
      const own = -(g.sideSign || 1) * 52.5, gk = g.players.find((p) => p.team === "home" && p.role === "GK"), c = g.players.find((p) => p.team === "away" && p.role === "ATT");
      for (const p of g.players) if (p !== gk && p !== c) { p.x = -own * 0.5; p.y = p.slotIdx * 3 - 15; }
      Object.assign(gk, { x: own * 0.96, y: 0 }); Object.assign(c, { x: own + 22 * Math.sign(-own), y: 14, vx: 0, vy: 0, decisionTimer: 9 });
      Object.assign(g.ball, { owner: c, x: c.x, y: c.y });
      if (call) F.pressAction("through");
      let far = 0;
      for (let i = 0; i < 50; i++) { c.decisionTimer = 9; c.x = own + 22 * Math.sign(-own); c.y = 14; F.update(DT); far = Math.max(far, Math.hypot(gk.x - own, gk.y)); }
      return far;
    };
    out.gkStay = +run(false).toFixed(1); out.gkCall = +run(true).toFixed(1);
  }

  // 5) 게임패드: 왼쪽 스틱으로 뛰고, B를 눌렀다 놓으면 슛, Start로 일시정지
  {
    const pad = { connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    const real = navigator.getGamepads;
    navigator.getGamepads = () => [pad];
    const [g, F] = fresh();
    F.setupPractice("shoot");
    const me = g.controlled, x0 = me.x, wait = async (n) => { for (let i = 0; i < n; i++) await frame(); };
    pad.axes[0] = 1; await wait(25); pad.axes[0] = 0;
    const moved = Math.abs(me.x - x0) > 0.8;
    pad.buttons[1].pressed = true; await wait(12); const charging = g.charging; pad.buttons[1].pressed = false; await wait(3);
    const shot = g.practice.shots === 1;
    pad.buttons[9].pressed = true; await wait(3); pad.buttons[9].pressed = false; const paused = g.paused; await wait(2);
    pad.buttons[0].pressed = true; await wait(3); pad.buttons[0].pressed = false; await wait(2);
    out.pad = { moved, charging, shot, paused, resumed: !g.paused };
    navigator.getGamepads = real;
  }

  // 6) 경기 고르기 → 킥루 컵 시작 → 이긴 결과를 반영하면 4강으로
  {
    A.close(); A.openMenu();
    const menu = document.getElementById("arc-menu"), labels = menu.textContent;
    menu.querySelector('[data-menu="cup"]').click();
    let g = A._testGame();
    const started = g.knockout && /8강/.test(g.competition) && !document.getElementById("arc-menu");
    g.introT = 0; const F = A._testFn(); F.update(DT);
    g.score.my = 2; Object.assign(g, { half: 2, clock: 90, added: 0 }); F.update(DT); F.update(DT);
    const noRestart = g.state === "finished" && !document.querySelector('[data-panel="restart"]');
    document.querySelector('[data-panel="apply"]').click();
    const cup = M.loadCup();
    out.cup = { labels: /킥루 컵/.test(labels) && /승부차기/.test(labels), started, noRestart, round: cup?.round, status: cup?.status, back: /4강/.test(document.getElementById("arc-menu")?.textContent || "") };
    document.querySelector('[data-menu="close"]').click();
    out.closed = !document.getElementById("arc-menu") && !A.isOpen();
    localStorage.removeItem("kickru-arcade-cup"); localStorage.removeItem("kickru-arcade-stars");
  }
  return out;
})()
