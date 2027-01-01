import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GIFEncoder, quantize, applyPalette } from 'https://cdn.jsdelivr.net/npm/gifenc@1.0.3/+esm';
import { Muxer, ArrayBufferTarget } from 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/+esm';
import { MinecraftModelLoader, normalizeId } from './mc-renderer.js';
import { ENTITY_DEFS, buildEntityModel } from './entities.js';

const ASSET_BASE = 'https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/26.4.1/assets/minecraft';

const BIOMES = [
  { id: 'plains', label: 'Plains', color: 0x91bd59 },
  { id: 'forest', label: 'Forest', color: 0x79c05a },
  { id: 'jungle', label: 'Jungle', color: 0x59c93c },
  { id: 'taiga', label: 'Taiga', color: 0x86b783 },
  { id: 'desert', label: 'Desert', color: 0xbfb755 },
  { id: 'swamp', label: 'Swamp', color: 0x6a7039 },
  { id: 'none', label: 'Putih', color: 0xffffff },
];

const FEATURED = [
  { kind: 'blockstate', id: 'grass_block', label: 'Grass' },
  { kind: 'blockstate', id: 'crafting_table', label: 'Crafting' },
  { kind: 'blockstate', id: 'oak_stairs', label: 'Stairs' },
  { kind: 'blockstate', id: 'furnace', label: 'Furnace' },
  { kind: 'blockstate', id: 'enchanting_table', label: 'Enchanting' },
  { kind: 'blockstate', id: 'lantern', label: 'Lantern' },
  { kind: 'blockstate', id: 'campfire', label: 'Campfire' },
  { kind: 'blockstate', id: 'tnt', label: 'TNT' },
  { kind: 'blockstate', id: 'bookshelf', label: 'Bookshelf' },
  { kind: 'blockstate', id: 'magma_block', label: 'Magma' },
  { kind: 'item', id: 'diamond_sword', label: 'Sword' },
  { kind: 'item', id: 'elytra', label: 'Elytra' },
  { kind: 'item', id: 'golden_apple', label: 'G-Apple' },
  { kind: 'item', id: 'netherite_pickaxe', label: 'Pickaxe' },
  { kind: 'entity', id: 'bee', label: 'Bee' },
  { kind: 'entity', id: 'allay', label: 'Allay' },
  { kind: 'entity', id: 'silverfish', label: 'Silverfish' },
  { kind: 'entity', id: 'creeper', label: 'Creeper' },
];

const BACKDROPS = {
  dark: 0x0b0e13,
  studio: 0x1c2330,
  sky: 0x78a7ff,
  light: 0xe8eef5,
  chroma: 0x00ff00,
};

const CAMERA_PRESETS = {
  iso:      { yaw: 45,  pitch: 35.264, dist: 2.8 },
  front45:  { yaw: 0,   pitch: 45,     dist: 2.7 },
  top90:    { yaw: 0,   pitch: 89.5,   dist: 2.6 },
  front:    { yaw: 0,   pitch: 0,      dist: 2.4 },
  side90:   { yaw: 90,  pitch: 0,      dist: 2.4 },
  back:     { yaw: 180, pitch: 0,      dist: 2.4 },
  bottom90: { yaw: 0,   pitch: -89.5,  dist: 2.6 },
};

// State
let catalog = null;
let loader = null;
let activeTab = 'blockstate';
let activeEntry = null;
let currentModelGroup = null;
let currentTintedMaterials = [];
let currentVariants = [];
let activeBiome = BIOMES[1];
let itemDropMode = true;
let mobAnimEnabled = true;
let mobAnimTime = 0;
let currentEntityAnimate = null;
let enchantMode = false;
let transparentBg = false;
let dropElapsed = 0;
let glintTime = 0;
let autoRotate = false;
let showGrid = true;
let wireframe = false;
let exporting = false;
let loadSeq = 0;

// DOM refs
const $ = (id) => document.getElementById(id);
const appEl = document.querySelector('.app');
const canvas = $('mcCanvas');
const canvasStage = $('canvasStage');
const searchInput = $('searchInput');
const assetList = $('assetList');
const resultCount = $('resultCount');
const currentTitle = $('currentTitle');
const currentId = $('currentId');
const loadingOverlay = $('loadingOverlay');
const loadingText = $('loadingText');
const statusToast = $('statusToast');
const variantSection = $('variantSection');
const variantSelect = $('variantSelect');
const variantMeta = $('variantMeta');
const parentChainEl = $('parentChain');
const textureGrid = $('textureGrid');
const jsonView = $('jsonView');
const statElements = $('statElements');
const statFaces = $('statFaces');
const statTris = $('statTris');
const statTextures = $('statTextures');

// Three.js setup
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKDROPS.dark);

const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
camera.position.set(1.9, 1.45, 2.0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.6;
controls.maxDistance = 12;
controls.autoRotate = false;
controls.autoRotateSpeed = 2.0;

scene.add(new THREE.HemisphereLight(0xffffff, 0x3b485a, 1.35));
const dirKey = new THREE.DirectionalLight(0xfffcf2, 1.45);
dirKey.position.set(4, 7, 5);
scene.add(dirKey);
const dirFill = new THREE.DirectionalLight(0xaad0ff, 0.55);
dirFill.position.set(-5, 2, -4);
scene.add(dirFill);

const grid = new THREE.GridHelper(6, 12, 0x334155, 0x1e293b);
grid.position.y = -0.5;
scene.add(grid);

function createShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

const dropShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1.05, 1.05),
  new THREE.MeshBasicMaterial({
    map: createShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  })
);
dropShadow.rotation.x = -Math.PI / 2;
dropShadow.position.y = -0.497;
dropShadow.visible = itemDropMode;
scene.add(dropShadow);

// Authentic Minecraft Enchantment Glint overlay shader (zero blink at 0/90/180/270 deg)
const glintLoader = new THREE.TextureLoader();
glintLoader.setCrossOrigin('anonymous');
const glintTex = glintLoader.load(`${ASSET_BASE}/textures/misc/enchanted_glint_item.png`);
glintTex.wrapS = THREE.RepeatWrapping;
glintTex.wrapT = THREE.RepeatWrapping;
glintTex.colorSpace = THREE.SRGBColorSpace;

const glintUniforms = {
  uMap: { value: glintTex },
  uTime: { value: 0 },
  uColor: { value: new THREE.Color(0xc285ff) },
  uOpacity: { value: 0.78 },
};

const glintMaterial = new THREE.ShaderMaterial({
  uniforms: glintUniforms,
  transparent: true,
  depthWrite: false,
  depthFunc: THREE.LessEqualDepth,
  blending: THREE.AdditiveBlending,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -4,
  side: THREE.FrontSide,
  vertexShader: /* glsl */ `
    varying vec3 vObjPos;
    varying vec3 vNormalDir;
    void main() {
      vObjPos = position;
      vNormalDir = normalize(normal);
      vec3 displaced = position + vNormalDir * 0.0025;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D uMap;
    uniform float uTime;
    uniform vec3 uColor;
    uniform float uOpacity;
    varying vec3 vObjPos;
    varying vec3 vNormalDir;

    void main() {
      vec3 an = abs(vNormalDir);
      vec2 baseUv;
      if (an.y > an.x && an.y > an.z) baseUv = vObjPos.xz;
      else if (an.x > an.z) baseUv = vObjPos.zy;
      else baseUv = vObjPos.xy;

      vec2 uv1 = baseUv * 1.15 + vec2(uTime * 0.28, uTime * 0.19);
      vec2 uv2 = vec2(baseUv.x * 0.85 - baseUv.y * 0.5, baseUv.y * 0.85 + baseUv.x * 0.5)
                 + vec2(-uTime * 0.18, uTime * 0.24);
      vec3 g1 = texture2D(uMap, uv1).rgb;
      vec3 g2 = texture2D(uMap, uv2).rgb;
      gl_FragColor = vec4((g1 * 0.75 + g2 * 0.6) * uColor * uOpacity, 1.0);
    }
  `,
});

function rebuildEnchantOverlay() {
  if (!currentModelGroup) return;
  const toRemove = [];
  currentModelGroup.traverse((obj) => {
    if (obj.userData.isGlintOverlay) toRemove.push(obj);
  });
  for (const obj of toRemove) obj.parent?.remove(obj);
  if (!enchantMode) return;

  const sources = [];
  currentModelGroup.traverse((obj) => {
    if (obj.isMesh && !obj.userData.isGlintOverlay) sources.push(obj);
  });
  for (const src of sources) {
    const overlay = new THREE.Mesh(src.geometry, glintMaterial);
    overlay.userData.isGlintOverlay = true;
    overlay.position.copy(src.position);
    overlay.rotation.copy(src.rotation);
    overlay.scale.copy(src.scale);
    overlay.renderOrder = 2;
    src.parent?.add(overlay);
  }
}

function applyItemDropPose(dt = 0) {
  if (!currentModelGroup) return;
  if (itemDropMode) {
    dropElapsed += dt;
    const wave = Math.sin(dropElapsed * 2.2);
    const isItem = activeEntry?.kind === 'item' || activeEntry?.kind === 'itemModel';
    const baseScale = isItem ? 0.78 : 0.62;
    const baseY = isItem ? 0.06 : -0.02;
    currentModelGroup.scale.setScalar(baseScale);
    currentModelGroup.position.y = baseY + wave * 0.085;
    currentModelGroup.rotation.y = dropElapsed * (Math.PI * 2 / 6);
    dropShadow.visible = true;
    const shadowScale = (isItem ? 0.72 : 0.95) * (1 - wave * 0.14);
    dropShadow.scale.set(shadowScale, shadowScale, 1);
    dropShadow.material.opacity = 0.78 - wave * 0.16;
  } else {
    currentModelGroup.scale.setScalar(1);
    currentModelGroup.position.y = 0;
    currentModelGroup.rotation.y = 0;
    dropShadow.visible = false;
  }
}

function resize() {
  const w = canvasStage.clientWidth || 1;
  const h = canvasStage.clientHeight || 1;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvasStage);
resize();

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  if (exporting) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  if (loader) loader.tickAnimations(dt);
  if (enchantMode) {
    glintTime += dt;
    glintUniforms.uTime.value = glintTime;
  }
  if (currentEntityAnimate && mobAnimEnabled) {
    mobAnimTime += dt;
    currentEntityAnimate(mobAnimTime);
  }
  if (itemDropMode) applyItemDropPose(dt);
  controls.update();
  renderer.render(scene, camera);
}
animate();

function showToast(msg) {
  statusToast.textContent = msg;
  statusToast.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { statusToast.hidden = true; }, 4500);
}

function setLoading(visible, text = 'Merender model…') {
  loadingText.textContent = text;
  loadingOverlay.classList.toggle('visible', visible);
}

function resetCamera() {
  camera.position.set(1.9, 1.45, 2.0);
  controls.target.set(0, 0, 0);
  controls.update();
}

function setCameraPreset(key) {
  const p = CAMERA_PRESETS[key];
  if (!p) return;
  const yaw = THREE.MathUtils.degToRad(p.yaw);
  const pitch = THREE.MathUtils.degToRad(p.pitch);
  const r = p.dist;
  camera.position.set(
    r * Math.cos(pitch) * Math.sin(yaw),
    r * Math.sin(pitch),
    r * Math.cos(pitch) * Math.cos(yaw)
  );
  controls.target.set(0, 0, 0);
  controls.update();
}

function disposeGroup(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.userData.isGlintOverlay) return;
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m?.map?.dispose();
        m?.dispose();
      }
    }
  });
}

function applyBiomeTint() {
  for (const mat of currentTintedMaterials) {
    mat.color.setHex(activeBiome.color).multiplyScalar(mat.userData.shade ?? 1.0);
  }
}

function applyWireframe() {
  if (!currentModelGroup) return;
  currentModelGroup.traverse((obj) => {
    if (obj.isMesh && !obj.userData.isGlintOverlay) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) if (m) m.wireframe = wireframe;
    }
  });
}

function getTabItems(tab) {
  if (tab === 'entity') {
    return ENTITY_DEFS.map((e) => ({ id: e.id, name: e.name, kind: 'entity' }));
  }
  if (!catalog) return [];
  if (tab === 'blockstate') return catalog.blockstates;
  if (tab === 'block') return catalog.blockModels;
  if (tab === 'item') return catalog.items;
  if (tab === 'itemModel') return catalog.itemModels;
  return [];
}

function escapeHtml(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function renderList() {
  const q = searchInput.value.trim().toLowerCase();
  const items = getTabItems(activeTab);
  const filtered = q ? items.filter((it) => it.id.includes(q) || it.name.toLowerCase().includes(q)) : items;

  resultCount.textContent = String(filtered.length);
  const cap = 250;
  const shown = filtered.slice(0, cap);

  if (shown.length === 0) {
    assetList.innerHTML = '<div class="list-empty">Tidak ada aset yang cocok.</div>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (const it of shown) {
    const btn = document.createElement('button');
    btn.className = 'asset-item' + (activeEntry?.kind === it.kind && activeEntry?.id === it.id ? ' active' : '');
    btn.innerHTML = `<span class="name">${escapeHtml(it.name)}</span><span class="id">${escapeHtml(it.id)}</span>`;
    btn.addEventListener('click', () => selectAsset(it));
    frag.appendChild(btn);
  }
  assetList.innerHTML = '';
  assetList.appendChild(frag);
  if (filtered.length > cap) {
    const more = document.createElement('div');
    more.className = 'list-empty';
    more.textContent = `Menampilkan ${cap} dari ${filtered.length} — ketik kata kunci untuk mempersempit.`;
    assetList.appendChild(more);
  }
}

function renderInspector({ resolved, textures, stats }) {
  statElements.textContent = stats.elements.toLocaleString();
  statFaces.textContent = stats.faces.toLocaleString();
  statTris.textContent = stats.tris.toLocaleString();
  statTextures.textContent = stats.textures.toLocaleString();

  parentChainEl.innerHTML = resolved.chain
    .map((id, idx) => `<div class="parent-node">${idx === 0 ? '● ' : '↳ '}${escapeHtml(id)}</div>`)
    .join('');

  textureGrid.innerHTML = '';
  if (textures.length === 0) {
    textureGrid.innerHTML = '<span style="color:var(--muted);font-size:11px;grid-column:1/-1">Tidak ada tekstur</span>';
  } else {
    for (const t of textures) {
      const a = document.createElement('a');
      a.className = 'tex-card';
      a.href = t.url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.title = t.id;
      const shortName = t.id.split('/').pop();
      a.innerHTML = `<img src="${t.url}" alt="${escapeHtml(t.id)}" /><span>${escapeHtml(shortName)}</span>${t.animated ? `<em class="tex-anim-badge">ANIM ${t.frameCount}f</em>` : ''}`;
      textureGrid.appendChild(a);
    }
  }
  jsonView.textContent = JSON.stringify(resolved.raw, null, 2);
}

async function renderModelRef(modelRef, variantOpt = {}) {
  const mySeq = ++loadSeq;
  setLoading(true, `Merender ${normalizeId(modelRef)}…`);
  try {
    const result = await loader.buildModelGroup(modelRef, {
      tintColor: activeBiome.color,
      wireframe,
      variantRotX: variantOpt.x || 0,
      variantRotY: variantOpt.y || 0,
    });
    if (mySeq !== loadSeq) {
      disposeGroup(result.group);
      return;
    }
    if (currentModelGroup) {
      scene.remove(currentModelGroup);
      disposeGroup(currentModelGroup);
    }
    currentModelGroup = result.group;
    currentTintedMaterials = result.tintedMaterials;
    currentEntityAnimate = null;
    scene.add(currentModelGroup);
    if (enchantMode) rebuildEnchantOverlay();
    applyItemDropPose(0);
    renderInspector(result);
  } catch (err) {
    if (mySeq === loadSeq) showToast(`Gagal memuat model: ${err.message}`);
  } finally {
    if (mySeq === loadSeq) setLoading(false);
  }
}

async function selectAsset(entry) {
  activeEntry = entry;
  currentTitle.textContent = entry.name;
  currentId.textContent = `${entry.kind}:${entry.id}`;
  renderList();
  variantSection.hidden = true;
  currentVariants = [];

  try {
    if (entry.kind === 'blockstate') {
      const bs = await loader.loadBlockstate(entry.id);
      if (bs.variants) {
        const entries = Object.entries(bs.variants).map(([k, v]) => {
          const picked = Array.isArray(v) ? v[0] : v;
          return { key: k || 'default', ...picked };
        });
        currentVariants = entries;
        variantSelect.innerHTML = entries.map((v, i) => `<option value="${i}">${escapeHtml(v.key)}</option>`).join('');
        variantSection.hidden = entries.length <= 1;
        const first = entries[0];
        variantMeta.textContent = `model: ${first.model || ''} ${first.x ? `x:${first.x}°` : ''} ${first.y ? `y:${first.y}°` : ''}`;
        await renderModelRef(first.model, { x: first.x || 0, y: first.y || 0 });
      } else if (Array.isArray(bs.multipart) && bs.multipart.length > 0) {
        const part = bs.multipart.find((p) => p.apply) || bs.multipart[0];
        const apply = Array.isArray(part.apply) ? part.apply[0] : part.apply;
        variantMeta.textContent = `multipart (${bs.multipart.length} bagian)`;
        await renderModelRef(apply.model, { x: apply.x || 0, y: apply.y || 0 });
      }
    } else if (entry.kind === 'block') {
      await renderModelRef(`minecraft:block/${entry.id}`);
    } else if (entry.kind === 'item') {
      const def = await loader.loadItemDef(entry.id);
      const modelRef = loader.extractModelFromItemDef(def.model || def);
      if (!modelRef) {
        showToast(`Definisi item "${entry.id}" tidak memiliki model standar.`);
        return;
      }
      await renderModelRef(modelRef);
    } else if (entry.kind === 'itemModel') {
      await renderModelRef(`minecraft:item/${entry.id}`);
    } else if (entry.kind === 'entity') {
      const mySeq = ++loadSeq;
      setLoading(true, `Merender mob ${entry.name}…`);
      try {
        const result = await buildEntityModel(entry.id);
        if (mySeq !== loadSeq) {
          disposeGroup(result.group);
          return;
        }
        if (currentModelGroup) {
          scene.remove(currentModelGroup);
          disposeGroup(currentModelGroup);
        }
        currentModelGroup = result.group;
        currentTintedMaterials = [];
        currentEntityAnimate = result.animate;
        mobAnimTime = 0;
        scene.add(currentModelGroup);
        if (enchantMode) rebuildEnchantOverlay();
        if (mobAnimEnabled && currentEntityAnimate) currentEntityAnimate(0);
        applyItemDropPose(0);
        renderInspector(result);
      } finally {
        if (mySeq === loadSeq) setLoading(false);
      }
    }
  } catch (err) {
    showToast(`Tidak bisa memuat "${entry.id}": ${err.message}`);
  }
}

// Helper: step scene deterministically for seamless loop export
function stepExportFrame(i, totalFrames, fps) {
  const t = i / totalFrames;
  const angle = t * Math.PI * 2;
  const isItem = activeEntry?.kind === 'item' || activeEntry?.kind === 'itemModel';

  if (itemDropMode) {
    const wave = Math.sin(angle);
    const baseScale = isItem ? 0.78 : 0.62;
    const baseY = isItem ? 0.06 : -0.02;
    currentModelGroup.scale.setScalar(baseScale);
    currentModelGroup.position.y = baseY + wave * 0.085;
    currentModelGroup.rotation.y = angle;
    dropShadow.visible = true;
    const sScale = (isItem ? 0.72 : 0.95) * (1 - wave * 0.14);
    dropShadow.scale.set(sScale, sScale, 1);
    dropShadow.material.opacity = 0.78 - wave * 0.16;
  } else {
    currentModelGroup.rotation.y = angle;
  }
  if (enchantMode) glintUniforms.uTime.value = t * 4.0;
  if (currentEntityAnimate && mobAnimEnabled) {
    currentEntityAnimate(t * (Math.PI * 2));
  }
  if (loader) loader.tickAnimations(1 / fps);
}

// Hardware-accelerated MP4 60fps export via WebCodecs + mp4-muxer (100% client-side, zero VM!)
async function exportMp4Client() {
  if (exporting || !currentModelGroup) return;
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    showToast('Browser ini belum mendukung WebCodecs MP4. Gunakan Chrome/Edge terbaru atau export GIF.');
    return;
  }

  exporting = true;
  const btn = $('btnExportMp4');
  const otherBtn = $('btnExportGif');
  btn.disabled = true;
  otherBtn.disabled = true;

  const durationSec = Number($('exportDurationSelect').value) || 6;
  const fps = 60;
  const totalFrames = durationSec * fps;

  const srcCanvas = renderer.domElement;
  const cropSize = Math.min(srcCanvas.width, srcCanvas.height);
  const sx = Math.floor((srcCanvas.width - cropSize) / 2);
  const sy = Math.floor((srcCanvas.height - cropSize) / 2);
  let outSize = Math.min(720, cropSize);
  outSize -= outSize % 2;
  if (outSize < 64) outSize = 64;

  const workCanvas = document.createElement('canvas');
  workCanvas.width = outSize;
  workCanvas.height = outSize;
  const ctx = workCanvas.getContext('2d');

  const prev = {
    grid: grid.visible,
    bg: scene.background,
    dropElapsed,
    glintTime,
    rotY: currentModelGroup.rotation.y,
    posY: currentModelGroup.position.y,
    scale: currentModelGroup.scale.clone(),
    shadowVis: dropShadow.visible,
    shadowScale: dropShadow.scale.clone(),
    shadowOpacity: dropShadow.material.opacity,
    autoRotate: controls.autoRotate,
  };

  grid.visible = false;
  controls.autoRotate = false;
  const fillHex = transparentBg ? '#0b0e13' : null;
  if (transparentBg) scene.background = new THREE.Color(0x0b0e13);

  try {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: 'avc', width: outSize, height: outSize },
      fastStart: 'in-memory',
    });

    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => { throw e; },
    });

    encoder.configure({
      codec: 'avc1.42001f',
      width: outSize,
      height: outSize,
      bitrate: 4_000_000,
      framerate: fps,
    });

    for (let i = 0; i < totalFrames; i++) {
      if (i % 6 === 0 || i === totalFrames - 1) {
        setLoading(true, `Encode MP4 ${durationSec}s 60fps… ${i + 1}/${totalFrames}`);
      }
      stepExportFrame(i, totalFrames, fps);
      renderer.render(scene, camera);

      if (fillHex) {
        ctx.fillStyle = fillHex;
        ctx.fillRect(0, 0, outSize, outSize);
      } else {
        ctx.clearRect(0, 0, outSize, outSize);
      }
      ctx.drawImage(srcCanvas, sx, sy, cropSize, cropSize, 0, 0, outSize, outSize);

      const frame = new VideoFrame(workCanvas, {
        timestamp: Math.round((i / fps) * 1_000_000),
        duration: Math.round((1 / fps) * 1_000_000),
      });
      encoder.encode(frame, { keyFrame: i % 60 === 0 });
      frame.close();

      if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    await encoder.flush();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mc-${activeEntry?.id || 'render'}-${durationSec}s-60fps.mp4`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast(`MP4 ${durationSec}s 60fps selesai (${(blob.size / 1024).toFixed(0)} KB).`);
  } catch (err) {
    showToast(`Gagal export MP4: ${err.message}`);
  } finally {
    grid.visible = prev.grid;
    scene.background = prev.bg;
    dropElapsed = prev.dropElapsed;
    glintTime = prev.glintTime;
    glintUniforms.uTime.value = glintTime;
    currentModelGroup.rotation.y = prev.rotY;
    currentModelGroup.position.y = prev.posY;
    currentModelGroup.scale.copy(prev.scale);
    dropShadow.visible = prev.shadowVis;
    dropShadow.scale.copy(prev.shadowScale);
    dropShadow.material.opacity = prev.shadowOpacity;
    controls.autoRotate = prev.autoRotate;
    clock.getDelta();
    renderer.render(scene, camera);
    setLoading(false);
    btn.disabled = false;
    otherBtn.disabled = false;
    exporting = false;
  }
}

async function exportGifClient() {
  if (exporting || !currentModelGroup) return;
  exporting = true;
  const btn = $('btnExportGif');
  const otherBtn = $('btnExportMp4');
  btn.disabled = true;
  otherBtn.disabled = true;

  const durationSec = Number($('exportDurationSelect').value) || 6;
  const fps = 50; // exact 20ms per frame in GIF spec
  const totalFrames = durationSec * fps;
  const delayMs = 20;

  const srcCanvas = renderer.domElement;
  const cropSize = Math.min(srcCanvas.width, srcCanvas.height);
  const sx = Math.floor((srcCanvas.width - cropSize) / 2);
  const sy = Math.floor((srcCanvas.height - cropSize) / 2);
  const outSize = Math.min(480, cropSize);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = outSize;
  workCanvas.height = outSize;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });

  const prev = {
    grid: grid.visible,
    dropElapsed,
    glintTime,
    rotY: currentModelGroup.rotation.y,
    posY: currentModelGroup.position.y,
    scale: currentModelGroup.scale.clone(),
    shadowVis: dropShadow.visible,
    shadowScale: dropShadow.scale.clone(),
    shadowOpacity: dropShadow.material.opacity,
    autoRotate: controls.autoRotate,
  };

  grid.visible = false;
  controls.autoRotate = false;

  try {
    const gif = GIFEncoder();
    for (let i = 0; i < totalFrames; i++) {
      if (i % 4 === 0 || i === totalFrames - 1) {
        setLoading(true, `Membuat GIF ${durationSec}s… ${i + 1}/${totalFrames}`);
      }
      stepExportFrame(i, totalFrames, fps);
      if (transparentBg) renderer.setClearColor(0x000000, 0);
      renderer.render(scene, camera);

      ctx.clearRect(0, 0, outSize, outSize);
      ctx.drawImage(srcCanvas, sx, sy, cropSize, cropSize, 0, 0, outSize, outSize);
      const { data } = ctx.getImageData(0, 0, outSize, outSize);

      if (transparentBg) {
        const palette = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true });
        const index = applyPalette(data, palette, 'rgba4444');
        const tIdx = palette.findIndex((p) => p[3] === 0);
        gif.writeFrame(index, outSize, outSize, { palette, delay: delayMs, transparent: tIdx >= 0, transparentIndex: Math.max(0, tIdx) });
      } else {
        const palette = quantize(data, 256);
        gif.writeFrame(applyPalette(data, palette), outSize, outSize, { palette, delay: delayMs });
      }
      if (i % 6 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    gif.finish();
    const blob = new Blob([gif.bytes()], { type: 'image/gif' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mc-${activeEntry?.id || 'render'}-${durationSec}s.gif`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast(`GIF ${durationSec}s selesai (${(blob.size / 1024).toFixed(0)} KB).`);
  } catch (err) {
    showToast(`Gagal membuat GIF: ${err.message}`);
  } finally {
    grid.visible = prev.grid;
    dropElapsed = prev.dropElapsed;
    glintTime = prev.glintTime;
    glintUniforms.uTime.value = glintTime;
    currentModelGroup.rotation.y = prev.rotY;
    currentModelGroup.position.y = prev.posY;
    currentModelGroup.scale.copy(prev.scale);
    dropShadow.visible = prev.shadowVis;
    dropShadow.scale.copy(prev.shadowScale);
    dropShadow.material.opacity = prev.shadowOpacity;
    controls.autoRotate = prev.autoRotate;
    clock.getDelta();
    renderer.render(scene, camera);
    setLoading(false);
    btn.disabled = false;
    otherBtn.disabled = false;
    exporting = false;
  }
}

// Event wiring
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.dataset.tab;
    renderList();
  });
});

searchInput.addEventListener('input', renderList);

variantSelect.addEventListener('change', () => {
  const v = currentVariants[Number(variantSelect.value)];
  if (!v) return;
  variantMeta.textContent = `model: ${v.model || ''} ${v.x ? `x:${v.x}°` : ''} ${v.y ? `y:${v.y}°` : ''}`;
  renderModelRef(v.model, { x: v.x || 0, y: v.y || 0 });
});

const btnItemDrop = $('btnItemDrop');
btnItemDrop.classList.toggle('active', itemDropMode);
btnItemDrop.addEventListener('click', () => {
  itemDropMode = !itemDropMode;
  btnItemDrop.classList.toggle('active', itemDropMode);
  applyItemDropPose(0);
});

const btnMobAnim = $('btnMobAnim');
btnMobAnim.classList.toggle('active', mobAnimEnabled);
btnMobAnim.addEventListener('click', () => {
  mobAnimEnabled = !mobAnimEnabled;
  btnMobAnim.classList.toggle('active', mobAnimEnabled);
  if (!mobAnimEnabled && currentEntityAnimate) {
    currentEntityAnimate(0); // reset to neutral pose when toggled off
  }
});

const btnEnchant = $('btnEnchant');
btnEnchant.classList.toggle('active', enchantMode);
btnEnchant.addEventListener('click', () => {
  enchantMode = !enchantMode;
  btnEnchant.classList.toggle('active', enchantMode);
  rebuildEnchantOverlay();
});

$('btnAutoRotate').addEventListener('click', (e) => {
  autoRotate = !autoRotate;
  controls.autoRotate = autoRotate;
  e.currentTarget.classList.toggle('active', autoRotate);
});

const btnGrid = $('btnGrid');
btnGrid.classList.toggle('active', showGrid);
btnGrid.addEventListener('click', () => {
  showGrid = !showGrid;
  grid.visible = showGrid;
  btnGrid.classList.toggle('active', showGrid);
});

$('btnWireframe').addEventListener('click', (e) => {
  wireframe = !wireframe;
  applyWireframe();
  e.currentTarget.classList.toggle('active', wireframe);
});

$('camPresetSelect').addEventListener('change', (e) => {
  if (e.target.value) {
    setCameraPreset(e.target.value);
    e.target.value = '';
  }
});

const backdropSelect = $('backdropSelect');
const bgColorPicker = $('bgColorPicker');

function applyBackgroundHex(hex) {
  transparentBg = false;
  canvasStage.classList.remove('transparent-bg');
  scene.background = new THREE.Color(hex);
  bgColorPicker.value = hex;
}

backdropSelect.addEventListener('change', (e) => {
  const v = e.target.value;
  if (v === 'transparent') {
    transparentBg = true;
    canvasStage.classList.add('transparent-bg');
    scene.background = null;
    renderer.setClearColor(0x000000, 0);
  } else if (v === 'custom') {
    applyBackgroundHex(bgColorPicker.value);
    bgColorPicker.click();
  } else {
    applyBackgroundHex('#' + (BACKDROPS[v] ?? BACKDROPS.dark).toString(16).padStart(6, '0'));
  }
});

bgColorPicker.addEventListener('input', (e) => {
  backdropSelect.value = 'custom';
  applyBackgroundHex(e.target.value);
});

$('btnResetCam').addEventListener('click', resetCamera);

$('btnScreenshot').addEventListener('click', () => {
  const prevBg = scene.background;
  const prevGrid = grid.visible;
  scene.background = null;
  grid.visible = false;
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.background = prevBg;
  grid.visible = prevGrid;
  renderer.render(scene, camera);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mc-${activeEntry?.id || 'render'}.png`;
  a.click();
});

$('btnExportMp4').addEventListener('click', exportMp4Client);
$('btnExportGif').addEventListener('click', exportGifClient);

$('btnToggleInspector').addEventListener('click', () => {
  appEl.classList.toggle('inspector-hidden');
  setTimeout(resize, 20);
});

$('btnCopyJson').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(jsonView.textContent);
    showToast('JSON disalin ke clipboard.');
  } catch {
    showToast('Gagal menyalin JSON.');
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'r' || e.key === 'R') resetCamera();
  if (e.key === ' ') {
    e.preventDefault();
    $('btnAutoRotate').click();
  }
});

const biomeSwatches = $('biomeSwatches');
for (const b of BIOMES) {
  const btn = document.createElement('button');
  btn.className = 'biome-btn' + (b.id === activeBiome.id ? ' active' : '');
  btn.innerHTML = `<span class="biome-dot" style="background:#${b.color.toString(16).padStart(6, '0')}"></span>${b.label}`;
  btn.addEventListener('click', () => {
    activeBiome = b;
    document.querySelectorAll('.biome-btn').forEach((x) => x.classList.remove('active'));
    btn.classList.add('active');
    applyBiomeTint();
  });
  biomeSwatches.appendChild(btn);
}

const featuredRow = $('featuredRow');
for (const f of FEATURED) {
  const chip = document.createElement('button');
  chip.className = 'chip';
  chip.textContent = f.label;
  chip.addEventListener('click', () => {
    activeTab = f.kind;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === f.kind));
    const match = getTabItems(f.kind).find((it) => it.id === f.id);
    if (match) selectAsset(match);
  });
  featuredRow.appendChild(chip);
}

async function boot() {
  setLoading(true, 'Memuat indeks aset Minecraft 26.4.1…');
  try {
    const res = await fetch('./index.json');
    catalog = await res.json();
    loader = new MinecraftModelLoader(catalog.animatedTextures || []);
    $('versionBadge').textContent = catalog.version || '26.4.1';
    renderList();
    const startEntry = catalog.blockstates.find((b) => b.id === 'crafting_table') || catalog.blockstates[0];
    if (startEntry) await selectAsset(startEntry);
  } catch (err) {
    showToast(`Gagal memuat indeks: ${err.message}`);
  } finally {
    setLoading(false);
  }
}

boot();
