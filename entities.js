import * as THREE from 'three';

const ASSET_BASE = 'https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/26.4.1/assets/minecraft/textures/entity';

const texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');
const entityTexCache = new Map();

function loadEntityTexture(relPath) {
  if (entityTexCache.has(relPath)) return Promise.resolve(entityTexCache.get(relPath));
  const url = `${ASSET_BASE}/${relPath}`;
  return new Promise((resolve, reject) => {
    texLoader.load(
      url,
      (tex) => {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = true;
        entityTexCache.set(relPath, tex);
        resolve(tex);
      },
      undefined,
      () => reject(new Error(`Missing entity texture: ${relPath}`))
    );
  });
}

// Minecraft exact box-UV net builder (1 unit = 1/16 block)
// Front faces +Z (towards default camera), Back faces -Z
function createMcBox(w, h, d, u, v, texW, texH, mat, opts = {}) {
  const { inflate = 0, mirror = false, ox = 0, oy = 0, oz = 0 } = opts;
  const gw = w + inflate * 2;
  const gh = h + inflate * 2;
  const gd = d + inflate * 2;
  const s = 1 / 16;

  const geom = new THREE.BoxGeometry(gw * s, gh * s, gd * s);

  const uvRect = (x, y, rw, rh, flipX = false, flipY = false) => {
    let u0 = x / texW;
    let u1 = (x + rw) / texW;
    let v1 = 1 - y / texH;
    let v0 = 1 - (y + rh) / texH;
    if (flipX ^ mirror) [u0, u1] = [u1, u0];
    if (flipY) [v0, v1] = [v1, v0];
    return [u0, v1, u1, v1, u0, v0, u1, v0];
  };

  const right  = uvRect(u,             v + d, d, h);
  const front  = uvRect(u + d,         v + d, w, h);
  const left   = uvRect(u + d + w,     v + d, d, h);
  const back   = uvRect(u + d + w + d, v + d, w, h);
  const top    = uvRect(u + d,         v,     w, d);
  const bottom = uvRect(u + d + w,     v,     w, d, false, true);

  // Three.js BoxGeometry face order: [+X, -X, +Y, -Y, +Z, -Z]
  const uvs = new Float32Array([
    ...(mirror ? right : left),
    ...(mirror ? left : right),
    ...top,
    ...bottom,
    ...front,
    ...back,
  ]);
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set(ox * s, oy * s, oz * s);
  return mesh;
}

function makePivot(px = 0, py = 0, pz = 0) {
  const g = new THREE.Group();
  g.position.set(px / 16, py / 16, pz / 16);
  return g;
}

function makeMaterial(tex, translucent = false, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    map: tex,
    alphaTest: translucent ? 0.01 : 0.1,
    transparent: translucent,
    opacity,
    side: THREE.DoubleSide,
  });
}

// ---------- SHARED ARCHETYPE BUILDERS ----------

function buildBiped(mat, tw, th, opts = {}) {
  const root = new THREE.Group();
  const slim = !!opts.slim;
  const thinBones = !!opts.thinBones;
  const armW = thinBones ? 2 : (slim ? 3 : 4);
  const limbD = thinBones ? 2 : 4;
  const armX = thinBones ? 5 : (4 + armW / 2);

  const head = makePivot(0, 24, 0);
  head.add(createMcBox(8, 8, 8, 0, 0, tw, th, mat, { oy: 4 }));
  if (opts.hat) {
    head.add(createMcBox(8, 8, 8, 32, 0, tw, th, mat, { oy: 4, inflate: 0.5 }));
  }
  if (opts.ears) {
    // Piglin floppy ears
    const earL = makePivot(4.5, 5, 0);
    earL.add(createMcBox(1, 5, 4, 51, 6, tw, th, mat, { oy: -2.5 }));
    earL.rotation.z = 0.45;
    const earR = makePivot(-4.5, 5, 0);
    earR.add(createMcBox(1, 5, 4, 39, 6, tw, th, mat, { oy: -2.5 }));
    earR.rotation.z = -0.45;
    head.add(earL, earR);
  }

  const body = makePivot(0, 24, 0);
  body.add(createMcBox(8, 12, 4, 16, 16, tw, th, mat, { oy: -6 }));

  const rightArm = makePivot(-armX, 22, 0);
  rightArm.add(createMcBox(armW, 12, limbD, 40, 16, tw, th, mat, { oy: -4 }));
  const leftArm = makePivot(armX, 22, 0);
  leftArm.add(createMcBox(armW, 12, limbD, th >= 64 ? 32 : 40, th >= 64 ? 48 : 16, tw, th, mat, { oy: -4, mirror: th < 64 }));

  const rightLeg = makePivot(-2, 12, 0);
  rightLeg.add(createMcBox(thinBones ? 2 : 4, 12, limbD, 0, 16, tw, th, mat, { oy: -6 }));
  const leftLeg = makePivot(2, 12, 0);
  leftLeg.add(createMcBox(thinBones ? 2 : 4, 12, limbD, th >= 64 ? 16 : 0, th >= 64 ? 48 : 16, tw, th, mat, { oy: -6, mirror: th < 64 }));

  root.add(head, body, rightArm, leftArm, rightLeg, leftLeg);
  root.position.y = -0.8;
  return {
    root,
    parts: { head, body, rightArm, leftArm, rightLeg, leftLeg },
    scale: 0.72,
    animate: (p, t) => {
      const w = Math.sin(t * 4.5);
      if (opts.zombieArms) {
        p.rightArm.rotation.x = -Math.PI / 2 + Math.sin(t * 2) * 0.08;
        p.leftArm.rotation.x = -Math.PI / 2 - Math.sin(t * 2) * 0.08;
      } else {
        p.rightArm.rotation.x = w * 0.55;
        p.leftArm.rotation.x = -w * 0.55;
      }
      p.rightLeg.rotation.x = -w * 0.55;
      p.leftLeg.rotation.x = w * 0.55;
      p.head.rotation.y = Math.sin(t * 1.4) * 0.25;
      p.head.rotation.x = Math.sin(t * 0.9) * 0.08;
    },
  };
}

// Minecraft quadrupeds use a body box defined upright (w, length, height) rotated +90° on X!
function buildQuadruped(mat, tw, th, cfg) {
  const {
    bodyW, bodyH, bodyD, bodyU, bodyV, bodyY,
    headW, headH, headD, headU, headV, headY, headZ,
    legH, legW = 4, legU = 0, legV = 16, legX = 3, legFZ = 5, legBZ = -5,
    snout = null, tail = null, horns = false, ears = null, scale = 0.85,
  } = cfg;
  const root = new THREE.Group();

  // Body rotated 90° around X so texture wraps longitudinally like real Minecraft!
  const body = makePivot(0, bodyY, 0);
  const bodyMesh = createMcBox(bodyW, bodyD, bodyH, bodyU, bodyV, tw, th, mat);
  bodyMesh.rotation.x = Math.PI / 2;
  body.add(bodyMesh);

  const head = makePivot(0, headY, headZ);
  head.add(createMcBox(headW, headH, headD, headU, headV, tw, th, mat));
  if (snout) {
    head.add(createMcBox(snout.w, snout.h, snout.d, snout.u, snout.v, tw, th, mat, { oy: snout.oy || 0, oz: snout.oz || 0 }));
  }
  if (horns) {
    head.add(createMcBox(1, 3, 1, 22, 0, tw, th, mat, { ox: 4.5, oy: 3.5, oz: -1 }));
    head.add(createMcBox(1, 3, 1, 22, 0, tw, th, mat, { ox: -4.5, oy: 3.5, oz: -1 }));
  }
  if (ears) {
    for (const side of [-1, 1]) {
      head.add(createMcBox(ears.w, ears.h, ears.d, ears.u, ears.v, tw, th, mat, {
        ox: side * ears.ox, oy: ears.oy, oz: ears.oz || 0,
      }));
    }
  }

  const legFL = makePivot(legX, legH, legFZ);
  legFL.add(createMcBox(legW, legH, legW, legU, legV, tw, th, mat, { oy: -legH / 2 }));
  const legFR = makePivot(-legX, legH, legFZ);
  legFR.add(createMcBox(legW, legH, legW, legU, legV, tw, th, mat, { oy: -legH / 2 }));
  const legBL = makePivot(legX, legH, legBZ);
  legBL.add(createMcBox(legW, legH, legW, legU, legV, tw, th, mat, { oy: -legH / 2 }));
  const legBR = makePivot(-legX, legH, legBZ);
  legBR.add(createMcBox(legW, legH, legW, legU, legV, tw, th, mat, { oy: -legH / 2 }));

  root.add(body, head, legFL, legFR, legBL, legBR);
  let tailPivot = null;
  if (tail) {
    tailPivot = makePivot(0, tail.py, tail.pz);
    tailPivot.add(createMcBox(tail.w, tail.h, tail.d, tail.u, tail.v, tw, th, mat, { oz: -tail.d / 2 }));
    root.add(tailPivot);
  }
  root.position.y = -0.42;
  return {
    root,
    parts: { head, body, legFL, legFR, legBL, legBR, tailPivot },
    scale,
    animate: (p, t) => {
      const w = Math.sin(t * 5.0);
      p.legFL.rotation.x = w * 0.5;
      p.legBR.rotation.x = w * 0.5;
      p.legFR.rotation.x = -w * 0.5;
      p.legBL.rotation.x = -w * 0.5;
      p.head.rotation.y = Math.sin(t * 1.3) * 0.2;
      if (p.tailPivot) p.tailPivot.rotation.y = Math.sin(t * 6.5) * 0.35;
    },
  };
}

function buildSegmentedCrawler(mat, tw, th, segs, scale = 1.4) {
  const root = new THREE.Group();
  const pivots = [];
  for (const s of segs) {
    const pv = makePivot(0, s.y, s.z);
    pv.add(createMcBox(s.w, s.h, s.d, s.u, s.v, tw, th, mat));
    if (s.layer) {
      pv.add(createMcBox(s.layer.w, s.layer.h, s.layer.d, s.layer.u, s.layer.v, tw, th, mat, { oy: s.layer.oy || 0 }));
    }
    root.add(pv);
    pivots.push(pv);
  }
  root.position.y = -0.18;
  return {
    root,
    parts: { pivots },
    scale,
    animate: (p, t) => {
      p.pivots.forEach((pv, i) => {
        pv.position.x = Math.sin(t * 7.5 + i * 0.9) * 0.045;
        pv.rotation.y = Math.cos(t * 7.5 + i * 0.9) * 0.18;
      });
    },
  };
}

// ---------- ENTITY CATALOG ----------

export const ENTITY_DEFS = [
  {
    id: 'bee', name: 'Bee', category: 'Mob', texture: 'bee/bee.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const body = makePivot(0, 8, 0);
      body.add(createMcBox(7, 7, 10, 0, 0, 64, 64, mat));
      // Antennae on front (+Z)
      body.add(createMcBox(1, 2, 3, 2, 0, 64, 64, mat, { ox: -2.2, oy: 2, oz: 6.5 }));
      body.add(createMcBox(1, 2, 3, 2, 3, 64, 64, mat, { ox: 2.2, oy: 2, oz: 6.5 }));
      // Wings
      const wingL = makePivot(1.5, 11.6, 1.5);
      wingL.add(createMcBox(9, 0.2, 6, 0, 18, 64, 64, mat, { ox: 4.5 }));
      const wingR = makePivot(-1.5, 11.6, 1.5);
      wingR.add(createMcBox(9, 0.2, 6, 0, 18, 64, 64, mat, { ox: -4.5, mirror: true }));
      const legs = [];
      for (const z of [-2, 0, 2]) {
        const l = makePivot(0, 4.5, z);
        l.add(createMcBox(3, 2, 0.5, 26, 1, 64, 64, mat, { oy: -1 }));
        root.add(l);
        legs.push(l);
      }
      root.add(body, wingL, wingR);
      root.position.y = -0.35;
      return {
        root, parts: { root, body, wingL, wingR, legs }, scale: 1.35,
        animate: (p, t) => {
          const flap = Math.sin(t * 28) * 0.55;
          p.wingL.rotation.z = flap + 0.15;
          p.wingR.rotation.z = -flap - 0.15;
          p.root.position.y = -0.35 + Math.sin(t * 3.2) * 0.08;
          p.body.rotation.x = Math.sin(t * 3.2) * 0.06;
          p.legs.forEach((l, i) => { l.rotation.x = 0.2 + Math.sin(t * 6 + i) * 0.15; });
        },
      };
    },
  },
  {
    id: 'bee_angry', name: 'Bee (Angry)', category: 'Mob', texture: 'bee/bee_angry.png', texW: 64, texH: 64, animated: true,
    build: (mat) => ENTITY_DEFS.find((d) => d.id === 'bee').build(mat),
  },
  {
    id: 'allay', name: 'Allay', category: 'Mob', texture: 'allay/allay.png', texW: 32, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 12, 0);
      head.add(createMcBox(5, 5, 5, 0, 0, 32, 32, mat, { oy: 2.5 }));
      const body = makePivot(0, 9.5, 0);
      body.add(createMcBox(3, 4, 2, 0, 10, 32, 32, mat));
      body.add(createMcBox(3, 5, 2, 0, 16, 32, 32, mat, { oy: -1.5, inflate: 0.2 }));
      const armL = makePivot(2, 11.5, 0);
      armL.add(createMcBox(1, 4, 2, 23, 0, 32, 32, mat, { oy: -1.5 }));
      const armR = makePivot(-2, 11.5, 0);
      armR.add(createMcBox(1, 4, 2, 23, 6, 32, 32, mat, { oy: -1.5 }));
      const wingL = makePivot(0.8, 11, -1.2);
      wingL.add(createMcBox(0.2, 5, 8, 16, 14, 32, 32, mat, { oz: -4 }));
      const wingR = makePivot(-0.8, 11, -1.2);
      wingR.add(createMcBox(0.2, 5, 8, 16, 14, 32, 32, mat, { oz: -4, mirror: true }));
      root.add(head, body, armL, armR, wingL, wingR);
      root.position.y = -0.55;
      return {
        root, parts: { root, head, body, armL, armR, wingL, wingR }, scale: 1.55,
        animate: (p, t) => {
          const flap = Math.sin(t * 16) * 0.65;
          p.wingL.rotation.y = 0.55 + flap;
          p.wingR.rotation.y = -0.55 - flap;
          p.armL.rotation.x = -0.6 + Math.sin(t * 3.5) * 0.2;
          p.armR.rotation.x = -0.6 - Math.sin(t * 3.5) * 0.2;
          p.head.rotation.y = Math.sin(t * 2) * 0.18;
          p.root.position.y = -0.55 + Math.sin(t * 3.0) * 0.08;
        },
      };
    },
  },
  {
    id: 'vex', name: 'Vex', category: 'Mob', texture: 'illager/vex.png', texW: 32, texH: 32, animated: true,
    build: (mat) => ENTITY_DEFS.find((d) => d.id === 'allay').build(mat),
  },
  {
    id: 'silverfish', name: 'Silverfish', category: 'Mob', texture: 'silverfish/silverfish.png', texW: 64, texH: 32, animated: true,
    build: (mat) => buildSegmentedCrawler(mat, 64, 32, [
      { w: 3, h: 2, d: 2, u: 0,  v: 0,  y: 1, z: 7.5 },
      { w: 4, h: 3, d: 2, u: 0,  v: 4,  y: 1.5, z: 5.5, layer: { w: 10, h: 8, d: 0.2, u: 20, v: 0, oy: 1.5 } },
      { w: 6, h: 4, d: 3, u: 0,  v: 9,  y: 2, z: 2.8, layer: { w: 10, h: 7, d: 0.2, u: 20, v: 9, oy: 1.2 } },
      { w: 3, h: 3, d: 3, u: 0,  v: 16, y: 1.5, z: -0.5 },
      { w: 2, h: 2, d: 3, u: 0,  v: 22, y: 1, z: -3.5, layer: { w: 6, h: 5, d: 0.2, u: 20, v: 18, oy: 0.8 } },
      { w: 2, h: 1, d: 2, u: 11, v: 0,  y: 0.5, z: -6.0 },
      { w: 1, h: 1, d: 2, u: 13, v: 4,  y: 0.5, z: -8.0 },
    ], 1.6),
  },
  {
    id: 'endermite', name: 'Endermite', category: 'Mob', texture: 'endermite/endermite.png', texW: 64, texH: 32, animated: true,
    build: (mat) => buildSegmentedCrawler(mat, 64, 32, [
      { w: 4, h: 3, d: 2, u: 0, v: 0,  y: 1.5, z: 3.5 },
      { w: 6, h: 4, d: 5, u: 0, v: 5,  y: 2,   z: 0 },
      { w: 3, h: 3, d: 1, u: 0, v: 14, y: 1.5, z: -3.0 },
      { w: 1, h: 2, d: 1, u: 0, v: 18, y: 1,   z: -4.0 },
    ], 1.8),
  },
  {
    id: 'creeper', name: 'Creeper', category: 'Mob', texture: 'creeper/creeper.png', texW: 64, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 18, 0);
      head.add(createMcBox(8, 8, 8, 0, 0, 64, 32, mat, { oy: 4 }));
      const body = makePivot(0, 12, 0);
      body.add(createMcBox(8, 12, 4, 16, 16, 64, 32, mat));
      const legFL = makePivot(2, 6, 4);
      legFL.add(createMcBox(4, 6, 4, 0, 16, 64, 32, mat, { oy: -3 }));
      const legFR = makePivot(-2, 6, 4);
      legFR.add(createMcBox(4, 6, 4, 0, 16, 64, 32, mat, { oy: -3 }));
      const legBL = makePivot(2, 6, -4);
      legBL.add(createMcBox(4, 6, 4, 0, 16, 64, 32, mat, { oy: -3 }));
      const legBR = makePivot(-2, 6, -4);
      legBR.add(createMcBox(4, 6, 4, 0, 16, 64, 32, mat, { oy: -3 }));
      root.add(head, body, legFL, legFR, legBL, legBR);
      root.position.y = -0.6;
      return {
        root, parts: { head, body, legFL, legFR, legBL, legBR }, scale: 0.78,
        animate: (p, t) => {
          const w = Math.sin(t * 5.2);
          p.legFL.rotation.x = w * 0.5;
          p.legBR.rotation.x = w * 0.5;
          p.legFR.rotation.x = -w * 0.5;
          p.legBL.rotation.x = -w * 0.5;
          p.head.rotation.y = Math.sin(t * 1.4) * 0.25;
        },
      };
    },
  },
  { id: 'zombie', name: 'Zombie', category: 'Mob', texture: 'zombie/zombie.png', texW: 64, texH: 64, animated: true, build: (m) => buildBiped(m, 64, 64, { zombieArms: true }) },
  { id: 'skeleton', name: 'Skeleton', category: 'Mob', texture: 'skeleton/skeleton.png', texW: 64, texH: 32, animated: true, build: (m) => buildBiped(m, 64, 32, { thinBones: true }) },
  { id: 'wither_skeleton', name: 'Wither Skeleton', category: 'Mob', texture: 'skeleton/wither_skeleton.png', texW: 64, texH: 32, animated: true, build: (m) => { const r = buildBiped(m, 64, 32, { thinBones: true }); r.scale = 0.85; return r; } },
  { id: 'stray', name: 'Stray', category: 'Mob', texture: 'skeleton/stray.png', texW: 64, texH: 32, animated: true, build: (m) => buildBiped(m, 64, 32, { thinBones: true }) },
  { id: 'steve', name: 'Steve (Player)', category: 'Mob', texture: 'player/wide/steve.png', texW: 64, texH: 64, animated: true, build: (m) => buildBiped(m, 64, 64, { hat: true }) },
  { id: 'alex', name: 'Alex (Player)', category: 'Mob', texture: 'player/slim/alex.png', texW: 64, texH: 64, animated: true, build: (m) => buildBiped(m, 64, 64, { hat: true, slim: true }) },
  { id: 'piglin', name: 'Piglin', category: 'Mob', texture: 'piglin/piglin.png', texW: 64, texH: 64, animated: true, build: (m) => buildBiped(m, 64, 64, { ears: true }) },
  { id: 'zombified_piglin', name: 'Zombified Piglin', category: 'Mob', texture: 'piglin/zombified_piglin.png', texW: 64, texH: 64, animated: true, build: (m) => buildBiped(m, 64, 64, { zombieArms: true, ears: true }) },
  {
    id: 'enderman', name: 'Enderman', category: 'Mob', texture: 'enderman/enderman.png', texW: 64, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 39, 0);
      head.add(createMcBox(8, 8, 8, 0, 0, 64, 32, mat, { oy: 4 }));
      const body = makePivot(0, 34, 0);
      body.add(createMcBox(8, 12, 4, 32, 16, 64, 32, mat));
      const armR = makePivot(-5, 38, 0);
      armR.add(createMcBox(2, 30, 2, 56, 0, 64, 32, mat, { oy: -14 }));
      const armL = makePivot(5, 38, 0);
      armL.add(createMcBox(2, 30, 2, 56, 0, 64, 32, mat, { oy: -14, mirror: true }));
      const legR = makePivot(-2, 28, 0);
      legR.add(createMcBox(2, 30, 2, 56, 0, 64, 32, mat, { oy: -15 }));
      const legL = makePivot(2, 28, 0);
      legL.add(createMcBox(2, 30, 2, 56, 0, 64, 32, mat, { oy: -15, mirror: true }));
      root.add(head, body, armR, armL, legR, legL);
      root.position.y = -0.82;
      return {
        root, parts: { head, body, armR, armL, legR, legL }, scale: 0.5,
        animate: (p, t) => {
          const w = Math.sin(t * 4.0);
          p.armR.rotation.x = w * 0.45;
          p.armL.rotation.x = -w * 0.45;
          p.legR.rotation.x = -w * 0.45;
          p.legL.rotation.x = w * 0.45;
          p.head.rotation.y = Math.sin(t * 1.1) * 0.2;
        },
      };
    },
  },
  {
    id: 'pig', name: 'Pig', category: 'Mob', texture: 'pig/pig_temperate.png', texW: 64, texH: 64, animated: true,
    build: (m) => buildQuadruped(m, 64, 64, {
      bodyW: 10, bodyH: 8, bodyD: 16, bodyU: 28, bodyV: 8, bodyY: 10,
      headW: 8, headH: 8, headD: 8, headU: 0, headV: 0, headY: 12, headZ: 9,
      snout: { w: 4, h: 3, d: 1, u: 16, v: 16, oy: -1.5, oz: 4.5 },
      legH: 6, legW: 4, legX: 3, legFZ: 5, legBZ: -5, scale: 0.9,
    }),
  },
  {
    id: 'cow', name: 'Cow', category: 'Mob', texture: 'cow/cow_temperate.png', texW: 64, texH: 64, animated: true,
    build: (m) => buildQuadruped(m, 64, 64, {
      bodyW: 12, bodyH: 10, bodyD: 18, bodyU: 18, bodyV: 4, bodyY: 17,
      headW: 8, headH: 8, headD: 6, headU: 0, headV: 0, headY: 20, headZ: 10,
      horns: true,
      legH: 12, legW: 4, legX: 4, legFZ: 6, legBZ: -6, scale: 0.65,
    }),
  },
  {
    id: 'sheep', name: 'Sheep', category: 'Mob', texture: 'sheep/sheep.png', texW: 64, texH: 32, animated: true,
    build: (m) => buildQuadruped(m, 64, 32, {
      bodyW: 8, bodyH: 6, bodyD: 16, bodyU: 28, bodyV: 8, bodyY: 15,
      headW: 6, headH: 6, headD: 8, headU: 0, headV: 0, headY: 18, headZ: 9,
      legH: 12, legW: 4, legX: 3, legFZ: 5, legBZ: -6, scale: 0.72,
    }),
  },
  {
    id: 'wolf', name: 'Wolf', category: 'Mob', texture: 'wolf/wolf.png', texW: 64, texH: 32, animated: true,
    build: (m) => buildQuadruped(m, 64, 32, {
      bodyW: 6, bodyH: 6, bodyD: 9, bodyU: 18, bodyV: 14, bodyY: 10.5,
      headW: 6, headH: 6, headD: 4, headU: 0, headV: 0, headY: 11, headZ: 6.5,
      snout: { w: 3, h: 3, d: 4, u: 0, v: 10, oy: -1.5, oz: 4 },
      ears: { w: 2, h: 2, d: 1, u: 16, v: 14, ox: 2, oy: 4 },
      legH: 8, legW: 2, legX: 2, legFZ: 3, legBZ: -3.5,
      tail: { w: 2, h: 2, d: 8, u: 9, v: 18, py: 11, pz: -4.5 }, scale: 1.0,
    }),
  },
  {
    id: 'fox', name: 'Fox', category: 'Mob', texture: 'fox/fox.png', texW: 48, texH: 32, animated: true,
    build: (m) => buildQuadruped(m, 48, 32, {
      bodyW: 6, bodyH: 6, bodyD: 11, bodyU: 24, bodyV: 15, bodyY: 8.5,
      headW: 8, headH: 6, headD: 6, headU: 1, headV: 5, headY: 9, headZ: 8,
      snout: { w: 4, h: 2, d: 3, u: 6, v: 18, oy: -2, oz: 4.5 },
      ears: { w: 2, h: 2, d: 1, u: 8, v: 1, ox: 3, oy: 4 },
      legH: 6, legW: 2, legU: 13, legV: 24, legX: 2, legFZ: 4, legBZ: -4,
      tail: { w: 4, h: 5, d: 9, u: 30, v: 0, py: 9, pz: -5.5 }, scale: 1.0,
    }),
  },
  {
    id: 'cat', name: 'Cat (Calico)', category: 'Mob', texture: 'cat/cat_calico.png', texW: 64, texH: 32, animated: true,
    build: (m) => buildQuadruped(m, 64, 32, {
      bodyW: 4, bodyH: 6, bodyD: 16, bodyU: 20, bodyV: 0, bodyY: 9,
      headW: 5, headH: 4, headD: 5, headU: 0, headV: 0, headY: 9, headZ: 10,
      snout: { w: 3, h: 2, d: 2, u: 0, v: 24, oy: -1, oz: 3.5 },
      ears: { w: 1, h: 1, d: 2, u: 0, v: 10, ox: 1.5, oy: 2.5 },
      legH: 6, legW: 2, legU: 8, legV: 13, legX: 1.5, legFZ: 5, legBZ: -5,
      tail: { w: 1, h: 1, d: 8, u: 0, v: 15, py: 10, pz: -8 }, scale: 0.95,
    }),
  },
  {
    id: 'chicken', name: 'Chicken', category: 'Mob', texture: 'chicken/chicken_temperate.png', texW: 64, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 9, 4);
      head.add(createMcBox(4, 6, 3, 0, 0, 64, 32, mat, { oy: 3 }));
      head.add(createMcBox(4, 2, 2, 14, 0, 64, 32, mat, { oy: 3, oz: 2.5 }));
      head.add(createMcBox(2, 2, 2, 14, 4, 64, 32, mat, { oy: 1, oz: 2.0 }));
      const body = makePivot(0, 7.5, 0);
      body.add(createMcBox(6, 6, 8, 0, 9, 64, 32, mat));
      const wingL = makePivot(3.5, 10, 0);
      wingL.add(createMcBox(1, 4, 6, 24, 13, 64, 32, mat, { oy: -2 }));
      const wingR = makePivot(-3.5, 10, 0);
      wingR.add(createMcBox(1, 4, 6, 24, 13, 64, 32, mat, { oy: -2, mirror: true }));
      const legL = makePivot(1.5, 5, -1);
      legL.add(createMcBox(3, 5, 3, 26, 0, 64, 32, mat, { oy: -2.5 }));
      const legR = makePivot(-1.5, 5, -1);
      legR.add(createMcBox(3, 5, 3, 26, 0, 64, 32, mat, { oy: -2.5 }));
      root.add(head, body, wingL, wingR, legL, legR);
      root.position.y = -0.35;
      return {
        root, parts: { head, wingL, wingR, legL, legR }, scale: 1.25,
        animate: (p, t) => {
          const flap = Math.abs(Math.sin(t * 8)) * 1.1;
          p.wingL.rotation.z = flap;
          p.wingR.rotation.z = -flap;
          p.legL.rotation.x = Math.sin(t * 6) * 0.4;
          p.legR.rotation.x = -Math.sin(t * 6) * 0.4;
          p.head.rotation.x = Math.sin(t * 3) * 0.12;
        },
      };
    },
  },
  {
    id: 'spider', name: 'Spider', category: 'Mob', texture: 'spider/spider.png', texW: 64, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      root.add(createMcBox(8, 8, 8, 32, 4, 64, 32, mat, { oy: 9, oz: 8 }));
      root.add(createMcBox(6, 6, 6, 0, 0, 64, 32, mat, { oy: 9, oz: 1 }));
      root.add(createMcBox(10, 8, 12, 0, 12, 64, 32, mat, { oy: 9, oz: -8 }));
      const legs = [];
      const zOffs = [2.5, 1, -0.5, -2];
      for (let i = 0; i < 4; i++) {
        for (const side of [-1, 1]) {
          const pv = makePivot(side * 3.5, 9, zOffs[i]);
          pv.add(createMcBox(16, 2, 2, 18, 0, 64, 32, mat, { ox: side * 8 }));
          pv.rotation.z = side * -0.45;
          pv.rotation.y = side * ((i - 1.5) * 0.35);
          root.add(pv);
          legs.push({ pv, side, i });
        }
      }
      root.position.y = -0.35;
      return {
        root, parts: { legs }, scale: 0.72,
        animate: (p, t) => {
          for (const l of p.legs) {
            const phase = l.i * 1.1 + (l.side > 0 ? 0 : Math.PI);
            l.pv.rotation.z = l.side * (-0.45 + Math.sin(t * 7 + phase) * 0.14);
            l.pv.rotation.y = l.side * ((l.i - 1.5) * 0.35 + Math.cos(t * 7 + phase) * 0.14);
          }
        },
      };
    },
  },
  { id: 'cave_spider', name: 'Cave Spider', category: 'Mob', texture: 'spider/cave_spider.png', texW: 64, texH: 32, animated: true, build: (m) => { const r = ENTITY_DEFS.find((d) => d.id === 'spider').build(m); r.scale = 0.85; return r; } },
  {
    id: 'slime', name: 'Slime', category: 'Mob', texture: 'slime/slime.png', texW: 64, texH: 32, animated: true, translucent: true,
    build: (mat) => {
      const root = new THREE.Group();
      const inner = createMcBox(6, 6, 6, 0, 16, 64, 32, mat, { oy: 4 });
      const outer = createMcBox(8, 8, 8, 0, 0, 64, 32, mat, { oy: 4 });
      root.add(inner, outer);
      root.position.y = -0.35;
      return {
        root, parts: { root }, scale: 1.55,
        animate: (p, t) => {
          const hop = Math.abs(Math.sin(t * 3.8));
          const sq = 1 + (1 - hop) * 0.16;
          p.root.scale.set(sq, 1 / sq, sq);
          p.root.position.y = -0.35 + hop * 0.28;
        },
      };
    },
  },
  {
    id: 'magma_cube', name: 'Magma Cube', category: 'Mob', texture: 'slime/magmacube.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const slices = [];
      for (let i = 0; i < 8; i++) {
        const s = createMcBox(8, 1, 8, 0, i * 2, 64, 64, mat, { oy: i + 0.5 });
        root.add(s);
        slices.push(s);
      }
      root.add(createMcBox(4, 4, 4, 0, 16, 64, 64, mat, { oy: 4 }));
      root.position.y = -0.35;
      return {
        root, parts: { root, slices }, scale: 1.5,
        animate: (p, t) => {
          const hop = Math.abs(Math.sin(t * 3.6));
          p.slices.forEach((s, i) => {
            s.position.y = (i + 0.5) / 16 + hop * (i * 0.015);
          });
          p.root.position.y = -0.35 + hop * 0.25;
        },
      };
    },
  },
  {
    id: 'ghast', name: 'Ghast', category: 'Mob', texture: 'ghast/ghast.png', texW: 128, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      // Ghast PNG is 2x resolution of 64x32 net layout, so pass 64x32 UV space!
      const body = createMcBox(16, 16, 16, 0, 0, 64, 32, mat, { oy: 14 });
      root.add(body);
      const tentacles = [];
      for (let i = 0; i < 9; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const len = 9 + (i % 3) * 3;
        const pv = makePivot((col - 1) * 5, 6, (row - 1) * 5);
        pv.add(createMcBox(2, len, 2, 0, 0, 64, 32, mat, { oy: -len / 2 }));
        root.add(pv);
        tentacles.push({ pv, i });
      }
      root.position.y = -0.45;
      return {
        root, parts: { root, tentacles }, scale: 0.72,
        animate: (p, t) => {
          p.tentacles.forEach(({ pv, i }) => {
            pv.rotation.x = 0.2 + Math.sin(t * 2.2 + i * 0.7) * 0.22;
          });
          p.root.position.y = -0.45 + Math.sin(t * 1.6) * 0.09;
        },
      };
    },
  },
  {
    id: 'happy_ghast', name: 'Happy Ghast', category: 'Mob', texture: 'ghast/happy_ghast.png', texW: 128, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const body = createMcBox(16, 16, 16, 0, 0, 128, 64, mat, { oy: 14 });
      root.add(body);
      const tentacles = [];
      for (let i = 0; i < 9; i++) {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const len = 9 + (i % 3) * 3;
        const pv = makePivot((col - 1) * 5, 6, (row - 1) * 5);
        pv.add(createMcBox(2, len, 2, 0, 0, 128, 64, mat, { oy: -len / 2 }));
        root.add(pv);
        tentacles.push({ pv, i });
      }
      root.position.y = -0.45;
      return {
        root, parts: { root, tentacles }, scale: 0.72,
        animate: (p, t) => {
          p.tentacles.forEach(({ pv, i }) => {
            pv.rotation.x = 0.2 + Math.sin(t * 2.2 + i * 0.7) * 0.22;
          });
          p.root.position.y = -0.45 + Math.sin(t * 1.6) * 0.09;
        },
      };
    },
  },
  {
    id: 'blaze', name: 'Blaze', category: 'Mob', texture: 'blaze/blaze.png', texW: 64, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 20, 0);
      head.add(createMcBox(8, 8, 8, 0, 0, 64, 32, mat));
      const rods = [];
      for (let i = 0; i < 12; i++) {
        const m = createMcBox(2, 8, 2, 0, 16, 64, 32, mat);
        root.add(m);
        rods.push({ m, i });
      }
      root.add(head);
      root.position.y = -0.5;
      const poseRods = (p, t) => {
        p.head.rotation.y = Math.sin(t * 1.5) * 0.25;
        for (const { m, i } of p.rods) {
          const ring = Math.floor(i / 4);
          const radius = [9, 7, 5][ring] / 16;
          const speed = [1.8, -1.4, 2.2][ring];
          const ang = t * speed + (i % 4) * (Math.PI / 2);
          const baseY = [16, 12, 6][ring] / 16;
          m.position.set(Math.cos(ang) * radius, baseY + Math.sin(t * 2 + i) * 0.04, Math.sin(ang) * radius);
        }
      };
      poseRods({ head, rods }, 0); // always fanned out even when Anim Mob is OFF!
      return {
        root, parts: { head, rods }, scale: 0.85,
        animate: poseRods,
      };
    },
  },
  {
    id: 'squid', name: 'Squid', category: 'Mob', texture: 'squid/squid.png', texW: 64, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      root.add(createMcBox(12, 16, 12, 0, 0, 64, 32, mat, { oy: 16 }));
      const tentacles = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const pv = makePivot(Math.cos(a) * 5, 8, Math.sin(a) * 5);
        pv.add(createMcBox(2, 18, 2, 48, 0, 64, 32, mat, { oy: -9 }));
        pv.rotation.y = -a + Math.PI / 2;
        root.add(pv);
        tentacles.push(pv);
      }
      root.position.y = -0.3;
      return {
        root, parts: { root, tentacles }, scale: 0.62,
        animate: (p, t) => {
          const s = 0.35 + Math.abs(Math.sin(t * 2.2)) * 0.45;
          p.tentacles.forEach((pv) => { pv.rotation.x = s; });
          p.root.position.y = -0.3 + Math.sin(t * 2.2) * 0.08;
        },
      };
    },
  },
  { id: 'glow_squid', name: 'Glow Squid', category: 'Mob', texture: 'squid/glow_squid.png', texW: 64, texH: 32, animated: true, build: (m) => ENTITY_DEFS.find((d) => d.id === 'squid').build(m) },
  {
    id: 'bat', name: 'Bat', category: 'Mob', texture: 'bat/bat.png', texW: 32, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      root.add(createMcBox(4, 6, 3, 0, 7, 32, 32, mat, { oy: 8 }));
      root.add(createMcBox(4, 4, 4, 0, 0, 32, 32, mat, { oy: 13 }));
      const wingL = makePivot(2, 9, 0);
      wingL.add(createMcBox(8, 7, 0.2, 12, 7, 32, 32, mat, { ox: 4 }));
      const wingR = makePivot(-2, 9, 0);
      wingR.add(createMcBox(8, 7, 0.2, 12, 7, 32, 32, mat, { ox: -4, mirror: true }));
      root.add(wingL, wingR);
      root.position.y = -0.45;
      return {
        root, parts: { root, wingL, wingR }, scale: 1.4,
        animate: (p, t) => {
          const flap = Math.sin(t * 16) * 0.7;
          p.wingL.rotation.y = flap;
          p.wingR.rotation.y = -flap;
          p.root.position.y = -0.45 + Math.sin(t * 4) * 0.08;
        },
      };
    },
  },
  {
    id: 'phantom', name: 'Phantom', category: 'Mob', texture: 'phantom/phantom.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      root.add(createMcBox(7, 3, 5, 0, 0, 64, 64, mat, { oy: 8, oz: 8 }));
      root.add(createMcBox(5, 3, 9, 0, 8, 64, 64, mat, { oy: 8, oz: 1 }));
      const tail = makePivot(0, 8, -3.5);
      tail.add(createMcBox(3, 2, 6, 3, 20, 64, 64, mat, { oz: -3 }));
      const wingL = makePivot(2.5, 9, 2);
      wingL.add(createMcBox(11, 2, 9, 23, 12, 64, 64, mat, { ox: 5.5 }));
      const wingR = makePivot(-2.5, 9, 2);
      wingR.add(createMcBox(11, 2, 9, 23, 12, 64, 64, mat, { ox: -5.5, mirror: true }));
      root.add(tail, wingL, wingR);
      root.position.y = -0.4;
      return {
        root, parts: { root, wingL, wingR, tail }, scale: 0.9,
        animate: (p, t) => {
          const flap = Math.sin(t * 4.5) * 0.45;
          p.wingL.rotation.z = flap;
          p.wingR.rotation.z = -flap;
          p.tail.rotation.x = Math.sin(t * 4.5 - 1) * 0.25;
          p.root.position.y = -0.4 + Math.sin(t * 4.5) * 0.06;
        },
      };
    },
  },
  {
    id: 'villager', name: 'Villager', category: 'Mob', texture: 'villager/villager.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 24, 0);
      head.add(createMcBox(8, 10, 8, 0, 0, 64, 64, mat, { oy: 5 }));
      head.add(createMcBox(2, 4, 2, 24, 0, 64, 64, mat, { oy: 1, oz: 5 })); // nose in front!
      root.add(head, createMcBox(8, 12, 6, 16, 20, 64, 64, mat, { oy: 18 }));
      root.add(createMcBox(8, 18, 6, 0, 38, 64, 64, mat, { oy: 15, inflate: 0.5 }));
      const arms = makePivot(0, 21, 2.5);
      arms.add(createMcBox(8, 4, 4, 40, 38, 64, 64, mat, { oy: -3, oz: 2 }));
      arms.rotation.x = 0.65;
      const legR = makePivot(-2, 12, 0);
      legR.add(createMcBox(4, 12, 4, 0, 22, 64, 64, mat, { oy: -6 }));
      const legL = makePivot(2, 12, 0);
      legL.add(createMcBox(4, 12, 4, 0, 22, 64, 64, mat, { oy: -6, mirror: true }));
      root.add(arms, legR, legL);
      root.position.y = -0.8;
      return {
        root, parts: { head, legR, legL }, scale: 0.68,
        animate: (p, t) => {
          const w = Math.sin(t * 4.2);
          p.legR.rotation.x = w * 0.4;
          p.legL.rotation.x = -w * 0.4;
          p.head.rotation.y = Math.sin(t * 1.4) * 0.25;
        },
      };
    },
  },
  {
    id: 'iron_golem', name: 'Iron Golem', category: 'Mob', texture: 'iron_golem/iron_golem.png', texW: 128, texH: 128, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 32, 2);
      head.add(createMcBox(8, 10, 8, 0, 0, 128, 128, mat, { oy: 5 }));
      head.add(createMcBox(2, 4, 2, 24, 0, 128, 128, mat, { oy: 1, oz: 5 })); // nose in front!
      root.add(head, createMcBox(18, 12, 11, 0, 40, 128, 128, mat, { oy: 26 }));
      root.add(createMcBox(9, 5, 6, 0, 70, 128, 128, mat, { oy: 18 }));
      const armR = makePivot(-11, 31, 0);
      armR.add(createMcBox(4, 30, 6, 60, 21, 128, 128, mat, { oy: -13 }));
      const armL = makePivot(11, 31, 0);
      armL.add(createMcBox(4, 30, 6, 60, 58, 128, 128, mat, { oy: -13 }));
      const legR = makePivot(-4.5, 16, 0);
      legR.add(createMcBox(6, 16, 5, 37, 0, 128, 128, mat, { oy: -8 }));
      const legL = makePivot(4.5, 16, 0);
      legL.add(createMcBox(6, 16, 5, 60, 0, 128, 128, mat, { oy: -8, mirror: true }));
      root.add(armR, armL, legR, legL);
      root.position.y = -0.82;
      return {
        root, parts: { head, armR, armL, legR, legL }, scale: 0.52,
        animate: (p, t) => {
          const w = Math.sin(t * 2.8);
          p.armR.rotation.x = w * 0.4;
          p.armL.rotation.x = -w * 0.4;
          p.legR.rotation.x = -w * 0.4;
          p.legL.rotation.x = w * 0.4;
          p.head.rotation.y = Math.sin(t * 1.1) * 0.2;
        },
      };
    },
  },
  {
    id: 'snow_golem', name: 'Snow Golem', category: 'Mob', texture: 'snow_golem/snow_golem.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 20, 0);
      head.add(createMcBox(8, 8, 8, 0, 0, 64, 64, mat, { oy: 4 }));
      const upper = createMcBox(10, 10, 10, 0, 16, 64, 64, mat, { oy: 15 });
      const lower = createMcBox(12, 12, 12, 0, 36, 64, 64, mat, { oy: 6 });
      const armL = makePivot(5, 18, 0);
      armL.add(createMcBox(12, 2, 2, 32, 0, 64, 64, mat, { ox: 6 }));
      const armR = makePivot(-5, 18, 0);
      armR.add(createMcBox(12, 2, 2, 32, 0, 64, 64, mat, { ox: -6 }));
      root.add(head, upper, lower, armL, armR);
      root.position.y = -0.75;
      return {
        root, parts: { head, armL, armR }, scale: 0.72,
        animate: (p, t) => {
          p.armL.rotation.z = 0.25 + Math.sin(t * 2.5) * 0.1;
          p.armR.rotation.z = -0.25 - Math.sin(t * 2.5) * 0.1;
          p.head.rotation.y = Math.sin(t * 1.4) * 0.25;
        },
      };
    },
  },
  {
    id: 'copper_golem', name: 'Copper Golem', category: 'Mob', texture: 'copper_golem/copper_golem.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 13, 0);
      head.add(createMcBox(8, 5, 10, 0, 0, 64, 64, mat, { oy: 2.5 }));
      head.add(createMcBox(2, 5, 2, 0, 31, 64, 64, mat, { oy: 7.5 }));
      head.add(createMcBox(4, 4, 4, 0, 21, 64, 64, mat, { oy: 11.5 }));
      const body = createMcBox(8, 6, 6, 0, 15, 64, 64, mat, { oy: 9 });
      const armR = makePivot(-5.5, 12, 0);
      armR.add(createMcBox(3, 10, 4, 36, 16, 64, 64, mat, { oy: -4 }));
      const armL = makePivot(5.5, 12, 0);
      armL.add(createMcBox(3, 10, 4, 50, 16, 64, 64, mat, { oy: -4 }));
      const legR = makePivot(-2, 5, 0);
      legR.add(createMcBox(4, 5, 4, 0, 27, 64, 64, mat, { oy: -2.5 }));
      const legL = makePivot(2, 5, 0);
      legL.add(createMcBox(4, 5, 4, 16, 27, 64, 64, mat, { oy: -2.5 }));
      root.add(head, body, armR, armL, legR, legL);
      root.position.y = -0.5;
      return {
        root, parts: { head, armR, armL, legR, legL }, scale: 1.0,
        animate: (p, t) => {
          const w = Math.sin(t * 5.0);
          p.armR.rotation.x = w * 0.45;
          p.armL.rotation.x = -w * 0.45;
          p.legR.rotation.x = -w * 0.45;
          p.legL.rotation.x = w * 0.45;
          p.head.rotation.y = Math.sin(t * 2.0) * 0.35;
        },
      };
    },
  },
  {
    id: 'breeze', name: 'Breeze', category: 'Mob', texture: 'breeze/breeze.png', texW: 32, texH: 32, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 18, 0);
      head.add(createMcBox(8, 8, 8, 0, 0, 32, 32, mat));
      const rods = [];
      for (let i = 0; i < 3; i++) {
        const rod = createMcBox(2, 8, 2, 0, 17, 32, 32, mat);
        root.add(rod);
        rods.push({ rod, i });
      }
      const pose = (p, t) => {
        p.head.position.y = (18 + Math.sin(t * 3.0) * 1.5) / 16;
        p.head.rotation.y = Math.sin(t * 1.5) * 0.25;
        for (const { rod, i } of p.rods) {
          const ang = t * 2.6 + i * (Math.PI * 2 / 3);
          rod.position.set(Math.cos(ang) * 0.42, (9 + Math.sin(t * 3.0 + i) * 1.2) / 16, Math.sin(ang) * 0.42);
        }
      };
      root.add(head);
      root.position.y = -0.5;
      pose({ head, rods }, 0);
      return { root, parts: { head, rods }, scale: 1.0, animate: pose };
    },
  },
  {
    id: 'creaking', name: 'Creaking', category: 'Mob', texture: 'creaking/creaking.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 29, 0);
      head.add(createMcBox(6, 10, 6, 0, 0, 64, 64, mat, { oy: 5 }));
      const body = createMcBox(10, 10, 5, 0, 16, 64, 64, mat, { oy: 24 });
      const waist = createMcBox(6, 7, 5, 0, 32, 64, 64, mat, { oy: 15.5 });
      const armR = makePivot(-6, 28, 0);
      armR.add(createMcBox(3, 18, 3, 28, 0, 64, 64, mat, { oy: -9 }));
      const armL = makePivot(6, 28, 0);
      armL.add(createMcBox(3, 22, 3, 40, 0, 64, 64, mat, { oy: -11 }));
      const legR = makePivot(-2.5, 13, 0);
      legR.add(createMcBox(3, 13, 3, 28, 22, 64, 64, mat, { oy: -6.5 }));
      const legL = makePivot(2.5, 13, 0);
      legL.add(createMcBox(3, 13, 3, 40, 26, 64, 64, mat, { oy: -6.5 }));
      root.add(head, body, waist, armR, armL, legR, legL);
      root.position.y = -0.85;
      return {
        root, parts: { head, armR, armL, legR, legL }, scale: 0.56,
        animate: (p, t) => {
          const w = Math.sin(t * 2.8);
          p.armR.rotation.x = w * 0.35;
          p.armL.rotation.x = -w * 0.35;
          p.legR.rotation.x = -w * 0.35;
          p.legL.rotation.x = w * 0.35;
          p.head.rotation.z = Math.sin(t * 1.2) * 0.14;
        },
      };
    },
  },
  {
    id: 'warden', name: 'Warden', category: 'Mob', texture: 'warden/warden.png', texW: 128, texH: 128, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 34, 0);
      head.add(createMcBox(16, 16, 10, 0, 32, 128, 128, mat, { oy: 8 }));
      const body = createMcBox(18, 21, 11, 0, 0, 128, 128, mat, { oy: 23.5 });
      const armR = makePivot(-13, 32, 0);
      armR.add(createMcBox(8, 28, 8, 44, 50, 128, 128, mat, { oy: -12 }));
      const armL = makePivot(13, 32, 0);
      armL.add(createMcBox(8, 28, 8, 0, 58, 128, 128, mat, { oy: -12 }));
      const legR = makePivot(-6, 13, 0);
      legR.add(createMcBox(6, 13, 6, 76, 48, 128, 128, mat, { oy: -6.5 }));
      const legL = makePivot(6, 13, 0);
      legL.add(createMcBox(6, 13, 6, 76, 76, 128, 128, mat, { oy: -6.5 }));
      root.add(head, body, armR, armL, legR, legL);
      root.position.y = -0.82;
      return {
        root, parts: { head, armR, armL, legR, legL }, scale: 0.48,
        animate: (p, t) => {
          const w = Math.sin(t * 2.5);
          p.armR.rotation.x = w * 0.35;
          p.armL.rotation.x = -w * 0.35;
          p.legR.rotation.x = -w * 0.35;
          p.legL.rotation.x = w * 0.35;
          p.head.rotation.y = Math.sin(t * 1.1) * 0.18;
        },
      };
    },
  },
  {
    id: 'shulker', name: 'Shulker (Purple)', category: 'Mob', texture: 'shulker/shulker_purple.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const base = createMcBox(16, 8, 16, 0, 28, 64, 64, mat, { oy: 4 });
      const lid = makePivot(0, 6, 0);
      lid.add(createMcBox(16, 12, 16, 0, 0, 64, 64, mat, { oy: 6 }));
      const head = createMcBox(6, 6, 6, 0, 52, 64, 64, mat, { oy: 9 });
      root.add(base, lid, head);
      root.position.y = -0.45;
      return {
        root, parts: { lid }, scale: 0.98,
        animate: (p, t) => {
          const open = Math.max(0, Math.sin(t * 2.0));
          p.lid.position.y = (6 + open * 7) / 16;
          p.lid.rotation.y = open * 0.4;
        },
      };
    },
  },
  {
    id: 'frog', name: 'Frog (Temperate)', category: 'Mob', texture: 'frog/frog_temperate.png', texW: 48, texH: 48, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const body = makePivot(0, 3, 0);
      body.add(createMcBox(7, 3, 9, 3, 1, 48, 48, mat));
      // Solid frog legs
      const legL = makePivot(4, 2, -2);
      legL.add(createMcBox(3, 3, 4, 14, 25, 48, 48, mat));
      const legR = makePivot(-4, 2, -2);
      legR.add(createMcBox(3, 3, 4, 0, 25, 48, 48, mat));
      // Eyes on top front
      body.add(createMcBox(3, 2, 3, 0, 0, 48, 48, mat, { ox: 2.2, oy: 2.5, oz: 2 }));
      body.add(createMcBox(3, 2, 3, 0, 5, 48, 48, mat, { ox: -2.2, oy: 2.5, oz: 2 }));
      root.add(body, legL, legR);
      root.position.y = -0.25;
      return {
        root, parts: { body }, scale: 1.55,
        animate: (p, t) => {
          const breath = 1 + Math.sin(t * 3.5) * 0.06;
          p.body.scale.set(breath, 1 / breath, breath);
          p.body.position.y = (3 + Math.max(0, Math.sin(t * 2.2)) * 1.8) / 16;
        },
      };
    },
  },
  {
    id: 'axolotl', name: 'Axolotl (Lucy)', category: 'Mob', texture: 'axolotl/axolotl_lucy.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      const head = makePivot(0, 5, 5);
      head.add(createMcBox(8, 5, 5, 0, 1, 64, 64, mat));
      head.add(createMcBox(8, 3, 0.2, 3, 37, 64, 64, mat, { oy: 4 }));
      const body = createMcBox(8, 4, 10, 0, 11, 64, 64, mat, { oy: 5 });
      const tail = makePivot(0, 5, -5);
      tail.add(createMcBox(0.2, 5, 12, 2, 19, 64, 64, mat, { oz: -6 }));
      root.add(head, body, tail);
      root.position.y = -0.28;
      return {
        root, parts: { head, tail }, scale: 0.92,
        animate: (p, t) => {
          p.tail.rotation.y = Math.sin(t * 5.0) * 0.45;
          p.head.rotation.y = Math.sin(t * 2.5) * 0.15;
        },
      };
    },
  },
  {
    id: 'guardian', name: 'Guardian', category: 'Mob', texture: 'guardian/guardian.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      // Exact vanilla 5-part Guardian head
      root.add(createMcBox(12, 12, 16, 0, 0, 64, 64, mat, { oy: 8 }));
      root.add(createMcBox(2, 12, 12, 0, 28, 64, 64, mat, { ox: -7, oy: 8 }));
      root.add(createMcBox(2, 12, 12, 0, 28, 64, 64, mat, { ox: 7, oy: 8, mirror: true }));
      root.add(createMcBox(12, 2, 12, 16, 40, 64, 64, mat, { oy: 15 }));
      root.add(createMcBox(12, 2, 12, 16, 40, 64, 64, mat, { oy: 1 }));
      const t1 = makePivot(0, 8, -8);
      t1.add(createMcBox(4, 4, 8, 40, 0, 64, 64, mat, { oz: -4 }));
      const t2 = makePivot(0, 0, -8);
      t2.add(createMcBox(3, 3, 7, 0, 54, 64, 64, mat, { oz: -3.5 }));
      t1.add(t2);
      root.add(t1);
      root.position.y = -0.35;
      return {
        root, parts: { root, t1, t2 }, scale: 0.72,
        animate: (p, t) => {
          p.t1.rotation.y = Math.sin(t * 4.5) * 0.35;
          p.t2.rotation.y = Math.sin(t * 4.5 - 0.8) * 0.45;
          p.root.position.y = -0.35 + Math.sin(t * 2.2) * 0.08;
        },
      };
    },
  },
  { id: 'elder_guardian', name: 'Elder Guardian', category: 'Mob', texture: 'guardian/guardian_elder.png', texW: 64, texH: 64, animated: true, build: (m) => { const r = ENTITY_DEFS.find((d) => d.id === 'guardian').build(m); r.scale = 0.56; return r; } },
  {
    id: 'wither', name: 'Wither', category: 'Boss', texture: 'wither/wither.png', texW: 64, texH: 64, animated: true,
    build: (mat) => {
      const root = new THREE.Group();
      root.add(createMcBox(20, 3, 3, 0, 16, 64, 64, mat, { oy: 20 }));
      root.add(createMcBox(3, 10, 3, 0, 22, 64, 64, mat, { oy: 13 }));
      const headMid = makePivot(0, 25, 0);
      headMid.add(createMcBox(8, 8, 8, 0, 0, 64, 64, mat));
      const headL = makePivot(9, 22, 0);
      headL.add(createMcBox(6, 6, 6, 32, 0, 64, 64, mat));
      const headR = makePivot(-9, 22, 0);
      headR.add(createMcBox(6, 6, 6, 32, 0, 64, 64, mat));
      root.add(headMid, headL, headR);
      root.position.y = -0.75;
      return {
        root, parts: { root, headMid, headL, headR }, scale: 0.72,
        animate: (p, t) => {
          p.root.position.y = -0.75 + Math.sin(t * 2.4) * 0.1;
          p.headL.rotation.y = Math.sin(t * 1.8) * 0.35;
          p.headR.rotation.y = -Math.sin(t * 1.8) * 0.35;
          p.headMid.rotation.x = Math.sin(t * 1.4) * 0.15;
        },
      };
    },
  },
  {
    id: 'ender_dragon', name: 'Ender Dragon', category: 'Boss', texture: 'enderdragon/dragon.png', texW: 256, texH: 256, animated: true,
    build: (mat) => {
      const root = new THREE.Group();

      // Core Body (24 x 24 x 64) + 3 dorsal scales
      const body = new THREE.Group();
      body.add(createMcBox(24, 24, 64, 0, 0, 256, 256, mat, { oy: 12 }));
      for (const z of [-18, 0, 18]) {
        body.add(createMcBox(2, 6, 12, 48, 0, 256, 256, mat, { oy: 27, oz: z }));
      }
      root.add(body);

      // 5-segment Neck curving slightly forward
      const neckSegs = [];
      let neckParent = root;
      for (let i = 0; i < 5; i++) {
        const seg = makePivot(0, i === 0 ? 12 : 0, i === 0 ? 32 : 9);
        seg.add(createMcBox(10, 10, 10, 192, 104, 256, 256, mat, { oz: 4.5 }));
        seg.add(createMcBox(2, 4, 6, 48, 0, 256, 256, mat, { oy: 7, oz: 4.5 }));
        neckParent.add(seg);
        neckSegs.push(seg);
        neckParent = seg;
      }

      // Detailed Head: skull + upper snout + animated jaw + 2 horns + 2 nostrils
      const head = makePivot(0, 0, 12);
      head.add(createMcBox(16, 16, 16, 112, 30, 256, 256, mat, { oz: 4 }));
      // Horns
      head.add(createMcBox(2, 4, 6, 0, 0, 256, 256, mat, { ox: 4, oy: 10, oz: 1 }));
      head.add(createMcBox(2, 4, 6, 0, 0, 256, 256, mat, { ox: -4, oy: 10, oz: 1 }));
      // Upper snout
      head.add(createMcBox(12, 5, 16, 176, 44, 256, 256, mat, { oy: -1.5, oz: 19 }));
      // Nostrils
      head.add(createMcBox(2, 2, 4, 112, 0, 256, 256, mat, { ox: 4, oy: 1.5, oz: 24 }));
      head.add(createMcBox(2, 2, 4, 112, 0, 256, 256, mat, { ox: -4, oy: 1.5, oz: 24 }));
      // Lower hinged jaw
      const jaw = makePivot(0, -4, 11);
      jaw.add(createMcBox(12, 4, 16, 176, 65, 256, 256, mat, { oy: -2, oz: 8 }));
      head.add(jaw);
      neckParent.add(head);

      // Solid wing membrane helper (pure flat triangle-quad with solid charcoal UV from dragon.png)
      const makeMembrane = (w, h, mirror = false) => {
        const g = new THREE.PlaneGeometry(w / 16, h / 16);
        g.rotateX(-Math.PI / 2);
        // Solid dark membrane patch from dragon.png (x: 16..56, y: 156..196)
        const u0 = 16 / 256, u1 = 56 / 256;
        const v1 = 1 - 156 / 256, v0 = 1 - 196 / 256;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(
          mirror ? [u1, v1, u0, v1, u1, v0, u0, v0] : [u0, v1, u1, v1, u0, v0, u1, v0]
        ), 2));
        return new THREE.Mesh(g, mat);
      };

      // 2-Joint Articulated Wings (inner arm + outer wingtip)
      const makeWing = (side) => {
        const inner = makePivot(side * 12, 19, 18);
        inner.add(createMcBox(56, 8, 8, 112, 88, 256, 256, mat, { ox: side * 28, mirror: side < 0 }));
        const innerMem = makeMembrane(56, 54, side < 0);
        innerMem.position.set((side * 28) / 16, 0, -28 / 16);
        inner.add(innerMem);

        const tip = makePivot(side * 56, 0, 0);
        tip.add(createMcBox(56, 4, 4, 112, 136, 256, 256, mat, { ox: side * 28, mirror: side < 0 }));
        const tipMem = makeMembrane(56, 52, side < 0);
        tipMem.position.set((side * 28) / 16, 0, -26 / 16);
        tip.add(tipMem);

        inner.add(tip);
        return { inner, tip };
      };
      const wingL = makeWing(1);
      const wingR = makeWing(-1);
      root.add(wingL.inner, wingR.inner);

      // 12-segment tapering Tail curving back
      const tailSegs = [];
      let tailParent = root;
      for (let i = 0; i < 12; i++) {
        const seg = makePivot(0, i === 0 ? 12 : 0, i === 0 ? -32 : -9);
        seg.add(createMcBox(10, 10, 10, 192, 104, 256, 256, mat, { oz: -4.5 }));
        seg.add(createMcBox(2, 4, 6, 48, 0, 256, 256, mat, { oy: 7, oz: -4.5 }));
        tailParent.add(seg);
        tailSegs.push(seg);
        tailParent = seg;
      }

      // 4 real Dragon Legs (thigh + shin + foot)
      const makeLeg = (x, z, hind) => {
        const thigh = makePivot(x, 6, z);
        const tw = hind ? 16 : 8, th = hind ? 16 : 24, td = hind ? 16 : 8;
        thigh.add(createMcBox(tw, th, td, 0, 0, 256, 256, mat, { oy: -th / 2 }));
        const shin = makePivot(0, -th + 2, 0);
        shin.add(createMcBox(hind ? 12 : 6, 28, hind ? 12 : 6, 196, 0, 256, 256, mat, { oy: -14 }));
        const foot = makePivot(0, -26, 4);
        foot.add(createMcBox(hind ? 16 : 8, 4, hind ? 20 : 12, 112, 0, 256, 256, mat, { oz: 4 }));
        shin.add(foot);
        thigh.add(shin);
        thigh.rotation.x = 0.55;
        shin.rotation.x = 0.55;
        foot.rotation.x = -0.35;
        root.add(thigh);
        return thigh;
      };
      const legs = [
        makeLeg(13, 18, false),
        makeLeg(-13, 18, false),
        makeLeg(16, -20, true),
        makeLeg(-16, -20, true),
      ];

      root.position.y = -0.12;
      const pose = (p, t) => {
        const phase = t * 2.6;
        const flap = Math.sin(phase) * 0.48;
        p.wingL.inner.rotation.z = flap;
        p.wingL.tip.rotation.z = Math.sin(phase - 0.65) * 0.55 - 0.15;
        p.wingR.inner.rotation.z = -flap;
        p.wingR.tip.rotation.z = -Math.sin(phase - 0.65) * 0.55 + 0.15;
        p.jaw.rotation.x = 0.08 + Math.max(0, Math.sin(phase * 0.6)) * 0.28;
        p.neckSegs.forEach((s, i) => {
          s.rotation.x = Math.sin(phase - i * 0.3) * 0.06;
          s.rotation.y = Math.sin(phase * 0.5 - i * 0.25) * 0.06;
        });
        p.tailSegs.forEach((s, i) => {
          s.rotation.y = Math.sin(phase - i * 0.32) * 0.09;
          s.rotation.x = Math.cos(phase - i * 0.25) * 0.04;
        });
        p.legs.forEach((l, i) => {
          l.rotation.x = 0.55 + Math.sin(phase + i * 0.3) * 0.08;
        });
        p.root.position.y = -0.12 + Math.sin(phase) * 0.09;
      };
      pose({ root, wingL, wingR, jaw, neckSegs, tailSegs, legs }, 0);
      return {
        root,
        parts: { root, wingL, wingR, jaw, neckSegs, tailSegs, legs },
        scale: 0.12,
        animate: pose,
      };
    },
  },
];

export async function buildEntityModel(entityId) {
  const def = ENTITY_DEFS.find((e) => e.id === entityId);
  if (!def) throw new Error(`Unknown entity: ${entityId}`);
  const tex = await loadEntityTexture(def.texture);
  const mat = makeMaterial(tex, !!def.translucent, def.translucent ? 0.85 : 1);
  const built = def.build(mat);
  const wrapper = new THREE.Group();
  built.root.scale.setScalar(built.scale || 1);
  wrapper.add(built.root);

  let meshCount = 0;
  let triCount = 0;
  wrapper.traverse((o) => {
    if (o.isMesh) {
      meshCount++;
      triCount += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    }
  });

  return {
    group: wrapper,
    animate: (t) => built.animate(built.parts, t),
    def,
    textures: [{ id: `entity/${def.texture.replace(/\.png$/, '')}`, url: `${ASSET_BASE}/${def.texture}`, animated: def.animated, frameCount: 1 }],
    resolved: {
      chain: [`entity/${def.id}`, `texture:${def.texture}`],
      raw: { id: def.id, name: def.name, texture: def.texture, size: [def.texW, def.texH], animated: def.animated },
    },
    stats: {
      elements: meshCount,
      faces: meshCount * 6,
      tris: Math.round(triCount),
      textures: 1,
    },
  };
}
