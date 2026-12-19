import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { parseFile, computeStats } from './loaders.js';

const api = window.cadViewer; // undefined when running in a plain browser
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- scene setup
const canvas = $('canvas');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
} catch (err) {
  document.querySelector('#empty .drop').innerHTML =
    '<h1>3D graphics unavailable</h1><p>This computer could not create a WebGL context. Updating your graphics drivers usually fixes this.</p>';
  throw err;
}
renderer.setPixelRatio(window.devicePixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1e2227);

const perspCam = new THREE.PerspectiveCamera(45, 1, 0.01, 10000);
const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -10000, 10000);
let camera = perspCam;
perspCam.position.set(150, 120, 150);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.screenSpacePanning = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x404452, 1.3));
const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
keyLight.position.set(0.6, 1, 0.8);
const fillLight = new THREE.DirectionalLight(0xffffff, 0.5);
fillLight.position.set(-1, -0.4, -0.6);
// Lights follow the camera so the model is always lit from the viewer's side.
perspCam.add(keyLight, fillLight);
const orthoLights = [keyLight.clone(), fillLight.clone()];
orthoCam.add(...orthoLights);
scene.add(perspCam, orthoCam);

let grid = null;
const axes = new THREE.AxesHelper(1);
axes.material.depthTest = false;
axes.renderOrder = 2;
scene.add(axes);

// Model container. `orient` converts Z-up files to the scene's Y-up.
const orient = new THREE.Group();
scene.add(orient);

const state = {
  file: null,
  model: null,
  edges: null,
  zUp: true,
  wireframe: false,
  showEdges: false,
  showGrid: true,
  ortho: false,
  color: new THREE.Color($('color').value),
  radius: 100,
};

function makeMaterial(baseColor) {
  return new THREE.MeshStandardMaterial({
    color: baseColor ?? state.color,
    metalness: 0.05,
    roughness: 0.55,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

// ------------------------------------------------------------------- loading
async function loadFile({ name, data, size }) {
  showLoading(`Loading ${name}…`);
  // Let the spinner paint before the (synchronous) parse starts.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  try {
    const { object, format, defaultZUp, keepColors } = parseFile(name, data, {
      STLLoader, ThreeMFLoader, OBJLoader,
    });
    object.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
      const original = Array.isArray(o.material) ? o.material[0] : o.material;
      const fileColor = keepColors && original && original.color ? original.color.clone() : null;
      const hasVertexColors = !!o.geometry.attributes.color;
      o.material = makeMaterial(fileColor);
      o.material.vertexColors = hasVertexColors;
      o.userData.fileColor = fileColor || hasVertexColors;
    });
    setModel(object);
    state.file = { name, size, format };
    setZUp(defaultZUp, false);
    updateInfo();
    fitView('iso');
    $('empty').classList.add('hidden');
    $('hint').classList.remove('hidden');
    document.title = `${name} — CAD File Viewer`;
    if (api) api.markLoaded();
  } catch (err) {
    console.error(err);
    alert(`Could not read ${name}:\n\n${err.message || err}`);
  } finally {
    hideLoading();
  }
}

function setModel(object) {
  if (state.model) {
    orient.remove(state.model);
    disposeTree(state.model);
  }
  removeEdges();
  state.model = object;
  orient.add(object);
  applyWireframe();
  if (state.showEdges) buildEdges();
}

function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) [].concat(o.material).forEach((m) => m.dispose());
  });
}

// ------------------------------------------------------------- display modes
function applyWireframe() {
  if (!state.model) return;
  state.model.traverse((o) => { if (o.isMesh) o.material.wireframe = state.wireframe; });
}

function applyColor() {
  if (!state.model) return;
  state.model.traverse((o) => {
    if (o.isMesh && !o.userData.fileColor) o.material.color.copy(state.color);
  });
}

function buildEdges() {
  removeEdges();
  if (!state.model) return;
  const group = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color: 0x111418 });
  state.model.updateMatrixWorld(true);
  state.model.traverse((o) => {
    if (!o.isMesh) return;
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), mat);
    lines.matrixAutoUpdate = false;
    lines.matrix.copy(o.matrixWorld).premultiply(state.model.matrixWorld.clone().invert());
    group.add(lines);
  });
  state.edges = group;
  state.model.add(group);
}

function removeEdges() {
  if (!state.edges) return;
  state.edges.parent?.remove(state.edges);
  disposeTree(state.edges);
  state.edges = null;
}

function setZUp(on, refit = true) {
  state.zUp = on;
  orient.rotation.set(on ? -Math.PI / 2 : 0, 0, 0);
  orient.updateMatrixWorld(true);
  setToggle('zup', on);
  if (state.model) {
    // Sit the model on the grid, centred on the origin.
    state.model.position.set(0, 0, 0);
    orient.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(state.model);
    const center = box.getCenter(new THREE.Vector3());
    const offsetWorld = new THREE.Vector3(-center.x, -box.min.y, -center.z);
    const inv = orient.matrixWorld.clone().invert();
    const offsetLocal = offsetWorld.applyMatrix4(new THREE.Matrix4().extractRotation(inv));
    state.model.position.copy(offsetLocal);
    orient.updateMatrixWorld(true);
    updateGrid();
    if (refit) fitView('iso');
  }
}

function updateGrid() {
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid.material.dispose(); grid = null; }
  const box = state.model ? new THREE.Box3().setFromObject(state.model) : new THREE.Box3(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 0, 50));
  const sz = box.getSize(new THREE.Vector3());
  const extent = Math.max(sz.x, sz.z, 1) * 2;
  const step = niceStep(extent / 20);
  const size = Math.ceil(extent / step) * step;
  grid = new THREE.GridHelper(size, Math.round(size / step), 0x5a6470, 0x353b43);
  grid.material.transparent = true;
  grid.material.opacity = 0.8;
  grid.visible = state.showGrid;
  scene.add(grid);
  axes.scale.setScalar(Math.max(sz.x, sz.y, sz.z, 1) * 0.25);
}

function niceStep(x) {
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const n = x / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}

// ------------------------------------------------------------------- cameras
const VIEWS = {
  iso: [1, 0.8, 1], front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0],
  right: [1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001],
};

function fitView(viewName) {
  const box = state.model ? new THREE.Box3().setFromObject(state.model) : new THREE.Box3(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 50, 50));
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const r = Math.max(sphere.radius, 0.001);
  state.radius = r;
  const dir = viewName
    ? new THREE.Vector3(...VIEWS[viewName]).normalize()
    : camera.position.clone().sub(controls.target).normalize();
  const dist = r / Math.sin(THREE.MathUtils.degToRad(perspCam.fov / 2)) * 1.1;
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  perspCam.near = dist / 1000;
  perspCam.far = dist * 100;
  orthoCam.zoom = 1;
  updateOrthoFrustum();
  camera.updateProjectionMatrix();
  controls.update();
}

function updateOrthoFrustum() {
  const { clientWidth: w, clientHeight: h } = canvas;
  const aspect = w / Math.max(h, 1);
  const half = state.radius * 1.15;
  orthoCam.left = -half * aspect; orthoCam.right = half * aspect;
  orthoCam.top = half; orthoCam.bottom = -half;
  orthoCam.near = -state.radius * 100; orthoCam.far = state.radius * 100;
  orthoCam.updateProjectionMatrix();
}

function setOrtho(on) {
  state.ortho = on;
  const from = camera;
  const to = on ? orthoCam : perspCam;
  if (from !== to) {
    to.position.copy(from.position);
    to.quaternion.copy(from.quaternion);
    if (on) {
      // Match the apparent size of the perspective view.
      const dist = from.position.distanceTo(controls.target);
      const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(perspCam.fov / 2));
      updateOrthoFrustum();
      orthoCam.zoom = (orthoCam.top - orthoCam.bottom) / visibleH;
    } else {
      const visibleH = (orthoCam.top - orthoCam.bottom) / orthoCam.zoom;
      const dist = visibleH / (2 * Math.tan(THREE.MathUtils.degToRad(perspCam.fov / 2)));
      const dir = from.position.clone().sub(controls.target).normalize();
      perspCam.position.copy(controls.target).addScaledVector(dir, dist);
    }
    to.updateProjectionMatrix();
    camera = to;
    controls.object = to;
    controls.update();
  }
  setToggle('projection', on);
}

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  renderer.setSize(w, h, false);
  perspCam.aspect = w / Math.max(h, 1);
  perspCam.updateProjectionMatrix();
  updateOrthoFrustum();
}
new ResizeObserver(resize).observe(canvas);

// Double-click a point on the model to orbit around it.
canvas.addEventListener('dblclick', (e) => {
  if (!state.model) return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(state.model, true).find((h) => h.object.isMesh);
  if (hit) {
    const delta = hit.point.clone().sub(controls.target);
    controls.target.add(delta);
    camera.position.add(delta);
    controls.update();
  }
});

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
resize();
updateGrid();
fitView('iso');
animate();

// ----------------------------------------------------------------- info panel
function updateInfo() {
  const s = computeStats(state.model);
  const f = state.file;
  const box = new THREE.Box3().setFromObject(state.model);
  const sz = box.getSize(new THREE.Vector3());
  // Report sizes in the file's own axes (scene Y is file Z when Z-up).
  const [x, y, z] = state.zUp ? [sz.x, sz.z, sz.y] : [sz.x, sz.y, sz.z];
  $('info-name').textContent = f.name;
  $('info-format').textContent = f.format;
  $('info-size').textContent = fmtBytes(f.size);
  $('info-objects').textContent = s.meshes.toLocaleString();
  $('info-tris').textContent = s.triangles.toLocaleString();
  $('info-verts').textContent = s.vertices.toLocaleString();
  $('info-x').textContent = fmtLen(x);
  $('info-y').textContent = fmtLen(y);
  $('info-z').textContent = fmtLen(z);
  $('info-area').textContent = `${fmtNum(s.area)} mm²`;
  $('info-volume').textContent = s.closed ? `${fmtNum(s.volume / 1000)} cm³` : `≈ ${fmtNum(s.volume / 1000)} cm³ (open mesh)`;
  $('info').classList.remove('hidden');
}
const fmtNum = (v) => (Math.abs(v) >= 100 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const fmtLen = (v) => `${fmtNum(v)} mm`;
const fmtBytes = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);

// -------------------------------------------------------------------- UI glue
function showLoading(text) { $('loading-text').textContent = text; $('loading').classList.remove('hidden'); }
function hideLoading() { $('loading').classList.add('hidden'); }
function setToggle(action, on) {
  const b = document.querySelector(`[data-action="${action}"]`);
  if (b) b.classList.toggle('on', on);
}

function screenshot() {
  renderer.render(scene, camera);
  const dataUrl = canvas.toDataURL('image/png');
  const base = state.file ? state.file.name.replace(/\.[^.]+$/, '') : 'cad-viewer';
  if (api) api.savePng(dataUrl, `${base}.png`);
  else {
    const a = document.createElement('a');
    a.href = dataUrl; a.download = `${base}.png`; a.click();
  }
}

function handleAction(action) {
  switch (action) {
    case 'fit': return fitView();
    case 'wireframe': state.wireframe = !state.wireframe; applyWireframe(); return setToggle('wireframe', state.wireframe);
    case 'edges':
      state.showEdges = !state.showEdges;
      if (state.showEdges) buildEdges(); else removeEdges();
      return setToggle('edges', state.showEdges);
    case 'grid':
      state.showGrid = !state.showGrid;
      if (grid) grid.visible = state.showGrid;
      axes.visible = state.showGrid;
      return setToggle('grid', state.showGrid);
    case 'projection': return setOrtho(!state.ortho);
    case 'zup': setZUp(!state.zUp); if (state.model) updateInfo(); return;
    case 'screenshot': return screenshot();
    default:
      if (action.startsWith('view-')) return fitView(action.slice(5));
  }
}

document.querySelectorAll('[data-action]').forEach((b) => b.addEventListener('click', () => handleAction(b.dataset.action)));
$('color').addEventListener('input', (e) => { state.color.set(e.target.value); applyColor(); });

async function openViaDialog() {
  if (api) return api.openDialog();
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.stl,.3mf,.obj';
  input.onchange = () => input.files[0] && openBrowserFile(input.files[0]);
  input.click();
}
$('btn-open').addEventListener('click', openViaDialog);
$('btn-open-2').addEventListener('click', openViaDialog);

async function openBrowserFile(file) {
  loadFile({ name: file.name, size: file.size, data: await file.arrayBuffer() });
}

// Drag and drop
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  const file = e.dataTransfer.files[0];
  if (file) openBrowserFile(file);
});

// Keyboard shortcuts when running in a browser (Electron uses the app menu).
if (!api) {
  const keys = { f: 'fit', w: 'wireframe', e: 'edges', g: 'grid', p: 'projection', 0: 'view-iso', 1: 'view-front', 2: 'view-back', 3: 'view-left', 4: 'view-right', 5: 'view-top', 6: 'view-bottom' };
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
    const a = keys[e.key.toLowerCase()];
    if (a) handleAction(a);
  });
}

if (api) {
  api.onFileOpened((file) => loadFile(file));
  api.onMenu(handleAction);
}

// Exposed for automated tests.
window.__viewer = { loadFile, state, handleAction };
