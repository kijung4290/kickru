// mode: player
// 드리블 터치가 부드럽고 여러 가지인지: 걷기·조깅·질주로 몰며
//  · 터치가 시작해 공에 닿기까지 시간(너무 짧으면 발이 공으로 확 튄다)
//  · 발마다 터치 가중치가 1초에 얼마나 빨리 바뀌나(빠르면 다리가 툭 튄다; 프레임이 늦게 오면 한 번에 많이 바뀌므로 시간으로 나눈다)
//  · 보이는 터치 모양이 몇 가지 나왔나
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  // 경기 루프가 쓰는 브라우저 프레임 시각으로 측정한다. 그리기 종료 시각은 GPU 대기 시간에 따라 흔들린다.
  const w = async (ms, f) => {
    const start = performance.now();
    while (performance.now() - start < ms) {
      const stamp = await frame();
      if (f) f(stamp);
    }
  };
  g.introT = 0;
  await w(1500);
  const p = g.controlled;
  for (const o of g.players) if (o !== p && o.role !== "GK") { o.x = o.team === p.team ? -45 : 48; o.y = (o.slotIdx - 5) * 5; o.speed = 0.1; }
  const fig = g._figs.find((f) => f.p === p);
  const baseSpeed = p.speed;
  const rises = [], styles = new Set();
  let maxRate = 0, prevT = 0, prevW = null, prevNow = 0;
  const probe = (now) => {
    if (p.tapT > prevT + 1e-4 && g.ball.owner === p && p.tapType !== "trap") { rises.push(p.tapDur * (p.tapHit || 0.45)); styles.add(p.tapStyle || p.tapType); }
    prevT = p.tapT || 0;
    const tf = fig?.tapF;
    if (tf) {
      const cur = [tf[1].w, tf[-1].w];
      if (prevW && now > prevNow) maxRate = Math.max(maxRate, Math.max(Math.abs(cur[0] - prevW[0]), Math.abs(cur[1] - prevW[1])) / ((now - prevNow) / 1000));
      prevW = cur; prevNow = now;
    }
  };
  for (const [spd, sprint] of [[2.6, false], [baseSpeed, false], [baseSpeed, true]]) {
    Object.assign(p, { x: -32, y: 0, vx: 0, vy: 0, heading: 0, speed: spd });
    g.ball.owner = p; g.ball.x = p.x + 0.4; g.ball.y = 0;
    key("keydown", "ArrowRight"); if (sprint) key("keydown", "KeyE");
    await w(2600, probe);
    key("keyup", "ArrowRight"); key("keyup", "KeyE");
    await w(500, probe);
  }
  p.speed = baseSpeed;
  rises.sort((a, b) => a - b);
  return { touches: rises.length, riseP10: rises.length ? +rises[Math.floor(rises.length * 0.1)].toFixed(2) : 0, maxRate: +maxRate.toFixed(1), styles: [...styles] };
})()
