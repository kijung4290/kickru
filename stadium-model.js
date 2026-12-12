/* 실사 선수 모형 준비: GLB를 한 번만 받아 두고(경기마다 복제), 머리·머리카락을 잘게 나눠 다듬고,
   상의·반바지·얼굴·눈에 무늬를 입힐 UV를 만든다. window.KickruModel 로 쓴다. (화면 그리기는 stadium.js) */
(() => {
  "use strict";
  const scriptBase = new URL(".", document.currentScript.src);
  // 실사 선수 모형(GLB)은 한 번만 받아 파싱하고 경기마다 복제해 쓴다. 실패하면 다음 경기에서 다시 시도한다.
  let skinnedAsset = null;
  function loadSkinnedAsset() {
    if (!skinnedAsset) {
      skinnedAsset = new Promise((resolve, reject) =>
        new window.THREE.GLTFLoader().load(new URL("models/footballer.glb?v=3", scriptBase).href, resolve, undefined, reject));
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
    const headOf = (o) => { for (let n = o.parent; n; n = n.parent) if (/^Head_[ABC]$/.test(n.name)) return n; return null; };
    gltf.scene.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      if (o.material.name === "Eye") {
        if (!done.has(o.geometry)) done.set(o.geometry, eyeSurface(o.geometry));
        o.geometry = done.get(o.geometry);
        return;
      }
      if (!done.has(o.geometry)) {
        const name = o.material.name, head = headOf(o);
        let g = o.geometry.clone();
        g.deleteAttribute("normal");
        g = U.mergeVertices(g, 1e-4);
        // 얼굴과 머리카락은 로우폴리 각이 가장 눈에 띄므로 한 단계 잘게 나눠 둥글게 다듬는다.
        if ((name === "Skin" && head) || name === "Hair") g = subdivideSmooth(g, name === "Hair" ? 2 : 4);
        // 유니폼의 각진 어깨, 팔꿈치와 종아리를 다듬되 옷과 피부의 경계는 고정한다.
        if (name === "LightBrown" || name === "LightBlue" || (name === "Skin" && !head)) g = subdivideSmooth(g, 3);
        if (name === "Eyebrows") {
          g = subdivideSmooth(g, 2);
          const pos = g.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const t = Math.min(1, Math.max(0, (Math.abs(pos.getX(i)) - .02) / .047));
            pos.setY(i, 1.713 + (pos.getY(i) - 1.709) * (.83 - .47*t) + .004 * Math.sin(t * Math.PI));
          }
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
        if (name === "LightBrown" || name === "LightBlue" || name === "Hair") g = wrapAroundUV(g);
        if (name === "Skin" && head) {
          // 얼굴 무늬를 그릴 자리: 정면이 텍스처 가운데(u 0.5). 눈 높이는 같은 머리의 눈 메시로 잰다.
          g = wrapAroundUV(g, 0.5);
          let eye = null;
          head.traverse((m) => { if (m.isMesh && m.material.name === "Eye") eye = m; });
          g.computeBoundingBox();
          const y0 = g.boundingBox.min.y, span = g.boundingBox.max.y - y0;
          let eyeY = y0 + span * 0.55;
          let eyeX = 0.033, eyeW = 0.026;
          if (eye) {
            const eb = eye.geometry.boundingBox || (eye.geometry.computeBoundingBox(), eye.geometry.boundingBox);
            eyeY = (eb.min.y + eb.max.y) / 2;
            const half = (eb.max.x - eb.min.x) / 2;
            eyeW = Math.min(0.03, half * 0.62);
            eyeX = half - eyeW / 2;
          }
          const radius = (g.boundingBox.max.x - g.boundingBox.min.x) / 2;
          g.userData.face = { head: head.name, eyeV: (eyeY - y0) / span, span, eyeX, eyeW, radius };
        }
        done.set(o.geometry, g);
      }
      o.geometry = done.get(o.geometry);
    });
  }
  // 기존 머리 뼈에 맞춰 양쪽 눈을 눈꺼풀 곡선을 따르는 볼록한 면으로 만든다.
  function eyeSurface(source) {
    const T = window.THREE, g = new T.BufferGeometry();
    const points = [], uv = [], indices = [], weights = [], faces = [];
    const { skinIndex, skinWeight } = source.attributes;
    for (const side of [-1, 1]) {
      const start = points.length / 3;
      for (let i = 0; i <= 16; i++) {
        const u = i / 16, arch = Math.sin(Math.PI * u);
        for (let j = 0; j <= 4; j++) {
          const v = j / 4, lid = (v - .5) * (.12 + .88 * arch);
          points.push(side * (.023 + .035*u), 1.694 + .001*u + .014*lid,
            .159 - .009*u + .004*arch + .002*lid - .005*lid*lid);
          uv.push(u, .5 + lid);
          for (let k=0; k<4; k++) {
            indices.push(skinIndex.array[k]);
            weights.push(skinWeight.array[k]);
          }
          if (i && j) {
            const a = start + i*5 + j;
            if (side > 0) faces.push(a-6,a-1,a, a-6,a,a-5);
            else faces.push(a-6,a,a-1, a-6,a-5,a);
          }
        }
      }
    }
    g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(indices, 4));
    g.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
    g.setIndex(faces);
    g.computeVertexNormals();
    return g;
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

  window.KickruModel = { loadSkinnedAsset, prepareSkinnedAsset };
})();
