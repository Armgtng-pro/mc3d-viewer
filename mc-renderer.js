import * as THREE from 'three';

const ASSET_BASE = 'https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/26.4.1/assets/minecraft';

export function normalizeId(raw) {
  if (!raw) return '';
  return raw.replace(/^minecraft:/, '');
}

function getDefaultUV(face, from, to) {
  const [x1, y1, z1] = from;
  const [x2, y2, z2] = to;
  switch (face) {
    case 'north': return [16 - x2, 16 - y2, 16 - x1, 16 - y1];
    case 'south': return [x1, 16 - y2, x2, 16 - y1];
    case 'east':  return [16 - z2, 16 - y2, 16 - z1, 16 - y1];
    case 'west':  return [z1, 16 - y2, z2, 16 - y1];
    case 'up':    return [x1, z1, x2, z2];
    case 'down':  return [x1, 16 - z2, x2, 16 - z1];
    default:      return [0, 0, 16, 16];
  }
}

function getFaceCorners(face, from, to) {
  const [x1, y1, z1] = from;
  const [x2, y2, z2] = to;
  // Ordered [TL, TR, BR, BL] looking directly at the exterior face
  switch (face) {
    case 'north': return [[x2, y2, z1], [x1, y2, z1], [x1, y1, z1], [x2, y1, z1]];
    case 'south': return [[x1, y2, z2], [x2, y2, z2], [x2, y1, z2], [x1, y1, z2]];
    case 'east':  return [[x2, y2, z2], [x2, y2, z1], [x2, y1, z1], [x2, y1, z2]];
    case 'west':  return [[x1, y2, z1], [x1, y2, z2], [x1, y1, z2], [x1, y1, z1]];
    case 'up':    return [[x1, y2, z1], [x2, y2, z1], [x2, y2, z2], [x1, y2, z2]];
    case 'down':  return [[x1, y1, z2], [x2, y1, z2], [x2, y1, z1], [x1, y1, z1]];
    default:      return [];
  }
}

function getFaceUVs(uv, rotation = 0) {
  const u1 = uv[0] / 16;
  const v1 = 1 - uv[1] / 16; // top
  const u2 = uv[2] / 16;
  const v2 = 1 - uv[3] / 16; // bottom
  // [TL, TR, BR, BL]
  const base = [
    [u1, v1],
    [u2, v1],
    [u2, v2],
    [u1, v2],
  ];
  const steps = ((rotation / 90) % 4 + 4) % 4;
  if (steps === 0) return base;
  const rotated = [];
  for (let i = 0; i < 4; i++) {
    rotated.push(base[(i - steps + 4) % 4]);
  }
  return rotated;
}

const FACE_NORMALS = {
  north: [0, 0, -1],
  south: [0, 0, 1],
  east:  [1, 0, 0],
  west:  [-1, 0, 0],
  up:    [0, 1, 0],
  down:  [0, -1, 0],
};

// Classic directional face shading like Minecraft
const FACE_SHADE = {
  up: 1.0,
  down: 0.62,
  north: 0.84,
  south: 0.84,
  east: 0.72,
  west: 0.72,
};

const TRANSLUCENT_HINTS = /glass|ice|water|slime|honey|portal|tinted|bubble|frosted/i;

export class MinecraftModelLoader {
  constructor(animatedTextures = []) {
    this.jsonCache = new Map();
    this.texCache = new Map();
    this.imageCache = new Map();
    this.mcmetaCache = new Map();
    this.animatedSet = new Set(animatedTextures);
    this.texLoader = new THREE.TextureLoader();
    this.texLoader.setCrossOrigin('anonymous');
    this.animations = [];
  }

  clearAnimations() {
    this.animations = [];
  }

  async fetchJson(url) {
    if (this.jsonCache.has(url)) return this.jsonCache.get(url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
    const data = await res.json();
    this.jsonCache.set(url, data);
    return data;
  }

  async fetchMcmeta(texId) {
    if (!this.animatedSet.has(texId)) return null;
    if (this.mcmetaCache.has(texId)) return this.mcmetaCache.get(texId);
    try {
      const data = await this.fetchJson(`${ASSET_BASE}/textures/${texId}.png.mcmeta`);
      this.mcmetaCache.set(texId, data);
      return data;
    } catch {
      this.mcmetaCache.set(texId, null);
      return null;
    }
  }

  async loadModelRaw(modelRef) {
    const id = normalizeId(modelRef);
    return this.fetchJson(`${ASSET_BASE}/models/${id}.json`);
  }

  async resolveModel(modelRef) {
    const chain = [];
    const seen = new Set();
    let currentRef = normalizeId(modelRef);

    while (currentRef && !seen.has(currentRef)) {
      seen.add(currentRef);
      if (currentRef.startsWith('builtin/')) {
        chain.push({ id: currentRef, data: { builtin: true } });
        break;
      }
      const data = await this.loadModelRaw(currentRef);
      chain.push({ id: currentRef, data });
      if (data.parent) {
        currentRef = normalizeId(data.parent);
      } else {
        break;
      }
    }

    // Merge from root parent down to child
    const textures = {};
    let elements = null;
    let display = {};
    let ambientocclusion = true;

    for (let i = chain.length - 1; i >= 0; i--) {
      const m = chain[i].data;
      if (m.textures) Object.assign(textures, m.textures);
      if (Array.isArray(m.elements)) elements = m.elements;
      if (m.display) Object.assign(display, m.display);
      if (typeof m.ambientocclusion === 'boolean') ambientocclusion = m.ambientocclusion;
    }

    return {
      id: chain[0]?.id || modelRef,
      raw: chain[0]?.data || {},
      chain: chain.map((c) => c.id),
      textures,
      elements,
      display,
      ambientocclusion,
    };
  }

  resolveTextureVar(ref, textures, depth = 0) {
    if (!ref || depth > 12) return null;
    if (typeof ref === 'object' && ref.sprite) {
      ref = ref.sprite;
    }
    if (typeof ref !== 'string') return null;
    if (ref.startsWith('#')) {
      const key = ref.slice(1);
      return this.resolveTextureVar(textures[key], textures, depth + 1);
    }
    return normalizeId(ref);
  }

  async loadBlockstate(id) {
    return this.fetchJson(`${ASSET_BASE}/blockstates/${normalizeId(id)}.json`);
  }

  async loadItemDef(id) {
    return this.fetchJson(`${ASSET_BASE}/items/${normalizeId(id)}.json`);
  }

  // Extract model ref from modern 1.21.4+ / 26.x items/*.json definition
  extractModelFromItemDef(node) {
    if (!node) return null;
    if (typeof node === 'string') return node;
    if (node.type === 'minecraft:model' || node.type === 'model') {
      return node.model || null;
    }
    if (node.model) {
      return this.extractModelFromItemDef(node.model);
    }
    if (node.on_true) return this.extractModelFromItemDef(node.on_true);
    if (node.on_false) return this.extractModelFromItemDef(node.on_false);
    if (node.fallback) return this.extractModelFromItemDef(node.fallback);
    if (Array.isArray(node.cases) && node.cases.length > 0) {
      return this.extractModelFromItemDef(node.cases[0].model);
    }
    if (Array.isArray(node.entries) && node.entries.length > 0) {
      return this.extractModelFromItemDef(node.entries[0].model);
    }
    if (Array.isArray(node.models) && node.models.length > 0) {
      return this.extractModelFromItemDef(node.models[0]);
    }
    return null;
  }

  async loadTexture(texId, forAnimationList = true) {
    const cleanId = normalizeId(texId);
    const url = `${ASSET_BASE}/textures/${cleanId}.png`;
    const mcmeta = await this.fetchMcmeta(cleanId);

    // Clone cached texture if animated so UV offsets stay independent per model load
    const baseTex = await new Promise((resolve, reject) => {
      if (this.texCache.has(cleanId)) {
        resolve(this.texCache.get(cleanId));
        return;
      }
      this.texLoader.load(
        url,
        (tex) => {
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.generateMipmaps = false;
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          this.texCache.set(cleanId, tex);
          resolve(tex);
        },
        undefined,
        () => reject(new Error(`Missing texture: ${cleanId}`))
      );
    });

    const tex = baseTex.clone();
    tex.needsUpdate = true;

    const img = tex.image;
    const isStrip = img && img.width > 0 && img.height > img.width && img.height % img.width === 0;
    const frameCount = isStrip ? img.height / img.width : 1;

    if (frameCount > 1) {
      tex.repeat.set(1, 1 / frameCount);
      tex.offset.set(0, 1 - 1 / frameCount);
      let frames = [];
      let frametime = 2; // in Minecraft ticks (20 ticks/sec)
      if (mcmeta && mcmeta.animation) {
        frametime = Math.max(1, Number(mcmeta.animation.frametime) || 2);
        if (Array.isArray(mcmeta.animation.frames) && mcmeta.animation.frames.length > 0) {
          frames = mcmeta.animation.frames.map((f) =>
            typeof f === 'number'
              ? { index: f, time: frametime }
              : { index: f.index ?? 0, time: Math.max(1, f.time || frametime) }
          );
        }
      }
      if (frames.length === 0) {
        for (let i = 0; i < frameCount; i++) {
          frames.push({ index: i, time: frametime });
        }
      }
      if (forAnimationList) {
        this.animations.push({
          tex,
          frameCount,
          frames,
          framePos: 0,
          elapsed: 0,
        });
      }
    }

    return {
      tex,
      url,
      id: cleanId,
      animated: frameCount > 1,
      frameCount,
    };
  }

  async loadImage(texId) {
    const cleanId = normalizeId(texId);
    if (this.imageCache.has(cleanId)) return this.imageCache.get(cleanId);
    const url = `${ASSET_BASE}/textures/${cleanId}.png`;
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(`Missing image: ${cleanId}`));
      i.src = url;
    });
    this.imageCache.set(cleanId, img);
    return img;
  }

  tickAnimations(dtSeconds) {
    const dtTicks = dtSeconds * 20;
    for (const anim of this.animations) {
      anim.elapsed += dtTicks;
      const cur = anim.frames[anim.framePos];
      if (anim.elapsed >= cur.time) {
        anim.elapsed -= cur.time;
        anim.framePos = (anim.framePos + 1) % anim.frames.length;
        const idx = anim.frames[anim.framePos].index % anim.frameCount;
        anim.tex.offset.y = 1 - (idx + 1) / anim.frameCount;
      }
    }
  }

  async buildModelGroup(modelRef, options = {}) {
    const {
      tintColor = 0x79c05a,
      wireframe = false,
      variantRotX = 0,
      variantRotY = 0,
    } = options;

    this.clearAnimations();
    const resolved = await this.resolveModel(modelRef);
    const group = new THREE.Group();
    const usedTextures = new Map();
    const tintedMaterials = [];
    const stats = {
      elements: 0,
      faces: 0,
      tris: 0,
      textures: 0,
    };

    const getOrLoadTexture = async (texId) => {
      if (usedTextures.has(texId)) return usedTextures.get(texId);
      const info = await this.loadTexture(texId);
      usedTextures.set(texId, info);
      return info;
    };

    const isGeneratedItem =
      (!resolved.elements || resolved.elements.length === 0) &&
      (resolved.textures.layer0 || resolved.textures.layer1 || resolved.textures.layer2);

    if (resolved.elements && resolved.elements.length > 0) {
      // Detect duplicate element bounds (like grass_block overlay) to avoid Z-fighting
      const boundsCount = new Map();
      stats.elements = resolved.elements.length;

      for (const el of resolved.elements) {
        const from = el.from || [0, 0, 0];
        const to = el.to || [16, 16, 16];
        const key = `${from.join(',')}|${to.join(',')}`;
        const dupIndex = boundsCount.get(key) || 0;
        boundsCount.set(key, dupIndex + 1);
        const inflate = dupIndex * 0.015; // tiny offset in MC px to stop Z-fighting

        const effFrom = [from[0] - inflate, from[1] - inflate, from[2] - inflate];
        const effTo = [to[0] + inflate, to[1] + inflate, to[2] + inflate];

        const elGroup = new THREE.Group();

        if (el.rotation && typeof el.rotation.angle === 'number' && el.rotation.angle !== 0) {
          const origin = el.rotation.origin || [8, 8, 8];
          const ox = (origin[0] - 8) / 16;
          const oy = (origin[1] - 8) / 16;
          const oz = (origin[2] - 8) / 16;
          elGroup.position.set(ox, oy, oz);

          const rad = THREE.MathUtils.degToRad(el.rotation.angle);
          if (el.rotation.axis === 'x') elGroup.rotation.x = rad;
          else if (el.rotation.axis === 'y') elGroup.rotation.y = rad;
          else if (el.rotation.axis === 'z') elGroup.rotation.z = rad;

          if (el.rotation.rescale) {
            const absAngle = Math.abs(el.rotation.angle);
            const scaleFactor = 1 / Math.max(0.25, Math.cos(THREE.MathUtils.degToRad(absAngle % 90 || 45)));
            if (el.rotation.axis === 'x') elGroup.scale.set(1, scaleFactor, scaleFactor);
            else if (el.rotation.axis === 'y') elGroup.scale.set(scaleFactor, 1, scaleFactor);
            else if (el.rotation.axis === 'z') elGroup.scale.set(scaleFactor, scaleFactor, 1);
          }
        }

        const pivotOffset = el.rotation && el.rotation.origin
          ? [(el.rotation.origin[0] - 8) / 16, (el.rotation.origin[1] - 8) / 16, (el.rotation.origin[2] - 8) / 16]
          : [0, 0, 0];

        const faces = el.faces || {};
        for (const [faceName, faceData] of Object.entries(faces)) {
          if (!faceData || !faceData.texture) continue;
          const corners = getFaceCorners(faceName, effFrom, effTo);
          if (corners.length !== 4) continue;

          const texId = this.resolveTextureVar(faceData.texture, resolved.textures);
          if (!texId) continue;

          let texInfo;
          try {
            texInfo = await getOrLoadTexture(texId);
          } catch {
            continue;
          }

          const uv = Array.isArray(faceData.uv) ? faceData.uv : getDefaultUV(faceName, from, to);
          const uvs = getFaceUVs(uv, faceData.rotation || 0);

          const positions = new Float32Array(12);
          const uvAttr = new Float32Array(8);
          const normals = new Float32Array(12);
          const n = FACE_NORMALS[faceName] || [0, 1, 0];

          for (let i = 0; i < 4; i++) {
            positions[i * 3 + 0] = (corners[i][0] - 8) / 16 - pivotOffset[0];
            positions[i * 3 + 1] = (corners[i][1] - 8) / 16 - pivotOffset[1];
            positions[i * 3 + 2] = (corners[i][2] - 8) / 16 - pivotOffset[2];
            uvAttr[i * 2 + 0] = uvs[i][0];
            uvAttr[i * 2 + 1] = uvs[i][1];
            normals[i * 3 + 0] = n[0];
            normals[i * 3 + 1] = n[1];
            normals[i * 3 + 2] = n[2];
          }

          const geom = new THREE.BufferGeometry();
          geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
          geom.setAttribute('uv', new THREE.BufferAttribute(uvAttr, 2));
          geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
          geom.setIndex([0, 3, 1, 1, 3, 2]);

          const isTinted = typeof faceData.tintindex === 'number' && faceData.tintindex >= 0;
          const isTranslucent = TRANSLUCENT_HINTS.test(texId);
          const shade = el.shade === false ? 1.0 : (FACE_SHADE[faceName] ?? 0.9);

          const mat = new THREE.MeshStandardMaterial({
            map: texInfo.tex,
            roughness: isTranslucent ? 0.35 : 0.92,
            metalness: 0.0,
            alphaTest: isTranslucent ? 0.01 : 0.1,
            transparent: isTranslucent,
            opacity: isTranslucent ? 0.88 : 1.0,
            side: THREE.DoubleSide,
            wireframe,
            color: new THREE.Color(isTinted ? tintColor : 0xffffff).multiplyScalar(shade),
          });
          mat.userData.shade = shade;
          mat.userData.tinted = isTinted;
          if (isTinted) tintedMaterials.push(mat);

          const mesh = new THREE.Mesh(geom, mat);
          elGroup.add(mesh);

          stats.faces += 1;
          stats.tris += 2;
        }

        group.add(elGroup);
      }
    } else if (isGeneratedItem) {
      // Build 3D extruded voxel mesh from layer0, layer1, ...
      const layerKeys = Object.keys(resolved.textures)
        .filter((k) => /^layer\d+$/.test(k))
        .sort((a, b) => Number(a.slice(5)) - Number(b.slice(5)));

      for (let li = 0; li < layerKeys.length; li++) {
        const texId = this.resolveTextureVar(resolved.textures[layerKeys[li]], resolved.textures);
        if (!texId) continue;
        let img;
        try {
          img = await this.loadImage(texId);
          const texInfo = await getOrLoadTexture(texId);
          const isAnim = texInfo.animated;
          const w = img.width;
          const h = isAnim ? w : img.height;

          const extruded = this.buildExtrudedItemLayer(img, w, h, li * 0.002, wireframe);
          group.add(extruded.mesh);
          stats.elements += extruded.voxels;
          stats.faces += extruded.faces;
          stats.tris += extruded.tris;
        } catch {
          // ignore missing layer
        }
      }
    }

    // Apply blockstate variant rotation
    if (variantRotX || variantRotY) {
      const wrapper = new THREE.Group();
      group.rotation.order = 'YXZ';
      group.rotation.x = THREE.MathUtils.degToRad(-variantRotX);
      group.rotation.y = THREE.MathUtils.degToRad(-variantRotY);
      wrapper.add(group);
      stats.textures = usedTextures.size;
      return {
        group: wrapper,
        resolved,
        textures: Array.from(usedTextures.values()),
        tintedMaterials,
        stats,
      };
    }

    stats.textures = usedTextures.size;
    return {
      group,
      resolved,
      textures: Array.from(usedTextures.values()),
      tintedMaterials,
      stats,
    };
  }

  buildExtrudedItemLayer(img, w, h, zBias, wireframe) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;

    const isSolid = (x, y) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      return pixels[(y * w + x) * 4 + 3] > 20;
    };

    const positions = [];
    const normals = [];
    const colors = [];
    const indices = [];

    const maxDim = Math.max(w, h);
    const px = 1 / maxDim;
    const thickness = px; // 1 pixel thick
    const ox = -w * px * 0.5;
    const oy = h * px * 0.5;
    const z1 = -thickness * 0.5 - zBias;
    const z2 = thickness * 0.5 + zBias;

    const pushQuad = (v0, v1, v2, v3, n, r, g, b, shade) => {
      const base = positions.length / 3;
      positions.push(...v0, ...v1, ...v2, ...v3);
      for (let i = 0; i < 4; i++) {
        normals.push(n[0], n[1], n[2]);
        colors.push(r * shade, g * shade, b * shade);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    const colorTmp = new THREE.Color();
    let voxels = 0;
    let faces = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!isSolid(x, y)) continue;
        voxels++;
        const i = (y * w + x) * 4;
        // Convert sRGB to linear so vertex colors match MeshStandardMaterial textures
        colorTmp.setRGB(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255, THREE.SRGBColorSpace);
        const { r, g, b } = colorTmp;

        const x1 = ox + x * px;
        const x2 = ox + (x + 1) * px;
        const yTop = oy - y * px;
        const yBot = oy - (y + 1) * px;

        // Front (+Z)
        pushQuad([x1, yBot, z2], [x2, yBot, z2], [x2, yTop, z2], [x1, yTop, z2], [0, 0, 1], r, g, b, 1.0);
        // Back (-Z)
        pushQuad([x2, yBot, z1], [x1, yBot, z1], [x1, yTop, z1], [x2, yTop, z1], [0, 0, -1], r, g, b, 0.85);
        faces += 2;

        if (!isSolid(x - 1, y)) {
          pushQuad([x1, yBot, z1], [x1, yBot, z2], [x1, yTop, z2], [x1, yTop, z1], [-1, 0, 0], r, g, b, 0.72);
          faces++;
        }
        if (!isSolid(x + 1, y)) {
          pushQuad([x2, yBot, z2], [x2, yBot, z1], [x2, yTop, z1], [x2, yTop, z2], [1, 0, 0], r, g, b, 0.72);
          faces++;
        }
        if (!isSolid(x, y - 1)) {
          pushQuad([x1, yTop, z2], [x2, yTop, z2], [x2, yTop, z1], [x1, yTop, z1], [0, 1, 0], r, g, b, 1.0);
          faces++;
        }
        if (!isSolid(x, y + 1)) {
          pushQuad([x1, yBot, z1], [x2, yBot, z1], [x2, yBot, z2], [x1, yBot, z2], [0, -1, 0], r, g, b, 0.65);
          faces++;
        }
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geom.setIndex(indices);

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      metalness: 0.05,
      wireframe,
    });

    return {
      mesh: new THREE.Mesh(geom, mat),
      voxels,
      faces,
      tris: faces * 2,
    };
  }
}
