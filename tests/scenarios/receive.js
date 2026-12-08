// mode: player
// 공 받기: 공을 끌어당기지 않고 오던 대로 굴러와 발에 닿을 때 첫 터치를 하는지 (서서 받기 · 공 쪽으로 달려 나가며 받기 · 옆 방향키를 누른 채 받아 그쪽으로 첫 터치)
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const fn = window.__KICKRU_ARCADE__._testFn();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const w = async (ms, f) => { const t = performance.now(); while (performance.now() - t < ms) { await frame(); f && f(); } };
  g.introT = 0;
  await w(1500);
  const p = g.controlled;
  const fig = g._figs.find((f) => f.p === p), T = window.THREE, fv = new T.Vector3();
  const footPos = () => fig?.sk ? fig.sk.bones.foot[p.tapFoot || -1].getWorldPosition(fv) : null;
  const out = [];
  for (const k of [null, "ArrowLeft", "ArrowUp"]) {
    // 경기가 진행 중(play)일 때만 시작한다 (시작 직후 킥오프·세트피스 상태면 패스가 받아지지 않을 수 있다)
    for (let i = 0; i < 300 && g.state !== "play"; i++) await frame();
    for (const o of g.players) if (o !== p && o.role !== "GK") { o.x = o.team === p.team ? -45 : 48; o.y = (o.slotIdx - 5) * 5; o.speed = 0.1; }
    const m = g.players.find((o) => o.team === p.team && o !== p && o.role !== "GK");
    Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0, heading: Math.PI });
    Object.assign(m, { x: -14, y: 6, vx: 0, vy: 0, heading: 0, speed: 0.1 });
    g.ball.owner = m; g.ball.x = m.x + 0.4; g.ball.y = m.y;
    await w(300);
    fn.doPass(m, "short", p);
    let reachOut = 0, footAtTouch = 9, pressed = false, inSpeed = 0, maxGain = 0, touchAt = null, wasRecv = false, pt = g.time, px = g.ball.x, py = g.ball.y;
    await w(2200, () => {
      const dtg = g.time - pt; if (dtg <= 0) return;
      const bv = Math.hypot(g.ball.x - px, g.ball.y - py) / dtg;
      const d = Math.hypot(g.ball.x - p.x, g.ball.y - p.y);
      if (k && !pressed && !g.ball.owner && d < 3) { key("keydown", k); pressed = true; }
      const recv = g.ball.owner === p && !!p.drib?.recv;
      if (recv && !wasRecv) inSpeed = bv;
      if (recv) maxGain = Math.max(maxGain, bv - inSpeed);           // 받는 중 공이 빨라지면 끌어당긴 것
      const f = footPos();
      if (recv && f) reachOut = Math.max(reachOut, Math.hypot(f.x - p.x, -f.z - p.y)); // 받는 발이 몸에서 얼마나 멀리 나가나 (공으로 뻗어 늘어나면 큼)
      if (wasRecv && !recv && g.ball.owner === p && f && footAtTouch === 9) footAtTouch = Math.hypot(f.x - g.ball.x, -f.z - g.ball.y);
      if (wasRecv && !recv && g.ball.owner === p && touchAt == null) touchAt = d; // 첫 터치 때 몸–공 거리
      wasRecv = recv; pt = g.time; px = g.ball.x; py = g.ball.y;
    });
    if (k) key("keyup", k);
    out.push({ got: touchAt != null, // 첫 터치까지 했으면 받은 것
      gain: +maxGain.toFixed(2), touchAt: touchAt == null ? 9 : +touchAt.toFixed(2), reach: +reachOut.toFixed(2), foot: +footAtTouch.toFixed(2) });
    await w(300);
  }
  return { cases: out };
})()
