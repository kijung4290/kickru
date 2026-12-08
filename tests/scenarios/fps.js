// mode: player
// 화면 속도(참고용): 실사 모형과 가벼운 모형
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  g.introT = 0;
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const w0 = performance.now(); while (performance.now() - w0 < 2500) await frame();
  const measure = async () => { let n = 0; const t0 = performance.now(); while (performance.now() - t0 < 4000) { await frame(); n++; } return +(n / 4).toFixed(1); };
  const skinnedFps = await measure();
  g.useSkinned = false;
  const lightFps = await measure();
  g.useSkinned = true;
  return { skinnedFps, lightFps };
})()
