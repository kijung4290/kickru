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
    const scene = new T.Scene();
    scene.background = new T.Color(0xbacbd6);
    scene.fog = new T.FogExp2(0xb2c4cd, 0.0033);
    const camera = new T.PerspectiveCamera(39, 1, 0.2, 310);
    scene.add(new T.HemisphereLight(0xfff6ea, 0x778b77, 1.7));
    const sun = new T.DirectionalLight(0xffe5bd, 2.3);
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
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const stripe = Math.floor((x / w * 120 - 7.5) / 5.25) % 2 === 0 ? 1.055 : 0.945;
          const grain = stripe + (Math.random() - 0.5) * 0.21 + Math.sin(y * 0.14 + Math.sin(x * 0.01)) * 0.018;
          const i = (y * w + x) * 4;
          pixels.data[i] = 66 * grain;
          pixels.data[i+1] = 112 * grain;
          pixels.data[i+2] = 48 * grain;
          pixels.data[i+3] = 255;
        }
      }
      ctx.putImageData(pixels, 0, 0);
      ctx.translate(w / 2, h / 2);
      ctx.scale(w / 120, h / 80);
      ctx.strokeStyle = "#e6e9d7";
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 0.16;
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
    for (let side=0;side<4;side++) {
      const end = side % 2 === 1;
      const length = end ? 83 : 125;
      const edge = end ? 58 : 39;
      const group = new T.Group();
      group.rotation.y=side*Math.PI/2;
      group.visible = side !== 2; // Camera always shoots from the near stand.
      scene.add(group);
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
      scene.add(new T.LineSegments(net,own(new T.LineBasicMaterial({color:0xe8eee6,transparent:true,opacity:0.45}))));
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
    const figures = game.players.map(p => {
      const root = new T.Group();
      const body = joint(root,0,0.9,0);
      const kit = p.role==="GK" ? game.kits[p.team==="home"?"myGk":"oppGk"] : p.colors;
      part(body,jersey,kit.shirt,0,.04,0,1,1,.72);
      part(body,sphere,kit.shorts,0,.015,0,.20,.13,.14);
      part(body,sphere,p.skin,0,.54,0,.077,.11,.076);
      part(body,sphere,p.skin,0,.688,.014,.106,.145,.103);
      part(body,sphere,p.hair,0,.758,-.004,.11,.089,.108);
      part(body,sphere,p.skin,0,.691,.103,.029,.034,.027);
      part(body,sphere,kit.shirt2,0,.53,0,.104,.023,.080);
      part(body,sphere,kit.shirt2,-.085,.397,.116,.027,.031,.014);
      for (const side of [-1,1]) {
        part(body,sphere,p.skin,side*.104,.682,.005,.021,.034,.019);
        part(body,sphere,p.hair,side*.042,.711,.102,.014,.006,.006);
      }
      const digits=texture(64,64,(c,w,h)=>{
        c.font="bold 52px Arial"; c.textAlign="center"; c.fillStyle=kit.num; c.fillText(String(p.num),w/2,52);
      });
      const number=mesh(plane,basic({map:digits,transparent:true,depthWrite:false}),0,.35,-.158,.25,.24,1,body);
      number.rotation.y=Math.PI;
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
        return {hip,knee,arm,elbow,sign};
      });
      root.rotation.y=p.facing*Math.PI/2;
      return {p,root,body,limbs};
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
    const ballMat=paint(0xffffff); ballMat.map=leather;
    const ball=mesh(sphere,ballMat,0,.14,0,.145,.145,.145); ball.castShadow=true;
    const marker=mesh(own(new T.ConeGeometry(.14,.23,4)),basic({color:0x83ffe6}),0,2,0,1,1,1);
    marker.rotation.z=Math.PI;
    const target = new T.Vector3(), desiredTarget = new T.Vector3();
    const rollAxis = new T.Vector3(), rollRotation = new T.Quaternion();
    let lastTime = -1;
    function render() {
      const b = game.ball;
      const elapsed = lastTime < 0 ? 1 : Math.min(0.12, game.time - lastTime);
      const smooth = lastTime < 0 ? 1 : 1 - Math.exp(-5 * elapsed);
      lastTime = game.time;
      for (const { p, root, body, limbs } of figures) {
        root.position.set(p.x, 0, -p.y);
        const angle = p.heading + Math.PI / 2 - root.rotation.y;
        const yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
        root.rotation.y += yaw * Math.min(1, elapsed * (p.kick > 0 ? 27 : 16));

        const run = Math.min(1, p.moving / 8.2);
        const stride = Math.sin(p.stride);
        const slide = Math.min(1, p.slide * 7, (0.62 - p.slide) * 14);
        const dive = Math.min(1, p.dive * 9, (0.5 - p.dive) * 14);
        const tackle = Math.sin(Math.PI * p.tackle / 0.38);
        const kickProgress = 1 - p.kick / 0.32;
        const followThrough = Math.sin(Math.PI * kickProgress) * (1 - kickProgress * 0.3);
        const windingUp = game.charging && p === game.controlled ? game.charge : 0;
        const kick = followThrough - windingUp * 0.42;
        const gait = run * (1 - Math.max(slide, dive, followThrough));
        body.position.y = 0.887 + Math.abs(stride) * 0.047 * gait
          - slide * 0.59 - dive * 0.48 + Math.sin(game.time * 3 + p.slotIdx) * 0.008 * (1 - run);
        body.rotation.x = 0.18 * run + p.acceleration * 0.012 - slide * 1.07 - kick * 0.26;
        body.rotation.z = p.lean * (1 - slide) + dive * (p.facing > 0 ? 1.23 : -1.23);
        for (const { hip, knee, arm, elbow, sign } of limbs) {
          const phase = stride * sign;
          hip.rotation.x = -phase * gait * 0.92 - (sign === 1 ? kick * 1.35 + tackle * 0.48 : 0)
            - slide * (sign === 1 ? 1.42 : 1.03);
          knee.rotation.x = Math.max(0, -phase) * gait * 1.22 + 0.08
            + (sign === 1 ? windingUp * 0.65 : slide * 0.62);
          arm.rotation.x = phase * gait * 0.76 + (sign === 1 ? kick : -kick) * 0.59;
          arm.rotation.z = sign * (0.14 + dive * 0.81 + slide * 0.29 + followThrough * 0.24);
          elbow.rotation.x = -0.19 - gait * 0.81;
        }
        root.updateMatrixWorld(true);
      }
      for(const {batch,entries} of batches){
        entries.forEach(({node},i)=>batch.setMatrixAt(i,node.matrixWorld));
        batch.instanceMatrix.needsUpdate=true;
      }
      marker.position.set(game.controlled.x,2.03,-game.controlled.y);
      const deltaX = b.x - ball.position.x, deltaZ = -b.y - ball.position.z;
      const distance = Math.hypot(deltaX, deltaZ);
      if (distance > 0.001 && distance < 4) {
        rollAxis.set(deltaZ, 0, -deltaX).normalize();
        rollRotation.setFromAxisAngle(rollAxis, distance / 0.11);
        ball.quaternion.premultiply(rollRotation);
      }
      ball.position.set(b.x, Math.max(0.145, b.z), -b.y);
      const close=game.cameraView==="close";
      const c=game.controlled, follow=game.mode==="player" && close ? .72 : .16;
      const cx=b.x*(1-follow)+c.x*follow, cz=-(b.y*(1-follow)+c.y*follow);
      target.lerp(desiredTarget.set(cx,0.8,cz),smooth);
      const narrow=Math.max(1,1.15/camera.aspect);
      camera.position.set(target.x*.93,close?8.5*narrow:15*narrow,target.z+(close?17:29)*narrow);
      camera.lookAt(target);
      renderer.render(scene,camera);
    }
    return {
      render,
      resize(w,h){ renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65)); renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); },
      dispose(){ for(const {batch} of batches) batch.dispose(); resources.forEach(r=>r.dispose()); renderer.dispose(); renderer.forceContextLoss(); }
    };
  }
  window.KickruStadium = {create};
})();
