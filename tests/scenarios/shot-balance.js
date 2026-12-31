// mode: manager
// 슛 균형: 막는 수비 없이 골키퍼만 두고 거리별로 구석을 노려 득점률을 잰다. 화면을 기다리지 않고 경기 계산만 빠르게 돌린다.
// 함께 확인: 감아차기가 양쪽 진영에서 노린 곳에 닿는지, 골키퍼가 공 쪽으로 몸을 던지는지, 공을 안은 골키퍼가 골문 안으로 밀리지 않는지
(async () => {
  const A = window.__KICKRU_ARCADE__, F = A._testFn(), g = A._testGame(), DT = 1 / 60;
  g.introT = 0; F.update(0.02);
  F.setupPractice("shoot");
  const b = g.ball, me = g.controlled, gk = g.players.find((p) => p.team === "away" && p.role === "GK");
  const rnd = (a, c) => a + Math.random() * (c - a);
  gk.ovr = 75; g.difficulty = 1;
  gk.trait = me.trait = null; // 특성에 따라 결과가 흔들리지 않게
  let dives = 0, wrongDives = 0;
  const place = (d, y, ovr) => {
    const dir = g.sideSign || 1, gx = dir * 52.5;
    g.practice.resetAt = 0; g.state = "play"; g.dead = g.setPiece = g.replay = null;
    Object.assign(gk, { x: gx - dir * 1.5, y: 0, vx: 0, vy: 0, holding: false, dive: 0, diveFly: null, stun: 0, jump: 0 });
    Object.assign(me, { x: gx - dir * d, y, vx: 0, vy: 0, heading: dir > 0 ? 0 : Math.PI, stun: 0, fall: 0, skill: null, kick: 0, idle: 0, ovr });
    if (me.drib) Object.assign(me.drib, { active: false, vx: 0, vy: 0, recv: null, pending: null });
    Object.assign(b, { owner: me, x: me.x + dir * 0.5, y, z: 0.11, vx: 0, vy: 0, vz: 0, spin: 0, passTarget: null, passFrom: null, read: null, shot: null, penalty: null, lastTouch: me });
    return gx;
  };
  // 한 번 차고 결과를 돌려준다: goal · save · off(빗나감·골대)
  const shoot = (d, power) => {
    place(d, rnd(-9, 9) * Math.min(1, d / 16), 75);
    for (let i = 0; i < 50; i++) { F.update(DT); me.idle = 0; g.practice.resetAt = 0; }
    if (b.owner !== me) return "save";
    const goals = g.score.my, saves = gk.saves;
    F.shootBall(me, power, false, false, (Math.random() < 0.5 ? -1 : 1) * 0.8);
    let seen = false;
    for (let i = 0; i < 240; i++) {
      F.update(DT); g.practice.resetAt = 0;
      const r = b.read;
      if (r && r.dived && gk.dive > 0 && !seen) {
        seen = true; dives++;
        if (Math.sign(Math.sin(gk.heading + gk.diveDir * Math.PI / 2)) !== Math.sign(r.y - gk.y)) wrongDives++;
      }
      if (g.score.my > goals) return "goal";
      if (gk.saves > saves || b.owner === gk) return "save";
      if (g.state !== "play") return "off";
    }
    return "off";
  };
  const rate = (d, power, n = 300) => { const c = { goal: 0, save: 0, off: 0 }; for (let i = 0; i < n; i++) c[shoot(d, power)]++; return { goal: Math.round(c.goal / n * 100), off: Math.round(c.off / n * 100) }; };
  const near = rate(12, 0.65), mid = rate(20, 0.65), far = rate(30, 0.65), weak = rate(20, 0.25);

  // 감아차기: 골키퍼를 치워 두고 골라인에 닿은 자리의 평균이 노린 곳(2.44m)과 얼마나 다른지
  let curl = 0;
  const side = g.sideSign;
  for (const s of [1, -1]) for (const y of [-8, 8]) {
    g.sideSign = s; let sum = 0; const n = 60;
    for (let i = 0; i < n; i++) {
      place(20, y, 90); gk.y = 25;
      F.shootBall(me, 0.65, true, false, 0.8);
      let py = b.y;
      for (let k = 0; k < 120 && Math.abs(b.x) < 52.2 && g.state === "play"; k++) { gk.y = 25; g.practice.resetAt = 0; F.update(1 / 120); py = b.y; }
      sum += py;
    }
    curl = Math.max(curl, Math.abs(sum / n - 2.44));
  }
  g.sideSign = side;

  // 공을 안은 골키퍼를 공격수가 3초 동안 민다
  const gx = place(20, 0, 75), before = g.score.my, dir = Math.sign(gx);
  Object.assign(gk, { x: gx - dir * 0.6, y: 0, holding: true, decisionTimer: 99 });
  b.owner = gk; b.lastTouch = gk;
  for (let i = 0; i < 180; i++) { me.x = gk.x - dir * 0.5; me.y = gk.y; gk.decisionTimer = 99; g.practice.resetAt = 0; F.update(DT); }
  return { near, mid, far, weak, dives, wrongDives, curl: +curl.toFixed(2), pushedIn: g.score.my > before };
})()
