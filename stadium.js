/* The simulation uses x along the goal lines' normal and y toward the far touchline.
   In the stadium these map to Three.js x and -z. All distances are metres. */
(() => {
  "use strict";
  const scriptBase = new URL(".", document.currentScript.src);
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
    scene.add(new T.HemisphereLight(0xfff6ea, 0x6f8a6a, 1.55));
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
    sun.shadow.normalBias = 0.035;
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
          const grain = colStripe[x] * cross + patch + (Math.random() - 0.5) * 0.13;
          // 닳은 자국은 골문 앞과 센터 근처에서만 계산한다.
          let worn = 0;
          if (nearGoalRow && Math.abs(mx) > 40) {
            const s = Math.sign(mx);
            worn = Math.min(0.4, wear(mx, my, s * 49.5, 0, 4, 4.5) + wear(mx, my, s * 50.5, 0, 1.6, 3.6) * 0.6);
          } else if (nearSpotRow && Math.abs(mx) < 6) {
            worn = wear(mx, my, 0, 0, 2.5, 2.5) * 0.12;
          }
          const i = (y * w + x) * 4;
          pixels.data[i] = (62 + worn * 36) * grain;
          pixels.data[i+1] = (114 - worn * 20) * grain;
          pixels.data[i+2] = (44 + worn * 14) * grain;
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
    const tiers = basic({map:crowdMap, color:0xd2d9db,side:T.DoubleSide});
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

    // A shared articulated rig. Instance each shape across both teams to bound draw calls.
    const jersey = own(new T.LatheGeometry([[.18,0],[.193,.07],[.171,.2],[.226,.38],[.233,.44],[.105,.50]].map(([r,y])=>new T.Vector2(r,y)),18));
    const tapered = own(new T.CylinderGeometry(0.92,0.7,1,12));
    const parts = new Map();
    function joint(parent,x,y,z) {
      const node=new T.Object3D();
      node.position.set(x,y,z); parent.add(node); return node;
    }
    function part(parent,geometry,color,x,y,z,w,h,d) {
      const node=joint(parent,x,y,z);
      node.scale.set(w,h,d);
      if(!parts.has(geometry)) parts.set(geometry,[]);
      parts.get(geometry).push({node,color});
      return node;
    }
    const figures = [...game.players, ...(game.officials || [])].map(p => {
      const root = new T.Group();
      const body = joint(root,0,0.9,0);
      const kit = p.role==="GK" ? game.kits[p.team==="home"?"myGk":"oppGk"] : p.colors;
      part(body,jersey,kit.shirt,0,.04,0,1,1,.72);
      part(body,sphere,kit.shorts,0,.015,0,.20,.13,.14);
      part(body,sphere,p.skin,0,.54,0,.077,.11,.076);
      const neck = joint(body,0,.54,0);
      part(neck,sphere,p.skin,0,.148,.014,.106,.145,.103);
      // 머리 모양: 0 보통 · 1 짧게 깎은 머리 · 2 볼륨 있는 머리 · 3 뒤로 기른 머리
      const style = p.team === "ref" ? 0 : (p.slotIdx * 3 + (p.team === "home" ? 1 : 2)) % 4;
      if (style === 1) part(neck,sphere,p.hair,0,.205,-.004,.108,.07,.106);
      else if (style === 2) part(neck,sphere,p.hair,0,.232,-.01,.118,.108,.116);
      else part(neck,sphere,p.hair,0,.218,-.004,.11,.089,.108);
      if (style === 3) part(neck,sphere,p.hair,0,.13,-.07,.1,.13,.06);
      part(neck,sphere,p.skin,0,.151,.103,.029,.034,.027);
      part(body,sphere,kit.shirt2,0,.53,0,.104,.023,.080);
      part(body,sphere,kit.shirt2,-.085,.397,.116,.027,.031,.014);
      for (const side of [-1,1]) {
        part(neck,sphere,p.skin,side*.104,.142,.005,.021,.034,.019);
        part(neck,sphere,p.hair,side*.042,.171,.102,.014,.006,.006);
      }
      // 등번호 (심판은 없음)
      if (p.team !== "ref") {
        const digits=texture(64,64,(c,w,h)=>{
          c.font="bold 52px Arial"; c.textAlign="center"; c.fillStyle=kit.num; c.fillText(String(p.num),w/2,52);
        });
        const number=mesh(plane,basic({map:digits,transparent:true,depthWrite:false}),0,.35,-.158,.25,.24,1,body);
        number.rotation.y=Math.PI;
      }
      scene.add(root);
      const limbs=[-1,1].map(sign=>{
        const hip=joint(body,.102*sign,0,0), knee=joint(hip,0,-.416,0);
        part(hip,tapered,kit.shorts,0,-.095,0,.111,.23,.126);
        part(hip,sphere,p.skin,0,-.295,0,.083,.169,.093);
        part(knee,sphere,p.skin,0,-.018,0,.073,.078,.072);
        part(knee,tapered,kit.socks,0,-.198,0,.079,.348,.08);
        part(knee,tapered,kit.shirt2,0,-.056,0,.079,.023,.081);
        part(knee,sphere,["#23272c","#b3b8a8","#da6339"][p.slotIdx%3],0,-.369,.048,.072,.059,.145);
        const arm=joint(body,.211*sign,.434,0), elbow=joint(arm,0,-.27,0);
        arm.rotation.z=.14*sign;
        part(arm,sphere,kit.shirt,0,-.064,0,.088,.117,.091);
        part(arm,tapered,kit.shirt2,0,-.137,0,.071,.019,.077);
        part(arm,sphere,p.skin,0,-.194,0,.056,.107,.06);
        part(elbow,sphere,p.skin,0,-.114,0,.05,.144,.053);
        part(elbow,sphere,p.role==="GK"?"#e6e8d9":p.skin,0,-.25,.005,.047,.065,.045);
        // 부심은 오른손에 깃발을 든다.
        if (p.role === "AR" && sign === -1) {
          part(elbow,box,"#e5e7eb",0,-.36,.02,.018,.32,.018);
          part(elbow,box,"#facc15",0,-.44,.11,.012,.16,.2);
        }
        return {hip,knee,arm,elbow,sign};
      });
      root.rotation.y=p.facing*Math.PI/2;
      return {p,root,body,neck,limbs,ready:0,cheer:0,overhead:0,shield:0,idleT:0,yaw:root.rotation.y};
    });
    const batches=[];
    const fabric=paint(0xffffff);
    for(const [geometry,entries] of parts){
      const batch=new T.InstancedMesh(geometry,fabric,entries.length);
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      entries.forEach(({color},i)=>batch.setColorAt(i,new T.Color(color)));
      batch.frustumCulled=false;
      batch.castShadow=true;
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
    const ballMat=paint(0xffffff); ballMat.map=leather; ballMat.roughness=0.45;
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
    const blobs = new T.InstancedMesh(flat, decal({map:blobMap}), figures.length+1);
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

    function updateTrail(b) {
      const speed = Math.hypot(b.vx, b.vy);
      const last = history[history.length-1];
      if (!b.owner && speed > 11 && game.state !== "finished") {
        if (!last || Math.hypot(last.x-b.x, last.z+b.y, last.y-b.z) > 0.05) history.push({ x:b.x, y:Math.max(0.145,b.z), z:-b.y, t:game.time });
        if (history.length > TRAIL) history.shift();
      }
      // 프레임 수가 아니라 시간으로 지워서 화면이 느린 PC에서도 꼬리가 남지 않는다.
      while (history.length && game.time - history[0].t > 0.3) history.shift();
      trail.visible = history.length > 1;
      if (!trail.visible) return;
      for (let i=0;i<TRAIL;i++) {
        const h = history[Math.max(0, history.length-TRAIL+i)];
        const w = 0.075*i/(TRAIL-1);
        trailPos.set([h.x,h.y+w,h.z, h.x,h.y-w,h.z], i*6);
      }
      trailGeo.attributes.position.needsUpdate = true;
    }

    // 골이 들어가면 맞은 자리부터 골망이 뒤로 불룩 밀렸다 돌아온다.
    function rippleNets() {
      const hit = game.netHit;
      const age = hit ? game.time - hit.t : Infinity;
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
    let lastTime = -1;

    // 시점별 카메라. 근접·중계는 터치라인 쪽 높은 곳, 선수 뒤는 공격 방향(+x)을 바라본다.
    function aimCamera(elapsed, first) {
      const b = game.ball, c = game.controlled;
      const narrow = Math.max(1, 1.15/camera.aspect);
      // 골이 들어가면 1초 동안은 출렁이는 골망을 보여 주고, 그다음 득점자를 가까이 잡는다 (자책골은 제외).
      const d = game.state === "dead" ? game.dead : null;
      const scorer = d?.type === "goal" && !d.ownGoal && d.duration - d.timer > 1 ? d.scorer : null;
      const view = scorer ? "goal" : game.cameraView;
      let fov = 39;
      if (view === "goal") {
        desiredTarget.set(scorer.x, 1.1, -scorer.y);
        desiredEye.set(scorer.x*0.96, 4.6*narrow, -scorer.y+11*narrow);
        fov = 34;
      } else if (view === "pro") {
        const y = c.y*0.8 + b.y*0.2;
        desiredTarget.set(Math.min(c.x+9, 56), 1.2, -y);
        desiredEye.set(Math.max(c.x-10.5, -49), 5.6, -(c.y*0.9 + b.y*0.1));
        fov = 54;
      } else {
        const close = view === "close";
        const follow = game.mode === "player" && close ? .72 : .16;
        // 공이 굴러가는 쪽을 조금 더 비춘다.
        const lead = Math.max(-5, Math.min(5, b.vx*0.22));
        const cx = b.x*(1-follow) + c.x*follow + lead, cy = b.y*(1-follow) + c.y*follow;
        desiredTarget.set(cx, 0.8, -cy);
        desiredEye.set(cx*.93, (close ? 9.5 : 16.5)*narrow, -cy + (close ? 18.5 : 30)*narrow);
      }
      const k = first ? 1 : 1 - Math.exp(-5*elapsed);
      target.lerp(desiredTarget, k);
      eye.lerp(desiredEye, first ? 1 : 1 - Math.exp(-4*elapsed));
      if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov)*(first ? 1 : 1 - Math.exp(-4*elapsed));
        camera.updateProjectionMatrix();
      }
      camera.position.copy(eye);
      const shake = game.shake ? game.time - game.shake.t : Infinity;
      if (shake < 0.35) {
        const a = game.shake.amp * Math.exp(-shake * 10);
        camera.position.x += Math.sin(shake * 95) * a;
        camera.position.y += Math.cos(shake * 77) * a * 0.6;
        camera.position.z += Math.sin(shake * 83 + 1) * a; // 선수 뒤 시점에서도 보이게
      }
      camera.lookAt(target);
      // 카메라가 가까운 쪽 관중석 뒤에 있을 때만 그 관중석을 숨긴다.
      stands[2].visible = view === "pro";
    }

    function render() {
      const b = game.ball;
      const first = lastTime < 0;
      const elapsed = first ? 1 : Math.min(0.12, game.time - lastTime);
      lastTime = game.time;
      const dead = game.state === "dead" ? game.dead : null;
      for (const fig of figures) {
        const { p, root, body, neck, limbs } = fig;
        // 점프: 0.6초 동안 jumpTop 높이까지 뛰었다 내려온다.
        const jp = p.jump > 0 ? Math.sin(Math.PI * (1 - p.jump / 0.6)) : 0;
        root.position.set(p.x, jp * (p.jumpTop || 0.4), -p.y);
        const angle = p.heading + Math.PI / 2 - fig.yaw;
        const yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
        fig.yaw += yaw * Math.min(1, elapsed * (p.kick > 0 || p.skill ? 27 : 16));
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
        const dive = Math.min(1, p.dive * 9, (0.5 - p.dive) * 14);
        const tackle = Math.sin(Math.PI * p.tackle / 0.38);
        const jockey = p.jockey || 0;
        // 골키퍼는 공이 30m 안에 오면 무릎을 굽히고 두 팔을 벌린 준비 자세.
        const gkAlert = p.role === "GK" && Math.hypot(b.x - p.x, b.y - p.y) < 30 && !dive ? 1 : 0;
        fig.ready = ease(fig.ready, gkAlert - fig.ready);
        const cheerKind = dead?.type === "goal" ? p.cheer : null;
        fig.cheer = ease(fig.cheer, (cheerKind ? 1 : 0) - fig.cheer);
        const throwing = dead?.type === "throwin" && dead.thrower === p ? 1 : 0;
        fig.overhead = ease(fig.overhead, throwing - fig.overhead);
        fig.shield = ease(fig.shield, (p.shielding ? 1 : 0) - fig.shield);
        const crouch = Math.max(jockey, fig.ready * 0.8, fig.shield * 0.45);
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

        // 킥: 뒤로 빼기(0~0.3) → 임팩트(0.3~0.55) → 팔로스루. 주발(p.foot)로 찬다.
        const kp = p.kick > 0 ? 1 - p.kick / 0.32 : 1;
        const kicking = p.kick > 0 ? 1 : 0;
        const back = kicking * (kp < 0.3 ? kp / 0.3 : Math.max(0, 1 - (kp - 0.3) / 0.15));
        const strike = kicking * (kp > 0.3 ? Math.sin(Math.min(1, (kp - 0.3) / 0.4) * Math.PI / 2) * (1 - Math.max(0, kp - 0.75) * 1.6) : 0);
        const windingUp = game.charging && p === game.controlled ? game.charge : 0;
        const force = 0.65 + (p.kickPower ?? 0.5) * 0.7;
        const legBack = Math.max(back * force, windingUp);
        const busy = Math.max(slide, dive, kicking, windingUp * 0.6);
        const gait = legRun * (1 - busy) * (1 - jockey * 0.45) * (1 - fig.cheer * 0.2);

        const phase = p.stride;
        body.position.y = 0.887 + Math.abs(Math.sin(phase)) * (0.03 + 0.03 * sprint) * gait
          - slide * 0.59 - dive * 0.5 - crouch * 0.13
          + Math.sin(game.time * 3 + p.slotIdx) * 0.008 * (1 - run);
        // 달릴수록 앞으로 숙이고, 전력 질주는 더 숙인다. 뒷걸음질은 뒤로 젖힌다.
        body.rotation.x = (0.08 + 0.12 * run + 0.12 * sprint) * (1 - 1.6 * (p.backward || 0))
          + p.acceleration * 0.01 + crouch * 0.28 - slide * 1.07 + windingUp * 0.12 - strike * 0.18 + tackle * 0.22;
        // 다이빙은 공 쪽(diveDir)으로 몸을 눕히며 옆으로 날아간다.
        body.rotation.z = p.lean * (1 - slide) - (p.diveDir || 1) * dive * 1.35;
        body.position.x = (p.diveDir || 1) * dive * 0.55;
        // 엉덩이와 어깨가 반대로 비틀린다.
        body.rotation.y = Math.sin(phase) * 0.1 * gait;
        body.rotation.x += hd * 0.28 - ch * 0.45 - bc * 2.3 + fallen * 1.35 - kneeSlide * 0.4 - fig.shield * 0.1;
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
          // 다리: 앞뒤 흔들기 + 앞으로 내딛는 동안 무릎을 크게 접는다.
          const swing = Math.sin(legPhase) * gait * (0.5 + 0.42 * sprint + 0.15 * legRun);
          const flex = gait * (0.45 + 0.9 * legRun + 0.45 * sprint) * Math.pow(Math.max(0, Math.cos(legPhase + 0.35)), 1.4)
            + 0.12 * gait * Math.max(0, -Math.cos(legPhase));
          let hipX = -swing - crouch * 0.38;
          let kneeX = 0.06 + flex + crouch * 0.72;
          if (kickLeg) {
            hipX += legBack * 0.62 - strike * 1.45 * force - tackle * 0.85;
            kneeX += legBack * 1.25 - strike * 0.2;
          } else if (kicking || windingUp) {
            kneeX += 0.22; // 디딤발은 살짝 굽힌다.
          }
          hipX -= slide * (sign === 1 ? 1.42 : 1.03);
          if (!kickLeg) kneeX += slide * 0.62;
          hipX -= overLeg * 0.45 + dragLeg * (su < 0.5 ? 0.55 : -0.2);
          kneeX += overLeg * 0.5 + dragLeg * 0.15;
          let hipZ = sign * (0.04 + dive * 0.25 + crouch * 0.1 + overLeg * 0.55);
          if (kickLeg) {
            // 플립플랩(바깥→안), 레인보우(뒤꿈치로 차올림), 크루이프(디딤발 뒤로 끌기), 공 띄우기(발등으로 툭)
            hipZ += sign * elastico * 0.6;
            kneeX += Math.abs(elastico) * 0.35 + rainbow * 1.9 + flick * 0.2;
            hipX += rainbow * 0.7 - cruyff * 0.6 - flick * 0.9;
            hipZ -= sign * cruyff * 0.5;
            // 발리는 차는 다리를 공 높이까지 든다.
            if (p.kickHigh > 0) hipX -= strike * Math.min(1.2, p.kickHigh * 1.1);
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

          // 팔: 다리와 반대로 흔들고, 뛸수록 팔꿈치를 90°까지 굽혀 힘차게 흔든다.
          const pump = Math.sin(legPhase) * gait * (0.42 + 0.7 * sprint);
          let armX = pump - fig.ready * 0.55 - (kickLeg ? -strike * 0.35 : strike * 0.5);
          let armZ = sign * (0.12 + crouch * 0.32 + fig.ready * 0.25 + slide * 0.29 + (kickLeg ? 0 : (strike + legBack) * 0.75));
          let elbowX = -(0.2 + 1.2 * legRun * (1 - busy * 0.6)) - fig.ready * 0.6 - jockey * 0.35;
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
        root.updateMatrixWorld(true);
      }
      for(const {batch,entries} of batches){
        entries.forEach(({node},i)=>batch.setMatrixAt(i,node.matrixWorld));
        batch.instanceMatrix.needsUpdate=true;
      }
      const deltaX = b.x - ball.position.x, deltaZ = -b.y - ball.position.z;
      const distance = Math.hypot(deltaX, deltaZ);
      if (distance > 0.001 && distance < 4) {
        rollAxis.set(deltaZ, 0, -deltaX).normalize();
        rollRotation.setFromAxisAngle(rollAxis, distance / 0.11);
        ball.quaternion.premultiply(rollRotation);
      }
      ball.position.set(b.x, Math.max(0.145, b.z), -b.y);

      figures.forEach(({p}, i) => {
        blobMatrix.compose(blobPos.set(p.x, 0.02, -p.y), upright, blobScale.set(1.2, 1, 1.2));
        blobs.setMatrixAt(i, blobMatrix);
      });
      const ballBlob = 0.42 + Math.max(0, b.z - 0.11) * 0.08;
      blobMatrix.compose(blobPos.set(b.x, 0.021, -b.y), upright, blobScale.set(ballBlob, 1, ballBlob));
      blobs.setMatrixAt(figures.length, blobMatrix);
      blobs.instanceMatrix.needsUpdate = true;

      const c = game.controlled;
      indicator.visible = !!c && game.state !== "finished";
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
      receiver.visible = !!mate && mate !== c;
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
      rippleNets();
      aimCamera(elapsed, first);
      renderer.render(scene,camera);
    }
    return {
      render,
      // 경기장 좌표(미터)를 화면 픽셀 좌표로 바꾼다. 머리 위 이름표 위치에 쓴다.
      project(x, y, z) {
        projected.set(x, z, -y).project(camera);
        return { x: (projected.x + 1) / 2 * viewW, y: (1 - projected.y) / 2 * viewH, visible: Math.abs(projected.z) < 1 };
      },
      resize(w,h){ viewW=w; viewH=h; renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65)); renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); },
      dispose(){ for(const {batch} of batches) batch.dispose(); blobs.dispose(); resources.forEach(r=>r.dispose()); renderer.dispose(); renderer.forceContextLoss(); }
    };
  }
  window.KickruStadium = {create};
})();
