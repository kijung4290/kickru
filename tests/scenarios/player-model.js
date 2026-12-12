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
  const faces = new Set();
  let ready = 0;
  for (const p of g.players) {
    const rig = g._figs.find(f => f.p === p)?.sk;
    if (!rig || !rig.model.visible) continue;
    const heads = ["Head_A", "Head_B", "Head_C"].map(n => rig.model.getObjectByName(n)).filter(Boolean);
    if (heads.length !== 1) continue;
    const head = heads[0];
    let skin = 0, hair = false;
    rig.model.traverseVisible(o => {
      if (!o.isSkinnedMesh || !o.skeleton.bones.includes(rig.bones.head)) return;
      const m = o.material;
      if (m.name === "PlayerSkin" && m.map?.image?.width === 2048 && m.normalMap?.image?.height === 2048) skin++;
      if (o.parent === head && m.name === "Hair" && o.geometry.attributes.position.count > 4000) hair = true;
    });
    if (skin === 3 && hair) { ready++; faces.add(head.name); }
  }
  return { ready, variants: faces.size };
})()
