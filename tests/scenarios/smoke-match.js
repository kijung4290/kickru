// mode: manager
// 기본 점검: 2배속으로 20초 경기를 돌려 화면 오류가 없는지
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const errs = [];
  window.addEventListener("error", (e) => errs.push(String(e.message)));
  g.introT = 0; g.speed = 2;
  const t0 = performance.now();
  while (performance.now() - t0 < 20000) await frame();
  return { min: Math.round(g.clock), players: g.players.length, errs };
})()
