// mode: player
// 발 미끄러짐: 공을 몰고 달릴 때 땅에 닿은 발이 몸 기준 뒤로 가는 속도가 실제 속도와 비슷해야 한다 (스케이트 타듯 미끄러지지 않음)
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
  const fl = fig.sk.bones.foot[1], fr = fig.sk.bones.foot[-1];
  key("keydown", fwdKey);
  await w(800);
  const frames = [];
  await w(2000, () => {
    const m = fig.sk.model; m.updateMatrixWorld(true);
    frames.push({ t: g.time, a: m.worldToLocal(fl.getWorldPosition(new T.Vector3())), b: m.worldToLocal(fr.getWorldPosition(new T.Vector3())), v: p.moving });
  });
  key("keyup", fwdKey);
  const vz = []; let spd = 0;
  for (let i = 1; i < frames.length; i++) { const dt = frames[i].t - frames[i - 1].t; if (dt <= 0) continue; for (const k of ["a", "b"]) vz.push((frames[i][k].z - frames[i - 1][k].z) / dt); spd += frames[i].v; }
  vz.sort((x, y) => x - y);
  const back = -vz[Math.floor(vz.length * 0.1)], speed = spd / Math.max(1, frames.length - 1);
  return { footBack: +back.toFixed(2), speed: +speed.toFixed(2), ratio: +(back / speed).toFixed(2) };
})()
