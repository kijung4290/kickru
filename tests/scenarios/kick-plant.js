// mode: player
// 타격 직후 몸이 이동해도 디딤발이 잔디에 머무는지 양발로 점검한다.
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  g.introT = 0;
  const p = g.controlled;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  for (let i = 0; i < 180 && !p.__skinned; i++) await frame();
  const fig = g._figs.find(f => f.p === p);
  const s = fig.sk;
  const pos = bone => bone.getWorldPosition(new THREE.Vector3());
  const start = p.x;
  const results = [];
  for (const kind of ["pass", "power"]) for (const sign of [1, -1]) {
    const foot = s.bones.foot[-sign];
    Object.assign(p, { foot: sign, heading: 0, x: start, kickType: kind,
      kickHigh: 0, kickAnim: 0.5, kickDur: 0.5, kickPower: 0.8, windup: 0 });
    fig.yaw = Math.PI / 2;
    g._renderFrame();
    const contact = pos(foot);
    let soleY = Infinity, gap = Infinity;
    const ball = new THREE.Vector3(p.x + 0.46, 0.11, -p.y);
    const v = new THREE.Vector3();
    s.model.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const attr = mesh.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        mesh.applyBoneTransform(i, v.fromBufferAttribute(attr, i)).applyMatrix4(mesh.matrixWorld);
        gap = Math.min(gap, v.distanceTo(ball) - 0.11);
        if (Math.abs(v.z - contact.z) < 0.08 && Math.abs(v.x - contact.x) < 0.16) soleY = Math.min(soleY, v.y);
      }
    });
    p.x += 0.1;
    p.kickAnim = 0.4;
    g._renderFrame();
    const after = pos(foot);
    const head = s.bones.head.getWorldQuaternion(new THREE.Quaternion());
    g._renderFrame();
    const drift = head.angleTo(s.bones.head.getWorldQuaternion(new THREE.Quaternion()));
    p.kickAnim = 0.01;
    g._renderFrame();
    results.push({ slide: contact.distanceTo(after), drift, end: fig.wLeg, soleY, gap });
    p.kickAnim = 0;
    g._renderFrame();
  }
  const max = key => Math.max(...results.map(r => Math.abs(r[key])));
  return { slide: max("slide"), height: max("soleY"), gap: max("gap"), drift: max("drift"), end: max("end") };
})()
