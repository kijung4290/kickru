// mode: manager
// 경계값을 넘는 회전과 걸음 박자는 짧은 쪽으로 이어지고, 다음 킥이 먼저 나오면 안 된다.
(() => {
  const a = window.__KICKRU_ARCADE__, g = a._testGame(), fn = a._testFn();
  const p = g.controlled;
  g.introT = 0;
  g.speed = 1;
  g.state = "play";
  // 실제 기록 경로를 거친다. 왼발 터치 직후 감아차기로 소유와 회전이 한꺼번에 바뀐다.
  g.replayBuf = [];
  for (let i = 0; i < 12; i++) {
    g.time += .055;
    Object.assign(p, { x: i*.4, y: .5*i, heading: i ? -Math.PI+.1 : Math.PI-.1,
      gaitPhase: i ? .04 : .96, kickAnim: i ? .32 : 0, kickDur: .32, kickType: i ? "finesse" : "pass",
      tapT: i ? 0 : .16, tapDur: .32, tapHit: .5, tapFoot: i ? -1 : 1,
      tapType: i ? "push" : "inside", tapStyle: i ? "push" : "infoot", tapVar: i ? 0 : -.25 });
    Object.assign(g.ball, { x: i*1.2, y: 0, z: .2+i*.4, owner: i ? null : p,
      vx: i ? 22 : 4, vy: 0, vz: i ? 6 : 0, spin: i ? 2 : 0, kickKind: i ? "finesse" : "pass" });
    fn.recordReplay();
  }
  if (!fn.startReplay("home")) throw new Error("리플레이 시작 실패");
  fn.update(.05);
  const mid = Math.max(Math.abs(p.x-.2), Math.abs(p.y-.25), Math.abs(g.ball.x-.6), Math.abs(g.ball.z-.4));
  const turn = Math.abs(Math.abs(p.heading)-Math.PI);
  const phase = Math.min(p.gaitPhase,1-p.gaitPhase);
  const waiting = p.kickAnim === 0;
  const touch = g.ball.owner === p && p.tapFoot === 1 && p.tapType === "inside" && p.tapStyle === "infoot"
    && p.tapVar === -.25 && Math.abs(p.tapT-.08) < .001 && g.ball.vx === 4 && !g.ball.spin;
  fn.update(.051);
  const kick = waiting && p.kickAnim > .3 && p.kickType === "finesse" && !g.ball.owner
    && !p.tapT && g.ball.kickKind === "finesse" && g.ball.vx === 22 && g.ball.spin === 2;
  fn.update(1.2);
  // 정기 기록과 같은 시각에 찬 슛은 한 장만 남아야 하고 공은 아직 발 앞에 있어야 한다.
  const shooter = g.ball.owner;
  fn.recordReplay();
  fn.shootBall(shooter, .7, true, false, .8);
  const hit = g.replayBuf[0];
  const contact = g.replayBuf.length === 1 && !hit.owner && hit.t === g.time &&
    Math.abs(Math.hypot(hit.ball[0]-shooter.x, hit.ball[1]-shooter.y) - .46) < .001 &&
    hit.players[g.players.indexOf(shooter)][window.KickruArcadeData.REPLAY_FIELDS.indexOf("kickAnim")] === shooter.kickDur;
  g.replayBuf = [];
  // 골라인 바로 앞에서 출발한 공이 골망에서 튕길 때까지 재생되며 점수는 한 번만 올라야 한다.
  const keeper = g.players.find(q => q.role === "GK" && q.team === "away");
  Object.assign(g.ball, { x: 37, y: 0, z: .11, vx: 20, vy: 0, vz: 0, spin: 0, owner: null,
    noPickup: 2, lastTouch: p, shot: null, read: { p: keeper, done: true } });
  for (let i = 0; i < 360 && g.state !== "replay"; i++) fn.update(1/60);
  let inside = false, netTime = 0;
  for (let i = 0; i < 300 && g.state === "replay"; i++) {
    fn.update(1/60);
    if (g.replay?.netHit) {
      inside ||= g.ball.x > 53;
      netTime = g.replay.frameTime - g.replay.netHit.t;
    }
  }
  const goal = inside && netTime > .25 && g.score.my === 1 && g.state === "play" && !g.replay;
  return { mid, turn, phase, kick, touch, contact, goal };
})()
