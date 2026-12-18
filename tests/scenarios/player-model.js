// mode: manager
// 모델 로딩 실패로 간소화된 인형만 보일 때도 경기 자체는 진행되므로 각 선수의 재질과 뼈대를 검사한다.
(async () => {
  const g = window.__KICKRU_ARCADE__._testGame();
  const start = performance.now();
  while (!g.players.every(p => p.__skinned) && performance.now() - start < 12000) {
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  g.introT = 0;
  g._renderFrame();
  const faces = new Set(), heights = new Set();
  let ready = 0;
  for (const p of g.players) {
    const rig = g._figs.find(f => f.p === p)?.sk;
    if (!rig || !rig.model.visible) continue;
    const heads = ["Head_A", "Head_B", "Head_C"].map(n => rig.model.getObjectByName(n)).filter(Boolean);
    if (heads.length !== 1) continue;
    const head = heads[0];
    heights.add(rig.model.scale.y);
    let skin = 0, hair = false;
    rig.model.traverseVisible(o => {
      if (!o.isSkinnedMesh || !o.skeleton.bones.includes(rig.bones.head)) return;
      const m = o.material;
      if (m.name === "PlayerSkin" && m.map?.image?.width === 2048 && m.normalMap?.image?.height === 2048 && m.roughnessMap && o.geometry.attributes.color) skin++;
      if (o.parent === head && m.name === "Hair" && o.geometry.attributes.position.count > 4000) hair = true;
    });
    if (skin === 3 && hair) { ready++; faces.add(head.name); }
  }
  // 멀리 보낼 때도 조작 선수는 정밀 모델을 사용하고, 다가오면 상대의 세부 형태가 복원되어야 한다.
  const other = g.players.find(p => p !== g.controlled && p.role !== "GK");
  const rig = g._figs.find(f => f.p === other).sk;
  const controlled = g._figs.find(f => f.p === g.controlled).sk;
  const count = () => rig.detail.reduce((n, d) => {
    const geo = d.mesh.geometry;
    return n + Math.min(geo.drawRange.count, geo.index?.count ?? geo.attributes.position.count);
  }, 0);
  g._cam = { eye: [0, 70, 70], at: [0, 0, 0], fov: 60 };
  g._renderFrame();
  const low = count(), switched = rig.far && !controlled.far;
  g._cam = { eye: [other.x, 1.6, 2-other.y], at: [other.x, 1.6, -other.y], fov: 32 };
  const period = 3.6 + other.slotIdx % 5 * .39;
  g.time = period * 5 + 1 - other.slotIdx * .73;
  g._renderFrame();
  const closed = rig.lids.length === 2 && rig.lids.every(o => o.morphTargetInfluences[0] > .99);
  g.time += .15;
  g._renderFrame();
  const blink = closed && rig.lids.every(o => o.morphTargetInfluences[0] === 0);
  const ratio = low / count();
  return { ready, variants: faces.size, heights: heights.size, blink, lod: switched && !rig.far, ratio };
})()
