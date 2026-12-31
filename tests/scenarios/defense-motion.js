// mode: manager
// 골키퍼 손과 수비수 발은 실제 관절의 세계 좌표로 검사한다.
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const keeper = g.players.find(p => p.role === "GK" && p.team === "home");
  const defender = g.players.find(p => p.team === "away" && p.role !== "GK");
  const pos = bone => bone.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 220 && !keeper.__skinned; i++) await new Promise(requestAnimationFrame);
  const k = g._figs.find(f => f.p === keeper), d = g._figs.find(f => f.p === defender);
  g.introT = 0;
  g.state = "play";
  for (const f of [k,d]) {
    Object.assign(f.p, { x: 0, y: 0, vx: 0, vy: 0, moving: 0, heading: -Math.PI/2,
      kickAnim: 0, tapT: 0, acceleration: 0, lean: 0, jockey: 0, jump: 0, dive: 0 });
    f.yaw = 0;
  }
  const draw = () => { g.time += .06; g._renderFrame(); };
  const sides = [1,-1], gloves = [];
  for (const f of g._figs) f.sk?.model.traverse(o => {
    if (o.name === "KeeperGlove") gloves.push(f.p.role);
  });
  Object.assign(g.ball, { x: 0, y: -8, z: .11, owner: null });
  k.ready = 1;
  draw();
  const stance = Math.min(...sides.map(side => pos(k.sk.bones.foot[side]).y));
  Object.assign(g.ball, { y: -.3, z: 1.05, owner: keeper });
  keeper.holding = true;
  k.ready = 0;
  draw();
  const grip = Math.max(...sides.map(side => {
    const center = new THREE.Vector3(0, .074, .029);
    k.sk.bones.wrist[side].localToWorld(center);
    return Math.abs(center.distanceTo(new THREE.Vector3(0,1.05,.3)) - .145);
  }));
  g.ball.owner = null;
  keeper.holding = false;
  let lift = Infinity, reach = Infinity, lowest = Infinity;
  for (const sign of sides) {
    let low;
    for (const z of [.15, 1.84]) {
      Object.assign(keeper, { dive: .38, diveDur: .63, diveDir: sign, diveHeight: z, diveReach: 1.42,
        jump: z > 1 ? .33 : 0, jumpTop: .71 });
      draw();
      const hand = pos(k.sk.bones.wrist[sign]);
      reach = Math.min(reach, sign*hand.x);
      if (z < 1) low = hand.y;
      else lift = Math.min(lift, hand.y-low);
      for (const side of sides) lowest = Math.min(lowest, pos(k.sk.bones.foot[side]).y);
    }
  }
  Object.assign(keeper, { dive: 0, jump: 0 });
  const feet = d.sk.bones.foot;
  let slide = 0, gap = Infinity;
  for (const [vx,vy] of [[3,0],[-3,0],[0,2.5]]) {
    const speed = Math.hypot(vx,vy), cycle = window.KickruArcadeData.gaitCycleLen(speed);
    Object.assign(defender, { vx, vy, moving: speed, jockey: 1 });
    for (const side of sides) {
      let start;
      for (const dist of [0, .10, .22, .25*cycle]) {
        Object.assign(defender, { x: vx*dist/speed, y: vy*dist/speed, gaitPhase: (side === 1 ? 0 : .5) + dist/cycle });
        draw();
        const ankle = pos(feet[side]);
        start ||= ankle;
        if (dist < .25) slide = Math.max(slide,ankle.distanceTo(start));
        gap = Math.min(gap,pos(feet[1]).x - pos(feet[-1]).x);
      }
    }
  }
  // 정면으로 올라오는 크로스를 잡고 착지한다. 낙하지점만 고정하고 점프와 캐치는 경기 코드에 맡긴다.
  const fn = window.__KICKRU_ARCADE__._testFn();
  g.speed = 1;
  Object.assign(keeper, { x: -51, y: 0, heading: 0, jump: 0, dive: 0 });
  k.yaw = Math.PI/2;
  k.ready = 1;
  Object.assign(g.ball, { x: -44.7, y: 0, z: 2.34, vx: -20, vy: 0, vz: 1.5, spin: 0, owner: null,
    lastTouch: defender, noPickup: 1, read: { p: keeper, x: -51, y: 0, z: 2.34, t: .31,
      wait: 0, need: 0, loose: true, save: true } });
  let raised = 0, caught = 0, drop = 0, prev = 0;
  for (let i = 0; i < 42; i++) {
    fn.update(1/60);
    if (!keeper.holding && i >= 12) {
      g._renderFrame();
      raised = Math.max(raised, Math.min(...sides.map(side => pos(k.sk.bones.wrist[side]).y)));
    }
    if (keeper.holding) {
      if (!caught) caught = g.ball.z;
      drop = Math.max(drop, prev - g.ball.z);
      prev = g.ball.z;
    }
  }
  const landed = keeper.holding && !keeper.jump && !keeper.highSave && Math.abs(g.ball.z-1.05) < .001;
  return { gloves: gloves.length === 4 && gloves.every(role => role === "GK"), stance, grip, lift, reach, lowest, slide, gap,
    raised, caught, drop, landed };
})()
