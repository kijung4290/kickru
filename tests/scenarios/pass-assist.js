// mode: manager
// 어시스트 패스: 우리 팀이 공을 잡으면 무작위 방향(또는 방향 없음)으로 짧은 패스를 반복해 성공률을 잰다.
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await frame(); };
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  g.introT = 0;
  await wait(1500);
  const dirs = [null, "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowRight", "ArrowUp"];
  let ok = 0, tries = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 60000 && tries < 30) {
    await frame();
    const p = g.ball.owner;
    if (g.state !== "play" || !p || p.team !== "home" || p !== g.controlled || p.kick > 0) continue;
    await wait(150);
    if (g.ball.owner !== p) continue;
    const d = dirs[tries % dirs.length];
    if (d) key("keydown", d);
    await wait(40);
    key("keydown", "KeyS"); await wait(70); key("keyup", "KeyS");
    await wait(40);
    if (d) key("keyup", d);
    if (g.ball.owner === p || !g.ball.passTarget) continue; // 안 나갔거나 패스가 아님(태클당함)
    tries++;
    const ts = performance.now();
    while (performance.now() - ts < 5000 && !g.ball.owner && g.state === "play") await frame();
    if (g.ball.owner && g.ball.owner.team === "home") ok++;
  }
  return { tries, ok, pct: Math.round((ok / Math.max(1, tries)) * 100) };
})()
