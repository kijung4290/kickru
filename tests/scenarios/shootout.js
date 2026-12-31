// mode: manager
// 토너먼트 경기: 비기면 연장 전·후반 → 승부차기로 넘어가고, 승부차기가 규칙대로 끝나며 경기 기록에 섞이지 않는지
(async () => {
  const A = window.__KICKRU_ARCADE__, DT = 1 / 60;
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const cfg = { mode: "manager", myName: "킥루 블루", oppName: "킥루 레드", competition: "컵", knockout: true, myStrength: 75, oppStrength: 75 };
  // noKeeper: 우리 골키퍼가 퇴장당한 경우 (수비수가 대신 막는다)
  const run = (guess, noKeeper = false) => {
    A.close(); A.open(cfg);
    const g = A._testGame(), F = A._testFn(), path = [];
    g.introT = 0; F.update(DT);
    // 90분이 끝난 순간으로 옮긴다
    Object.assign(g, { half: 2, clock: 90, added: 0, sideSign: -1 });
    g.stats.shotsMy = 7;
    if (noKeeper) g.sentOff.push(...g.players.splice(g.players.findIndex((p) => p.team === "home" && p.role === "GK"), 1));
    let guard = 0;
    while (g.state !== "finished" && guard++ < 40000) {
      const tag = g.shootout ? "pens" : g.half + ":" + g.sideSign;
      if (path[path.length - 1] !== tag) path.push(tag);
      if (g.state === "halftime") g.halfTimer = 0;
      // 연장전은 골 없이 바로 끝나게 한다
      if (!g.shootout && g.state === "play" && g.half > 2) { g.clock = [0, 0, 0, 105, 120][g.half]; g.added = 0; }
      if (g.state === "setpiece" && g.shootout) {
        const mine = g.setPiece.taker.team === "home";
        const code = mine ? (Math.random() < 0.5 ? "ArrowUp" : "ArrowDown") : guess ? (g.setPiece.aim > 0 ? "ArrowUp" : "ArrowDown") : null;
        if (code) key("keydown", code);
        if (mine) { F.update(DT); F.pressAction("shoot"); for (let i = 0; i < 30; i++) F.update(DT); F.releaseAction("shoot"); }
        for (let i = 0; i < 240 && g.state === "setpiece"; i++) F.update(DT);
        if (code) key("keyup", code);
      }
      F.update(DT);
    }
    const s = g.shootout, n = (t) => s.kicks[t].length, made = (t) => s.kicks[t].filter(Boolean).length;
    return { path: path.join(" > "), done: g.state === "finished", winner: s.winner, pens: g.pens, kicks: n("home") + n("away"), diff: Math.abs(n("home") - n("away")),
      home: [made("home"), n("home")], away: [made("away"), n("away")], won: g.result?.won, minutes: g.result?.minutes, shots: g.stats.shotsMy, score: g.score.my + g.score.opp,
      ok: g.pens.my !== g.pens.opp && (g.pens.my > g.pens.opp) === (s.winner === "home") && g.result.won === (s.winner === "home") };
  };
  const list = [];
  for (let i = 0; i < 24; i++) list.push(run(i % 2 === 0));
  // 골키퍼가 없어도 대신 선 수비수가 몸을 던져 막는지
  const noGk = []; for (let i = 0; i < 12; i++) noGk.push(run(true, true));
  // 끝난 뒤 하이라이트: 골 장면이 재생되고, Esc는 결과 화면으로 돌아가며, 별은 다시 쌓이지 않는다
  let replay = false;
  {
    const g = A._testGame(), F = A._testFn(), M = window.KickruArcadeModes, res = g.result;
    const fr = { t: 0, ball: [50, 0, 1], players: g.players.map(() => []), kinds: [] };
    g.highlights = [{ frames: Array.from({ length: 60 }, (_, i) => ({ ...fr, t: i / 20 })), list: [], goalSide: 1 }];
    res.stars = 3; const stars = M.stars();
    F.playHighlights(0); for (let i = 0; i < 20; i++) F.update(DT);
    const playing = g.state === "replay";
    key("keydown", "Escape"); key("keyup", "Escape");
    replay = playing && g.state === "finished" && !g.paused && g.result === res && M.stars() === stars && !document.querySelector('[data-panel="quit"]');
  }
  const sum = (rows, k) => { const m = rows.reduce((a, r) => [a[0] + r[k][0], a[1] + r[k][1]], [0, 0]); return Math.round(m[0] / m[1] * 100); };
  return { path: list[0].path, done: list.every((r) => r.done && r.ok && r.diff <= 1 && r.minutes === 120), clean: list.every((r) => r.shots === 7 && r.score === 0),
    kicks: +(list.reduce((n, r) => n + r.kicks, 0) / list.length).toFixed(1), home: sum(list, "home"),
    read: sum(list.filter((_, i) => i % 2 === 0), "away"), free: sum(list.filter((_, i) => i % 2), "away"), noGk: sum(noGk, "away"), replay, panel: /승부차기/.test(document.querySelector("#arc-panel")?.textContent || "") };
})()
