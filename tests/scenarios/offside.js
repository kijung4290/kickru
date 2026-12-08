// mode: manager
// 오프사이드: 수비 라인(약 20m) 뒤 30m에 선 동료에게 패스 → 부심 깃발과 간접 프리킥
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame(), F = window.__KICKRU_ARCADE__._testFn();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await frame(); };
  g.introT = 0; await wait(1500);
  const dir = g.sideSign || 1;
  const home = g.players.filter((p) => p.team === "home"), away = g.players.filter((p) => p.team === "away");
  away.filter((p) => p.role === "DEF").forEach((p, i) => { p.x = dir * 20; p.y = [-16, -9, 12, 19][i % 4]; p.vx = p.vy = 0; p.speed = 0.1; });
  away.filter((p) => p.role !== "DEF" && p.role !== "GK").forEach((p) => { p.x = -dir * 30; p.speed = 0.1; });
  const passer = home.find((p) => p.role === "MID"), runner = home.find((p) => p.role === "ATT");
  home.filter((p) => p !== passer && p !== runner && p.role !== "GK").forEach((p) => { p.x = -dir * 25; p.speed = 0.1; });
  Object.assign(passer, { x: dir * 5, y: 0 }); Object.assign(runner, { x: dir * 30, y: 2, vx: 0, vy: 0 });
  g.ball.owner = passer; g.ball.x = passer.x; g.ball.y = passer.y;
  g.controlled = runner;
  F.doPass(passer, "short", runner);
  for (let k = 0; k < 200 && g.state === "play"; k++) await frame();
  return { state: g.state, event: g.events.map((e) => e.text).find((t) => /오프사이드/.test(t)) || null };
})()
