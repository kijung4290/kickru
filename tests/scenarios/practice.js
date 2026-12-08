// mode: manager
// 연습 모드: 슛·프리킥·1대1이 차려지고, 경기로 돌아갈 수 있는지
(async () => {
  const A = window.__KICKRU_ARCADE__;
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await frame(); };
  const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  const pick = async (drill, ms = 1500) => { key("keydown", "Escape"); await wait(120); document.querySelector(`[data-drill="${drill}"]`).click(); await wait(ms); return A._testGame(); };
  let g = A._testGame(); g.introT = 0; await wait(1500);
  g = await pick("shoot");
  const shoot = g.practice?.drill === "shoot" && g.players.length === 2 && g.ball.owner === g.controlled;
  g = await pick("freekick"); await wait(1200);
  const freekick = g.state === "setpiece" && (g.setPiece?.wall?.length || 0) >= 3;
  g = await pick("duel", 400); // 수비수가 9m 앞에서 달려오므로 오래 기다리면 이미 공을 뺏겼을 수 있다
  const duel = g.players.length === 3 && g.ball.owner === g.controlled;
  g = await pick("");
  const back = !g.practice && g.players.length === 22;
  return { shoot, freekick, duel, back };
})()
