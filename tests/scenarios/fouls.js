// mode: manager
// 반칙: 카드·어드밴티지가 나오는지, 경고를 이미 받은 선수가 다시 경고를 받으면 퇴장되는지
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame(), F = window.__KICKRU_ARCADE__._testFn();
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) await frame(); };
  g.introT = 0; await wait(1500);
  const dir = g.sideSign || 1;
  let cards = 0, advantages = 0, sentOffAfterTwoYellows = false;
  for (let i = 0; i < 10; i++) {
    if (g.state !== "play") await wait(3500);
    const away = g.players.filter((p) => p.team === "away"), home = g.players.filter((p) => p.team === "home");
    const carrier = away.find((p) => p.role === "ATT"), mate = away.find((p) => p.role === "MID");
    const fouler = home.filter((p) => p.role === "DEF")[i % 2];
    if (!carrier || !fouler) break;
    if (i >= 6) fouler.yellow = 1; // 뒤쪽 시도: 이미 경고 한 장
    Object.assign(carrier, { x: -dir * 15, y: 5, vx: -dir * 5, vy: 0, heading: dir > 0 ? Math.PI : 0, stun: 0, fall: 0 });
    Object.assign(mate, { x: -dir * 12, y: 8 });
    Object.assign(fouler, { x: -dir * 14, y: 5.5 });
    g.ball.owner = carrier;
    const before = g.events.length;
    // 누적 경고 시도는 카드가 꼭 나오게 난수를 고정한다 (운에 따라 실패하지 않게)
    const random = Math.random;
    if (i >= 6) Math.random = () => 0.2;
    try { F.commitFoul(fouler, carrier, true); } finally { Math.random = random; }
    await wait(60);
    const ev = g.events.slice(before).map((e) => e.text).join(" ");
    if (g.advantage) advantages++;
    if (/경고!|퇴장!/.test(ev)) cards++;
    if (i >= 6 && /퇴장!/.test(ev) && fouler.sentOff) { sentOffAfterTwoYellows = true; break; }
    await wait(3200);
  }
  return { cards, advantages, sentOffAfterTwoYellows };
})()
