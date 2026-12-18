/* 선수 모델과 동작을 한 번만 불러오고 유니폼·축구화 좌표를 준비한다. */
(() => {
  "use strict";
  const scriptBase = new URL(".", document.currentScript.src);
  // 실사 선수 모형(GLB)은 한 번만 받아 파싱하고 경기마다 복제해 쓴다. 실패하면 다음 경기에서 다시 시도한다.
  let skinnedAsset = null;
  function loadSkinnedAsset() {
    if (!skinnedAsset) {
      skinnedAsset = new Promise((resolve, reject) =>
        new window.THREE.GLTFLoader().load(new URL("models/footballer.glb?v=5", scriptBase).href, resolve, undefined, reject));
      skinnedAsset.catch(() => { skinnedAsset = null; });
    }
    return skinnedAsset;
  }
  // 실사 모형 다듬기(파일당 한 번): 로우폴리의 각진 면을 부드러운 음영으로 바꾸고,
  // 상의·반바지에는 무늬를 입힐 수 있게 몸을 둘러 감는 UV를 만든다 (원본 UV는 한 점에 몰려 있음).
  function prepareSkinnedAsset(gltf) {
    if (gltf.userData.kickruPrepared) return;
    gltf.userData.kickruPrepared = true;
    const U = window.THREE.BufferGeometryUtils;
    const done = new Map();
    gltf.scene.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      // 인체와 헤어의 원본 UV·노멀·관절 가중치를 유지한다.
      const name = o.material.name;
      if (name === "Eye" || (name === "PlayerSkin" && o.parent.name.startsWith("Head_"))) {
        addBlink(o, name === "Eye");
      }
      if (name === "PlayerSkin" && !done.has(o.geometry)) {
        shapeLimbs(o);
        done.set(o.geometry, o.geometry);
      }
      if (!["LightBrown", "LightBlue", "Red_Dark", "White"].includes(name)) return;
      if (!done.has(o.geometry)) {
        let g = o.geometry.clone();
        g.deleteAttribute("normal");
        g = U.mergeVertices(g, 1e-4);
        if (name === "LightBrown" || name === "LightBlue") {
          // 원거리에서는 세분하기 전의 옷을 사용한다. 인쇄 위치와 체형은 두 단계에 똑같이 적용한다.
          const near = subdivideSmooth(g, 3);
          for (const cloth of [g, near]) {
            tailor(cloth, name === "LightBrown");
            cloth.computeVertexNormals();
          }
          const detailed = wrapAroundUV(near);
          distant.set(detailed, wrapAroundUV(g));
          done.set(o.geometry, detailed);
          o.geometry = detailed;
          return;
        }
        if (name === "Red_Dark") {
          // 양쪽 축구화의 앞뒤 방향과 윗면을 같은 좌표계로 펼친다.
          const { position: pos, uv } = g.attributes;
          for (let i = 0; i < pos.count; i++) {
            const angle = Math.atan2(Math.abs(pos.getX(i)) - .126, pos.getY(i) - .034);
            uv.setXY(i, pos.getZ(i) / .287, .5 + angle / Math.PI);
          }
        }
        g.computeVertexNormals();
        done.set(o.geometry, g);
      }
      o.geometry = done.get(o.geometry);
    });
  }
  // 옷감에 실제 굴곡을 만들어 빛과 관절이 움직일 때 주름의 음영도 바뀌게 한다.
  function tailor(g, shirt) {
    const pos = g.attributes.position;
    const smooth = window.THREE.MathUtils.smoothstep;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const u = Math.abs(x), a = Math.atan2(x, z - .057);
      if (shirt) {
        const collar = smooth(y, 1.505, 1.545) * (1 - smooth(u, .07, .105));
        const chest = smooth(y, 1.16, 1.39) * (1 - smooth(y, 1.44, 1.55));
        const waist = smooth(y, 1.019, 1.09) * (1 - smooth(y, 1.15, 1.34));
        const tension = Math.sin(78*y + 4*Math.sin(a*2) + 1.2*Math.cos(5*a));
        const fold = waist * (.007*tension + .003*Math.sin(123*y + 6*a));
        const sleeve = smooth(u, .16, .23);
        const cuff = .004 * sleeve * Math.sin(159*u + 26*z);
        pos.setXYZ(i, x*(1 + chest*.052 + .074*waist - .16*collar) + fold*Math.sin(a),
          y + (y - 1.432)*sleeve*.06 + cuff,
          z + (z-.057)*(.10*chest + .095*sleeve + .09*waist - .14*collar) + fold*Math.cos(a) + cuff);
      } else {
        const hem = 1 - smooth(y, .665, .88);
        const theta = Math.atan2(u - .107, z - .054);
        const fold = .0035 * Math.sin(7*theta + 11*y) + .002 * Math.sin(55*y - 4*theta);
        pos.setXYZ(i, x + Math.sign(x)*hem*((u-.107)*.08 + fold*Math.sin(theta)),
          y + hem*(.037 + .004*Math.sin(3*theta)), z + hem*((z-.054)*.085 + fold*Math.cos(theta)));
      }
    }
  }

  // 눈의 위아래 가장자리를 같은 곡선으로 모은다. 얼굴과 안구에 같은 변형을 준다.
  function addBlink(mesh, eye) {
    const g = mesh.geometry, p = g.attributes.position, close = p.clone();
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
      const line = 1.709 - .04*(x-.03);
      const amount = eye ? 1 : window.THREE.MathUtils.smoothstep(z, .11, .125)
        * (1 - window.THREE.MathUtils.smoothstep(Math.abs(x-.031), .013, .022))
        * (1 - window.THREE.MathUtils.smoothstep(Math.abs(y-line), .005, .015));
      close.setY(i, y + amount*(line-y));
      close.setZ(i, z + amount*(eye ? -.002 : .0006));
    }
    g.morphAttributes.position = [close];
    mesh.updateMorphTargets();
  }

  // 원거리용 삼각형 목록은 같은 모델끼리 공유한다. 위치·UV·뼈 가중치는 원본을 참조한다.
  const distant = new WeakMap();
  function distantGeometry(mesh, kind) {
    const g = mesh.geometry;
    if (distant.has(g)) return distant.get(g);
    const T = window.THREE, far = new T.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) far.setAttribute(name, attr);
    far.morphAttributes = g.morphAttributes;
    if (kind === "Hair") {
      // 잔머리는 생략하고 두피 표면만 그린다.
      far.setIndex(g.index);
      far.setDrawRange(0, mesh.userData.scalpIndices || g.index.count);
    } else {
      const p = g.attributes.position, cells = new Map(), refs = [], triangles = [];
      const size = mesh.parent.name.startsWith("Head_") ? .008 : .012;
      for (let i = 0; i < p.count; i++) {
        const key = Math.round(p.getX(i)/size) + "," + Math.round(p.getY(i)/size) + "," + Math.round(p.getZ(i)/size);
        if (!cells.has(key)) cells.set(key, i);
        refs.push(cells.get(key));
      }
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const a = refs[idx[i]], b = refs[idx[i+1]], c = refs[idx[i+2]];
        if (a !== b && b !== c && c !== a) triangles.push(a, b, c);
      }
      far.setIndex(triangles);
    }
    distant.set(g, far);
    return far;
  }

  // 손가락이 손목에 통째로 묶인 모형이다. 원래 자세에서 손바닥 안쪽으로
  // 손끝을 말고 종아리는 양말 안에 맞춘다. 얼굴과 관절 가중치는 그대로 둔다.
  function shapeLimbs(mesh) {
    const T = window.THREE;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    const v = new T.Vector3();
    let changed = false;
    mesh.skeleton.bones.forEach((bone, index) => {
      const hand = /^Wrist[LR]$/.test(bone.name);
      if (!hand && !/^LowerLeg[LR]$/.test(bone.name)) return;
      const local = mesh.skeleton.boneInverses[index].clone().multiply(mesh.bindMatrix);
      const bind = local.clone().invert();
      for (let i = 0; i < position.count; i++) {
        let weight = 0;
        for (let j = 0; j < 4; j++) {
          if (skinIndex.array[4*i+j] === index) weight += skinWeight.array[4*i+j];
        }
        if (weight < .01) continue;
        v.fromBufferAttribute(position, i).applyMatrix4(local);
        if (hand) {
          if (v.y <= .045) continue;
          const curl = T.MathUtils.smoothstep(v.y, .085, .205) * weight;
          v.x *= 1 - .41 * T.MathUtils.smoothstep(v.y, .045, .16) * weight;
          v.y -= .047 * curl * curl;
          v.z -= .048 * curl;
        } else {
          if (v.y <= .035) continue;
          const radius = Math.hypot(v.x, v.z);
          const fit = Math.min(1, .049 / Math.max(.001, radius));
          const scale = 1 + (fit - 1) * T.MathUtils.smoothstep(v.y, .035, .093);
          v.x *= scale;
          v.z *= scale;
        }
        v.applyMatrix4(bind);
        position.setXYZ(i, v.x, v.y, v.z);
        changed = true;
      }
    });
    if (changed) mesh.geometry.computeVertexNormals();
  }
  // 한 단계 세분(삼각형 하나 → 넷) + Taubin 다듬기. 가장자리(목 구멍 등 열린 테두리)는 움직이지 않아
  // 몸과의 이음매가 벌어지지 않는다. 뼈 가중치는 두 끝점의 값을 섞어 상위 넷만 남긴다.
  function subdivideSmooth(geometry, iterations = 3) {
    const T = window.THREE;
    const pos = geometry.attributes.position, si = geometry.attributes.skinIndex, sw = geometry.attributes.skinWeight;
    const index = geometry.index ? Array.from(geometry.index.array) : [...Array(pos.count).keys()];
    const P = [], SI = [], SW = [];
    for (let i = 0; i < pos.count; i++) {
      P.push([pos.getX(i), pos.getY(i), pos.getZ(i)]);
      SI.push([si.getX(i), si.getY(i), si.getZ(i), si.getW(i)]);
      SW.push([sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)]);
    }
    const edgeUse = new Map(), mids = new Map();
    const key = (a, b) => (a < b ? a + "_" + b : b + "_" + a);
    for (let t = 0; t < index.length; t += 3) for (const [a, b] of [[index[t], index[t + 1]], [index[t + 1], index[t + 2]], [index[t + 2], index[t]]]) edgeUse.set(key(a, b), (edgeUse.get(key(a, b)) || 0) + 1);
    const mid = (a, b) => {
      const k = key(a, b);
      if (mids.has(k)) return mids.get(k);
      const w = new Map();
      for (const v of [a, b]) for (let j = 0; j < 4; j++) if (SW[v][j] > 0) w.set(SI[v][j], (w.get(SI[v][j]) || 0) + SW[v][j] / 2);
      const top = [...w.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
      const sum = top.reduce((acc, e) => acc + e[1], 0) || 1;
      P.push([(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2, (P[a][2] + P[b][2]) / 2]);
      SI.push([0, 1, 2, 3].map((j) => (top[j] ? top[j][0] : 0)));
      SW.push([0, 1, 2, 3].map((j) => (top[j] ? top[j][1] / sum : 0)));
      mids.set(k, P.length - 1);
      return P.length - 1;
    };
    const tris = [];
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      tris.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    // 열린 테두리 점은 고정
    const fixed = new Set();
    for (const [k, n] of edgeUse) if (n === 1) { const [a, b] = k.split("_").map(Number); fixed.add(a); fixed.add(b); fixed.add(mids.get(k)); }
    const nb = P.map(() => new Set());
    for (let t = 0; t < tris.length; t += 3) for (const [a, b] of [[tris[t], tris[t + 1]], [tris[t + 1], tris[t + 2]], [tris[t + 2], tris[t]]]) { nb[a].add(b); nb[b].add(a); }
    for (let it = 0; it < iterations; it++) {
      for (const lambda of [0.5, -0.53]) {
        const next = P.map((p, i) => {
          if (fixed.has(i) || !nb[i].size) return p;
          let x = 0, y = 0, z = 0;
          for (const j of nb[i]) { x += P[j][0]; y += P[j][1]; z += P[j][2]; }
          const n = nb[i].size;
          return [p[0] + lambda * (x / n - p[0]), p[1] + lambda * (y / n - p[1]), p[2] + lambda * (z / n - p[2])];
        });
        for (let i = 0; i < P.length; i++) P[i] = next[i];
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(P.flat(), 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(P.length * 2), 2));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(SI.flat(), 4));
    g.setAttribute("skinWeight", new T.Float32BufferAttribute(SW.flat(), 4));
    g.setIndex(tris);
    return g;
  }
  // 몸 둘레 각도 → u (정면 = 0, 오른쪽으로 갈수록 커짐), 높이 → v (아래 0 · 위 1).
  // 뒤쪽 이음매를 가로지르는 삼각형은 u에 1을 더해 텍스처 반복으로 이어 준다.
  function wrapAroundUV(geometry, front = 0) {
    const g = geometry.toNonIndexed();
    const pos = g.attributes.position;
    g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, span = g.boundingBox.max.y - y0 || 1;
    // 몸통 중심(메시는 원점보다 앞쪽에 있다)을 기준으로 둘레 각도를 잰다.
    const cx = (g.boundingBox.min.x + g.boundingBox.max.x) / 2, cz = (g.boundingBox.min.z + g.boundingBox.max.z) / 2;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (Math.atan2(pos.getX(i) - cx, pos.getZ(i) - cz) / (Math.PI * 2) + 1 + front) % 1;
      uv[i * 2 + 1] = (pos.getY(i) - y0) / span;
    }
    for (let i = 0; i < pos.count; i += 3) {
      const a = uv[i * 2], b = uv[i * 2 + 2], c = uv[i * 2 + 4];
      if (Math.max(a, b, c) - Math.min(a, b, c) > 0.5) for (let k = 0; k < 3; k++) if (uv[(i + k) * 2] < 0.5) uv[(i + k) * 2] += 1;
    }
    g.setAttribute("uv", new window.THREE.BufferAttribute(uv, 2));
    return g;
  }

  window.KickruModel = { loadSkinnedAsset, prepareSkinnedAsset, distantGeometry };
})();
