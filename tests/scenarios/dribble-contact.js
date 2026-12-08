// mode: player
// 드리블 터치: 공을 미는 순간 치는 발(발목)과 공 사이 거리, 드리블 중 소유를 잃지 않는지
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const T = window.THREE;
  const w = async (ms, fn) => { const t = performance.now(); while (performance.now() - t < ms) { await frame(); fn && fn(); } };
  g.introT = 0;
  await w(1500);
  const p = g.controlled;
  for (const o of g.players) if (o !== p && o.role !== "GK") { o.x = o.team === p.team ? -45 : 48; o.y = (o.slotIdx - 5) * 5; o.speed = 0.1; }
  const dir = g.sideSign || 1, fwdKey = dir > 0 ? "ArrowRight" : "ArrowLeft";
  Object.assign(p, { x: -35 * dir, y: -12, heading: dir > 0 ? 0 : Math.PI, vx: 0, vy: 0 });
  g.ball.owner = p; g.ball.x = p.x + dir * 0.4; g.ball.y = p.y;
  const fig = g._figs.find((f) => f.p === p);
  const dists = [];
  let prevU = 0, lost = 0;
  const probe = () => {
    if (g.ball.owner && g.ball.owner !== p) lost++;
    if (!(p.tapT > 0) || !fig?.sk) { prevU = 0; return; }
    const u = 1 - p.tapT / p.tapDur, hit = p.tapHit || 0.45;
    if (prevU < hit && u >= hit && ["push", "knock", "close", "sole"].includes(p.tapType)) {
      const foot = fig.sk.bones.foot[p.tapFoot || -1].getWorldPosition(new T.Vector3());
      dists.push(Math.hypot(foot.x - g.ball.x, foot.z + g.ball.y));
    }
    prevU = u;
  };
  key("keydown", fwdKey); await w(2500, probe);
  key("keydown", "KeyE"); await w(1600, probe); key("keyup", "KeyE");
  p.speed = 3.0; await w(1500, probe);
  key("keyup", fwdKey); await w(900, probe);
  dists.sort((a, b) => a - b);
  return { touches: dists.length, median: dists.length ? +dists[Math.floor(dists.length / 2)].toFixed(2) : 9, lost };
})()
