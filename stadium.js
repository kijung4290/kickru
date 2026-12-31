/* The simulation uses x along the goal lines' normal and y toward the far touchline.
   In the stadium these map to Three.js x and -z. All distances are metres. */
(() => {
  "use strict";
  const scriptBase = new URL(".", document.currentScript.src);
  const TEST_MODE = !!window.__KR_TEST__; // 자동 점검(tests/run.mjs)이 켜 둔다
  // 실사 모형 준비(불러오기·다듬기·UV)는 stadium-model.js에 있다.
  const { loadSkinnedAsset, prepareSkinnedAsset, distantGeometry } = window.KickruModel;
  function create(canvas, game) {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    // 중계 화면 같은 색감: 밝은 곳은 부드럽게 눌러 주고 잔디 채도는 살린다.
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    const scene = new T.Scene();
    scene.background = new T.Color(0xbacbd6);
    scene.fog = new T.FogExp2(0xb2c4cd, 0.0028);
    const camera = new T.PerspectiveCamera(39, 1, 0.2, 310);
    const hemi = new T.HemisphereLight(0xfff6ea, 0x6f8a6a, 1.55);
    scene.add(hemi);
    // 반대편에서 비추는 약한 역광이 선수 윤곽을 살린다.
    const rim = new T.DirectionalLight(0xcfe3ff, 0.75);
    rim.position.set(40, 30, -45);
    scene.add(rim);
    const sun = new T.DirectionalLight(0xffe5bd, 2.6);
    sun.position.set(-36, 57, 29);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -72, right: 72, top: 60, bottom: -60, far: 160 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = .022;
    sun.shadow.bias = -.00012;
    scene.add(sun);

    const resources = new Set();
    const own = r => (resources.add(r), r);
    const paint = color => own(new T.MeshStandardMaterial({ color, roughness: 0.88 }));
    const basic = opts => own(new T.MeshBasicMaterial(opts));
    const box = own(new T.BoxGeometry());
    const plane = own(new T.PlaneGeometry());
    const sphere = own(new T.SphereGeometry(1, 14, 10));
    function mesh(geometry, material, x, y, z, w, h, d, parent = scene) {
      const object = new T.Mesh(geometry, material);
      object.position.set(x, y, z);
      object.scale.set(w, h, d);
      parent.add(object);
      return object;
    }
    function texture(width, height, draw) {
      const surface = document.createElement("canvas");
      surface.width = width;
      surface.height = height;
      draw(surface.getContext("2d"), width, height);
      const result = own(new T.CanvasTexture(surface));
      result.colorSpace = T.SRGBColorSpace;
      result.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return result;
    }

    // Paint in pitch coordinates so the touchlines, nets and simulation agree.
    const turf = texture(3072, 2048, (ctx, w, h) => {
      const pixels = ctx.createImageData(w, h);
      // 세로 줄무늬 + 약한 가로 잔디 깎기 무늬, 골문 앞·센터의 닳은 자국을 함께 칠한다.
      const wear = (mx, my, cx, cy, rx, ry) => Math.exp(-(((mx - cx) / rx) ** 2 + ((my - cy) / ry) ** 2));
      // 픽셀이 630만 개라 열마다 같은 값(줄무늬·열 좌표)은 미리 계산해 둔다.
      const colX = new Float32Array(w), colStripe = new Float32Array(w);
      for (let x = 0; x < w; x++) {
        colX[x] = x / w * 120 - 60;
        colStripe[x] = Math.floor((colX[x] + 52.5) / 5.25) % 2 === 0 ? 1.06 : 0.94;
      }
      for (let y = 0; y < h; y++) {
        const my = y / h * 80 - 40;
        const cross = Math.floor((my + 34) / 6.8) % 2 === 0 ? 1.018 : 0.982;
        const wave = Math.sin(my * 0.17) * 2;
        const nearGoalRow = Math.abs(my) < 11, nearSpotRow = Math.abs(my) < 6;
        for (let x = 0; x < w; x++) {
          const mx = colX[x];
          const patch = Math.sin(mx * 0.21 + wave) * 0.03;
          const grain = colStripe[x] * cross + patch + (Math.random() - .5) * .23;
          // 닳은 자국은 골문 앞과 센터 근처에서만 계산한다.
          let worn = 0;
          if (nearGoalRow && Math.abs(mx) > 40) {
            const s = Math.sign(mx);
            worn = Math.min(0.4, wear(mx, my, s * 49.5, 0, 4, 4.5) + wear(mx, my, s * 50.5, 0, 1.6, 3.6) * 0.6);
          } else if (nearSpotRow && Math.abs(mx) < 6) {
            worn = wear(mx, my, 0, 0, 2.5, 2.5) * 0.12;
          }
          const i = (y * w + x) * 4;
          pixels.data[i] = (53 + worn * 47) * grain;
          pixels.data[i+1] = (112 - worn * 19) * grain;
          pixels.data[i+2] = (54 + worn * 12) * grain;
          pixels.data[i+3] = 255;
        }
      }
      ctx.putImageData(pixels, 0, 0);
      ctx.translate(w / 2, h / 2);
      ctx.scale(w / 120, h / 80);
      ctx.strokeStyle = "#f1f3e6";
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 0.14;
      ctx.strokeRect(-52.5, -34, 105, 68);
      function arc(x,y,r,start,end) {
        ctx.beginPath(); ctx.arc(x,y,r,start,end); ctx.stroke();
      }
      function spot(x) {
        ctx.beginPath(); ctx.arc(x,0,0.17,0,Math.PI*2); ctx.fill();
      }
      ctx.beginPath(); ctx.moveTo(0,-34); ctx.lineTo(0,34); ctx.stroke();
      arc(0,0,9.15,0,Math.PI*2);
      spot(0);
      for (const dir of [-1,1]) {
        ctx.save(); ctx.scale(dir,1);
        ctx.strokeRect(36,-20.16,16.5,40.32);
        ctx.strokeRect(47,-9.16,5.5,18.32);
        spot(41.5);
        const a = Math.acos(5.5/9.15);
        arc(41.5,0,9.15, Math.PI-a, Math.PI+a);
        arc(52.5,-34,1,Math.PI/2,Math.PI);
        arc(52.5,34,1,Math.PI,1.5*Math.PI);
        ctx.restore();
      }
    });
    const grass = paint(0xffffff);
    grass.map = turf;
    // 경기장 도색과 별도로 2m마다 잎의 방향과 명암이 반복되는 미세 요철을 더한다.
    const blades = texture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#a0a0a0"; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 25000; i++) {
        const x = Math.random()*w, y = Math.random()*h;
        const light = 55 + Math.floor(195*Math.random());
        ctx.strokeStyle = "rgb(" + light + "," + light + "," + light + ")";
        ctx.lineWidth = .7 + Math.random()*1.6;
        ctx.beginPath(); ctx.moveTo(x, y);
        ctx.lineTo(x + (Math.random()-.45)*9, y + Math.random()*8);
        ctx.stroke();
      }
    });
    blades.wrapS = blades.wrapT = T.RepeatWrapping;
    blades.colorSpace = T.NoColorSpace;
    blades.repeat.set(60, 40);
    grass.bumpMap = grass.aoMap = blades;
    grass.aoMapIntensity = .55;
    grass.bumpScale = .002;
    const pitch = mesh(plane, grass, 0,0,0,120,80,1);
    pitch.rotation.x = -Math.PI/2;
    pitch.receiveShadow = true;

    const steel = paint(0x333f47), fascia = paint(0x52606a);
    const boards = texture(1024,64,(ctx,w,h) => {
      ctx.fillStyle="#102c36"; ctx.fillRect(0,0,w,h);
      ctx.fillStyle="#a9ebd8"; ctx.font="italic bold 41px Arial";
      for(let i=0;i<4;i++) ctx.fillText("KICKRU", i*256+42,48);
    });
    const crowdMap = own(new T.TextureLoader().load(new URL("match-crowd.webp",scriptBase).href));
    crowdMap.colorSpace = T.SRGBColorSpace;
    crowdMap.wrapS = T.RepeatWrapping;
    crowdMap.repeat.x = 4;
    const tiers = basic({map:crowdMap, color:0x9faeba,side:T.DoubleSide});
    const ads = basic({map:boards});
    const lamp = basic({color:0xfff9d8});
    const stands = [];
    for (let side=0;side<4;side++) {
      const end = side % 2 === 1;
      const length = end ? 83 : 125;
      const edge = end ? 58 : 39;
      const group = new T.Group();
      group.rotation.y=side*Math.PI/2;
      scene.add(group);
      stands.push(group);
      mesh(box,steel,0,1,-edge-1,length,2,2,group);
      for(let i=0;i<4;i++) mesh(plane,ads, length*((i+0.5)/4-0.5),0.72,-edge+0.1,length/4,1.35,1,group);
      for(const [level,rise,depth] of [[1.7,8,10],[11,9,10]]) {
        const offset = level<2 ? 0 : 11;
        const row = mesh(plane,tiers,0,level+rise/2,-edge-1-offset-depth/2,length+offset*1.4,Math.hypot(rise,depth),1,group);
        row.rotation.x=-Math.atan2(depth,rise);
        mesh(box,fascia,0,level-0.25,-edge-1-offset,length+offset*1.4,0.55,1,group);
      }
      mesh(box,steel,0,21,-edge-14,length+25,0.7,15,group);
      for(let i=-4;i<=4;i++) {
        mesh(box,fascia,i*length/9,15,-edge-20,0.26,12,0.26,group);
        mesh(box,lamp,i*length/9,20.55,-edge-7,3.1,0.16,0.5,group);
      }
    }

    const white = paint(0xe8eae4);
    const nets = [];
    for (const dir of [-1,1]) {
      const x = dir*52.5, back = x+dir*1.85;
      for(const z of [-3.66,3.66]) {
        mesh(box,white,x,1.22,z,.115,2.44,.115);
        mesh(box,white,(x+back)/2,2.44,z,1.85,.075,.075);
      }
      mesh(box,white,x,2.44,0,.115,.115,7.44);
      const vertices=[];
      function cord(x1,y1,z1,x2,y2,z2){ vertices.push(x1,y1,z1,x2,y2,z2); }
      for (let i=0;i<=37;i++){
        const z=-3.66+i*7.32/37;
        cord(back,0,z,back,2.44,z); cord(back,2.44,z,x,2.44,z);
      }
      for(let i=0;i<=12;i++){
        const y=i*2.44/12;
        cord(back,y,-3.66,back,y,3.66);
        for(const z of [-3.66,3.66]) cord(back,y,z,x,y,z);
      }
      for(let i=0;i<=9;i++){
        const gx=x+dir*1.85*i/9;
        cord(gx,2.44,-3.66,gx,2.44,3.66);
        for(const z of [-3.66,3.66]) cord(gx,0,z,gx,2.44,z);
      }
      const net=own(new T.BufferGeometry());
      net.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
      net.attributes.position.setUsage(T.DynamicDrawUsage);
      scene.add(new T.LineSegments(net,own(new T.LineBasicMaterial({color:0xe8eee6,transparent:true,opacity:0.5}))));
      nets.push({ dir, geometry: net, base: Float32Array.from(vertices), moved: false });
    }

    // 코너 깃발: 바람에 흔들린다.
    const flags = [];
    const poleGeo = own(new T.CylinderGeometry(0.025,0.025,1.5,6));
    const flagMat = own(new T.MeshStandardMaterial({ color: 0xfacc15, side: T.DoubleSide, roughness: 0.7 }));
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      const pole = new T.Mesh(poleGeo, white);
      pole.position.set(sx*52.5, 0.75, sz*34);
      scene.add(pole);
      const pivot = new T.Group();
      pivot.position.set(sx*52.5, 1.32, sz*34);
      const cloth = new T.Mesh(plane, flagMat);
      cloth.scale.set(0.45, 0.32, 1);
      cloth.position.x = 0.23;
      pivot.add(cloth);
      scene.add(pivot);
      flags.push(pivot);
    }
    // 조명탑: 네 귀퉁이에 높은 기둥과 조명판.
    // 조명판 18칸을 한 장의 그림으로 그려 그리기 횟수를 줄인다.
    const lightPanel = basic({ map: texture(256, 128, (c) => {
      c.fillStyle = "#3b4650"; c.fillRect(0, 0, 256, 128);
      for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) {
        const x = 8 + k * 41, y = 8 + r * 40;
        const g = c.createRadialGradient(x + 17, y + 16, 2, x + 17, y + 16, 22);
        g.addColorStop(0, "#ffffff"); g.addColorStop(1, "#fff4c8");
        c.fillStyle = g; c.fillRect(x, y, 34, 32);
      }
    }) });
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      const tower = new T.Group();
      tower.position.set(sx*66, 0, sz*50);
      scene.add(tower);
      mesh(box, steel, 0, 19, 0, 1, 38, 1, tower);
      const head = new T.Group();
      head.position.set(0, 38.5, 0);
      tower.add(head);
      tower.updateMatrixWorld(true);
      head.lookAt(0, 8, 0); // 조명판이 경기장 가운데를 비추게 한다.
      mesh(plane, lightPanel, 0, 0, 0.26, 8, 4.2, 1, head);
    }

    // 사실적인 선수 모형: 부위마다 곡면(선반 회전체·캡슐)을 겹쳐 이음매 없이 보이게 하고,
    // 같은 모양·재질끼리 InstancedMesh로 묶어 선수 수와 상관없이 약 30번만 그린다. 관절 구조는 애니메이션과 그대로 맞춘다.
    const lathe = (pts, seg = 14, phiStart = 0, phiLength = Math.PI * 2) => own(new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), seg, phiStart, phiLength));
    const capsule = (r, l, seg = 10) => own(new T.CapsuleGeometry(r, l, 3, seg));
    // 몸통: 엉덩이 → 허리 → 가슴 → 어깨 → 목둘레 (앞뒤로 눌러 납작하게 쓴다)
    const torsoGeo = lathe([[.001,-.01],[.152,0],[.148,.09],[.146,.15],[.162,.25],[.185,.35],[.196,.41],[.19,.46],[.15,.495],[.08,.515],[.06,.52],[.001,.522]], 18);
    const shortsGeo = lathe([[.001,-.135],[.158,-.125],[.172,-.05],[.163,.04],[.153,.1],[.001,.1]], 16);
    // 머리: 턱이 좁고 정수리가 둥근 옆모습을 돌려 만든다 (가운데가 목 관절 위 0.148m)
    const headGeo = lathe([[.001,-.125],[.04,-.123],[.068,-.104],[.085,-.068],[.096,-.02],[.102,.03],[.101,.07],[.088,.108],[.06,.134],[.001,.146]], 18);
    // 종아리 근육이 불룩한 양말, 아래로 갈수록 가는 허벅지
    const sockGeo = lathe([[.038,-.375],[.042,-.34],[.055,-.25],[.061,-.17],[.058,-.1],[.052,-.03],[.05,0]], 16);
    const thighGeo = lathe([[.05,-.36],[.058,-.3],[.068,-.2],[.076,-.1],[.08,-.03],[.075,0]], 16);
    const sleeveGeo = capsule(.058, .07);
    const upperArmGeo = capsule(.045, .15);
    const forearmGeo = lathe([[.001,-.195],[.032,-.19],[.036,-.15],[.043,-.08],[.044,-.03],[.04,0]], 14);
    const bootGeo = capsule(.046, .13);
    // 머리카락 두 조각 (점은 아래→위 순서라야 면이 바깥을 본다):
    // 정수리 덮개는 이마 선(눈 위 약 5cm)부터 위를 360° 덮고, 뒤·옆 조각은 얼굴 쪽 120°를 비워 둔 채 뒤통수와 옆머리를 덮는다.
    const hairTop = (g, lift) => lathe([[.104 + g,.068],[.1 + g,.092],[.09 + g,.113 + lift * .5],[.066 + g,.138 + lift * .8],[.001,.148 + lift]], 16);
    const hairBack = (g, low) => lathe([[.086 + g, low],[.1 + g,-.02],[.106 + g,.02],[.105 + g,.06],[.101 + g,.085]], 12, Math.PI - 2.1, 4.2);
    // 0 보통 · 1 짧게 깎은 머리 · 2 볼륨 있는 머리 · 3 뒤로 기른 머리
    const hairGeos = [[hairTop(.008,.012), hairBack(.006,-.06)], [hairTop(.003,.004), hairBack(.002,-.05)], [hairTop(.02,.045), hairBack(.016,-.06)], [hairTop(.009,.014), hairBack(.01,-.13)]];
    const torus = own(new T.TorusGeometry(1, 0.16, 6, 14));
    const neckGeo = capsule(.056, .045);
    const shortsLegGeo = capsule(.088, .09);
    const parts = new Map();
    let building = null; // 지금 만드는 선수
    function joint(parent,x,y,z) {
      const node=new T.Object3D();
      node.position.set(x,y,z); parent.add(node); return node;
    }
    function part(parent,geometry,color,x,y,z,w,h,d,material=fabric) {
      const node=joint(parent,x,y,z);
      node.scale.set(w,h,d);
      const key = geometry.uuid + material.uuid;
      if(!parts.has(key)) parts.set(key,{geometry,material,entries:[]});
      parts.get(key).entries.push({node,color,owner:building});
      return node;
    }

    // 원단: 밝은 직조 무늬를 색 텍스처로 입혀 저지 질감을 낸다 (범프맵보다 훨씬 가볍다).
    const weave = texture(64, 64, (c, w, h) => {
      c.fillStyle = "#ffffff"; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const v = (x + y) % 4 === 0 ? 236 : 252 + Math.random() * 3;
        c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x, y, 2, 2);
      }
    });
    weave.wrapS = weave.wrapT = T.RepeatWrapping;
    weave.repeat.set(8, 8);
    const fabric = own(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, map: weave }));
    const skinMat = own(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 }));
    // 머리카락: 결 방향으로 가는 줄무늬
    const strands = texture(64, 64, (c, w, h) => {
      c.fillStyle = "#ffffff"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        const x = Math.random() * w, v = 170 + Math.random() * 70;
        c.strokeStyle = `rgb(${v},${v},${v})`; c.lineWidth = 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + (Math.random() - 0.5) * 6, h); c.stroke();
      }
    });
    strands.wrapS = strands.wrapT = T.RepeatWrapping;
    strands.repeat.set(4, 1);
    const hairMat = own(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: strands }));
    const leatherMat = own(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.05 }));
    // 얼굴: 흰 바탕에 눈·눈썹·코 그늘·입을 그려 두면, 인스턴스 색(피부색)이 곱해져 피부톤마다 맞는 얼굴이 된다.
    // 선반 회전체의 u=0(=1)이 정면이라 정면 무늬는 양쪽 끝에 나눠 그린다.
    const face = texture(512, 256, (c, w, h) => {
      c.fillStyle = "#ffffff"; c.fillRect(0, 0, w, h);
      const at = (fn) => { fn(0); fn(w); };
      const vy = (v) => (1 - v) * h; // v: 머리 아래(0) → 위(1)
      at((cx) => {
        for (const s of [-1, 1]) {
          const ex = cx + s * 30;
          // 눈두덩 그늘
          c.fillStyle = "rgba(120,95,85,0.35)"; c.beginPath(); c.ellipse(ex, vy(0.55), 15, 7, 0, 0, Math.PI * 2); c.fill();
          // 눈썹
          c.strokeStyle = "rgba(45,30,22,0.9)"; c.lineWidth = 3.6; c.lineCap = "round";
          c.beginPath(); c.moveTo(ex - s * 13, vy(0.6)); c.quadraticCurveTo(ex, vy(0.625), ex + s * 12, vy(0.595)); c.stroke();
          // 볼 그늘
          c.fillStyle = "rgba(150,110,100,0.18)"; c.beginPath(); c.ellipse(cx + s * 40, vy(0.44), 16, 22, 0, 0, Math.PI * 2); c.fill();
        }
        // 콧대·콧망울 그늘
        c.fillStyle = "rgba(130,95,85,0.35)"; c.beginPath(); c.ellipse(cx, vy(0.46), 8, 5, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "rgba(140,105,95,0.3)"; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - 4, vy(0.54)); c.lineTo(cx - 3, vy(0.47)); c.stroke();
        // 입술
        c.fillStyle = "rgba(160,85,75,0.85)"; c.beginPath(); c.ellipse(cx, vy(0.375), 14, 3.6, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "rgba(90,45,40,0.8)"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(cx - 14, vy(0.375)); c.quadraticCurveTo(cx, vy(0.365), cx + 14, vy(0.375)); c.stroke();
        // 턱 아래 그늘
        c.fillStyle = "rgba(120,90,80,0.22)"; c.beginPath(); c.ellipse(cx, vy(0.2), 40, 14, 0, 0, Math.PI * 2); c.fill();
      });
    });
    const faceMat = own(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, map: face }));

    // 유니폼 상의 무늬: 팀마다 세로 줄무늬·사선 띠·옆구리 패널 중 하나, 목둘레·밑단 마감, 가슴 스폰서 글자.
    const kitMats = new Map();
    // 상의 회전체는 점 순서로 v가 정해진다: 밑단 v≈0.1~0.2, 가슴 v≈0.45, 목둘레 v≈0.8~1 (캔버스 y = (1-v)·높이).
    function kitMaterial(kit, plain = false, sponsor = true) {
      const key = [kit.shirt, kit.shirt2, kit.num, plain, sponsor].join("|");
      if (kitMats.has(key)) return kitMats.get(key);
      const hash = [...key].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const pattern = !plain && kit.shirt2 && kit.shirt2.toLowerCase() !== kit.shirt.toLowerCase() ? ["stripes", "sash", "panels"][hash % 3] : "plain";
      const map = texture(1024, 512, (c) => {
        c.scale(2, 2);
        const w = 512, h = 256;
        c.fillStyle = kit.shirt; c.fillRect(0, 0, w, h);
        c.globalAlpha = 0.9;
        c.fillStyle = kit.shirt2;
        if (pattern === "stripes") {
          for (let x = 16; x < w; x += 64) c.fillRect(x, h * 0.05, 22, h * 0.75);
        } else if (pattern === "sash") {
          c.beginPath(); c.moveTo(w * 0.86, 10); c.lineTo(w * 0.98, 10); c.lineTo(w * 0.14 + w, h); c.lineTo(w * 0.02 + w, h); c.closePath(); c.fill();
          c.beginPath(); c.moveTo(w * 0.86 - w, 10); c.lineTo(w * 0.98 - w, 10); c.lineTo(w * 0.14, h); c.lineTo(w * 0.02, h); c.closePath(); c.fill();
        } else if (pattern === "panels") {
          for (const u of [0.25, 0.75]) c.fillRect(u * w - 18, h * 0.05, 36, h * 0.75);
        }
        c.globalAlpha = 1;
        // 가슴은 양 끝, 등은 중앙이다. 목선과 옆구리에 파이핑을 넣는다.
        const trim = kit.shirt2 || kit.num || "#fff";
        c.fillStyle = trim;
        c.fillRect(0, 0, w, 13);
        c.fillRect(0, h - 6, w, 3);
        for (const u of [0.25, 0.75]) {
          c.fillStyle = "rgba(0,0,0,.17)";
          c.fillRect(w*u-9, 13, 18, h-19);
          c.fillStyle = trim;
          c.fillRect(w*u-1, 13, 2, h-19);
        }
        if (sponsor) {
          const ink = kit.num || "#fff";
          c.font = "italic 900 24px Arial"; c.textAlign = "center"; c.textBaseline = "middle";
          c.lineJoin = "round"; c.strokeStyle = kit.shirt; c.lineWidth = 3;
          c.fillStyle = ink;
          for (const cx of [0, w]) {
            c.strokeText("KICKRU", cx, 98);
            c.fillText("KICKRU", cx, 98);
          }
          // 2색 방패 문장과 반대쪽 가슴의 산 모양 자수
          c.save(); c.translate(42, 58);
          c.beginPath(); c.moveTo(-12,-10); c.lineTo(12,-10); c.lineTo(11,3);
          c.quadraticCurveTo(9,10,0,14); c.quadraticCurveTo(-9,10,-11,3); c.closePath();
          c.fillStyle = kit.shirt; c.fill(); c.strokeStyle = ink; c.lineWidth = 2; c.stroke();
          c.fillStyle = ink; c.fillRect(-9,-7,18,3);
          for (const x of [-6,0,6]) c.fillRect(x-1.6,-1,3.2,x ? 7 : 11);
          c.restore();
          c.fillStyle = ink;
          for (let j=0; j<3; j++) {
            const x=w-52+7*j;
            c.beginPath(); c.moveTo(x,62); c.lineTo(x+6,56-j*3);
            c.lineTo(x+11,56-j*3); c.lineTo(x+5,62); c.fill();
          }
        }
        // 겨드랑이와 허리에서 안쪽으로 흐르는 주름의 밝은 면과 그늘
        for (const x of [0, w/2, w]) for (const d of [-1,1]) {
          c.save(); c.translate(x,0); c.scale(d,1);
          for (const [y,dy,len] of [[67,30,43],[84,32,28],[150,44,63],[177,24,76],[209,-16,47],[217,15,82],[240,-6,60]]) {
            const shade = c.createLinearGradient(90,y,90-len,y+dy);
            shade.addColorStop(0,"rgba(0,0,0,.21)"); shade.addColorStop(1,"rgba(0,0,0,0)");
            c.fillStyle=shade; c.beginPath(); c.moveTo(96,y);
            c.quadraticCurveTo(68,y+dy*.7,90-len,y+dy);
            c.quadraticCurveTo(65,y+dy*.7+7,96,y+10); c.fill();
            c.strokeStyle="rgba(255,255,255,.06)"; c.lineWidth=1.5; c.stroke();
          }
          c.restore();
        }
        // 직조 무늬
        for (let y = 0; y < h; y += 2) for (let x = (y / 2) % 2 * 2; x < w; x += 4) { c.fillStyle = "rgba(0,0,0,0.07)"; c.fillRect(x, y, 2, 2); }
        for (let x = 0; x < w; x += 3) { c.fillStyle = "rgba(255,255,255,0.03)"; c.fillRect(x, 0, 1, h); }
        // 옷 주름·음영
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, "rgba(255,255,255,0.08)"); g.addColorStop(0.6, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.18)");
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      });
      const mat = own(new T.MeshStandardMaterial({ map, roughness: 0.84 }));
      kitMats.set(key, mat);
      return mat;
    }

    const figures = [...game.players, ...(game.officials || [])].map(p => {
      building = p;
      let number = null, numberMap = null, numberInk = null;
      const root = new T.Group();
      const body = joint(root,0,0.9,0);
      const kit = p.role==="GK" ? game.kits[p.team==="home"?"myGk":"oppGk"] : p.colors;
      const gk = p.role === "GK";
      // 몸통·반바지·목·깃
      const official = p.team === "ref";
      part(body,torsoGeo,"#ffffff",0,0,0,1,1,.7,kitMaterial(kit, gk || official, !official));
      part(body,shortsGeo,kit.shorts,0,0,0,1,1,.76);
      part(body,neckGeo,p.skin,0,.55,0,1,1,1,skinMat);
      const collar = part(body,torus,kit.shirt2 || kit.shirt,0,.51,0,.072,.072,.06);
      collar.rotation.x = Math.PI / 2;
      // 머리·얼굴·귀·코·머리카락
      const neck = joint(body,0,.54,0);
      part(neck,headGeo,p.skin,0,.138,0,1,1,.98,faceMat);
      part(neck,sphere,p.skin,0,.13,.092,.012,.03,.016,skinMat);
      for (const side of [-1,1]) {
        part(neck,sphere,p.skin,side*.099,.138,-.012,.012,.024,.016,skinMat);
        part(neck,sphere,"#f1ece4",side*.033,.159,.088,.013,.0075,.006,skinMat);
        part(neck,sphere,"#24170f",side*.033,.159,.0935,.0052,.0052,.003,skinMat);
      }
      // 머리 모양: 0 보통 · 1 짧게 깎은 머리 · 2 볼륨 있는 머리 · 3 뒤로 기른 머리
      const style = p.team === "ref" ? 0 : (p.slotIdx * 3 + (p.team === "home" ? 1 : 2)) % 4;
      // 머리카락 덮개는 머리(반지름 0.103, 정수리 +0.146)보다 살짝 크게 덮는다.
      for (const geo of hairGeos[style]) part(neck,geo,p.hair,0,.138,0,1,1,1,hairMat);
      // 등번호와 이름
      if (p.team !== "ref") {
        const digits=numberMap=texture(128,128,numberInk=(c,w,h)=>{
          c.clearRect(0,0,w,h);
          c.fillStyle=kit.num; c.textAlign="center";
          c.font="bold 18px Arial"; c.fillText(String(p.name || "").slice(0, 10).toUpperCase(),w/2,22);
          c.font="bold 84px Arial"; c.fillText(String(p.num),w/2,108);
        });
        number=mesh(plane,basic({map:digits,transparent:true,depthWrite:false}),0,.33,-.14,.24,.24,1,body);
        number.rotation.y=Math.PI;
      }
      scene.add(root);
      const boot = ["#1f2329","#f2f2ee","#e8502b","#2563eb","#facc15"][(p.slotIdx * 7 + (p.team === "home" ? 0 : 2)) % 5];
      const limbs=[-1,1].map(sign=>{
        const hip=joint(body,.098*sign,0,0), knee=joint(hip,0,-.416,0);
        // 다리: 반바지 자락 → 허벅지 → 무릎 → 양말(종아리) → 양말 띠 → 축구화와 밑창
        part(hip,shortsLegGeo,kit.shorts,0,-.07,0,1,1,1);
        part(hip,thighGeo,p.skin,0,-.05,0,1,1,1,skinMat);
        part(knee,sphere,p.skin,0,-.005,.008,.054,.06,.056,skinMat);
        part(knee,sockGeo,kit.socks,0,0,0,1,1,1);
        const band = part(knee,torus,kit.shirt2 || kit.socks,0,-.045,0,.054,.054,.05);
        band.rotation.x = Math.PI / 2;
        const shoe = part(knee,bootGeo,boot,0,-.385,.04,.92,1,.78,leatherMat);
        shoe.rotation.x = Math.PI / 2;
        part(knee,box,"#d9dbd4",0,-.425,.04,.078,.016,.235);
        // 팔: 어깨 → 소매 → 위팔 → 아래팔(골키퍼는 긴소매) → 손(골키퍼는 장갑)
        const arm=joint(body,.205*sign,.43,0), elbow=joint(arm,0,-.27,0);
        arm.rotation.z=.14*sign;
        part(arm,sphere,kit.shirt,-sign*.008,-.02,0,.061,.064,.064);
        part(arm,sleeveGeo,kit.shirt,0,-.075,0,1,1,1);
        part(arm,upperArmGeo,gk ? kit.shirt : p.skin,0,-.18,0,1,1,1,gk ? fabric : skinMat);
        part(elbow,forearmGeo,gk ? kit.shirt : p.skin,0,0,0,1,1,1,gk ? fabric : skinMat);
        part(elbow,sphere,gk ? "#e6e8d9" : p.skin,0,-.235,.005,.04,.058,.03,gk ? fabric : skinMat);
        // 부심은 오른손에 깃발을 든다.
        if (p.role === "AR" && sign === -1) {
          part(elbow,box,"#e5e7eb",0,-.36,.02,.018,.32,.018);
          part(elbow,box,"#facc15",0,-.44,.11,.012,.16,.2);
        }
        return {hip,knee,arm,elbow,sign};
      });
      root.rotation.y=p.facing*Math.PI/2;
      return {p,root,body,neck,limbs,number,numberMap,numberInk,ready:0,cheer:0,overhead:0,shield:0,idleT:0,yaw:root.rotation.y};
    });
    const batches=[];
    const smallParts = new Set([torus, box, sphere]);
    for(const {geometry,material,entries} of parts.values()){
      const batch=new T.InstancedMesh(geometry,material,entries.length);
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      entries.forEach(({color},i)=>batch.setColorAt(i,new T.Color(color)));
      batch.frustumCulled=false;
      batch.castShadow=!smallParts.has(geometry);
      scene.add(batch);
      batches.push({batch,entries});
    }

    const leather = texture(384,192,(c,w,h)=>{
      c.fillStyle="#f5f2e8"; c.fillRect(0,0,w,h);
      for(let row=0;row<5;row++){
        for(let i=-1;i<=6;i++){
          const cx=(i+row%2*.5)*w/6,cy=row*h/4;
          c.beginPath();
          for(let j=0;j<5;j++){
            const a=j*Math.PI*2/5;
            c.lineTo(cx+Math.sin(a)*12,cy-Math.cos(a)*12);
          }
          c.closePath(); c.fillStyle="#242b32"; c.fill();
        }
      }
    });
    const ballMat=paint(new T.Color(game.ballColor || "#ffffff")); ballMat.map=leather; ballMat.roughness=0.45;
    const ball=mesh(sphere,ballMat,0,.14,0,.145,.145,.145); ball.castShadow=true;

    // 바닥에 눕힌 판. 접지 그림자·표시 링이 모두 이것을 쓴다.
    const flat = own(new T.PlaneGeometry(1,1)); flat.rotateX(-Math.PI/2);
    const decal = (opts) => basic({ transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, side:T.DoubleSide, ...opts });

    // 발밑 접지 그림자: 그림자 지도만으로는 떠 보이는 선수와 공을 땅에 붙여 준다.
    const blobMap = texture(64,64,(c,w,h)=>{
      const g=c.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);
      g.addColorStop(0,"rgba(0,0,0,0.5)"); g.addColorStop(0.55,"rgba(0,0,0,0.2)"); g.addColorStop(1,"rgba(0,0,0,0)");
      c.fillStyle=g; c.fillRect(0,0,w,h);
    });
    const blobs = new T.InstancedMesh(flat, decal({map:blobMap}), figures.length*3+1);
    blobs.frustumCulled=false;
    scene.add(blobs);
    const blobMatrix = new T.Matrix4(), blobPos = new T.Vector3(), blobScale = new T.Vector3(), upright = new T.Quaternion();

    // 조작 중인 선수: 발밑 링 + 진행 방향 화살표 (FIFA식 표시)
    const ringGeo = own(new T.RingGeometry(0.56,0.7,48)); ringGeo.rotateX(-Math.PI/2);
    const arrow = new T.Shape();
    arrow.moveTo(1.14,0); arrow.lineTo(0.8,0.26); arrow.lineTo(0.86,0); arrow.lineTo(0.8,-0.26); arrow.closePath();
    const arrowGeo = own(new T.ShapeGeometry(arrow)); arrowGeo.rotateX(-Math.PI/2);
    const indicatorMat = decal({color:0xffe14d, opacity:0.95});
    const indicator = new T.Group();
    const slideFrom = new T.Vector3();
    let ringOwner = null, slideStart = -1;
    indicator.add(new T.Mesh(ringGeo,indicatorMat), new T.Mesh(arrowGeo,indicatorMat));
    scene.add(indicator);
    // 패스 받을 동료와 높이 뜬 공이 떨어질 자리
    const receiver = new T.Mesh(ringGeo, decal({color:0x5eead4, opacity:0.9}));
    const landingGeo = own(new T.RingGeometry(0.22,0.4,32)); landingGeo.rotateX(-Math.PI/2);
    const landing = new T.Mesh(landingGeo, decal({color:0xfb923c, opacity:0.85}));
    scene.add(receiver, landing);

    // 강한 슛·롱패스의 공 궤적 (빛 띠)
    const TRAIL = 16;
    const trailPos = new Float32Array(TRAIL*6), trailCol = new Float32Array(TRAIL*6);
    for (let i=0;i<TRAIL;i++) {
      const f = (i/(TRAIL-1))**1.6*0.8;
      trailCol.set([f,f,f*0.92,f,f,f*0.92], i*6);
    }
    const trailGeo = own(new T.BufferGeometry());
    trailGeo.setAttribute("position", new T.BufferAttribute(trailPos,3).setUsage(T.DynamicDrawUsage));
    trailGeo.setAttribute("color", new T.BufferAttribute(trailCol,3));
    const strip = [];
    for (let i=0;i<TRAIL-1;i++) strip.push(i*2,i*2+1,i*2+2, i*2+1,i*2+3,i*2+2);
    trailGeo.setIndex(strip);
    const trail = new T.Mesh(trailGeo, own(new T.MeshBasicMaterial({ vertexColors:true, transparent:true, blending:T.AdditiveBlending, depthWrite:false, side:T.DoubleSide })));
    trail.frustumCulled = false;
    scene.add(trail);
    const history = [];

    const shockGeo = own(new T.RingGeometry(0.55, 0.7, 40)); shockGeo.rotateX(-Math.PI/2);
    const shockMat = own(decal({ color: 0xffffff, opacity: 0 }));
    const shock = new T.Mesh(shockGeo, shockMat);
    shock.visible = false;
    scene.add(shock);
    const TURF_BITS = 24;
    const turfBits = new T.InstancedMesh(own(new T.BoxGeometry(0.03, 0.008, 0.05)), own(new T.MeshStandardMaterial({ color: 0x3f7d2f, roughness: 0.9 })), TURF_BITS);
    turfBits.frustumCulled = false;
    turfBits.visible = false;
    scene.add(turfBits);
    const turfSeed = Array.from({ length: TURF_BITS }, () => ({ a: Math.random() * Math.PI * 2, v: 1.2 + Math.random() * 2.2, up: 2 + Math.random() * 2.5, spin: Math.random() * 10 }));
    const turfM = new T.Matrix4(), turfQ = new T.Quaternion(), turfE = new T.Euler(), turfS = new T.Vector3(1, 1, 1), turfP = new T.Vector3();
    function updateKickFx() {
      const fx = game.kickFx;
      const age = fx ? game.time - fx.t : Infinity;
      const strong = fx && (fx.kind === "power" || fx.power > 0.8);
      const life = strong ? 0.45 : 0.3;
      shock.visible = age < life;
      if (shock.visible) {
        const u = age / life;
        const size = (strong ? 2.6 : 1.4) * (0.25 + u);
        shock.position.set(fx.x, 0.03, -fx.y);
        shock.scale.set(size, 1, size);
        shockMat.opacity = (1 - u) * (strong ? 0.75 : 0.35);
        shockMat.color.setHex(fx.kind === "power" ? 0xffd3a1 : fx.kind === "finesse" || fx.kind === "trivela" ? 0xbae6fd : 0xffffff);
      }
      // 잔디 조각: 강한 슛일 때만 0.7초 동안 튀었다 떨어진다
      turfBits.visible = strong && age < 0.7;
      if (turfBits.visible) {
        for (let i = 0; i < TURF_BITS; i++) {
          const s = turfSeed[i];
          const h = Math.max(0, s.up * age - 4.9 * age * age);
          turfP.set(fx.x + Math.cos(s.a) * s.v * age * 0.6, 0.02 + h, -fx.y + Math.sin(s.a) * s.v * age * 0.6);
          turfQ.setFromEuler(turfE.set(s.spin * age, s.a, s.spin * age * 0.7));
          turfM.compose(turfP, turfQ, turfS);
          turfBits.setMatrixAt(i, turfM);
        }
        turfBits.instanceMatrix.needsUpdate = true;
      }
    }
    const aimMark = new T.Group();
    const aimMat = own(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, side: T.DoubleSide }));
    aimMark.add(new T.Mesh(own(new T.RingGeometry(0.26, 0.34, 32)), aimMat));
    for (const r of [0, Math.PI / 2]) { const bar = new T.Mesh(own(new T.PlaneGeometry(0.06, 0.34)), aimMat); bar.rotation.z = r; aimMark.add(bar); }
    aimMark.children.forEach((m) => { m.renderOrder = 20; });
    aimMark.visible = false;
    scene.add(aimMark);
    // 슛을 모으는 동안 골문을 3 × 3 칸으로 나눠 보여 주고, 고른 칸을 밝힌다.
    const zoneGrid = new T.Group();
    const gridMat = own(new T.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, side: T.DoubleSide }));
    const cellMat = own(new T.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.38, depthTest: false, depthWrite: false, side: T.DoubleSide }));
    const GW = 7.32, GH = 2.44;
    for (const y of [-GW / 6, GW / 6]) { const v = new T.Mesh(own(new T.PlaneGeometry(0.07, GH)), gridMat); v.position.set(y, GH / 2, 0); zoneGrid.add(v); }
    for (const z of [GH / 3, GH * 2 / 3]) { const h = new T.Mesh(own(new T.PlaneGeometry(GW, 0.07)), gridMat); h.position.set(0, z, 0); zoneGrid.add(h); }
    const cell = new T.Mesh(own(new T.PlaneGeometry(GW / 3, GH / 3)), cellMat);
    zoneGrid.add(cell);
    zoneGrid.children.forEach((m) => { m.renderOrder = 19; });
    zoneGrid.visible = false;
    scene.add(zoneGrid);
    function updateAimMark() {
      const a = game.shotAim;
      aimMark.visible = zoneGrid.visible = !!a;
      if (!a) return;
      // 격자는 골문 면(골라인)에 세운다. 골문 너비 방향 = 경기장 y(-z), 높이 = y
      zoneGrid.position.set(a.x, 0, 0);
      zoneGrid.rotation.set(0, Math.PI / 2, 0);
      // 회전 뒤 격자의 로컬 x는 세계 -z(= 경기장 +y)를 향한다 → 칸 위치 y는 경기장 y와 같다.
      const row = a.vz < 0 ? 0 : a.vz > 0 ? 2 : (a.z > GH * 2 / 3 ? 2 : a.z > GH / 3 ? 1 : 0);
      cell.position.set((a.hz || 0) * GW / 3, GH / 6 + row * GH / 3, 0);
      cellMat.color.setHex(a.power >= 0.85 ? 0xff4d4d : 0xffd34d);
      aimMark.position.set(a.x, a.z, -a.y);
      aimMark.rotation.set(0, Math.PI / 2, 0);
      const pulse = 1 + Math.sin(game.time * 12) * 0.06;
      aimMark.scale.setScalar(pulse * Math.min(3.4, 0.8 + (a.spread || 1) * 1.1)); // 고리가 클수록 노린 곳에서 많이 벗어난다
      aimMat.color.setHex(a.power >= 0.85 ? 0xff4d4d : a.power >= 0.6 ? 0xffd34d : 0xffffff);
    }
    const cardMat = own(new T.MeshBasicMaterial({ color: 0xfacc15, depthTest: false, side: T.DoubleSide }));
    const cardMesh = new T.Mesh(own(new T.PlaneGeometry(0.26, 0.36)), cardMat);
    cardMesh.renderOrder = 21;
    cardMesh.visible = false;
    scene.add(cardMesh);
    function updateCard() {
      const who = [...game.players, ...(game.sentOff || [])].find((q) => q.cardShow && game.time < q.cardShow.until);
      cardMesh.visible = !!who; // 퇴장 선수는 빠진 자리에 빨간 카드가 잠깐 남는다
      if (!cardMesh.visible) return;
      cardMat.color.setHex(who.cardShow.kind === "yellow" ? 0xfacc15 : 0xdc2626);
      cardMesh.position.set(who.x, 2.35 + Math.sin(game.time * 5) * 0.04, -who.y);
      cardMesh.quaternion.copy(camera.quaternion);
    }
    // 날씨·시간대: 밤은 어두운 하늘에 조명탑 빛(위에서 비추는 흰 빛), 비는 흐린 하늘·젖은 잔디·빗줄기
    const ATMOS = {
      day:   { bg: 0xbacbd6, fog: 0xb2c4cd, exp: 1.08, sky: 0xe4efff, ground: 0x948878, hemi: 1.42, sunColor: 0xfff0db, sun: 2.75, rim: 1.04, sunPos: [-36, 57, 29] },
      night: { bg: 0x09111d, fog: 0x0c1522, exp: 1.08, sky: 0xc7d6ff, ground: 0x26332a, hemi: 0.75, sunColor: 0xf3f6ff, sun: 2.5, rim: 1.15, sunPos: [6, 72, 10] },
    };
    const RAIN = 1400;
    const rainPos = new Float32Array(RAIN * 6);
    const rainSeed = Array.from({ length: RAIN }, () => [Math.random() * 90 - 45, Math.random() * 26, Math.random() * 60 - 30, 18 + Math.random() * 8]);
    const rainGeo = own(new T.BufferGeometry());
    rainGeo.setAttribute("position", new T.BufferAttribute(rainPos, 3).setUsage(T.DynamicDrawUsage));
    const rain = new T.LineSegments(rainGeo, own(new T.LineBasicMaterial({ color: 0xb9c8dc, transparent: true, opacity: 0.38 })));
    rain.frustumCulled = false;
    rain.visible = false;
    scene.add(rain);
    let rainLast = 0;
    function setAtmosphere(weather = "clear", time = "day") {
      const a = ATMOS[time] || ATMOS.day, wet = weather === "rain";
      scene.background.setHex(wet ? (time === "night" ? 0x0b121b : 0x8d99a3) : a.bg);
      scene.fog.color.setHex(wet ? (time === "night" ? 0x0e1621 : 0x8f9aa3) : a.fog);
      scene.fog.density = wet ? 0.0048 : 0.0028;
      renderer.toneMappingExposure = a.exp * (wet ? 0.92 : 1);
      hemi.color.setHex(a.sky); hemi.groundColor.setHex(a.ground); hemi.intensity = a.hemi * (wet ? 0.85 : 1);
      sun.color.setHex(a.sunColor); sun.intensity = a.sun * (wet ? 0.7 : 1); sun.position.set(...a.sunPos);
      rim.intensity = a.rim;
      // 젖은 잔디: 조금 더 어둡고 반들거린다
      grass.color.setHex(wet ? 0xcfd8cf : 0xffffff);
      grass.roughness = wet ? 0.64 : 0.88;
      grass.needsUpdate = true;
      rain.visible = wet;
    }
    function updateRain() {
      if (!rain.visible) return;
      const dt = Math.min(0.1, Math.max(0, game.time - rainLast));
      rainLast = game.time;
      const cx = target.x, cz = target.z;
      for (let i = 0; i < RAIN; i++) {
        const d = rainSeed[i];
        d[1] -= d[3] * dt;
        if (d[1] < 0) { d[1] += 26; d[0] = Math.random() * 90 - 45; d[2] = Math.random() * 60 - 30; }
        const x = cx + d[0], z = cz + d[2];
        rainPos.set([x, d[1], z, x + 0.06, d[1] + 0.55, z + 0.03], i * 6);
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // 프리킥 궤적 미리보기: 슛을 모으는 동안 공이 날아갈 길을 점선으로 (감아차기면 휘어 들어가게)
    const pathN = 40;
    const pathGeo = own(new T.BufferGeometry());
    pathGeo.setAttribute("position", new T.BufferAttribute(new Float32Array(pathN * 3), 3).setUsage(T.DynamicDrawUsage));
    const pathLine = new T.Line(pathGeo, own(new T.LineDashedMaterial({ color: 0xfff1a8, dashSize: 0.35, gapSize: 0.25, transparent: true, opacity: 0.9, depthTest: false })));
    pathLine.renderOrder = 18;
    pathLine.frustumCulled = false;
    pathLine.visible = false;
    scene.add(pathLine);
    function updatePath() {
      const a = game.shotAim;
      pathLine.visible = !!(a && a.setPiece && a.from);
      if (!pathLine.visible) return;
      const sx = a.from.x, sy = a.from.y, ex = a.x, ey = a.y;
      const len = Math.hypot(ex - sx, ey - sy) || 1;
      const nx = -(ey - sy) / len, ny = (ex - sx) / len;         // 경기장 기준 옆 방향
      const apex = Math.max(a.z, 1.1) + 0.6 + len * 0.02;
      const bend = (a.curve || 0) * Math.min(2.2, len * 0.09);    // 처음엔 바깥으로 나갔다가 휘어 들어온다
      const pos = pathGeo.attributes.position;
      for (let i = 0; i < pathN; i++) {
        const u = i / (pathN - 1);
        const side = -bend * Math.sin(Math.PI * u) * (1 - u * 0.35);
        const x = sx + (ex - sx) * u + nx * side, y = sy + (ey - sy) * u + ny * side;
        const z = 0.11 + (a.z - 0.11) * u + (apex - Math.max(a.z, 0.11)) * 4 * u * (1 - u) * 0.9;
        pos.setXYZ(i, x, z, -y);
      }
      pos.needsUpdate = true;
      pathLine.computeLineDistances();
    }
    const trailTint = { power: 0xffb36b, finesse: 0x7dd3fc, trivela: 0x67e8f9, shot: 0xffffff, chip: 0xfde68a };
    function updateTrail(b) {
      if (b.owner?.holding) history.length = 0;
      const speed = Math.hypot(b.vx, b.vy);
      const kind = b.kickKind || "pass";
      trail.material.color.setHex(trailTint[kind] || 0xffffff);
      const width = kind === "power" ? 1.7 : kind === "finesse" || kind === "trivela" ? 1.25 : 1;
      const keep = kind === "power" ? 0.42 : kind === "finesse" || kind === "trivela" ? 0.5 : 0.3;
      const last = history[history.length-1];
      if (!b.owner && speed > 11 && game.state !== "finished") {
        if (!last || Math.hypot(last.x-b.x, last.z+b.y, last.y-b.z) > 0.05) history.push({ x:b.x, y:Math.max(0.145,b.z), z:-b.y, t:game.time });
        if (history.length > TRAIL) history.shift();
      }
      // 프레임 수가 아니라 시간으로 지워서 화면이 느린 PC에서도 꼬리가 남지 않는다.
      while (history.length && game.time - history[0].t > keep) history.shift();
      trail.visible = history.length > 1;
      if (!trail.visible) return;
      for (let i=0;i<TRAIL;i++) {
        const h = history[Math.max(0, history.length-TRAIL+i)];
        const w = 0.075*width*i/(TRAIL-1);
        trailPos.set([h.x,h.y+w,h.z, h.x,h.y-w,h.z], i*6);
      }
      trailGeo.attributes.position.needsUpdate = true;
    }

    // 골이 들어가면 맞은 자리부터 골망이 뒤로 불룩 밀렸다 돌아온다.
    function rippleNets() {
      const replay = game.replay;
      const hit = replay ? replay.netHit : game.netHit;
      const age = hit ? (replay ? replay.frameTime : game.time) - hit.t : Infinity;
      for (const n of nets) {
        const attr = n.geometry.attributes.position;
        if (!hit || hit.side !== n.dir || age > 1.8) {
          if (n.moved) { attr.array.set(n.base); attr.needsUpdate = true; n.moved = false; }
          continue;
        }
        const line = n.dir*52.5, hz = -hit.y, hh = Math.min(2.2, Math.max(0.3, hit.z));
        const amp = 0.65*(hit.power ?? 1)*Math.exp(-age*2.4)*Math.cos(age*12);
        const pos = attr.array, base = n.base;
        for (let i=0;i<base.length;i+=3) {
          const depth = Math.abs(base[i]-line)/1.85;
          const w = Math.exp(-((base[i+1]-hh)**2 + (base[i+2]-hz)**2)/1.4)*depth;
          pos[i] = base[i] + n.dir*amp*w;
        }
        attr.needsUpdate = true;
        n.moved = true;
      }
    }

    const target = new T.Vector3(), desiredTarget = new T.Vector3();
    const eye = new T.Vector3(), desiredEye = new T.Vector3();
    const rollAxis = new T.Vector3(), rollRotation = new T.Quaternion();
    const projected = new T.Vector3();
    let viewW = 1, viewH = 1;
    const _aimTmp = new T.Vector3();
    const maxRatio = Math.min(window.devicePixelRatio || 1, 1.65);
    const perf = { ratio: maxRatio, last: 0, sum: 0, n: 0 };
    function adaptQuality() {
      const now = performance.now();
      const dt = perf.last ? now - perf.last : 0;
      perf.last = now;
      if (!dt || dt > 250) return; // 탭 전환·일시 멈춤은 빼고 잰다
      perf.sum += dt; perf.n++;
      if (perf.sum < 1500) return;
      const avg = perf.sum / perf.n;
      perf.sum = perf.n = 0;
      let next = perf.ratio;
      if (avg > 24) next = Math.max(0.7, perf.ratio - 0.2);           // 40fps 아래
      else if (avg < 15 && perf.ratio < maxRatio) next = Math.min(maxRatio, perf.ratio + 0.15); // 여유 있음
      if (Math.abs(next - perf.ratio) > 0.01) {
        perf.ratio = next;
        renderer.setPixelRatio(next);
        renderer.setSize(viewW, viewH, false);
      }
    }
    let lastTime = -1;

    // 시점별 카메라. 근접·중계는 터치라인 쪽 높은 곳, 선수 뒤는 공격 방향(+x)을 바라본다.
    function aimCamera(elapsed, first) {
      const b = game.ball, c = game.controlled;
      const portrait = camera.aspect < 0.85;
      const narrow = Math.min(portrait ? 1.75 : 3, Math.max(1, 1.15/camera.aspect));
      const lift = portrait ? 1.45 : 1; // 세로 화면은 더 높이서 내려다본다
      // 골이 들어가면 1초 동안은 출렁이는 골망을 보여 주고, 그다음 득점자를 가까이 잡는다 (자책골은 제외).
      const d = game.state === "dead" ? game.dead : null;
      const scorer = d?.type === "goal" && !d.ownGoal && d.duration - d.timer > 1 ? d.scorer : null;
      const view = game.state === "intro" ? "intro" : game.state === "replay" ? "replay" : scorer ? "goal" : game.cameraView;
      let fov = 39;
      if (view === "intro") {
        // 경기 소개: 높은 곳에서 경기장을 돌며 내려온다.
        const k = 1 - Math.max(0, game.introT) / 4;
        const a = -0.95 + k * 1.3;
        desiredTarget.set(0, 0, 0);
        desiredEye.set(Math.sin(a) * 78, 40 - k * 18, Math.cos(a) * 78);
        fov = 42;
      } else if (view === "replay") {
        // 리플레이: 공 가까이 낮은 곳에서 천천히 돌며 비춘다.
        const r = game.replay;
        desiredTarget.set(b.x, Math.max(0.9, b.z), -b.y);
        if ((r?.u || 0) > 0.5) {
          // 두 번째 각도: 골대 뒤 그물 너머에서 날아오는 공을 정면으로
          const gs = r.goalSide || 1;
          desiredEye.set(gs * 60, 2.3, -b.y * 0.25);
          fov = 34;
        } else {
          const a = (r?.angle || 0) + (r?.t || 0) * 0.25;
          desiredEye.set(b.x + Math.sin(a) * 9.5, 2.6, -b.y + Math.cos(a) * 9.5);
          fov = 40;
        }
      } else if (view === "goal") {
        desiredTarget.set(scorer.x, 1.1, -scorer.y);
        desiredEye.set(scorer.x*0.96, 4.6*narrow, -scorer.y+11*narrow);
        fov = 34;
      } else if (view === "pro") {
        const y = c.y*0.8 + b.y*0.2;
        const fx = Math.sign(game.viewForward?.x || 1); // 후반에 진영이 바뀌면 반대쪽을 본다
        desiredTarget.set(Math.max(-56, Math.min(c.x + 9 * fx, 56)), 1.2, -y);
        desiredEye.set(Math.max(-49, Math.min(c.x - 10.5 * fx, 49)), 5.6, -(c.y*0.9 + b.y*0.1));
        fov = 54;
      } else {
        const close = view === "close";
        const follow = game.mode === "player" && close ? .72 : .16;
        // 공이 굴러가는 쪽을 조금 더 비춘다.
        const lead = Math.max(-5, Math.min(5, b.vx*0.22));
        const cx = b.x*(1-follow) + c.x*follow + lead, cy = b.y*(1-follow) + c.y*follow;
        desiredTarget.set(cx, 0.8, -cy);
        desiredEye.set(cx*.93, (close ? 9.5 : 16.5)*narrow*lift, -cy + (close ? 18.5 : 30)*narrow);
      }
      if (game.shotAim && (view === "close" || view === "wide")) desiredTarget.lerp(_aimTmp.set(game.shotAim.x, 1, -game.shotAim.y), 0.3); // 슛 조준 중: 골문 쪽으로
      const k = first ? 1 : 1 - Math.exp(-5*elapsed);
      target.lerp(desiredTarget, k);
      eye.lerp(desiredEye, first ? 1 : 1 - Math.exp(-4*elapsed));
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov)*(first ? 1 : 1 - Math.exp(-4*elapsed));
        camera.updateProjectionMatrix();
      }
      camera.position.copy(eye);
      if (TEST_MODE && game._cam) { camera.position.set(...game._cam.eye); target.set(...game._cam.at); camera.fov = game._cam.fov || 30; camera.updateProjectionMatrix(); } // 점검용 고정 카메라
      const shake = game.shake ? game.time - game.shake.t : Infinity;
      if (shake < 0.35) {
        const a = game.shake.amp * Math.exp(-shake * 10);
        camera.position.x += Math.sin(shake * 95) * a;
        camera.position.y += Math.cos(shake * 77) * a * 0.6;
        camera.position.z += Math.sin(shake * 83 + 1) * a; // 선수 뒤 시점에서도 보이게
      }
      camera.lookAt(target);
      // 카메라가 가까운 쪽 관중석 뒤에 있을 때만 그 관중석을 숨긴다.
      stands[2].visible = camera.position.z < 38; // 카메라가 가까운 쪽 관중석 뒤에 있을 때만 숨긴다
    }

    // ── 키프레임 동작: 실제 축구 동작을 단계별 자세(관절 각도, 라디안)로 적고 부드럽게 잇는다 ──
    // 엉덩이 hip: 음수 = 허벅지를 앞으로 든다, 양수 = 뒤로 뻗는다. 무릎 knee: 양수 = 굽힌다.
    // 이웃한 두 키 사이는 (1-cos)/2 곡선으로 이어 단계 경계에서 부드럽게 가속·감속한다. wrap = 주기 동작.
    function sampleKeys(keys, t, wrap, out = []) {
      t = wrap ? ((t % 1) + 1) % 1 : Math.min(1, Math.max(0, t));
      let i = 0;
      while (i < keys.length - 2 && keys[i + 1][0] <= t) i++;
      const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
      const span = b[0] - a[0] || 1;
      const u = (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, (t - a[0]) / span)))) / 2;
      for (let k = 1; k < a.length; k++) out[k - 1] = a[k] + (b[k] - a[k]) * u;
      return out;
    }
    // 주기 동작은 처음 키를 진행도 1에 한 번 더 붙여 끝과 처음을 잇는다.
    const loop = (keys) => [...keys, [1, ...keys[0].slice(1)]];
    const gaitBuf = [[], [], []], gaitOut = [0, 0];
    // 달리기 한 주기(한 다리 기준, 0 = 발이 땅에 닿는 순간): [진행도, 엉덩이, 무릎]
    // 전력 질주: 땅에 닿는 시간 약 30% → 차고 나감 → 무릎을 크게 접어 앞으로 → 허벅지를 높이 든 뒤 뻗어 착지
    const RUN_SPRINT = loop([[0,-.62,.22],[.12,-.2,.62],[.3,.42,.32],[.45,.25,1.7],[.6,-.55,2.05],[.75,-1.05,1.05],[.9,-.85,.32]]);
    const RUN_JOG = loop([[0,-.4,.2],[.14,-.1,.5],[.34,.3,.25],[.5,.15,1.15],[.65,-.35,1.35],[.8,-.6,.6],[.92,-.5,.25]]);
    // 걷기: 땅에 닿는 시간 약 60%, 무릎은 조금만 굽힌다.
    const RUN_WALK = loop([[0,-.32,.05],[.2,-.05,.15],[.5,.22,.12],[.62,.18,.55],[.75,-.1,.62],[.88,-.32,.2]]);
    // 킥(공을 맞힌 순간부터): [진행도, 찬 다리 엉덩이, 찬 다리 무릎, 디딤 무릎, 상체 숙임, 몸 낮춤, 반대팔 벌림, 다리 안쪽 감기]
    const KICKS = {
      // 인스텝 슛: 공을 맞힌 뒤 다리를 높이 차올리고, 차는 발로 착지하며 앞으로 나간다.
      shot: [[0,-.55,.12,.38,.12,.06,1.0,0],[.32,-1.8,.22,.3,-.05,.04,1.1,.15],[.62,-1.0,.55,.22,.05,.02,.7,.05],[1,-.12,.2,.1,.02,0,.1,0]],
      // 파워 슛: 몸을 공 위로 덮고 다리를 끝까지 차올린 뒤, 차는 발로 깡충 뛰어 착지한다.
      power: [[0,-.75,.1,.48,.24,.09,1.25,0],[.26,-1.95,.12,.3,-.12,-.02,1.35,.1],[.55,-1.25,.75,.2,.12,-.06,.95,.05],[1,-.15,.25,.1,.03,0,.1,0]],
      // 인사이드 감아차기: 발을 바깥으로 돌려 공 옆을 감싸 맞히고, 다리를 몸 앞으로 가로질러 감아 돈다.
      finesse: [[0,-.5,.22,.4,.1,.05,1.0,-.4],[.3,-1.5,.2,.32,-.02,.04,1.1,.35],[.6,-1.0,.5,.25,.04,.02,.85,.5],[1,-.12,.2,.1,.02,0,.1,0]],
      // 아웃프런트(트리벨라): 다리를 몸 안쪽에서 바깥쪽으로 쓸어 차며 발끝을 안으로 꺾는다.
      trivela: [[0,-.55,.28,.4,.12,.05,1.0,.45],[.3,-1.4,.3,.32,0,.04,1.0,-.45],[.6,-.9,.55,.25,.04,.02,.85,-.6],[1,-.12,.2,.1,.02,0,.1,0]],
      // 인사이드 패스: 발을 옆으로 돌려 짧게 밀어 주고 팔로스루가 낮다.
      pass: [[0,-.38,.3,.28,.06,.03,.45,-.35],[.4,-.85,.25,.25,.03,.02,.5,-.3],[1,-.05,.15,.1,0,0,0,0]],
      // 로빙: 몸을 뒤로 젖히고 발을 공 아래로 넣어 퍼 올린다.
      lob: [[0,-.5,.55,.42,-.16,.05,.8,0],[.38,-1.4,.6,.35,-.2,.04,.9,0],[1,-.1,.2,.1,0,0,.1,0]],
      // 크로스: 다리를 몸 안쪽으로 감아 돌린다.
      cross: [[0,-.55,.3,.4,-.08,.05,.95,.1],[.35,-1.45,.35,.32,-.1,.04,1.0,.55],[1,-.1,.2,.1,0,0,.1,.1]],
      // 칩슛: 무릎을 굽힌 채 짧게 떠 올린다.
      chip: [[0,-.45,.8,.45,-.18,.05,.7,0],[.35,-1.1,.9,.38,-.15,.04,.8,0],[1,-.1,.2,.1,0,0,.1,0]],
      // 터치(치고 달리기·페이크): 발등으로 툭 민다.
      touch: [[0,-.35,.35,.2,.08,.02,.2,0],[.5,-.55,.4,.2,.08,.01,.2,0],[1,-.1,.25,.1,.05,0,0,0]],
    };
    // 준비 동작(차기 직전): 디딤발을 굽히고 찰 다리를 뒤로 크게 빼며, 반대 팔을 벌려 균형을 잡는다.
    const WINDUP = { hip: .8, knee: 1.6, plantKnee: .38, lean: .14, drop: .07, armOut: .85 };
    // 서서 하는 태클(블록·찌르기): 디딤 다리를 깊게 굽히며 몸을 낮춰 앞으로 런지하고, 태클 다리를 앞·옆으로 길게 뻗는다.
    // 두 팔은 넓게 벌려 균형을 잡고, 몸 전체가 공 쪽으로 반 걸음 나갔다가 돌아온다.
    // [진행도, 태클 다리 엉덩이, 무릎, 디딤 무릎, 상체 숙임, 몸 낮춤, 다리 바깥 벌림, 디딤 엉덩이, 런지 거리(m), 팔 벌림]
    const POKE = [
      [0,   -.25, .55, .4,  .14, .05, .05, -.15, .05, .3],
      [.28, -1.25,.1,  1.25,.55, .32, .5,  -.85, .45, 1],
      [.6,  -1.15,.18, 1.15,.5,  .3,  .42, -.78, .42, .9],
      [1,   -.15, .35, .3,  .06, .03, .02, -.05, .05, .15],
    ];
    // 슬라이딩 태클: 미끄러지며 낮아짐 → 엉덩이로 미끄러지며 앞다리는 쭉, 뒷다리는 접어 깔기 → 일어나기
    // [진행도, 앞다리 엉덩이, 앞다리 무릎, 뒷다리 엉덩이, 뒷다리 무릎, 상체(음수 = 뒤로 눕힘), 몸 낮춤, 팔 짚기]
    // (상체를 뒤로 눕히면 골반도 함께 기울어 다리가 앞으로 들리므로, 엉덩이 각에서 상체 각을 빼 앞다리가 땅과 나란하게 한다)
    // 엉덩이가 땅(0.15m)에 닿도록 낮추고, 앞다리는 잔디와 나란히(엉덩이 + 상체 ≈ -1.6), 뒷다리는 깊게 접는다.
    const SLIDE = [
      [0,   -.75, .45, -.1,  .75, .12, .12, 0],
      [.14, -.95, .15, -.35, 1.5, -.45, .55, .7],
      [.5,  -.85, .04, -.25, 1.95,-.75, .74, 1],
      [.8,  -.9,  .15, -.35, 1.9, -.65, .7,  .95],
      [1,   -.35, .7,  -.5,  1.4, .1,  .32, .25],
    ];

    // ── 실사 선수 모형 (Quaternius Ultimate Modular Characters, CC0) ──
    // 서 있기·걷기·달리기(앞·뒤·옆)는 모형에 담긴 동작 클립으로 움직이고, 클립에 없는 축구 동작
    // (킥·태클·슬라이딩·헤딩·다이빙·세리머니·개인기)은 숨겨 둔 기본 인형의 관절 방향에 뼈를 맞춰 섞는다.
    // 모형을 못 불러오면 기본 인형을 그대로 쓴다.
    const skinned = { ready: false };
    const zeroMatrix = new T.Matrix4().makeScale(0, 0, 0);
    const _v1 = new T.Vector3(), _v2 = new T.Vector3(), _v3 = new T.Vector3();
    const _q1 = new T.Quaternion(), _q2 = new T.Quaternion(), _q3 = new T.Quaternion();
    const UP = new T.Vector3(0, 1, 0);
    const _w = Array.from({ length: 8 }, () => new T.Vector3()); // driveSkinned 임시 벡터
    const _aU = new T.Vector3(), _aL = new T.Vector3(), _aN = new T.Vector3(), _aF = new T.Vector3(), _aS = new T.Vector3(); // 팔 흔들기 임시 벡터
    const _tapL = new T.Vector3(), _tapD = new T.Vector3(), _tapT = new T.Vector3(), _tapQ = new T.Quaternion(), _tapQ2 = new T.Quaternion();
    // 드리블 터치 종류별 자세 (모션 캡처 위에 더함): f 허벅지 앞으로, a 몸 안쪽으로(음수 = 바깥), s 정강이 펴기, yaw 발끝 바깥으로, pitch 발끝 들기
    // lat: 발목을 공 옆으로 비키는 거리(+면 몸 안쪽, 발 안쪽이 공을 향함), back: 공 뒤로 떨어진 거리, y: 발목 높이(발바닥 터치)
    const TAP_POSE = {
      push:    { f: 0.6,  a: 0,    s: 0.55, yaw: 0,    pitch: -0.2,  lat: 0,     back: 0.17 }, // 발등: 발끝을 내려 공 뒤를 민다
      knock:   { f: 0.8,  a: 0,    s: 0.6,  yaw: 0,    pitch: -0.3,  lat: 0,     back: 0.17 },
      close:   { f: 0.4,  a: 0.25, s: 0.4,  yaw: 0.7,  pitch: 0,     lat: 0.07,  back: 0.17 }, // 인사이드 툭
      infoot:  { f: 0.45, a: 0.25, s: 0.45, yaw: 0.6,  pitch: -0.05, lat: 0.06,  back: 0.17 },
      outfoot: { f: 0.45, a: -0.2, s: 0.45, yaw: -0.5, pitch: -0.1,  lat: -0.07, back: 0.15 }, // 아웃사이드: 발 바깥쪽으로 밀기
      trap:    { f: 0.35, a: 0.3,  s: 0.35, yaw: 0.85, pitch: 0.2,   lat: 0.07,  back: 0.16 },  // 공 받기: 발 안쪽을 공 쪽으로 세우고 발끝을 살짝 든다
      inside:  { f: 0.45, a: 0.55, s: 0.45, yaw: 0.9,  pitch: 0,     lat: 0.07,  back: 0.17 },
      outside: { f: 0.45, a: -0.4, s: 0.45, yaw: -0.6, pitch: 0,     lat: -0.07, back: 0.17 },
      sole:    { f: 1.35, a: 0,    s: 0,    yaw: 0,    pitch: 0.9,   lat: 0,     back: 0.04, y: 0.27, sole: true },
      roll:    { f: 1.0,  a: 0,    s: 0.1,  yaw: 0.1,  pitch: 0.75,  lat: 0,     back: 0.0,  y: 0.24, sole: true }, // 발바닥으로 공 위를 굴려 앞으로
    };
    let disposed = false;
    function loadSkinned() {
      if (!T.GLTFLoader || !T.SkeletonUtils) return;
      loadSkinnedAsset().then((gltf) => {
        if (disposed) return; // 받는 사이 경기를 닫았다
        try { setupSkinned(gltf); skinned.ready = true; }
        catch (e) { console.warn("[kickru] 실사 선수 모형을 쓰지 못해 기본 모형으로 그립니다", e); }
      }, (e) => console.warn("[kickru] 실사 선수 모형을 불러오지 못했습니다", e));
    }
    function setupSkinned(gltf) {
      prepareSkinnedAsset(gltf);
      const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
      const base = {};
      gltf.scene.traverse((o) => { if (o.isMesh) base[o.material.name] = o.material; });
      const tinted = (name, color, rough = 0.8) => {
        const m = base[name].clone();
        m.color = new T.Color(color);
        m.roughness = rough;
        m.metalness = 0;
        own(m);
        return m;
      };
      // 3D 상의 자체에 인쇄해 등판을 따라 구부러지게 한다. 선수별로 색상 맵만 따로 만든다.
      function printShirt(base, kit, p) {
        const shirt = own(base.clone());
        const ink = (c, w, h) => {
          c.drawImage(base.map.image, 0, 0, w, h);
          c.textAlign = "center"; c.lineJoin = "round";
          c.strokeStyle = kit.shirt; c.fillStyle = kit.num || "#fff";
          const print = (text, y, font, width, line) => {
            c.font = font; c.lineWidth = line;
            c.strokeText(text, w/2, y, width); c.fillText(text, w/2, y, width);
          };
          print(String(p.name || "").toUpperCase(), 123, "900 38px Arial, Malgun Gothic", 220, 6);
          print(String(p.num), 302, "900 192px Arial", 208, 11);
        };
        shirt.map = texture(1024, 512, ink);
        shirt.userData.reprint = () => { ink(shirt.map.image.getContext("2d"), 1024, 512); shirt.map.needsUpdate = true; };
        shirt.map.wrapS = T.RepeatWrapping;
        return shirt;
      }
      // 발등 끈과 양옆의 패널은 팀과 관계없이 축구화 색별로 공유한다.
      const boots = new Map();
      function footballBoot(color) {
        if (boots.has(color)) return boots.get(color);
        const boot = withEnv(tinted("Red_Dark", "#fff", .46), .35);
        boot.map = texture(256, 128, (c, w, h) => {
          c.fillStyle = color; c.fillRect(0,0,w,h);
          const trim = color === "#f2f2ee" ? "#162234" : "#faf6e8";
          for (const side of [-1,1]) {
            c.save(); c.translate(0,64); c.scale(1,side);
            c.fillStyle = "rgba(10,16,30,.4)";
            c.beginPath(); c.moveTo(0,14); c.lineTo(60,26); c.lineTo(96,64); c.lineTo(0,64); c.fill();
            c.fillStyle = trim;
            c.beginPath(); c.moveTo(55,46); c.lineTo(128,22); c.lineTo(191,38);
            c.lineTo(132,34); c.lineTo(80,53); c.fill();
            c.strokeStyle = "rgba(0,0,0,.28)"; c.lineWidth = 2;
            for (let i=0; i<3; i++) {
              c.beginPath(); c.moveTo(190+i*11,0); c.quadraticCurveTo(185+i*11,22,170+i*11,52); c.stroke();
            }
            c.restore();
          }
          c.strokeStyle = trim; c.lineWidth=4; c.lineCap="round";
          for (let x=88; x<=155; x+=13) {
            c.beginPath(); c.moveTo(x,53); c.lineTo(x+5,75); c.stroke();
          }
        });
        boots.set(color,boot);
        return boot;
      }
      const kitCache = new Map();
      const kitMats = (kit, bootColor, plain, sponsor) => {
        const key = [kit.shirt, kit.shirt2, kit.shorts, kit.socks, bootColor, plain, sponsor].join("|");
        if (!kitCache.has(key)) {
          // 실사 모형 상의: 기본 인형과 같은 무늬 텍스처를 쓰되 원단 요철·반사광을 더한 별도 재질
          const base = kitMaterial(kit, plain, sponsor);
          base.map.wrapS = T.RepeatWrapping; // 뒤쪽 이음매에서 u가 1을 넘는다
          base.map.needsUpdate = true;
          const shirt = withEnv(own(new T.MeshStandardMaterial({ map: base.map, roughness: 0.78, normalMap: fabricNormal, normalScale: new T.Vector2(.13, .13) })), 0.35);
          kitCache.set(key, {
            shirt,
            shorts: withEnv(own(new T.MeshStandardMaterial({ map: shortsTexture(kit), roughness: 0.7, normalMap: fabricNormal, normalScale: new T.Vector2(.11, .11) })), 0.4),
            boot: footballBoot(bootColor),
            sole: tinted("White", "#e5e7e2", 0.6),
            socks: own(new T.MeshStandardMaterial({ map: sockTexture(kit), roughness: 0.9 })),
          });
        }
        return kitCache.get(key);
      };
      // 반바지: 옆선 줄(보조색), 허리 밴드, 왼쪽 앞 작은 번호 자리, 원단 질감
      function shortsTexture(kit) {
        const map = texture(256, 128, (c, w, h) => {
          c.fillStyle = kit.shorts; c.fillRect(0, 0, w, h);
          c.fillStyle = kit.shirt2 || "#ffffff";
          for (const u of [0.25, 0.75]) c.fillRect(u * w - 5, 0, 10, h);
          c.fillStyle = "rgba(0,0,0,0.28)"; c.fillRect(0, 0, w, h * 0.12);   // 허리 밴드 (위 = v 1)
          c.fillStyle = "rgba(255,255,255,0.12)"; c.fillRect(0, h * 0.92, w, h * 0.08); // 밑단
          for (let y = 0; y < h; y += 2) for (let x = (y / 2) % 2 * 2; x < w; x += 4) { c.fillStyle = "rgba(0,0,0,0.06)"; c.fillRect(x, y, 2, 2); }
        });
        map.wrapS = T.RepeatWrapping;
        return map;
      }
      // 양말: 위쪽에 보조색 띠 두 줄, 세로 골지
      function sockTexture(kit) {
        return texture(128, 128, (c, w, h) => {
          c.fillStyle = kit.socks; c.fillRect(0, 0, w, h);
          c.fillStyle = kit.shirt2 || "#ffffff";
          c.fillRect(0, h * 0.89, w, h * 0.07);
          c.fillRect(0, h * 0.81, w, h * 0.04);
          for (let x = 0; x < w; x += 4) { c.fillStyle = "rgba(0,0,0,0.1)"; c.fillRect(x, 0, 2, h); }
        });
      }
      const sockGeo = lathe([
        // 무릎 아래 밴드, 종아리 근육과 발목까지 한 메시로 잇는다. 정강이 축은 아래가 +Y다.
        [.024,-.158],[.052,-.154],[.058,-.15],[.059,-.127],[.057,-.12],[.064,-.067],
        [.061,-.025],[.054,.028],[.05,.064],[.047,.09],[.045,.12],[.041,.149],
        [.043,.155],[.04,.16],[.039,.18],[.041,.186],[.037,.195],[.036,.213],
      ], 20);
      const gloveGeo = own(window.KickruModel.keeperGlove());
      let keeperArms;
      // 선수 재질에만 쓰는 반사광: 하늘·조명탑·관중석·잔디 색을 흐리게 담은 환경맵
      const envMap = (() => {
        const env = new T.Scene();
        const sky = new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true }));
        const col = [], top = new T.Color("#dbe9f5"), mid = new T.Color("#7c8a96"), low = new T.Color("#3d6b35");
        const sp = sky.geometry.attributes.position;
        for (let i = 0; i < sp.count; i++) { const h = sp.getY(i) / 50; const c = h > 0 ? mid.clone().lerp(top, h) : mid.clone().lerp(low, Math.min(1, -h * 3)); col.push(c.r, c.g, c.b); }
        sky.geometry.setAttribute("color", new T.Float32BufferAttribute(col, 3));
        env.add(sky);
        for (let k = 0; k < 4; k++) { // 조명탑
          const lamp = new T.Mesh(new T.PlaneGeometry(10, 5), new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }));
          const a = Math.PI / 4 + k * Math.PI / 2;
          lamp.position.set(Math.cos(a) * 40, 22, Math.sin(a) * 40);
          lamp.lookAt(0, 0, 0);
          env.add(lamp);
        }
        const pm = new T.PMREMGenerator(renderer);
        const tex = own(pm.fromScene(env, 0.035).texture);
        pm.dispose();
        sky.geometry.dispose(); sky.material.dispose();
        return tex;
      })();
      const withEnv = (m, k) => { m.envMap = envMap; m.envMapIntensity = k; m.needsUpdate = true; return m; };
      const gloveMat = withEnv(own(new T.MeshStandardMaterial({ vertexColors: true, roughness: .56 })), .35);
      // 원단 요철(노멀맵): 촘촘한 피케 조직
      const fabricNormal = (() => {
        const n = 64, hgt = new Float32Array(n * n);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) hgt[y * n + x] = Math.sin(x / n * Math.PI * 16) * Math.sin(y / n * Math.PI * 16) * 0.5 + Math.random() * 0.25;
        const tex = texture(n, n, (c) => {
          const img = c.createImageData(n, n);
          for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const hx = hgt[y * n + (x + 1) % n] - hgt[y * n + (x + n - 1) % n], hy = hgt[((y + 1) % n) * n + x] - hgt[((y + n - 1) % n) * n + x];
            const l = Math.hypot(hx, hy, 1);
            const o = (y * n + x) * 4;
            img.data[o] = (-hx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (-hy / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
          }
          c.putImageData(img, 0, 0);
        });
        tex.colorSpace = T.NoColorSpace;
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.repeat.set(36, 18);
        return tex;
      })();
      // 눈 텍스처 (u: 코 쪽 0 → 바깥 1, v: 아래 0 → 위 1): 흰자 · 홍채 · 동공 · 반사광 · 윗눈꺼풀 그늘과 속눈썹 선
      const eyeTexCache = new Map();
      function eyeTexture(iris) {
        if (eyeTexCache.has(iris)) return eyeTexCache.get(iris);
        const map = texture(128, 64, (c, w, h) => {
          c.fillStyle = "#c6b8a9"; c.fillRect(0, 0, w, h);
          const sh = c.createRadialGradient(w * 0.45, h * 0.55, h * 0.2, w * 0.45, h * 0.55, w * 0.6);
          sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(120,80,70,0.55)");
          c.fillStyle = sh; c.fillRect(0, 0, w, h);
          const ix = w * 0.48, iy = h * 0.40, ir = h * 0.54;
          const ig = c.createRadialGradient(ix, iy, ir * 0.2, ix, iy, ir);
          ig.addColorStop(0, iris); ig.addColorStop(0.85, iris); ig.addColorStop(1, "#140d09");
          c.fillStyle = ig; c.beginPath(); c.arc(ix, iy, ir, 0, Math.PI * 2); c.fill();
          c.fillStyle = "#070504"; c.beginPath(); c.arc(ix, iy, ir * 0.49, 0, Math.PI * 2); c.fill();
          c.fillStyle = "rgba(255,255,255,0.9)"; c.beginPath(); c.arc(ix + ir * 0.35, iy - ir * 0.35, ir * 0.16, 0, Math.PI * 2); c.fill();
          const lid = c.createLinearGradient(0, 0, 0, h * 0.45);
          lid.addColorStop(0, "rgba(30,18,14,0.95)"); lid.addColorStop(0.35, "rgba(60,38,30,0.5)"); lid.addColorStop(1, "rgba(60,38,30,0)");
          c.fillStyle = lid; c.fillRect(0, 0, w, h * 0.45);
          c.fillStyle = "rgba(90,55,45,0.35)"; c.fillRect(0, h * 0.9, w, h * 0.1);
        });
        eyeTexCache.set(iris, map);
        return map;
      }
      // 머리카락 결 (머리색에 곱해짐)
      const hairTex = texture(512, 256, (c, w, h) => {
        c.fillStyle = "#aeaeae"; c.fillRect(0, 0, w, h);
        // 두피 경계는 잔털 사이로 이마가 드러나도록 가닥별로 시작점을 달리한다.
        c.clearRect(0, h - 17, w, 17);
        for (let i = 0; i < 1800; i++) {
          const x = Math.random() * w, sweep = 27 * Math.sin(2 * Math.PI * x / w);
          const g = Math.floor(60 + 195 * Math.random());
          c.strokeStyle = "rgba(" + g + "," + g + "," + g + ",.85)";
          c.lineWidth = .65 + Math.random();
          c.beginPath(); c.moveTo(x, h - Math.random() * 19);
          c.quadraticCurveTo(x + sweep, h*.47, x + sweep * .72, 0);
          c.stroke();
        }
      });
      hairTex.wrapS = T.RepeatWrapping;
      const browAlpha = texture(128, 32, (c, w, h) => {
        for (let y = 0; y < h; y++) {
          const density = Math.sin(Math.PI * y / h);
          for (let x = 0; x < w; x++) {
            const opacity = Math.min(1, density * 1.8) * Math.min(1, x / 17) * (.8 + .2 * Math.sin(x * 3 + y * .6));
            c.fillStyle = "rgba(255,255,255," + opacity + ")";
            c.fillRect(x, y, 1, 1);
          }
        }
      });
      // 피부의 잔결을 따라 맺히는 작은 반사광을 선수들이 공유한다.
      const pores = texture(256, 256, (c, w, h) => {
        const pixels = c.createImageData(w, h);
        for (let i = 0; i < pixels.data.length; i += 4) {
          pixels.data[i+1] = Math.random() < .035 ? 130 : 220 + Math.random()*35;
          pixels.data[i+3] = 255;
        }
        c.putImageData(pixels, 0, 0);
      });
      pores.colorSpace = T.NoColorSpace;
      pores.wrapS = pores.wrapT = T.RepeatWrapping;
      pores.repeat.set(8, 8);
      const commits = [];
      // 발 뼈의 +Y가 발끝을 향한다. 디딤발은 잔디와 평행하게 하고 발끝만 조금 바깥으로 연다.
      const sole = {};
      for (const side of [1, -1]) sole[side] = new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, side * 0.09, 0, "YXZ"));
      for (const fig of figures) {
        const p = fig.p;
        const model = T.SkeletonUtils.clone(gltf.scene);
        const kit = p.role === "GK" ? game.kits[p.team === "home" ? "myGk" : "oppGk"] : p.colors;
        const boot = ["#1f2329", "#f2f2ee", "#e8502b", "#2563eb", "#facc15"][(p.slotIdx * 7 + (p.team === "home" ? 0 : 2)) % 5];
        const official = p.team === "ref";
        const mats = kitMats(kit, boot, p.role === "GK" || official, !official);
        const jersey = official ? mats.shirt : printShirt(mats.shirt, kit, p);
        // 피부의 원래 혈색을 유지한 채 선수별 피부색에 맞춰 밝기와 색조를 조절한다.
        const skinTint = () => { const t = new T.Color(p.skin); t.r = .10 + t.r * 1.02; t.g = .095 + t.g * 1.50; t.b = .088 + t.b * 2.45; return t; };
        const tint = skinTint();
        const skin = withEnv(tinted("PlayerSkin", tint, .53), .45);
        skin.normalScale.set(.41, -.41);
        skin.roughnessMap = pores;
        const hair = withEnv(tinted("Hair", p.hair, 0.6), 0.5);
        hair.map = hairTex;
        hair.color.lerp(new T.Color(0x392a22), .21);
        hair.alphaTest = .6;
        hair.bumpMap = hairTex;
        hair.bumpScale = .0018;
        const brow = own(hair.clone());
        brow.map = browAlpha;
        brow.bumpMap = null;
        brow.alphaTest = .12;
        brow.transparent = true;
        brow.depthWrite = false;
        const iris = ["#4a2f1f", "#3b2618", "#5b3a22", "#2f4a5a", "#4d5a3a"][(p.slotIdx * 3 + (p.team === "home" ? 0 : 2)) % 5];
        const eyes = withEnv(own(new T.MeshStandardMaterial({ map: eyeTexture(iris), roughness: 0.18, metalness: 0 })), 0.6);

        // 사용하지 않는 두 얼굴은 복제본에서만 떼어 관절 갱신과 그림자 계산에서 제외한다.
        const head = p.team === "ref" ? 0 : (p.slotIdx * 5 + (p.team === "home" ? 0 : 1)) % 3;
        ["Head_A", "Head_B", "Head_C"].forEach((n, i) => { const h = model.getObjectByName(n); if (h && i !== head) h.removeFromParent(); });
        const detail = [], lids = [], features = [];
        model.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.frustumCulled = false;
          const n = o.material.name;
          if (p.role === "GK" && n === "PlayerSkin" && o.name === "Cube010") {
            keeperArms ||= own(window.KickruModel.keeperSleeves(o.geometry));
            o.geometry = keeperArms;
          }
          if (n === "Eye" || n === "Eyebrows") features.push(o);
          if (n === "Hair" || n === "PlayerSkin" || n === "LightBlue" || n === "LightBrown") {
            detail.push({ mesh: o, near: o.geometry, far: distantGeometry(o, n) });
          }
          if (o.geometry.morphAttributes.position) lids.push(o);
          o.material = n === "LightBrown" ? jersey : n === "LightBlue" ? mats.shorts : n === "Red_Dark" ? mats.boot
            : n === "White" ? mats.sole : n === "Eye" ? eyes : n === "PlayerSkin" ? skin : n === "Hair" ? hair : n === "Eyebrows" ? brow : o.material;
        });
        // GLTFLoader는 이름의 "."을 지우므로 (LowerLeg.L → LowerLegL) 같은 방식으로 찾는다.
        const bone = (n) => model.getObjectByName(T.PropertyBinding.sanitizeNodeName(n));
        const bones = {
          body: bone("Body"), spine: [bone("Abdomen"), bone("Torso"), bone("Chest")], head: bone("Head"),
          upLeg: { 1: bone("UpperLeg.L"), [-1]: bone("UpperLeg.R") }, lowLeg: { 1: bone("LowerLeg.L"), [-1]: bone("LowerLeg.R") },
          foot: { 1: bone("Foot.L"), [-1]: bone("Foot.R") },
          upArm: { 1: bone("UpperArm.L"), [-1]: bone("UpperArm.R") }, lowArm: { 1: bone("LowerArm.L"), [-1]: bone("LowerArm.R") },
          wrist: { 1: bone("Wrist.L"), [-1]: bone("Wrist.R") },
        };
        // 머리와 상체 크기에 작은 개인차를 둔다. 균일한 배율로 자식 관절의 회전축을 유지한다.
        const build = ((p.slotIdx * 3 + (p.team === "home" ? 1 : 2)) % 5) - 2;
        // 키는 모델 전체에, 상체 발달 정도는 가슴과 팔에만 적용한다.
        const height = official ? 1 : p.role === "GK" ? 1.047 : 1 + ((p.slotIdx * 5 + head) % 7 - 3) * .013;
        model.scale.setScalar(height);
        bones.head.scale.multiplyScalar(1 - build * .013);
        bones.spine[2].scale.multiplyScalar(1 + build * .024);
        for (const side of [1, -1]) {
          bones.upArm[side].scale.multiplyScalar(1.035 + build * .009);
          if (p.role === "GK") {
            const glove = new T.Mesh(gloveGeo, gloveMat);
            glove.name = "KeeperGlove";
            glove.scale.x = side;
            glove.castShadow = true;
            bones.wrist[side].add(glove);
          }
        }
        // 양말: 정강이 뼈를 따라 무릎 아래부터 발목까지
        for (const s of [1, -1]) {
          const sock = new T.Mesh(sockGeo, mats.socks);
          sock.position.set(0, 0.24, 0);
          sock.castShadow = true;
          bones.lowLeg[s].add(sock);
        }
        // 부심 깃발
        if (p.role === "AR" && bones.wrist[-1]) {
          const flagMesh = new T.Mesh(box, basic({ color: 0xfacc15 }));
          flagMesh.scale.set(0.012, 0.18, 0.22);
          flagMesh.position.set(0, 0.25, 0.1);
          bones.wrist[-1].add(flagMesh);
        }
        // 다리 길이(쉬는 자세): 정강이 뼈 시작 → 발 뼈
        model.updateMatrixWorld(true);
        const shinLen = { 1: 0, [-1]: 0 };
        for (const s of [1, -1]) shinLen[s] = bones.lowLeg[s].getWorldPosition(_v1).distanceTo(bones.foot[s].getWorldPosition(_v2));
        const mixer = new T.AnimationMixer(model);
        const act = (name) => { if (!clips[name]) return null; const a = mixer.clipAction(clips[name]); a.play(); a.setEffectiveWeight(0); return a; };
        // UAL 모션 캡처를 우리 뼈대로 옮겨 구운 클립(M_)이 있으면 그것을 쓰고, 없으면 원래 클립을 쓴다.
        const pick = (m, fb) => act(clips[m] ? m : fb);
        const actions = {
          idle: pick("M_Idle", "Idle"), walk: pick("M_Walk", "Walk"), run: pick("M_Jog", "Run"), sprint: pick("M_Sprint", "Run"),
          back: act("Run_Back"), left: act("Run_Left"), right: act("Run_Right"),
        };
        // 특수 동작(진행도에 맞춰 직접 시간을 정한다): 슬라이딩, 넘어짐·일어나기, 점프, 세리머니
        const special = {};
        for (const [k, n] of [["slideS", "M_SlideStart"], ["slideL", "M_SlideLoop"], ["slideE", "M_SlideExit"], ["knock", "M_Knockback"], ["getup", "M_GetUp"], ["jump", "M_JumpLoop"], ["dance", "M_Dance"], ["yes", "M_Yes"]]) {
          if (clips[n]) { const a = act(n); a.timeScale = 0; special[k] = a; }
        }
        // 걷기·조깅·질주는 한 걸음 주기를 맞춰 섞는다: 클립마다 왼발이 가장 앞에 나온 순간을 0으로 삼는다.
        const footPhase = (a) => {
          const c = a.getClip();
          const ft = c.tracks.find((t) => t.name === "FootL.position"), bt = c.tracks.find((t) => t.name === "Body.position");
          if (!ft || !bt || ft.times.length !== bt.times.length) return 0;
          let best = 0, bi = 0;
          for (let i = 0; i < ft.times.length; i++) { const z = ft.values[i * 3 + 2] - bt.values[i * 3 + 2]; if (i === 0 || z > best) { best = z; bi = i; } }
          return ft.times[bi] / c.duration;
        };
        for (const k of ["walk", "run", "sprint"]) { actions[k].timeScale = 0; actions[k].userData = { offset: footPhase(actions[k]) }; }
        if (Object.values(actions).some((a) => !a) || !bones.body || bones.spine.some((b) => !b)) throw new Error("모형에 필요한 동작·뼈가 없습니다");
        commits.push(() => {
          scene.add(model);
          // 덧입히는 뼈의 클립 자세를 저장해 둔다 (driveSkinned 참고)
          const posed = [bones.head, bones.body, ...bones.spine, ...[1, -1].flatMap((k) => [bones.upLeg[k], bones.lowLeg[k], bones.foot[k], bones.upArm[k], bones.lowArm[k], bones.wrist[k]]).filter(Boolean)]
            .filter(Boolean).map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone() }));
          fig.restyle = () => { jersey.userData.reprint?.(); skin.color.copy(skinTint()); hair.color.set(p.hair).lerp(new T.Color(0x392a22), .21); brow.color.copy(hair.color); };
          fig.sk = { model, detail, lids, features, far: false, mixer, actions, special, bones, shinLen, posed, phase: 0, plant: new T.Vector3(), sole };
          p.__skinned = true;
          if (fig.number) fig.number.visible = false;
        });
      }
      commits.forEach((c) => c());
    }

    // 뼈 하나를 세계 좌표의 목표 방향(dir)으로 돌린다. 뼈는 자기 +Y 방향으로 뻗어 있다. w는 섞는 비율.
    function aimBone(bone, dir, w) {
      if (!bone || w <= 0) return;
      bone.getWorldQuaternion(_q1);
      _v3.copy(UP).applyQuaternion(_q1);
      _q2.setFromUnitVectors(_v3, _v1.copy(dir).normalize());
      _q2.multiply(_q1);                         // 새 세계 회전
      bone.parent.getWorldQuaternion(_q3).invert();
      _q3.multiply(_q2);                         // 부모 기준 회전
      bone.quaternion.slerp(_q3, w);
      // 다음 관절의 세계 좌표 조회 시 부모까지 갱신된다. 손가락까지 매번 순회하지 않는다.
    }

    // 터치와 디딤발이 같은 다리 길이를 사용한다. 목표는 _w 밖에 두고, 발 회전은 호출부에서 정한다.
    function reachAnkle(s, sgn, target, fwd, weight) {
      const upB = s.bones.upLeg[sgn], low = s.bones.lowLeg[sgn], foot = s.bones.foot[sgn];
      const kneeP = low.getWorldPosition(_w[0]), hipP = upB.getWorldPosition(_w[1]);
      const shinOld = foot.getWorldPosition(_w[4]).sub(kneeP);
      // 두 관절 IK: 엉덩이(H)·무릎(K)·발목(A). 무릎은 앞쪽으로 굽는다.
      const L1 = kneeP.distanceTo(hipP), L2 = s.shinLen[sgn];
      const toA = _w[2].subVectors(target, hipP);
      let dA = toA.length();
      dA = Math.min(Math.max(dA, Math.abs(L1 - L2) + 0.02), L1 + L2 - 0.005);
      toA.normalize();
      const along = (L1 * L1 - L2 * L2 + dA * dA) / (2 * dA);
      const hgt = Math.sqrt(Math.max(0, L1 * L1 - along * along));
      const pole = _w[5].copy(fwd).addScaledVector(toA, -fwd.dot(toA)).normalize();
      const kneeT = _w[6].copy(hipP).addScaledVector(toA, along).addScaledVector(pole, hgt);
      const ankleT = _tapD.copy(hipP).addScaledVector(toA, dA);
      aimBone(upB, _w[2].subVectors(kneeT, hipP), weight);
      const kneeNow = low.getWorldPosition(_w[0]);
      aimBone(low, _w[2].subVectors(ankleT, kneeNow), weight);
      const shinNew = _w[6].copy(UP).applyQuaternion(low.getWorldQuaternion(_q1));
      const tip = low.getWorldPosition(_w[7]).addScaledVector(shinNew, s.shinLen[sgn]);
      foot.position.copy(foot.parent.worldToLocal(tip));
      _q2.setFromUnitVectors(shinOld.normalize(), shinNew).multiply(foot.getWorldQuaternion(_q3));
    }

    // 지지 구간에는 발목을 이동 거리만큼 뒤로 보낸다. 발을 뗀 뒤에는
    // 뒤꿈치를 접었다가 무릎을 앞으로 내며 다음 착지로 잇는다.
    const strideEuler = new T.Euler(0, 0, 0, "YXZ");
    function strideFeet(fig, length, run, sprint, weight) {
      const s = fig.sk, p = fig.p;
      const smooth = T.MathUtils.smoothstep;
      const heading = Math.atan2(p.vy, p.vx);
      const dx = Math.cos(heading), dz = -Math.sin(heading);
      const front = .28 + .05 * run;
      const support = (.69 + .10 * run + .06 * sprint) / length;
      const land = .05 + .025 * run;
      const back = front - length * support;
      const lift = .09 + .19 * run + .14 * sprint;
      const flex = .06 * Math.min(1, Math.abs(p.acceleration || 0) / 20)
        + .12 * Math.abs(p.lean || 0) + .045 * (p.jockey || 0);
      // 양쪽 엉덩이의 평균 높이를 기준으로 착지 때 낮아지고 발을 뗀 뒤 올라간다.
      const hips = s.bones.upLeg;
      const height = (hips[1].getWorldPosition(_v1).y + hips[-1].getWorldPosition(_v2).y) * .5;
      const bounce = Math.cos(4 * Math.PI * (s.phase - land - .11));
      const pelvis = .881 - .031 * run - (.014 + .029 * run) * bounce - flex;
      s.bones.body.position.y += (pelvis - height / s.model.scale.y) * weight;
      for (const side of [1, -1]) {
        const phase = (s.phase + (side === 1 ? 1 : 1.5) - land) % 1;
        let forward = front - length * phase;
        let rise = 0;
        let pitch = (.46 + .23 * run) * smooth(phase / support, .57, 1);
        if (phase > support) {
          const u = (phase - support) / (1 - support);
          // 양 끝의 속도를 지지 구간과 맞춘 3차 보간. 뒤꿈치는 회수 초반에 가장 높다.
          forward = back + (front - back) * smooth(u, 0, 1)
            - length * (1 - support) * u * (1 - u) * (1 - 2 * u);
          rise = lift * Math.sin(Math.PI * u) ** 2 * (1.25 - .6 * u);
          pitch = pitch * (1 - smooth(u, .20, .85)) - .15 * Math.sin(Math.PI * smooth(u, .62, 1));
        }
        const width = side * (.12 - .033 * run + .045 * (p.jockey || 0));
        const y = .028 + rise + Math.sin(pitch) * (pitch > 0 ? .202 : -.064);
        const target = _tapT.set(p.x + dx * forward + dz * width, y, -p.y + dz * forward - dx * width);
        reachAnkle(s, side, target, _w[3].set(dx, 0, dz), weight);
        const yaw = heading + Math.PI / 2 - fig.yaw + side * (.095 - .05 * run);
        _tapQ.setFromEuler(strideEuler.set(Math.PI / 2 + pitch, yaw, 0));
        s.bones.foot[side].quaternion.slerp(_tapQ, weight);
      }
    }

    // 수비 자세에서는 가슴을 상대에게 둔 채 옆으로 밀고 뒷발을 끌어온다.
    // 두 발이 교차하지 않도록 옆걸음의 지지 거리는 전후 이동보다 짧게 잡는다.
    function guardSteps(fig, cycle, weight) {
      const s = fig.sk, p = fig.p, b = s.bones, speed = p.moving || 0;
      const left = _aS.set(Math.cos(fig.yaw), 0, -Math.sin(fig.yaw));
      const fwd = _aF.set(-left.z, 0, left.x);
      const lateral = (p.vx*left.x - p.vy*left.z) / Math.max(.01, speed);
      const advance = (p.vx*fwd.x - p.vy*fwd.z) / Math.max(.01, speed);
      const move = T.MathUtils.smoothstep(speed, .08, .85);
      const width = .19 + .06*Math.abs(lateral)*move + .035*fig.ready;
      const span = .54 - .24*Math.abs(lateral);
      const support = span / cycle;
      const pulse = .5 - .5*Math.cos(4*Math.PI*(s.phase - support*.5));
      const hips = (b.upLeg[1].getWorldPosition(_v1).y + b.upLeg[-1].getWorldPosition(_v2).y)*.5;
      const sink = (.805 + .032*move*pulse - .025*fig.ready)*s.model.scale.y;
      b.body.position.y += (sink - hips)*weight/s.model.scale.y;
      for (const side of [1,-1]) {
        const phase = (s.phase + (side === 1 ? 0 : .5)) % 1;
        const swing = Math.max(0, (phase-support)/(1-support));
        // 회수 초반과 착지 직전 속도는 지지 구간과 잇되 발이 반대쪽 무릎까지 넘어가지 않게 한다.
        const edge = (cycle-span)*swing*(1-swing);
        const step = move*(phase <= support ? span*.5 - phase*cycle
          : span*(T.MathUtils.smoothstep(swing,0,1)-.5) - edge*(1-2*swing)/(1+34*edge));
        const rise = .078*move*Math.sin(Math.PI*swing)**2;
        const foot = _tapT.set(p.x, .029*s.model.scale.y + rise, -p.y)
          .addScaledVector(left, side*width + lateral*step)
          .addScaledVector(fwd, side*.045 + advance*step);
        reachAnkle(s, side, foot, _w[3].copy(fwd).addScaledVector(left, side*.25), weight);
        _tapQ.setFromEuler(strideEuler.set(Math.PI/2 + .85*rise, side*.23 + lateral*.08, 0));
        b.foot[side].quaternion.slerp(_tapQ, weight);
      }
    }

    // 팔꿈치를 아래·바깥쪽으로 접고, 위팔과 아래팔의 실제 길이 안에서 장갑을 목표로 뻗는다.
    const armVec = Array.from({ length: 8 }, () => new T.Vector3());
    const gloveBasis = new T.Matrix4();
    function keeperArmsPose(fig, weight) {
      const { p, sk: s, yaw } = fig, b = s.bones;
      const [shoulder, goal, dir, elbow, finger, palm, axis, across] = armVec;
      const left = _aS.set(Math.cos(yaw), 0, -Math.sin(yaw)), fwd = _aF.set(-left.z, 0, left.x);
      const dive = fig.dive, sign = p.diveDir || 1;
      const aimY = p.diveHeight || Math.max(.145, game.ball.z);
      const reach = p.diveReach || 1.42;
      const hold = p.holding && game.ball.owner === p;
      const highSave = p.highSave;
      const raised = highSave && p.jump > 0 && !dive
        ? T.MathUtils.smoothstep(.6-p.jump, 0, highSave.rise) * T.MathUtils.smoothstep(p.jump, .025, .26) : 0;
      if (raised) {
        // 점프 동작의 고개 각도를 보정해 공을 올려다보고 잡은 뒤에는 시선도 함께 내린다.
        const head = b.head.getWorldPosition(_v1), ball = game.ball;
        const pitch = Math.atan2(ball.z - head.y, Math.max(.72, Math.hypot(ball.x-head.x, -ball.y-head.z)));
        const facing = _v2.set(0,0,1).applyQuaternion(b.head.getWorldQuaternion(_q1));
        const current = Math.asin(T.MathUtils.clamp(facing.y,-1,1));
        b.head.rotateX(T.MathUtils.clamp(current-pitch, -.98, .42)*raised);
      }
      for (const side of [1,-1]) {
        const upper = b.upArm[side], lower = b.lowArm[side], wrist = b.wrist[side];
        upper.getWorldPosition(shoulder);
        const l1 = lower.getWorldPosition(_v1).distanceTo(shoulder);
        const l2 = wrist.getWorldPosition(_v2).distanceTo(_v1);
        // 준비할 때는 손바닥을 공 쪽으로 열고 무릎 바깥에 손을 둔다.
        goal.copy(shoulder).addScaledVector(left,side*.195).addScaledVector(fwd,.21).addScaledVector(UP,-.294);
        finger.copy(fwd).multiplyScalar(.59).addScaledVector(UP,-.76).addScaledVector(left,side*.14);
        palm.copy(fwd).addScaledVector(left,-side*.52);
        if (hold) {
          const ball = game.ball;
          goal.set(ball.x, ball.z - .036, -ball.y).addScaledVector(left,side*.174).addScaledVector(fwd,-.087);
          finger.copy(fwd).addScaledVector(UP,.19).addScaledVector(left,-side*.10);
          palm.copy(left).multiplyScalar(-side).addScaledVector(UP,.16);
          if (raised) {
            // 높은 공을 잡은 손을 착지와 함께 앞으로 돌리며 가슴으로 내린다.
            goal.addScaledVector(UP, -.05*raised);
            finger.lerp(axis.copy(UP).addScaledVector(fwd,.45).addScaledVector(left,-side*.19),raised);
            palm.lerp(axis.copy(left).multiplyScalar(-side).addScaledVector(fwd,.44),raised);
          }
        } else if (raised) {
          // 골문 정면으로 뜬 슛은 양쪽 손바닥을 앞으로 열고 엄지가 서로 마주 보게 받는다.
          const shift = T.MathUtils.clamp((highSave.y-p.y)*Math.sin(yaw), -.45, .45);
          const target = across.set(p.x, highSave.z-.094, -p.y)
            .addScaledVector(left,shift+side*.124).addScaledVector(fwd,.31);
          goal.lerp(target, raised);
          finger.lerp(axis.copy(UP).addScaledVector(left,-side*.23).addScaledVector(fwd,.12),raised);
          palm.lerp(axis.copy(fwd).addScaledVector(left,-side*.45),raised);
        } else if (dive > 0) {
          const lead = sign === side, high = T.MathUtils.smoothstep(aimY,.65,1.95);
          const up = (aimY - shoulder.y) * 1.6;
          const target = across.set(p.x, aimY + (lead ? -.02 : .13), -p.y)
            .addScaledVector(left, sign*(reach - (lead ? .15 : .32)))
            .addScaledVector(fwd, lead ? .18 : .32);
          goal.lerp(target, dive);
          finger.lerp(axis.copy(left).multiplyScalar(sign*Math.min(1,reach))
            .addScaledVector(UP, Math.max(-.7, Math.min(1.4,up)) + high*.3).normalize(), dive);
          palm.lerp(axis.copy(fwd).addScaledVector(UP, .28*(1-high)), dive);
        }
        dir.subVectors(goal,shoulder);
        const length = T.MathUtils.clamp(dir.length(), Math.abs(l1-l2)+.018, l1+l2-.002);
        dir.normalize();
        const along = (l1*l1-l2*l2+length*length)/(2*length);
        const bend = Math.sqrt(Math.max(0,l1*l1-along*along));
        elbow.copy(left).multiplyScalar(side*.82).addScaledVector(UP,-1).addScaledVector(fwd,-.38);
        elbow.addScaledVector(dir,-elbow.dot(dir)).normalize().multiplyScalar(bend).addScaledVector(dir,along);
        aimBone(upper,elbow,weight);
        aimBone(lower,dir.multiplyScalar(length).sub(elbow),weight);
        // 두 축으로 손목 회전까지 정해 손바닥이 뒤집히지 않게 한다.
        finger.normalize();
        axis.crossVectors(finger,palm).normalize();
        palm.crossVectors(axis,finger);
        gloveBasis.makeBasis(axis,finger,palm);
        _q1.setFromRotationMatrix(gloveBasis);
        wrist.quaternion.slerp(lower.getWorldQuaternion(_q2).invert().multiply(_q1),weight);
      }
    }

    // 매 프레임: 동작 클립을 속도·방향에 맞춰 섞고, 특수 동작이면 기본 인형 관절 방향에 맞춘다.
    function driveSkinned(fig, dt) {
      const s = fig.sk, p = fig.p;
      const on = game.useSkinned !== false;
      s.model.visible = on;
      if (fig.number) fig.number.visible = !on && p.team !== "ref";
      if (!on) return;
      s.model.position.copy(fig.root.position); // 점프·오버헤드킥 높이 포함
      s.model.rotation.set(0, fig.root.rotation.y, 0);
      // 몸 기준 이동 방향: 앞으로 달리기·뒷걸음·옆걸음
      const h = fig.yaw - Math.PI / 2, speed = p.moving || 0;
      const along = (p.vx * Math.cos(h) + p.vy * Math.sin(h)) || 0;
      const side = (-p.vx * Math.sin(h) + p.vy * Math.cos(h)) || 0;
      const move = Math.min(1, speed / 0.6);
      const clamp01 = (v) => Math.min(1, Math.max(0, v));
      const walkW = move * clamp01(1 - (speed - 1.8) / 0.9);   // 1.8m/s까지 걷기, 2.7m/s부터 조깅
      const runW = move - walkW;
      const sprintMix = clamp01((speed - 5.6) / 1.1);           // 5.6~6.7m/s에서 조깅 → 전력 질주
      const total = Math.abs(along) + Math.abs(side) + 1e-6;
      const fwdShare = Math.max(0, along) / total, backShare = Math.max(0, -along) / total, sideShare = Math.abs(side) / total;
      const A = s.actions, SP = s.special;
      // 특수 동작 비중 (기본 인형 쪽에서 계산해 넘겨준 값)
      const cs = fig.clipSlide, cf = fig.clipFall;
      const wSlide = SP.slideL ? (cs?.w || 0) : 0, wFall = SP.knock ? (cf?.w || 0) : 0;
      const wJump = SP.jump ? (fig.clipJump || 0) * 0.85 : 0, wCheer = SP.dance ? (fig.clipCheer?.w || 0) : 0;
      const keep = 1 - Math.min(1, wSlide + wFall + wJump + wCheer);
      A.idle.setEffectiveWeight((1 - move) * keep);
      A.walk.setEffectiveWeight(walkW * (fwdShare + sideShare * 0.5 + backShare * 0.3) * keep);
      A.run.setEffectiveWeight(runW * fwdShare * (1 - sprintMix) * keep);
      A.sprint.setEffectiveWeight(runW * fwdShare * sprintMix * keep);
      A.back.setEffectiveWeight((runW * backShare + walkW * backShare * 0.7) * keep);
      A.left.setEffectiveWeight((runW + walkW * 0.5) * sideShare * (side > 0 ? 1 : 0) * keep);
      A.right.setEffectiveWeight((runW + walkW * 0.5) * sideShare * (side < 0 ? 1 : 0) * keep);
      const cycleLen = window.KickruArcadeData.gaitCycleLen(speed);
      // 걸음 박자는 경기 쪽(p.gaitPhase)과 같게 써서 드리블 터치가 발이 뻗는 순간에 맞는다.
      s.phase = Number.isFinite(p.gaitPhase) ? p.gaitPhase : (s.phase + dt * Math.max(speed, 0.4) / cycleLen) % 1;
      if (!Number.isFinite(s.phase)) s.phase = 0;
      for (const k of ["walk", "run", "sprint"]) {
        const a = A[k], d = a.getClip().duration;
        a.time = (((s.phase + a.userData.offset) % 1) + 1) % 1 * d;
      }
      // 뒷걸음·옆걸음 클립은 원래 약 2.8m/s로 움직이는 동작이라 실제 속도에 맞춰 재생 속도를 정한다 (발 미끄러짐 방지).
      const runScale = Math.min(2.6, Math.max(0.5, speed / 2.8));
      A.back.timeScale = A.left.timeScale = A.right.timeScale = runScale;
      // 특수 동작: 진행도에 맞춰 시간을 정한다
      const setSpecial = (a, w, t) => { if (!a) return; a.setEffectiveWeight(w); if (w > 0) a.time = Math.min(a.getClip().duration - 1e-3, Math.max(0, t)); };
      if (SP.slideL) {
        const u = cs?.u || 0;
        const d1 = SP.slideS.getClip().duration, d2 = SP.slideL.getClip().duration, d3 = SP.slideE.getClip().duration;
        setSpecial(SP.slideS, u < 0.35 ? wSlide : 0, 0.15 * d1 + (u / 0.35) * 0.85 * d1);
        setSpecial(SP.slideL, u >= 0.35 && u < 0.78 ? wSlide : 0, ((u - 0.35) / 0.43) * 0.45 * d2);
        setSpecial(SP.slideE, u >= 0.78 ? wSlide : 0, ((u - 0.78) / 0.22) * d3);
      }
      if (SP.knock) {
        const u = cf?.u || 0;
        setSpecial(SP.knock, u < 0.5 ? wFall : 0, (u / 0.5) * SP.knock.getClip().duration);
        setSpecial(SP.getup, u >= 0.5 ? wFall : 0, ((u - 0.5) / 0.5) * SP.getup.getClip().duration);
      }
      setSpecial(SP.jump, wJump, 0.3 * (SP.jump?.getClip().duration || 0));
      if (SP.dance) {
        const kind = fig.clipCheer?.kind;
        setSpecial(SP.dance, kind === "dance" ? wCheer : 0, (game.time * 0.9) % SP.dance.getClip().duration);
        setSpecial(SP.yes, kind === "yes" ? wCheer : 0, (game.time * 0.8) % SP.yes.getClip().duration);
      }
      // 믹서는 값이 바뀐 뼈만 다시 쓰므로(일시정지 중이면 아무것도 안 씀), 지난 프레임에 덧입힌 자세를
      // 클립 자세로 먼저 되돌려야 덧입히기가 쌓이지 않는다.
      for (const r of s.posed) { r.b.position.copy(r.p); r.b.quaternion.copy(r.q); }
      s.mixer.update(dt);
      for (const r of s.posed) { r.p.copy(r.b.position); r.q.copy(r.b.quaternion); }

      const wLeg = fig.wLeg || 0, wArm = fig.wArm || 0, wSpine = fig.wSpine || 0;
      // 가속할 때 몸을 덮고 감속할 때 세운다. 회전 안쪽으로 기울며 시선이 먼저 돌아간다.
      const free = keep * (1 - Math.max(wSpine, wLeg));
      const bank = (p.lean || 0) * free;
      const drive = Math.max(-0.13, Math.min(0.16, (p.acceleration || 0) * 0.009)) * free;
      const forwardW = free * T.MathUtils.smoothstep(along / Math.max(.1, speed), .45, .94);
      const jogging = T.MathUtils.smoothstep(speed, 1.8, 3.7);
      const upright = (.16 * jogging + .13 * sprintMix) * forwardW;
      const twist = fig.kickTwist * keep;
      // 골반이 앞으로 나온 쪽의 어깨는 뒤로 보낸다. 급제동과 방향 전환 때는 팔로 균형을 잡는다.
      const step = Math.PI * 2 * s.phase;
      const counter = forwardW * jogging * (.09 + .055*sprintMix) * Math.cos(step - .22);
      const brace = free * T.MathUtils.smoothstep(-(p.acceleration || 0), 3, 21);
      const ready = (1 - move) * free;
      const breath = Math.sin(2.6 * game.time + p.slotIdx);
      const settle = ready * (.085 + .012*breath);
      for (const sp of s.bones.spine) {
        sp.rotateX((drive - upright + settle) / 3);
        sp.rotateZ(-bank / 3);
        sp.rotateY((twist + bank * .55 + counter) / 3);
      }
      const gaze = game.ball.owner === p ? bank * .9 : fig.neck.rotation.y * .68;
      s.bones.head.rotateY((gaze * free - twist * 0.55) + bank * .45 - counter * .8);
      s.bones.head.rotateX((fig.neck.rotation.x * 0.7) * free - drive * 0.55 + upright * .32);
      s.bones.head.rotateZ(bank * 0.65);
      // 이동 클립마다 다른 고개 숙임을 보정한다. 시선은 앞을 향하고 공이 가까울 때만 아래로 간다.
      const lookDir = _v1.set(0, 0, 1).applyQuaternion(s.bones.head.getWorldQuaternion(_q1));
      const dip = game.ball.owner === p ? .095 + .13 * (fig.tapW || 0)
        : Math.atan2(1.58 - game.ball.z, Math.max(5, Math.hypot(game.ball.x-p.x, game.ball.y-p.y)));
      const pitchError = Math.asin(Math.max(-1, Math.min(1, lookDir.y))) + dip;
      s.bones.head.rotateX(Math.max(-.38, Math.min(.38, pitchError)) * free * .85);

      // ── 팔 흔들기 ──
      // 모션 캡처 팔은 이 모형에 옮겨 붙이면 팔꿈치가 옆으로 벌어지고 손이 배 앞에 머물러 어색하다.
      // 그래서 걸음 박자(s.phase: 0이면 왼발, 0.5면 오른발이 앞)에 맞춰 팔을 직접 흔든다:
      //  같은 쪽 다리와 반대로 앞뒤로(왼발이 앞이면 오른팔이 앞), 빠를수록 크게 흔들고 팔꿈치를 더 굽힌다.
      //  팔꿈치는 몸 가까이, 달릴 때 손은 몸 앞 가운데 쪽으로 살짝 모인다. 특수 동작(킥·태클·세리머니·골키퍼 등)은 기본 인형 팔(wArm)이 덮는다.
      const wProc = 1 - Math.min(1, wArm);
      if (wProc > 0.01 && s.bones.upArm[1] && s.bones.lowArm[1]) {
        const sp = p.moving || 0;
        const run = Math.min(1, Math.max(0, (sp - 1.6) / 3.4)), spr = Math.min(1, Math.max(0, (sp - 5.8) / 2.4));
        const walkAmp = .03 + .35 * Math.min(1, sp / 1.8);
        let amp = walkAmp * (1 - run) + run * (0.7 + 0.3 * spr);
        amp *= 1 - Math.max(.7 * Math.min(1, p.backward || 0), .62*fig.guard);
        const bend = .28 + .19*ready + run * .79 + spr * .19 + (fig.rcv || 0) * 0.25; // 팔꿈치: 서기 12° · 조깅 60° · 질주 75°
        const abd = .14 + brace * .3 + ready * .045 + (game.ball.owner === p ? 0.06 : 0) + (p.jockey || 0) * 0.45 + (fig.rcv || 0) * 0.18; // 팔을 옆으로 벌리는 정도
        const cyc = Math.cos(step + .23*run);
        // 팔의 기준은 상체: 달릴 때 몸을 앞으로 숙이면 팔도 같이 기운다.
        const chest = s.bones.spine[s.bones.spine.length - 1] || s.bones.body;
        const upB = _aN.copy(UP).applyQuaternion(chest.getWorldQuaternion(_q1));
        const left = _aS.set(Math.cos(fig.yaw + twist + counter), 0, -Math.sin(fig.yaw + twist + counter));
        const fwd = _aF.crossVectors(left, upB).normalize(); // 상체 기준 앞 (몸을 숙인 만큼 아래로)
        const upT = _aU.crossVectors(fwd, left).normalize(); // 상체 위
        const upX = upT.x, upY = upT.y, upZ = upT.z;
        for (const sg of [1, -1]) {
          // 앞으로보다 뒤로 조금 더 흔든다
          const swing = -sg * cyc, th = amp * swing * (swing < 0 ? 1.02 : .84) + .08 * run + .15 * brace + .055 * ready + (fig.rcv || 0) * 0.12 + (sp < 0.25 ? 0.03 * Math.sin(game.time * 1.7 + sg) : 0);
          const spread = abd + Math.max(0, -sg * bank) * 1.35;
          const ca = Math.cos(spread), sa = Math.sin(spread);
          const dUp = _aU.set(-upX * Math.cos(th) * ca, -upY * Math.cos(th) * ca, -upZ * Math.cos(th) * ca).addScaledVector(fwd, Math.sin(th) * ca).addScaledVector(left, sg * sa);
          const n = _aN.copy(fwd).addScaledVector(dUp, -fwd.dot(dUp)).normalize(); // 위팔에 수직인 앞쪽
          // 팔꿈치는 위팔보다 늦게 펴지므로 전방으로 끌어올릴 때 손이 가슴까지 올라온다.
          const b = bend + .34 * run * (-sg*Math.cos(step-.25)) + .14*spr + .17*fig.guard;
          const dLow = _aL.copy(dUp).multiplyScalar(Math.cos(b)).addScaledVector(n, Math.sin(b)).addScaledVector(left, -sg * 0.22 * Math.sin(b) * run);
          aimBone(s.bones.upArm[sg], dUp, wProc);
          aimBone(s.bones.lowArm[sg], dLow, wProc);
          // 손목: 모션 캡처의 꺾인 손목(손이 앞으로 90°)을 그대로 두면 팔이 배 앞으로 나온 것처럼 보인다 → 손을 아래팔과 나란히
          if (s.bones.wrist[sg]) aimBone(s.bones.wrist[sg], dLow.addScaledVector(left, -.095*sg*run), wProc);
        }
      }
      const strideW = forwardW * move * (1 - fig.guard);
      if (strideW > .001) strideFeet(fig, cycleLen, jogging, sprintMix, strideW);
      // 정지 클립에서 발목이 잔디에 파묻히면 발을 지면에 맞추고 무릎을 다시 굽힌다.
      const standing = (1 - move) * free * (1 - (fig.tapW || 0));
      if (standing > .01) for (const side of [1, -1]) {
        const foot = s.bones.foot[side];
        const target = foot.getWorldPosition(_tapT);
        if (target.y < .029) {
          target.y = .029;
          reachAnkle(s, side, target, _w[3].set(Math.cos(h), 0, -Math.sin(h)), standing);
          foot.quaternion.slerp(s.sole[side], standing);
        }
      }
      // 드리블 터치: 모션 캡처 달리기 위에서 터치하는 발을 공으로 옮긴다 (발마다 따로, 가중치는 그림 쪽에서 부드럽게 오르내림).
      //  닿기 전: 공 뒤(모양에 따라 옆·위)로 발목을 가져간다. 닿은 뒤: 공을 따라가지 않고 닿은 자리에 발을 디딘 채 가중치만 내려
      //  달리기 동작으로 돌아간다 → 디딘 발이 공에 끌려 미끄러지지 않는다.
      if (wLeg < 0.3 && fig.tapF) for (const sgn of [1, -1]) {
        const tf = fig.tapF[sgn], tapW = tf.w;
        if (tapW <= 0.01) continue;
        const style = tf.style || "push";
        const pose = TAP_POSE[style] || TAP_POSE.push;
        const foot = s.bones.foot[sgn];
        const fwd = _w[3].set(Math.cos(p.heading), 0, -Math.sin(p.heading));
        const left = _tapL.set(-Math.sin(p.heading), 0, -Math.cos(p.heading)); // 몸 왼쪽 (세계)
        const bb = game.ball;
        let target;
        if (style === "trap") {
          // 공 받기: 멀리 있는 공으로 발을 뻗지 않는다. 공이 올 자리(발 앞 0.4m, 받는 발 쪽)에서 발을 들고 기다리다가
          // 공이 그 자리에 다가오면 발이 공 쪽으로 옮겨 가 닿고, 닿은 뒤에는 몸 쪽으로 살짝 당기며(받아 죽이기) 내린다.
          target = _tapT.set(p.x, 0.1, -p.y).addScaledVector(fwd, 0.4).addScaledVector(left, sgn * 0.1);
          const bp = _w[7].set(bb.x, 0.1, -bb.y);
          target.lerp(bp, Math.min(1, Math.max(0, 1 - (bp.distanceTo(target) - 0.12) / 0.5)));
          target.addScaledVector(fwd, -0.16).addScaledVector(left, sgn * 0.07);
          const after = tf.after;
          target.y = 0.1 + 0.07 * (1 - after);
          target.addScaledVector(fwd, -0.08 * Math.sin(Math.PI * after));
        } else if (tf.after > 0 && tf.planted) {
          target = _tapT.copy(tf.plant); // 닿은 자리에 디딘 채
        } else {
          // 발목이 갈 곳: 공 뒤(인사이드는 공 바깥쪽 옆, 아웃사이드는 안쪽 옆), 발바닥 터치는 공 위. 터치마다 옆 자리가 조금씩 다르다.
          target = _tapT.set(bb.x, pose.y || 0.1, -bb.y).addScaledVector(fwd, -pose.back);
          target.addScaledVector(left, sgn * (pose.lat + tf.var * 0.025));
          if (tf.after > 0) { tf.plant.copy(target); tf.plant.y = pose.sole ? 0.14 : 0.1; tf.planted = true; target.copy(tf.plant); }
        }
        reachAnkle(s, sgn, target, fwd, tapW);
        // 발 돌리기: 인사이드는 발끝을 바깥으로(발 안쪽이 공을 향함), 아웃사이드는 안으로, 발등은 발끝을 내리고, 발바닥은 발끝을 든다
        _tapQ.setFromAxisAngle(UP, sgn * (pose.yaw + tf.var * 0.12) * tapW);
        _tapQ2.setFromAxisAngle(left, -pose.pitch * tapW);
        _q2.premultiply(_tapQ2).premultiply(_tapQ);
        foot.parent.getWorldQuaternion(_q1).invert().multiply(_q2);
        foot.quaternion.copy(_q1);
        foot.updateMatrixWorld(true);
      }
      if (!fig.plantWeight) s.planted = false;
      if (wLeg + wArm + wSpine <= 0.001 && !fig.guard) return;
      // 몸통: 기본 인형 몸 관절의 위 방향과 높이를 따른다 (웅크리기·슬라이딩·다이빙).
      if (wSpine > 0 || wLeg > 0) {
        const w = Math.max(wSpine, wLeg * 0.8);
        fig.body.getWorldPosition(_v2);
        const rest = _v1.set(fig.root.position.x, fig.root.position.y + 0.887, fig.root.position.z);
        const drop = _v3.subVectors(_v2, rest).multiplyScalar(w);
        const bw = s.bones.body.getWorldPosition(_w[0]).add(drop);
        s.bones.body.position.copy(s.bones.body.parent.worldToLocal(bw));
      }
      if (wSpine > 0) {
        const up = fig.body.localToWorld(_v2.set(0, 0.5, 0)).sub(fig.body.getWorldPosition(_v3));
        for (const sp of s.bones.spine) aimBone(sp, up, wSpine * (.6 + .33*fig.dive));
      }
      // 공을 찬 순간의 지면 위치를 기억하고, 몸이 앞으로 빠져나갈 때는 자연스럽게 뒤꿈치를 뗀다.
      const support = -(p.foot || -1);
      const plant = fig.plantWeight * keep;
      if (plant > 0 && (!s.planted || p.kickAnim > s.lastKick || support !== s.support)) {
        s.plant.set(p.x, 0.029, -p.y)
          .addScaledVector(_w[0].set(Math.cos(h), 0, -Math.sin(h)), 0.09)
          .addScaledVector(_w[1].set(-Math.sin(h), 0, -Math.cos(h)), support * 0.16);
        s.support = support;
      }
      s.planted = plant > 0;
      s.lastKick = p.kickAnim;
      const [jA, jB, jC, dirV, shinOld, shinNew, tip, cur] = _w;
      for (const limb of fig.limbs) {
        const sgn = limb.sign;
        if (wLeg > 0) {
          limb.hip.getWorldPosition(jA);
          limb.knee.getWorldPosition(jB);
          limb.knee.localToWorld(jC.set(0, -0.4, 0)); // 발목
          const foot = s.bones.foot[sgn], low = s.bones.lowLeg[sgn];
          foot.getWorldPosition(shinOld).sub(low.getWorldPosition(tip));
          aimBone(s.bones.upLeg[sgn], dirV.subVectors(jB, jA), wLeg);
          aimBone(low, dirV.subVectors(jC, jB), wLeg);
          // 발은 다리 사슬 밖(Root)에 붙어 있으므로 정강이 끝으로 옮기고, 정강이가 돈 만큼 같이 돌린다.
          shinNew.copy(UP).applyQuaternion(low.getWorldQuaternion(_q1));
          low.getWorldPosition(tip).addScaledVector(shinNew, s.shinLen[sgn]);
          foot.getWorldPosition(cur).lerp(tip, wLeg);
          foot.position.copy(foot.parent.worldToLocal(cur));
          _q2.setFromUnitVectors(shinOld.normalize(), shinNew).multiply(foot.getWorldQuaternion(_q3));
          foot.parent.getWorldQuaternion(_q1).invert().multiply(_q2);
          foot.quaternion.slerp(_q1, wLeg);
          if (plant && sgn === support) {
            const travel = Math.hypot(p.x - s.plant.x, -p.y - s.plant.z);
            const hold = plant * clamp01((0.53 - travel) / 0.23);
            if (hold > 0) {
              reachAnkle(s, sgn, s.plant, _w[3].set(Math.cos(h), 0, -Math.sin(h)), hold);
              foot.quaternion.slerp(s.sole[sgn], hold);
            }
          } else if (sgn !== support && fig.contactWeight > 0) {
            // 공 중심은 선수 앞 46cm에서 출발한다. 공이 떠난 뒤에는 공을 쫓지 않고 팔로스루로 이어진다.
            const fwd = _w[3].set(Math.cos(h), 0, -Math.sin(h));
            const open = Math.abs(fig.bootYaw);
            const target = _tapT.set(p.x, 0.07, -p.y)
              .addScaledVector(fwd, 0.165 + 0.17 * open)
              .addScaledVector(_tapL.set(-Math.sin(h), 0, -Math.cos(h)), sgn * 0.045);
            const weight = fig.contactWeight * keep;
            reachAnkle(s, sgn, target, fwd, weight);
            foot.quaternion.slerp(s.sole[sgn], weight);
          }
          // 달리며 찬 뒤 기존 디딤점을 벗어나도 정강이 끝이 잔디에 파묻히지 않게 한다.
          // 공중 동작에는 적용하지 않고, 다음 걸음에서 발이 들리면 보정을 푼다.
          if (fig.groundStrike && sgn === support) {
            const ankle = foot.getWorldPosition(_tapT);
            const flat = 1 - T.MathUtils.smoothstep(ankle.y, .03, .14);
            if (ankle.y < .029) {
              ankle.y = .029;
              reachAnkle(s, sgn, ankle, _w[3].set(Math.cos(h), 0, -Math.sin(h)), 1);
            }
            foot.quaternion.slerp(s.sole[sgn], flat);
          }
          if (sgn !== support && fig.bootYaw) {
            _tapQ.setFromAxisAngle(UP, sgn * fig.bootYaw);
            foot.getWorldQuaternion(_q2).premultiply(_tapQ);
            foot.quaternion.copy(foot.parent.getWorldQuaternion(_q1).invert().multiply(_q2));
          }
          foot.updateMatrixWorld(true);
        }
        if (wArm > 0) {
          limb.arm.getWorldPosition(jA);
          limb.elbow.getWorldPosition(jB);
          limb.elbow.localToWorld(jC.set(0, -0.25, 0)); // 손
          aimBone(s.bones.upArm[sgn], dirV.subVectors(jB, jA), wArm);
          aimBone(s.bones.lowArm[sgn], dirV.subVectors(jC, jB), wArm);
          aimBone(s.bones.wrist[sgn], dirV, wArm);
        }
      }
      if (fig.guard > .001) guardSteps(fig, cycleLen, fig.guard);
      if (fig.dive > 0) {
        // 옆으로 쓰러질 때 뒤따라오는 발끝과 발목이 잔디를 뚫지 않게 한다.
        for (const side of [1,-1]) {
          const foot = s.bones.foot[side];
          const ankle = foot.getWorldPosition(_tapT);
          const clearance = 1-T.MathUtils.smoothstep(ankle.y,.06,.24);
          if (clearance <= 0) continue;
          if (ankle.y < .055) {
            ankle.y = .055;
            reachAnkle(s,side,ankle,_w[3].set(Math.sin(fig.yaw),0,Math.cos(fig.yaw)),1);
          }
          foot.quaternion.slerp(s.sole[side],clearance);
        }
      }
      if (p.role === "GK" && (fig.ready > .001 || fig.dive || p.holding || p.highSave)) {
        keeperArmsPose(fig, Math.max(fig.ready, fig.dive, p.holding || p.highSave ? 1 : 0));
      }
    }
    loadSkinned();
    if (TEST_MODE) { game._figs = figures; game._renderFrame = render; }

    // 화면에서 차지하는 크기에 맞춰 얼굴·머리·팔다리·옷의 삼각형 수를 줄인다.
    // 경계에 여유를 둬서 카메라가 조금 움직일 때마다 해상도가 바뀌지 않게 한다.
    function playerDetail() {
      const focal = .5 * viewH / Math.tan(camera.fov * Math.PI / 360);
      for (const { sk, p } of figures) {
        if (!sk?.model.visible) continue;
        const pixels = 1.8 * sk.model.scale.y * focal / Math.max(1, camera.position.distanceTo(sk.model.position));
        const far = p !== game.controlled && pixels < (sk.far ? 105 : 86);
        if (far !== sk.far) {
          sk.far = far;
          for (const mesh of sk.features) mesh.visible = !far;
          for (const part of sk.detail) part.mesh.geometry = far ? part.far : part.near;
        }
        // 주기는 선수마다 다르고 경기 시계가 멈추면 표정도 멈춘다.
        const phase = (game.time + p.slotIdx * .73 + (p.team === "home" ? 0 : 1.3)) % (3.6 + (p.slotIdx % 5) * .39);
        const blink = far ? 0 : 1 - T.MathUtils.smoothstep(Math.abs(phase - 1), .013, .096);
        for (const lid of sk.lids) lid.morphTargetInfluences[0] = blink;
      }
    }

    let lastReplay = null;
    function render() {
      adaptQuality();
      const b = game.ball;
      const cut = lastReplay !== game.replay;
      lastReplay = game.replay;
      if (cut) history.length = 0;
      const first = lastTime < 0;
      const elapsed = first ? 1 : Math.max(0, Math.min(0.12, game.time - lastTime));
      lastTime = game.time;
      const dead = game.state === "dead" ? game.dead : null;
      const frozen = game.paused || game.state === "finished" || game.state === "halftime";
      const animDt = frozen ? 0 : elapsed * (game.speed || 1) * (game.state === "replay" ? 0.55 : 1);
      for (const fig of figures) {
        const { p, root, body, neck, limbs } = fig;
        if (p.sentOff) { root.visible = false; if (fig.sk) fig.sk.model.visible = false; continue; }
        if (cut) {
          // 장면이 바뀌면 이전 터치의 디딤점과 방향을 새 장면으로 끌고 가지 않는다.
          fig.yaw = p.heading + Math.PI/2;
          fig.lastTapT = 0;
          if (fig.sk) fig.sk.planted = false;
          if (fig.tapF) for (const foot of [1,-1]) fig.tapF[foot].w = 0;
        }
        // 점프: 0.6초 동안 jumpTop 높이까지 뛰었다 내려온다.
        const jp = p.jump > 0 ? Math.sin(Math.PI * (1 - p.jump / 0.6)) : 0;
        root.position.set(p.x, jp * (p.jumpTop || 0.4), -p.y);
        const angle = p.heading + Math.PI / 2 - fig.yaw;
        const yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
        fig.yaw += yaw * Math.min(1, elapsed * (p.kick > 0 || p.skill ? 30 : 24));
        // 개인기 진행도. 마르세유 턴은 공을 끼고 한 바퀴 돈다.
        const sk = p.skill;
        const su = sk ? Math.min(1, sk.t / sk.dur) : 0;
        const spin = sk?.type === "roulette" ? sk.side * Math.PI * 2 * (su * su * (3 - 2 * su)) : 0;
        root.rotation.y = fig.yaw + spin;
        const ease = (v, rate) => v + rate * Math.min(1, elapsed * 7);

        const speed = p.moving;
        const run = Math.min(1, speed / 8.2);
        const legRun = Math.min(1, Math.sqrt(speed / 8.2) * 1.1);
        const sprint = Math.min(1, Math.max(0, (speed - 5.8) / 2.4));
        const slide = Math.min(1, p.slide * 7, (0.62 - p.slide) * 14);
        const dive = fig.dive = p.dive > 0 ? T.MathUtils.smoothstep(p.dive,0,.20)
          * T.MathUtils.smoothstep((p.diveDur || .5)-p.dive,0,Math.min(.18, Math.max(.08,(p.diveDur || .5)-.42))) : 0;
        const jockey = p.jockey || 0;
        // 중앙으로 오는 공은 서서 받고, 옆으로 갈수록 몸을 길게 뻗는다.
        const reach = T.MathUtils.smoothstep(p.diveReach || 1.42,.14,1.38);
        const high = T.MathUtils.smoothstep(p.diveHeight || b.z,.38,1.92);
        const stretch = dive*reach;
        const landing = dive*(1-T.MathUtils.smoothstep(p.dive,.18,.42));
        // 골키퍼는 공이 30m 안에 오면 무릎을 굽히고 두 팔을 벌린 준비 자세.
        const gkAlert = p.role === "GK" && !p.holding && !p.kickAnim && !p.windup
          ? (1 - T.MathUtils.smoothstep(Math.hypot(b.x-p.x,b.y-p.y),23,31)) * (1-dive) : 0;
        fig.ready = ease(fig.ready, gkAlert - fig.ready);
        // 나에게 오는 패스를 기다릴 때(10m 안·천천히)는 무릎을 살짝 굽혀 받을 자세를 잡는다 (허리에 손 올린 채 받지 않게).
        const rcvNow = !p.kickAnim && speed < 3.5 && ((!b.owner && b.passTarget?.player === p && Math.hypot(b.x - p.x, b.y - p.y) < 10) || (b.owner === p && p.drib?.recv)) ? 1 : 0;
        fig.rcv = ease(fig.rcv || 0, rcvNow - (fig.rcv || 0));

        const cheerKind = dead?.type === "goal" ? p.cheer : null;
        fig.cheer = ease(fig.cheer, (cheerKind ? 1 : 0) - fig.cheer);
        const throwing = dead?.type === "throwin" && dead.thrower === p ? 1 : 0;
        fig.overhead = ease(fig.overhead, throwing - fig.overhead);
        fig.shield = ease(fig.shield, (p.shielding ? 1 : 0) - fig.shield);
        const crouch = Math.max(jockey, fig.ready * 0.8, fig.shield * 0.45, fig.rcv * 0.3);
        // 헤딩(고개를 앞으로 튕김)·가슴 트래핑(가슴을 내밂)·오버헤드킥·넘어짐 진행도
        const hd = p.header > 0 ? Math.sin(Math.PI * (1 - p.header / 0.35)) : 0;
        const ch = p.chest > 0 ? Math.sin(Math.PI * (1 - p.chest / 0.42)) : 0;
        const bc = p.bicycle > 0 ? Math.sin(Math.PI * (1 - p.bicycle / 0.8)) : 0;
        const fu = p.fall > 0 ? 1 - p.fall / (p.fallDur || 1) : 0;
        const fallen = p.fall > 0 ? Math.min(1, fu / 0.18) * Math.min(1, (1 - fu) / 0.35) : 0;
        // 공에서 멀리 떨어져 한동안 서 있으면 허리에 손을 얹는다.
        const far = Math.hypot(b.x - p.x, b.y - p.y) > 22;
        fig.idleT = speed < 0.3 && far && !crouch && game.state === "play" && p.role !== "GK" ? fig.idleT + elapsed : 0;
        const hips = Math.min(1, Math.max(0, (fig.idleT - 2.2) / 0.6));
        const kneeSlide = cheerKind === "kneeslide" && dead.timer < 2.1 ? fig.cheer : 0;
        const cheerJump = cheerKind === "jump" ? fig.cheer * Math.abs(Math.sin(game.time * 7)) : 0;
        root.position.y += cheerJump * 0.32 + bc * 0.45;
        const holding = p.holding ? 1 : 0;

        // 킥: 공을 맞힌 순간부터 종류별 팔로스루 키프레임. 주발(p.foot)로 찬다.
        const kicking = p.kickAnim > 0 ? 1 : 0;
        const kp = kicking ? 1 - p.kickAnim / (p.kickDur || 0.36) : 1;
        const kickPose = kicking ? sampleKeys(KICKS[p.kickType] || KICKS.pass, kp, false) : null;
        // 세게 찰수록 크게 휘두른다.
        const force = 0.7 + (p.kickPower ?? 0.5) * 0.6;
        const strike = kicking ? Math.min(1, Math.max(0, -(kickPose[0] + 0.3) / 1.5)) : 0; // 발리 다리 들기용 (0~1)
        // 준비 동작: 사용자가 슛을 모으는 중이거나 AI가 차기 직전
        // 달리며 슛 키를 누르고 있을 때 차는 발이 뒤로 접히는 순간만 준비 동작을 보탠다.
        const charge = game.charging && p === game.controlled ? game.charge : 0;
        const swingBack = Math.max(0, -(p.foot || -1) * Math.cos(2 * Math.PI * (p.gaitPhase || 0)));
        const prep = charge * (1 - T.MathUtils.smoothstep(speed, .5, 3) * (1 - .28 * swingBack));
        const windingUp = Math.max(prep, p.windup > 0 ? Math.min(1, 1 - p.windup / (p.windupDur || 0.2) + 0.25) : 0);
        const tackling = p.tackle > 0 && !slide ? sampleKeys(POKE, 1 - p.tackle / 0.38, false) : null;
        // 드리블 터치(툭): 다른 큰 동작 중에는 쓰지 않는다.
        // 맞히는 순간(tapHit)이 최고점인 곡선. 오르내림 모두 부드러운 S자(smoothstep)라 시작·끝에서 다리가 툭 튀지 않는다.
        const tapU = p.tapT > 0 ? 1 - p.tapT / (p.tapDur || 0.22) : 0, tapHit = p.tapHit || 0.45;
        const smooth = (x) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
        // 타격 뒤 어깨는 골반을 따라 돌고, 다리는 마지막 45% 동안 다음 걸음으로 넘어간다.
        const follow = kicking * smooth((1 - kp) / 0.45);
        const inside = p.kickType === "pass" || p.kickType === "finesse";
        const outside = p.kickType === "trivela";
        const groundKick = !jp && !bc && !p.kickHigh && p.kickType !== "touch";
        fig.groundStrike = groundKick && (kicking || windingUp > 0);
        fig.plantWeight = groundKick ? kicking * smooth((0.55 - kp) / 0.3) : 0;
        fig.contactWeight = groundKick ? kicking * (1 - smooth(kp / 0.23)) : 0;
        fig.bootYaw = (inside ? 0.85 : outside ? -0.48 : 0) * follow * (1 - smooth(kp / 0.7));
        fig.kickTwist = (p.foot || -1) * (windingUp * 0.28 +
          follow * (0.15 - smooth(kp / 0.42) * (inside ? 0.36 : 0.55) * force));
        const tapOn = p.tapT > 0 && !p.kickAnim && !slide && !tackling;
        const tap = tapOn ? (tapU < tapHit ? smooth(tapU / tapHit) : smooth(1 - (tapU - tapHit) / (1 - tapHit))) : 0;
        // 발마다 따로 가중치를 둔다: 새 터치가 앞 터치를 끊거나 발이 바뀌어도, 각 발은 초당 속도 제한으로 따라가 끊김이 없다.
        const tf = fig.tapF || (fig.tapF = { 1: { w: 0, style: "push", var: 0, after: 0, plant: new T.Vector3(), planted: false }, [-1]: { w: 0, style: "push", var: 0, after: 0, plant: new T.Vector3(), planted: false } });
        const newTouch = p.tapT > (fig.lastTapT || 0) + 1e-4; // tapT가 다시 늘었다 = 새 터치
        fig.lastTapT = p.tapT || 0;
        const curFoot = p.tapFoot || p.foot || -1;
        for (const sg of [1, -1]) {
          const f = tf[sg];
          let goal = 0;
          if (tapOn && sg === curFoot) {
            if (newTouch) { f.style = p.tapStyle || p.tapType || "push"; f.var = p.tapVar || 0; f.planted = false; }
            goal = tap;
            f.after = tapU > tapHit ? (tapU - tapHit) / (1 - tapHit) : 0;
          } else if (f.w > 0) f.after = 1; // 끊긴 터치는 내려놓는 중으로 본다
          const rate = elapsed * (goal > f.w ? 9 : 6); // 0→1에 최소 0.11초, 1→0에 0.17초
          f.w += Math.max(-rate, Math.min(rate, goal - f.w));
        }
        fig.tapW = Math.max(tf[1].w, tf[-1].w);
        if (tackling) {
          root.position.x += Math.cos(p.heading) * tackling[7];
          root.position.z -= Math.sin(p.heading) * tackling[7];
        }
        const sliding = p.slide > 0 ? sampleKeys(SLIDE, 1 - p.slide / 0.62, false) : null;
        const busy = Math.max(slide, dive, kicking, windingUp * 0.85, tackling ? 1 : 0);
        const gait = legRun * (1 - busy) * (1 - jockey * 0.45) * (1 - fig.cheer * 0.2);
        // 달리기 주기: 속도에 따라 걷기·조깅·전력 질주 키프레임을 섞는다.
        const wWalk = Math.min(1, Math.max(0, (3.2 - speed) / 1.6));
        const wSprint = Math.min(1, Math.max(0, (speed - 5.2) / 2.2));
        const wJog = Math.max(0, 1 - wWalk - wSprint);
        const stepAmp = Math.min(1, speed / 1.2) * (1 - busy) * (1 - jockey * 0.45);
        const gaitPose = (u) => {
          let hip = 0, knee = 0;
          if (wWalk > 0) { const w = sampleKeys(RUN_WALK, u, true, gaitBuf[0]); hip += w[0] * wWalk; knee += w[1] * wWalk; }
          if (wJog > 0) { const j = sampleKeys(RUN_JOG, u, true, gaitBuf[1]); hip += j[0] * wJog; knee += j[1] * wJog; }
          if (wSprint > 0) { const r = sampleKeys(RUN_SPRINT, u, true, gaitBuf[2]); hip += r[0] * wSprint; knee += r[1] * wSprint; }
          gaitOut[0] = hip * stepAmp;
          gaitOut[1] = 0.06 + (knee - 0.06) * stepAmp;
          return gaitOut;
        };

        const phase = p.stride;
        const cycleU = phase / (Math.PI * 2);
        // 달리기: 공중에 뜨는 순간(차고 나간 직후) 가장 높고, 발이 땅을 디딘 중간에 가장 낮다.
        const bob = Math.cos(Math.PI * 4 * (cycleU - 0.4)) * (0.012 * wWalk + 0.035 * wJog + 0.045 * wSprint) * stepAmp;
        const kickLean = kickPose ? kickPose[3] * force : 0, kickDrop = kickPose ? kickPose[4] : 0;
        const pokeLean = tackling ? tackling[3] : 0, pokeDrop = tackling ? tackling[4] : 0;
        body.position.y = 0.887 + bob
          - (sliding ? sliding[5] : 0) - dive*(.24 - .17*high) - stretch*.28 - landing*.10 - crouch * 0.13 - kickDrop - pokeDrop - windingUp * WINDUP.drop
          + Math.sin(game.time * 3 + p.slotIdx) * 0.008 * (1 - run);
        // 달릴수록 앞으로 숙이고, 전력 질주는 더 숙인다. 뒷걸음질은 뒤로 젖힌다.
        body.rotation.x = (0.08 + 0.12 * run + 0.12 * sprint) * (1 - 1.6 * (p.backward || 0)) * (1 - busy)
          + p.acceleration * 0.01 + crouch * 0.28 + (sliding ? sliding[4] : 0) + windingUp * WINDUP.lean + kickLean + pokeLean;
        // 다이빙은 공 쪽(diveDir)으로 몸을 눕히며 옆으로 날아간다.
        body.rotation.z = (groundKick ? (p.foot || -1) * strike * .18 : 0) + p.lean * (1 - slide)
          - (p.diveDir || 1)*stretch*(1.53 - .45*high + .14*landing) + (sliding ? -(p.foot || -1) * .38 * slide : 0);
        body.position.x = (p.diveDir || 1) * stretch * .53;
        // 엉덩이와 어깨가 반대로 비틀린다.
        body.rotation.y = Math.sin(phase) * 0.1 * gait;
        body.rotation.x += hd * 0.28 - ch * 0.45 - bc * 2.3 + fallen * 1.35 - kneeSlide * 0.4 - fig.shield * 0.1;
        const duel = Math.min(1, (p.duelT || 0) / 0.2);
        body.rotation.z += (p.duelSide || 0) * 0.24 * duel;
        body.position.y += -fallen * 0.6 - kneeSlide * 0.42;
        // 발리: 차는 발 반대쪽으로 몸을 기울인다.
        if (p.kickHigh > 0 && kicking) body.rotation.z += (p.foot || -1) * 0.4 * strike * Math.min(1, p.kickHigh);

        // 고개는 공을 본다 (몸 방향 기준 ±63°). 공을 몰 때는 살짝 숙여 발밑을 본다.
        const faceAngle = fig.yaw - Math.PI / 2;
        const toBall = Math.atan2(b.y - p.y, b.x - p.x) - faceAngle;
        const look = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(toBall), Math.cos(toBall))));
        neck.rotation.y += (look * (1 - dive) - neck.rotation.y) * Math.min(1, elapsed * 8);
        neck.rotation.x = (b.owner === p ? 0.28 * (1 - sprint) : 0) - fig.cheer * 0.25 + hd * 0.55 + ch * 0.35 - kneeSlide * 0.4 - fallen * 0.4;

        const stepover = sk?.type === "stepover" ? Math.sin(Math.PI * ((su * 2) % 1)) : 0;
        const stepLeg = su < 0.5 ? sk?.side : -(sk?.side || 1);
        const drag = sk?.type === "dragback" ? Math.sin(Math.PI * su) : 0;
        const elastico = sk?.type === "elastico" ? Math.sin(Math.PI * 2 * su) : 0;
        const rainbow = sk?.type === "rainbow" ? Math.sin(Math.PI * su) : 0;
        const cruyff = sk?.type === "cruyff" ? Math.sin(Math.PI * su) : 0;
        const flick = sk?.type === "flickup" ? Math.sin(Math.PI * su) : 0;
        body.rotation.x += rainbow * 0.2;
        if (sk?.type === "stepover") body.rotation.z += (su < 0.5 ? 1 : -1) * (sk.side || 1) * 0.22 * stepover;
        body.rotation.x -= drag * 0.2;
        body.position.y -= (stepover + drag) * 0.05;
        for (const { hip, knee, arm, elbow, sign } of limbs) {
          const legPhase = phase + (sign === 1 ? 0 : Math.PI);
          const overLeg = stepover && sign === stepLeg ? stepover : 0;
          const dragLeg = drag && sign === (p.foot || -1) ? drag : 0;
          const kickLeg = sign === (p.foot || -1);
          // 다리: 달리기 키프레임(왼발·오른발은 반 주기 차이)
          const [runHip, runKnee] = gaitPose(legPhase / (Math.PI * 2));
          let hipX = runHip - crouch * 0.38;
          let kneeX = runKnee + crouch * 0.72;
          if (kickPose) {
            // 찬 다리는 키프레임대로 휘두르고, 디딤발은 굽혀 버틴다.
            if (kickLeg) { hipX = kickPose[0] * force; kneeX = kickPose[1]; }
            else kneeX = Math.max(kneeX, kickPose[2]);
          }
          if (windingUp) {
            const w = windingUp;
            if (kickLeg) { hipX += (WINDUP.hip - hipX) * w; kneeX += (WINDUP.knee - kneeX) * w; }
            else kneeX += (WINDUP.plantKnee - kneeX) * w;
          }
          if (tackling) {
            if (kickLeg) { hipX = tackling[0]; kneeX = tackling[1]; }
            else { hipX = tackling[6]; kneeX = Math.max(kneeX, tackling[2]); }
          }
          if (sliding) {
            // 앞다리(주발)는 쭉 뻗고, 뒷다리는 접어서 깔고 미끄러진다.
            if (kickLeg) { hipX = sliding[0]; kneeX = sliding[1]; } else { hipX = sliding[2]; kneeX = sliding[3]; }
          }
          hipX -= overLeg * 0.45 + dragLeg * (su < 0.5 ? 0.55 : -0.2);
          kneeX += overLeg * 0.5 + dragLeg * 0.15;
          let hipZ = sign * (0.04 + stretch * 0.14 + crouch * 0.1 + overLeg * 0.55);
          if (stretch) {
            const lead = sign === p.diveDir;
            hipX -= stretch * (lead ? .14 : .46);
            kneeX += stretch * (lead ? .21 : .97);
          }
          if (kickLeg && kickPose) hipZ -= sign * kickPose[6]; // 인사이드 패스는 발을 바깥으로, 크로스는 안쪽으로 감는다.
          if (kickLeg && tackling) hipZ += sign * tackling[5];
          if (sliding && !kickLeg) hipZ += sign * 0.55 * slide; // 뒷다리 무릎이 옆으로 눕는다
          if (tap > 0 && sign === (p.tapFoot || p.foot || -1)) {
            // 터치 종류별 다리: 발바닥 세우기는 다리를 들어 무릎을 굽히고, 인사이드는 몸 안쪽으로, 아웃사이드는 바깥으로 감는다.
            const tt = p.tapType || "push";
            if (tt === "sole") { hipX -= 0.75 * tap; kneeX = kneeX * (1 - tap) + 0.95 * tap; }
            else if (tt === "inside") { hipX -= 0.32 * tap; kneeX = kneeX * (1 - 0.5 * tap) + 0.2 * tap; hipZ -= sign * 0.38 * tap; }
            else if (tt === "outside") { hipX -= 0.32 * tap; kneeX = kneeX * (1 - 0.5 * tap) + 0.2 * tap; hipZ += sign * 0.3 * tap; }
            else if (tt === "close" || tt === "trap") { hipX -= 0.3 * tap; kneeX = kneeX * (1 - 0.4 * tap) + 0.25 * tap; hipZ -= sign * 0.2 * tap; }
            else { hipX -= (tt === "knock" ? 0.55 : 0.42) * tap; kneeX = kneeX * (1 - 0.55 * tap) + 0.12 * tap; }
          }
          if (kickLeg) {
            // 플립플랩(바깥→안), 레인보우(뒤꿈치로 차올림), 크루이프(디딤발 뒤로 끌기), 공 띄우기(발등으로 툭)
            hipZ += sign * elastico * 0.6;
            kneeX += Math.abs(elastico) * 0.35 + rainbow * 1.9 + flick * 0.2;
            hipX += rainbow * 0.7 - cruyff * 0.6 - flick * 0.9;
            hipZ -= sign * cruyff * 0.5;
            // 발리는 차는 다리를 공 높이까지 든다.
            if (p.kickHigh > 0) hipX = Math.max(-2.3, hipX - strike * Math.min(0.8, p.kickHigh * 0.8));
            // 오버헤드킥: 차는 다리를 머리 위로 차올린다.
            hipX -= bc * 2.7;
          } else {
            kneeX += rainbow * 0.3;
            hipX -= bc * 1.2;
          }
          // 점프하면 무릎을 접고, 넘어지면 무릎이 굽고, 무릎 슬라이딩은 두 무릎을 꿇는다.
          kneeX += jp * 0.85 + fallen * 0.5 + kneeSlide * 1.7;
          hipX += -jp * 0.35 - kneeSlide * 0.1;
          hip.rotation.x = hipX;
          hip.rotation.z = hipZ;
          knee.rotation.x = Math.max(0, kneeX);

          // 팔: 같은 쪽 다리와 반대로 흔들고(다리가 앞이면 팔은 뒤), 뛸수록 팔꿈치를 90°까지 굽혀 힘차게 흔든다.
          const armGain = 0.4 * wWalk + 0.6 * wJog + 0.78 * wSprint;
          const balance = (kickPose ? kickPose[5] : 0) + windingUp * WINDUP.armOut;
          let armX = -runHip * armGain - fig.ready * 0.55 + (kickLeg ? 0.3 * balance : -0.45 * balance);
          let armZ = sign * (0.12 + crouch * 0.32 + fig.ready * 0.25 + (kickLeg ? 0.15 : 0.75) * balance + (tackling ? 0.95 * tackling[8] : 0));
          let elbowX = -(0.25 * wWalk + 1.2 * wJog + 1.55 * wSprint) * stepAmp - 0.2 - fig.ready * 0.6 - jockey * 0.35;
          // 차는 쪽 손이 올라온 허벅지에 겹치지 않게 팔을 벌려 균형을 잡는다.
          if (kickLeg && groundKick) {
            armZ += sign * strike * .46;
            armX += strike * .23;
            elbowX -= strike * .32;
          }
          if (tackling) armX += (kickLeg ? 0.55 : -0.65) * tackling[8]; // 태클 다리 쪽 팔은 뒤로, 반대 팔은 앞으로
          if (sliding) {
            if (kickLeg) { armX -= sliding[6] * 1.05; armZ += sign * 0.7 * sliding[6]; elbowX = elbowX * 0.4 - 0.55 * sliding[6]; } // 앞으로 들어 균형
            else { armX += sliding[6] * 1.35; armZ += sign * 0.45 * sliding[6]; elbowX *= 0.2; } // 뒤쪽 땅을 짚는다
          }
          if (p.role === "AR" && game.time < (p.flagUntil || 0) && sign === -1) { armX -= 2.8; elbowX *= 0.2; } // 오프사이드 깃발
          // 다이빙: 두 팔을 머리 위로 뻗는다.
          armZ += sign * dive * 2.55;
          elbowX *= 1 - dive;
          // 세리머니: 득점자는 비행기 팔, 동료는 두 팔을 번쩍.
          if (cheerKind === "plane") { armZ += sign * fig.cheer * 1.3; armX *= 1 - fig.cheer; elbowX *= 1 - fig.cheer; }
          else if (cheerKind === "fists") { armX -= fig.cheer * 2.7; elbowX -= fig.cheer * 0.4; }
          else if (cheerKind === "jump") { armX -= fig.cheer * 2.7; elbowX -= fig.cheer * 0.3; }
          else if (cheerKind === "kneeslide") { armZ += sign * fig.cheer * 1.5; armX -= kneeSlide * 0.7; elbowX *= 1 - fig.cheer; }
          // 스로인: 공을 머리 위로 든다.
          armX -= fig.overhead * 2.75;
          elbowX -= fig.overhead * 0.7;
          // 점프·헤딩 경합은 팔을 들어 균형을 잡고, 가슴 트래핑은 팔을 벌린다.
          armX -= jp * 1.3;
          armZ += sign * (jp * 0.35 + ch * 0.75 + bc * 1.2 + fig.shield * 0.75);
          // 넘어질 때는 팔을 앞으로 뻗어 짚는다.
          armX -= fallen * 1.5;
          // 공을 잡은 골키퍼는 두 팔로 공을 가슴에 안는다.
          if (holding) { armX = -1.05; armZ = sign * 0.12; elbowX = -1.0; }
          // 허리에 손
          if (hips) {
            armX += (0.3 - armX) * hips;
            armZ += (sign * 0.85 - armZ) * hips;
            elbowX += (-2.0 - elbowX) * hips;
          }
          arm.rotation.x = armX;
          arm.rotation.z = armZ;
          elbow.rotation.x = elbowX;
        }
        // 실사 모형에 섞을 비율: 클립에 없는 동작일수록 기본 인형의 관절 자세를 따른다.
        // 모션 캡처 클립이 있는 특수 동작(슬라이딩·넘어짐·점프·동료 세리머니)은 클립이 맡고 덧입히기에서 뺀다.
        const mc = fig.sk?.special || {};
        const cheerClip = cheerKind === "jump" ? "dance" : cheerKind === "fists" ? "yes" : null;
        fig.clipSlide = { w: slide, u: p.slide > 0 ? 1 - p.slide / 0.62 : 0 };
        fig.clipFall = { w: fallen, u: fu };
        fig.clipJump = jp * (1-dive);
        fig.clipCheer = { w: cheerClip ? fig.cheer : 0, kind: cheerClip };
        const slideO = mc.slideL ? 0 : slide, fallO = mc.knock ? 0 : fallen, jumpO = mc.jump ? 0 : jp;
        const cheerO = cheerClip && mc.dance ? 0 : fig.cheer;
        // 옆걸음과 뒷걸음에서도 발끝은 수비 대상을 향한다.
        const forward = (p.vx*Math.sin(fig.yaw) - p.vy*Math.cos(fig.yaw)) / Math.max(speed,.01);
        const shuffle = T.MathUtils.smoothstep(speed,.2,1) * (1-T.MathUtils.smoothstep(forward,.2,.88));
        fig.guard = Math.max(jockey, fig.ready, shuffle) * (1-Math.max(dive,slide,fallen,jp,bc,follow,
          windingUp,fig.cheer,fig.overhead,fig.tapW,sk || tackling || holding ? 1 : 0));
        fig.wLeg = Math.min(1, Math.max(follow, windingUp, tackling ? 1 : 0, slideO, dive, jumpO, fallO, kneeSlide, bc, crouch * 0.9, sk ? 1 : 0));
        // 특수 동작 팔(기본 인형 팔)의 가중치: 켜질 때는 바로, 꺼질 때는 0.2초에 걸쳐 내려 팔이 툭 튀지 않게 한다.
        const wArmT = Math.min(1, Math.max(dive, jumpO, fallO, cheerO, holding, fig.overhead, bc, fig.shield, slideO, fig.ready, tackling ? 1 : 0, follow * 0.8, windingUp * 0.8, game.time < (p.flagUntil || 0) ? 1 : 0));
        fig.wArm = wArmT >= (fig.wArm || 0) ? wArmT : Math.max(wArmT, (fig.wArm || 0) - elapsed * 5);
        fig.wSpine = Math.min(1, Math.max(slideO, dive, fallO, kneeSlide, bc, crouch * 0.7, follow * 0.6, windingUp * 0.6, tackling ? 0.8 : 0, hd, ch, Math.min(1, (p.duelT || 0) / 0.2) * 0.7));
        root.updateMatrixWorld(true);
        if (fig.sk) driveSkinned(fig, animDt);
      }
      const realOn = game.useSkinned !== false;
      for(const {batch,entries} of batches){
        entries.forEach(({node,owner},i)=>batch.setMatrixAt(i, (realOn && owner?.__skinned) || owner?.sentOff ? zeroMatrix : node.matrixWorld));
        batch.instanceMatrix.needsUpdate=true;
      }
      const deltaX = b.x - ball.position.x, deltaZ = -b.y - ball.position.z;
      const distance = Math.hypot(deltaX, deltaZ);
      if (distance > 0.001 && distance < 4) {
        rollAxis.set(deltaZ, 0, -deltaX).normalize();
        rollRotation.setFromAxisAngle(rollAxis, distance / 0.11);
        ball.quaternion.premultiply(rollRotation);
      }
      if (b.spin && !b.owner) {
        rollRotation.setFromAxisAngle(UP, b.spin * animDt * 3.2); // 감아찬 공의 옆 회전
        ball.quaternion.premultiply(rollRotation);
      }
      ball.position.set(b.x, Math.max(0.145, b.z), -b.y);

      // 한 번의 그리기로 몸 그림자와 두 발의 접지 그림자를 함께 갱신한다.
      figures.forEach(({p, sk}, i) => {
        blobMatrix.compose(blobPos.set(p.x, 0.02, -p.y), upright, blobScale.set(1.2, 1, 1.2));
        blobs.setMatrixAt(i, p.sentOff ? zeroMatrix : blobMatrix);
        for (let j = 0; j < 2; j++) {
          const index = figures.length + 1 + 2*i + j;
          if (!realOn || !sk || p.sentOff) { blobs.setMatrixAt(index, zeroMatrix); continue; }
          const foot = sk.bones.foot[j ? 1 : -1];
          foot.localToWorld(blobPos.set(0,.068,0));
          const k = Math.max(0, Math.min(1, (.24 - blobPos.y) / .18));
          blobPos.y = .022;
          blobMatrix.compose(blobPos, upright, blobScale.set(.37*k, 1, .37*k));
          blobs.setMatrixAt(index, blobMatrix);
        }
      });
      const ballBlob = 0.42 + Math.max(0, b.z - 0.11) * 0.08;
      blobMatrix.compose(blobPos.set(b.x, 0.021, -b.y), upright, blobScale.set(ballBlob, 1, ballBlob));
      blobs.setMatrixAt(figures.length, blobMatrix);
      blobs.instanceMatrix.needsUpdate = true;

      const c = game.controlled;
      const broadcast = game.state === "intro" || game.state === "replay"; // 소개·리플레이 화면에는 조작 표시를 숨긴다
      indicator.visible = !!c && game.state !== "finished" && !broadcast;
      if (indicator.visible) {
        // 선수를 바꾸면 링이 이전 선수에게서 새 선수로 0.18초 동안 미끄러져 간다.
        if (c !== ringOwner) {
          if (ringOwner) slideFrom.copy(indicator.position); else slideFrom.set(c.x, 0.03, -c.y);
          ringOwner = c;
          slideStart = game.time;
        }
        const t = Math.min(1, (game.time - slideStart) / 0.18);
        const ease = 1 - (1 - t) ** 3;
        indicator.position.set(c.x, 0.03, -c.y).lerp(slideFrom, 1 - ease);
        indicator.rotation.y = c.heading;
        indicator.scale.setScalar((1 + Math.sin(game.time * 6) * 0.05) * (1 + (1 - ease) * 0.35));
      }
      const pass = !b.owner && b.passFrom?.team === "home" ? b.passTarget?.player : null;
      const mate = game.passPreview || pass;
      receiver.visible = !!mate && mate !== c && !broadcast;
      if (receiver.visible) {
        receiver.position.set(mate.x, 0.03, -mate.y);
        receiver.scale.setScalar(0.85 + Math.sin(game.time * 9) * 0.08);
      }
      landing.visible = !b.owner && b.z > 1 && game.state === "play";
      if (landing.visible) {
        const t = (b.vz + Math.sqrt(Math.max(0, b.vz * b.vz + 2 * 9.81 * (b.z - 0.11)))) / 9.81;
        landing.position.set(b.x + b.vx * t, 0.035, -(b.y + b.vy * t));
      }
      flags.forEach((flag, i) => { flag.rotation.y = Math.sin(game.time * 2.6 + i * 1.7) * 0.45 + 0.3; });
      updateTrail(b);
      updateKickFx();
      updateAimMark();
      updateCard();
      updateRain();
      updatePath();
      rippleNets();
      aimCamera(elapsed, first);
      playerDetail();
      renderer.render(scene,camera);
    }
    return {
      render,
      // 교체로 들어온 선수의 이름·등번호·피부색·머리색으로 바꾼다 (몸은 그대로 쓴다).
      refreshPlayer(p) {
        const fig = figures.find((f) => f.p === p);
        if (!fig) return;
        if (fig.numberInk) { fig.numberInk(fig.numberMap.image.getContext("2d"), 128, 128); fig.numberMap.needsUpdate = true; }
        fig.restyle?.();
      },
      // 경기장 좌표(미터)를 화면 픽셀 좌표로 바꾼다. 머리 위 이름표 위치에 쓴다.
      project(x, y, z) {
        projected.set(x, z, -y).project(camera);
        return { x: (projected.x + 1) / 2 * viewW, y: (1 - projected.y) / 2 * viewH, visible: Math.abs(projected.z) < 1 };
      },
      resize(w,h){ viewW=w; viewH=h; renderer.setPixelRatio(perf.ratio); renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); },
      setAtmosphere,
      dispose(){ disposed = true; for(const {batch} of batches) batch.dispose(); blobs.dispose(); resources.forEach(r=>r.dispose()); renderer.dispose(); renderer.forceContextLoss(); }
    };
  }
  window.KickruStadium = {create};
})();
