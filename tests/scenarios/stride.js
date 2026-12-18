// mode: player
// 공이 없는 직선 주행을 재현한다. 착지 직후 실제 밑창 정점과 발목의 세계 좌표를 측정한다.
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const p = g.controlled;
  for (let i = 0; i < 180 && !p.__skinned; i++) await new Promise(requestAnimationFrame);
  const fig = g._figs.find(f => f.p === p), rig = fig.sk;
  let shoe;
  rig.model.traverse(o => { if (o.isSkinnedMesh && o.material.name === "White") shoe = o; });
  const point = new THREE.Vector3();
  const length = window.KickruArcadeData.gaitCycleLen;
  let previous = 0, drops = 0, slide = 0, height = 0, samples = 0;
  for (let i = 1; i <= 100; i++) {
    const v = i / 10, rate = v / length(v);
    if (rate < previous - 1e-6) drops++;
    previous = rate;
  }
  g.introT = 0;
  g.ball.owner = null;
  for (const v of [1.6, 3, 5.5, 8.5]) for (const side of [1, -1]) {
    const h = side * .67, dx = Math.cos(h), dy = Math.sin(h);
    fig.yaw = h + Math.PI / 2;
    Object.assign(p, { moving: v, heading: h, vx: dx*v, vy: dy*v, acceleration: 0, lean: 0, tapT: 0 });
    let start;
    for (const distance of [0, .15, .30]) {
      p.gaitPhase = (side === 1 ? .08 : .58) + distance / length(v);
      p.x = dx * distance;
      p.y = dy * distance;
      g.time += .15 / v;
      g._renderFrame();
      const ankle = rig.bones.foot[side].getWorldPosition(new THREE.Vector3());
      start ||= ankle;
      slide = Math.max(slide, ankle.distanceTo(start));
      let bottom = Infinity;
      const positions = shoe.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        shoe.applyBoneTransform(i, point.fromBufferAttribute(positions, i)).applyMatrix4(shoe.matrixWorld);
        if (point.distanceTo(ankle) < .26) bottom = Math.min(bottom, point.y);
      }
      height = Math.max(height, Math.abs(bottom));
      samples++;
    }
  }
  return { drops, slide, height, samples };
})()
