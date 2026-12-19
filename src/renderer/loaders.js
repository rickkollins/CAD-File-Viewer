import * as THREE from 'three';

/**
 * Parse a model file into a THREE.Object3D.
 * @param {string} name file name (the extension selects the parser)
 * @param {ArrayBuffer} data raw file bytes
 */
export function parseFile(name, data, { STLLoader, ThreeMFLoader, OBJLoader }) {
  const ext = name.split('.').pop().toLowerCase();
  switch (ext) {
    case 'stl': {
      const geometry = new STLLoader().parse(data);
      if (!geometry.attributes.position || geometry.attributes.position.count === 0) {
        throw new Error('The STL file contains no triangles.');
      }
      const isBinary = !looksLikeAsciiStl(data);
      return {
        object: new THREE.Mesh(geometry),
        format: isBinary ? 'STL (binary)' : 'STL (ASCII)',
        defaultZUp: true,
        keepColors: false,
      };
    }
    case '3mf': {
      const group = new ThreeMFLoader().parse(data);
      if (!hasMesh(group)) throw new Error('The 3MF file contains no mesh objects.');
      return { object: group, format: '3MF', defaultZUp: true, keepColors: true };
    }
    case 'obj': {
      const text = new TextDecoder().decode(data);
      const group = new OBJLoader().parse(text);
      // OBJLoader returns line/point objects for some files; keep only meshes.
      group.traverse((o) => { if (o.isLineSegments || o.isPoints) o.visible = false; });
      if (!hasMesh(group)) throw new Error('The OBJ file contains no faces.');
      return { object: group, format: 'OBJ', defaultZUp: false, keepColors: false };
    }
    default:
      throw new Error(`Unsupported file type ".${ext}". Supported: .stl, .3mf, .obj`);
  }
}

function looksLikeAsciiStl(data) {
  const bytes = new Uint8Array(data);
  if (bytes.length >= 84) {
    // Binary STL: 80-byte header, uint32 triangle count, 50 bytes per triangle.
    const count = new DataView(data).getUint32(80, true);
    if (84 + count * 50 === bytes.length) return false;
  }
  const head = new TextDecoder().decode(bytes.subarray(0, 512)).trimStart().toLowerCase();
  return head.startsWith('solid') && head.includes('facet');
}

function hasMesh(root) {
  let found = false;
  root.traverse((o) => { if (o.isMesh && o.geometry.attributes.position?.count) found = true; });
  return found;
}

/** Triangle and vertex counts, surface area, volume and whether the mesh is closed. */
export function computeStats(root) {
  let triangles = 0, vertices = 0, meshes = 0, area = 0, volume = 0;
  let boundaryEdges = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), cross = new THREE.Vector3();
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();

  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    meshes++;
    const g = o.geometry;
    const pos = g.attributes.position;
    const index = g.index;
    const triCount = index ? index.count / 3 : pos.count / 3;
    triangles += triCount;
    // Matrix relative to the model root, so file units are preserved.
    const m = o.matrixWorld.clone().premultiply(rootInv);

    // Weld coincident vertices to count unique vertices and find open edges.
    const keyOf = new Map();
    const vertKey = (i) => {
      const k = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
      let id = keyOf.get(k);
      if (id === undefined) { id = keyOf.size; keyOf.set(k, id); }
      return id;
    };
    let meshVolume = 0;
    const edgeCount = new Map();
    const addEdge = (p, q) => {
      const k = p < q ? p * 4294967296 + q : q * 4294967296 + p;
      edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
    };

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(m);
      b.fromBufferAttribute(pos, i1).applyMatrix4(m);
      c.fromBufferAttribute(pos, i2).applyMatrix4(m);
      ab.subVectors(b, a); ac.subVectors(c, a);
      cross.crossVectors(ab, ac);
      area += cross.length() / 2;
      meshVolume += a.dot(cross.crossVectors(b, c)) / 6;
      const k0 = vertKey(i0), k1 = vertKey(i1), k2 = vertKey(i2);
      addEdge(k0, k1); addEdge(k1, k2); addEdge(k2, k0);
    }
    volume += Math.abs(meshVolume);
    vertices += keyOf.size;
    for (const n of edgeCount.values()) if (n === 1) boundaryEdges++;
  });

  return { meshes, triangles, vertices, area, volume, closed: boundaryEdges === 0 };
}
