export const phi = (1 + Math.sqrt(5)) / 2;
export const add = (a, b) => a.map((value, i) => value + b[i]);
export const sub = (a, b) => a.map((value, i) => value - b[i]);
export const scale = (a, factor) => a.map(value => value * factor);
export const dot = (a, b) => a.reduce((total, value, i) => total + value * b[i], 0);
export const cross = ([x, y, z], [a, b, c]) => [y*c - z*b, z*a - x*c, x*b - y*a];
export const norm = a => Math.hypot(...a);
const unit = a => scale(a, 1 / norm(a));
export const mean = points => scale(points.reduce(add), 1 / points.length);
const EPS = 1e-7;
const signs = [-1, 1];

function hull(vertices) {
  const planes = new Map();
  for (let i = 0; i < vertices.length - 2; i++) {
    for (let j = i + 1; j < vertices.length - 1; j++) {
      for (let k = j + 1; k < vertices.length; k++) {
        const axis = cross(sub(vertices[j], vertices[i]), sub(vertices[k], vertices[i]));
        if (norm(axis) < EPS) continue;
        let normal = unit(axis);
        const offsets = vertices.map(point => dot(sub(point, vertices[i]), normal));
        const positive = offsets.some(value => value > EPS);
        if (positive && offsets.some(value => value < -EPS)) continue;
        if (positive) normal = scale(normal, -1);
        const indices = offsets.flatMap((value, index) => Math.abs(value) < EPS ? [index] : []);
        const key = indices.join(',');
        if (planes.has(key)) continue;
        const center = mean(indices.map(index => vertices[index]));
        const u = unit(sub(vertices[indices[0]], center));
        const v = cross(normal, u);
        const angle = index => {
          const point = sub(vertices[index], center);
          return Math.atan2(dot(point, v), dot(point, u));
        };
        indices.sort((a, b) => angle(a) - angle(b));
        planes.set(key, { indices, center, normal, neighbors: [] });
      }
    }
  }
  const faces = [...planes.values()];
  const edges = new Map();
  faces.forEach((face, id) => face.indices.forEach((a, i) => {
    const b = face.indices[(i + 1) % face.indices.length];
    const key = [a, b].sort((m, n) => m - n).join(',');
    const previous = edges.get(key);
    if (!previous) {
      edges.set(key, { a, b, face: id });
      return;
    }
    face.neighbors.push({ child: previous.face, a, b });
    faces[previous.face].neighbors.push({ child: id, a, b });
  }));
  return { vertices, faces, edges: [...edges.values()] };
}

export const rectangleVertices = [
  signs.flatMap(y => signs.map(z => [0, y, z * phi])),
  signs.flatMap(x => signs.map(y => [x, y * phi, 0])),
  signs.flatMap(z => signs.map(x => [x * phi, 0, z])),
].map(([a,b,c,d]) => [a,b,d,c]);
const ico = hull(rectangleVertices.flat());
// Scale the polar dual so each icosahedron vertex touches a dodecahedron face center.
const firstFace = ico.faces[0];
const icoCorner = ico.vertices[firstFace.indices[0]];
const dualScale = dot(icoCorner,icoCorner) / dot(icoCorner,firstFace.center);
const dodeca = hull(ico.faces.map(face => scale(face.center,dualScale)));
const cube = hull(signs.flatMap(x => signs.flatMap(y => signs.map(z => [x,y,z]))));
const tetra = hull([[1,1,1], [1,-1,-1], [-1,1,-1], [-1,-1,1]]);
const octa = hull([[1,0,0], [-1,0,0], [0,1,0], [0,-1,0], [0,0,1], [0,0,-1]]);
export const solids = [
  { id:'tetra', name:'Tetrahedron', mesh:tetra, shape:'Triangle', meeting:3, rotations:12, dual:'tetra', note:'Its four triangular faces make it the simplest Platonic solid. It is also its own dual.' },
  { id:'cube', name:'Cube', mesh:cube, shape:'Square', meeting:3, rotations:24, dual:'octa', note:'The only Platonic solid with square faces. Join the centers of neighboring faces to get an octahedron.' },
  { id:'octa', name:'Octahedron', mesh:octa, shape:'Triangle', meeting:4, rotations:24, dual:'cube', note:'Picture two square-based pyramids joined at their bases. Its six vertices correspond to the six faces of a cube.' },
  { id:'dodeca', name:'Dodecahedron', mesh:dodeca, shape:'Pentagon', meeting:3, rotations:60, dual:'ico', note:'The only Platonic solid with pentagonal faces. Its twelve face centers point toward the twelve vertices of its dual, the icosahedron.' },
  { id:'ico', name:'Icosahedron', mesh:ico, shape:'Triangle', meeting:5, rotations:60, dual:'dodeca', note:'Five triangles meet at each vertex. The twelve vertices fall into three mutually perpendicular golden rectangles.' }
].map(solid => ({
  ...solid,
  faces:solid.mesh.faces.length,
  edges:solid.mesh.edges.length,
  vertices:solid.mesh.vertices.length
}));
export const byId = id => solids.find(solid => solid.id === id);

const identity = point => point;
function hinge(mesh, parent, { a, b, child }) {
  const pivot = mesh.vertices[a];
  const axis = unit(sub(mesh.vertices[b], pivot));
  const from = mesh.faces[child].normal;
  const to = mesh.faces[parent].normal;
  const angle = Math.atan2(dot(axis, cross(from, to)), dot(from, to));
  return { child, parent, a, b, axis, pivot, angle };
}

function rotateHinge(joint, amount, applyParent) {
  const { axis, pivot, angle } = joint;
  const cosine = Math.cos(amount * angle);
  const sine = Math.sin(amount * angle);
  return point => {
    const relative = sub(point, pivot);
    const turned = add(add(scale(relative, cosine), scale(cross(axis, relative), sine)),
      scale(axis, dot(axis, relative) * (1 - cosine)));
    return applyParent(add(turned, pivot));
  };
}

const side = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
function intersectionArea(subject, clip) {
  let polygon = subject;
  for (let i = 0; i < clip.length && polygon.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    polygon = polygon.flatMap((end, j) => {
      const start = polygon[(j + polygon.length - 1) % polygon.length];
      const from = side(a,b,start), to = side(a,b,end);
      const endpoint = to >= -EPS ? [end] : [];
      if ((from >= -EPS) === (to >= -EPS)) return endpoint;
      const crossing = add(start, scale(sub(end,start), from / (from - to)));
      return [crossing, ...endpoint];
    });
  }
  return Math.abs(polygon.reduce((total, p, i) => total + side([0,0],p,polygon[(i+1)%polygon.length]), 0)) / 2;
}

export function makeNet(mesh) {
  const rootFace = mesh.faces[0];
  const [a,b] = rootFace.indices.map(index => mesh.vertices[index]);
  const x = unit(sub(b,a));
  const normal = rootFace.normal;
  const y = cross(normal,x);
  const orient = point => [dot(point,x), dot(point,y), dot(point,normal)];
  const project = point => orient(point).slice(0,2);
  const mapFace = (id, transform) => mesh.faces[id].indices.map(index => project(transform(mesh.vertices[index])));
  const placed = new Map([[0, { flat:mapFace(0,identity), transform:identity }]]);
  const joints = [];
  function grow() {
    if (placed.size === mesh.faces.length) return true;
    const candidates = [];
    for (const [parent, placement] of placed) {
      for (const relation of mesh.faces[parent].neighbors) {
        if (placed.has(relation.child)) continue;
        const joint = hinge(mesh,parent,relation);
        const transform = rotateHinge(joint,1,placement.transform);
        const flat = mapFace(joint.child,transform);
        if ([...placed.values()].some(other => intersectionArea(flat,other.flat) > EPS)) continue;
        candidates.push({ joint, flat, transform, score:norm(sub(mean(flat),project(rootFace.center))) });
      }
    }
    candidates.sort((a,b) => a.score - b.score);
    for (const option of candidates) {
      placed.set(option.joint.child,option);
      joints.push(option.joint);
      if (grow()) return true;
      joints.pop();
      placed.delete(option.joint.child);
    }
    return false;
  }
  if (!grow()) throw new Error('A non-overlapping net could not be constructed');
  const points = [...placed.values()].flatMap(face => face.flat);
  const bounds = [0,1].map(i => [Math.min(...points.map(p=>p[i])), Math.max(...points.map(p=>p[i]))]);
  const center = bounds.map(([min,max]) => (min + max) / 2).concat(dot(rootFace.center,normal));
  return { joints, orient, center, bounds, points };
}

export function foldedFaces(mesh, net, amount) {
  const transforms = [identity];
  for (const joint of net.joints) {
    transforms[joint.child] = rotateHinge(joint,amount,transforms[joint.parent]);
  }
  return mesh.faces.map((face,i) => face.indices.map(index => net.orient(transforms[i](mesh.vertices[index]))));
}
