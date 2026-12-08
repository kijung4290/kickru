// mode: player
// 팔 흔들기: 달릴 때 팔이 같은 쪽 다리와 반대로 앞뒤로 흔들리는지(흔드는 폭), 서 있을 때 손목이 아래팔과 나란한지
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const T = window.THREE;
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const w = async (ms, f) => { const t = performance.now(); while (performance.now() - t < ms) { await frame(); f && f(); } };
  g.introT = 0;
  await w(1500);
  const p = g.controlled;
  for (const o of g.players) if (o !== p && o.role !== "GK") { o.x = o.team === p.team ? -45 : 48; o.y = (o.slotIdx - 5) * 5; o.speed = 0.1; }
  Object.assign(p, { x: -30, y: 0, vx: 0, vy: 0, heading: 0 });
  g.ball.owner = null; g.ball.x = 40; g.ball.y = 20;
  const s = g._figs.find((f) => f.p === p)?.sk;
  if (!s) return { skipped: true };
  const U = new T.Vector3(0, 1, 0), q = new T.Quaternion();
  const dirOf = (b) => U.clone().applyQuaternion(b.getWorldQuaternion(q));
  // 서 있을 때: 손목과 아래팔 사이 각도
  await w(600);
  let wristDeg = 0;
  for (const k of [1, -1]) if (s.bones.wrist[k]) wristDeg = Math.max(wristDeg, dirOf(s.bones.wrist[k]).angleTo(dirOf(s.bones.lowArm[k])) * 180 / Math.PI);
  // 달릴 때: 위팔·허벅지의 앞(+x) 성분
  key("keydown", "ArrowRight");
  await w(1000);
  const arm = [], leg = [];
  await w(2000, () => { arm.push(dirOf(s.bones.upArm[-1]).x); leg.push(dirOf(s.bones.upLeg[-1]).x); });
  key("keyup", "ArrowRight");
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const ma = mean(arm), ml = mean(leg);
  let cov = 0, va = 0, vl = 0;
  for (let i = 0; i < arm.length; i++) { cov += (arm[i] - ma) * (leg[i] - ml); va += (arm[i] - ma) ** 2; vl += (leg[i] - ml) ** 2; }
  const corr = cov / Math.sqrt(va * vl || 1);
  const swingDeg = (Math.asin(Math.min(1, Math.max(...arm))) - Math.asin(Math.max(-1, Math.min(...arm)))) * 180 / Math.PI;
  return { corr: +corr.toFixed(2), swingDeg: Math.round(swingDeg), wristDeg: Math.round(wristDeg) };
})()
