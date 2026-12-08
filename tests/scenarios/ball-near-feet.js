// mode: player
// 드리블 공이 발에서 떨어져 따로 놀지 않는지: 방향·속도를 바꾸고 방향키를 놓기도 하며 매 프레임 가까운 발–공 거리를 잰다
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const T = window.THREE;
  const w = async (ms, f) => { const t = performance.now(); while (performance.now() - t < ms) { await frame(); f && f(); } };
  g.introT = 0;
  await w(1500);
  const p = g.controlled;
  for (const o of g.players) if (o !== p && o.role !== "GK") { o.x = o.team === p.team ? -45 : 48; o.y = (o.slotIdx - 5) * 5; o.speed = 0.1; }
  Object.assign(p, { x: 0, y: 0, vx: 0, vy: 0, heading: 0 });
  g.ball.owner = p; g.ball.x = p.x + 0.4; g.ball.y = p.y;
  const fig = g._figs.find((f) => f.p === p);
  const seq = [["ArrowRight"], ["ArrowRight", "ArrowUp"], [], ["ArrowUp"], ["ArrowLeft"], ["ArrowLeft", "ArrowDown"], ["ArrowDown"], [], ["ArrowRight"], ["ArrowLeft"], ["ArrowUp"], ["ArrowRight", "ArrowDown"]];
  const v = new T.Vector3();
  let n = 0, far = 0, maxFoot = 0, lost = 0, held = [];
  const probe = () => {
    if (g.ball.owner !== p) { lost++; return; }
    if (!fig?.sk) return;
    const fl = fig.sk.bones.foot[-1].getWorldPosition(v).clone(), fr = fig.sk.bones.foot[1].getWorldPosition(v).clone();
    const df = Math.min(Math.hypot(fl.x - g.ball.x, -fl.z - g.ball.y), Math.hypot(fr.x - g.ball.x, -fr.z - g.ball.y));
    n++; maxFoot = Math.max(maxFoot, df); if (df > 0.9) far++;
  };
  for (let i = 0; i < 24; i++) {
    for (const k of held) key("keyup", k);
    held = seq[i % seq.length];
    for (const k of held) key("keydown", k);
    if (i % 4 === 1) key("keydown", "KeyE"); else key("keyup", "KeyE");
    if (Math.abs(p.x) > 35 || Math.abs(p.y) > 22) { p.x *= 0.3; p.y *= 0.3; g.ball.x = p.x + Math.cos(p.heading) * 0.4; g.ball.y = p.y + Math.sin(p.heading) * 0.4; }
    await w(700, probe);
  }
  for (const k of held) key("keyup", k); key("keyup", "KeyE");
  return { frames: n, farPct: Math.round((far / Math.max(1, n)) * 100), maxFoot: +maxFoot.toFixed(2), lost };
})()
