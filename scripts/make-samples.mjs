// Generates small sample models in samples/ (used for manual and automated tests).
import fs from 'fs';
import { zipSync, strToU8 } from 'fflate';

const W = 20, D = 30, H = 10; // box size in mm (X, Y, Z) -> volume 6000 mm³
const V = [[0,0,0],[W,0,0],[W,D,0],[0,D,0],[0,0,H],[W,0,H],[W,D,H],[0,D,H]];
// Outward-facing triangles (counter-clockwise seen from outside), 1-based in OBJ.
const F = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];

const normal = (t) => {
  const [a, b, c] = t.map((i) => V[i]);
  const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
  const n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]];
  const l = Math.hypot(...n);
  return n.map((x) => x / l);
};

fs.mkdirSync('samples', { recursive: true });

// ASCII STL
let ascii = 'solid box\n';
for (const t of F) {
  ascii += ` facet normal ${normal(t).join(' ')}\n  outer loop\n`;
  for (const i of t) ascii += `   vertex ${V[i].join(' ')}\n`;
  ascii += '  endloop\n endfacet\n';
}
fs.writeFileSync('samples/box-ascii.stl', ascii + 'endsolid box\n');

// Binary STL
const buf = Buffer.alloc(84 + F.length * 50);
buf.write('CAD File Viewer sample', 0);
buf.writeUInt32LE(F.length, 80);
F.forEach((t, k) => {
  let o = 84 + k * 50;
  for (const x of [...normal(t), ...t.flatMap((i) => V[i])]) { buf.writeFloatLE(x, o); o += 4; }
});
fs.writeFileSync('samples/box-binary.stl', buf);

// OBJ (Y-up convention: swap Y and Z)
let obj = '# CAD File Viewer sample\no box\n';
for (const [x, y, z] of V) obj += `v ${x} ${z} ${-y}\n`;
for (const t of F) obj += `f ${t.map((i) => i + 1).join(' ')}\n`;
fs.writeFileSync('samples/box.obj', obj);

// 3MF with an orange colour
const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <resources>
  <basematerials id="1"><base name="Orange" displaycolor="#E8792BFF" /></basematerials>
  <object id="2" type="model" pid="1" pindex="0">
   <mesh>
    <vertices>
${V.map(([x, y, z]) => `     <vertex x="${x}" y="${y}" z="${z}" />`).join('\n')}
    </vertices>
    <triangles>
${F.map(([a, b, c]) => `     <triangle v1="${a}" v2="${b}" v3="${c}" />`).join('\n')}
    </triangles>
   </mesh>
  </object>
 </resources>
 <build><item objectid="2" /></build>
</model>`;
const zip = zipSync({
  '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
  '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
  '3D/3dmodel.model': strToU8(model),
});
fs.writeFileSync('samples/box.3mf', zip);
console.log('Wrote', fs.readdirSync('samples').join(', '));
