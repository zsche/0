import { scale, sub, norm, cross, dot, mean, foldedFaces, rectangleVertices } from './psolids-geometry.js';

const entry = point => point;
export const standardView = { x:.47, y:-.53, z:-.10 };
export const xrayView = { x:.48, y:-.55, z:.13 };
export const rectangleColors = ['#ff907d','#ffd479','#80e2ed'];

function projection({x,y,z}) {
  const cx = Math.cos(x), sx = Math.sin(x);
  const cy = Math.cos(y), sy = Math.sin(y);
  const cz = Math.cos(z), sz = Math.sin(z);
  return ([a,b,c]) => {
    const u = cy*a + sy*c, v = -sy*a + cy*c;
    const h = cx*b - sx*v;
    return [cz*u - sz*h, sz*u + cz*h, sx*b + cx*v];
  };
}

function prepare(canvas, small) {
  const bounds = canvas.getBoundingClientRect();
  const width = bounds.width, height = bounds.height;
  if (!width || !height) return null;
  const pixelRatio = small ? 2 : Math.min(globalThis.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * pixelRatio), pixelHeight = Math.round(height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
  ctx.clearRect(0,0,width,height);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return {ctx,width,height};
}

function trace(ctx, path, closed = true) {
  ctx.beginPath();
  path.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
  if (closed) ctx.closePath();
}

function line(ctx, path, color, width = 1, dash = []) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  trace(ctx,path,false);
  ctx.stroke();
  ctx.setLineDash([]);
}

function point(ctx, [x,y], radius, fill, ring) {
  ctx.beginPath();
  ctx.arc(x,y,radius,0,Math.PI*2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (ring) {
    ctx.strokeStyle = ring;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function guides(ctx,width,height) {
  const x = width/2, y = height/2, radius = Math.min(width,height) * .43;
  for (const factor of [.73,1]) {
    ctx.beginPath();
    ctx.arc(x,y,radius*factor,0,Math.PI*2);
    ctx.strokeStyle = '#5c80684a';
    ctx.lineWidth = 1;
    ctx.setLineDash([2,5]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  line(ctx,[[x-radius-5,y],[x+radius+5,y]],'#5578616e',1,[4,5]);
  line(ctx,[[x,y-radius-5],[x,y+radius+5]],'#5578616e',1,[4,5]);
  for (const [i,j] of [[0,-1],[0,1],[-1,0],[1,0]]) {
    const center = [x + i*radius,y + j*radius];
    line(ctx,[[center[0]-3,center[1]],[center[0]+3,center[1]]],'#739076');
    line(ctx,[[center[0],center[1]-3],[center[0],center[1]+3]],'#739076');
  }
}

const lighting = [-.34,.64,.70];

export function drawSolid(canvas, mesh, options = {}) {
  const { net, amount = 0, camera = standardView, small = false, blueprint = false, selected = false } = options;
  const surface = prepare(canvas,small);
  if (!surface) return;
  const { ctx,width,height } = surface;
  if (blueprint) guides(ctx,width,height);

  const rotate = projection(camera);
  const orient = net?.orient ?? entry;
  const faces = net ? foldedFaces(mesh,net,amount) : mesh.faces.map(face => face.indices.map(index => mesh.vertices[index]));
  const radius = Math.max(...mesh.vertices.map(norm));
  const target = net ? scale(net.center,amount) : [0,0,0];
  const flatExtent = net ? net.bounds.map(([min,max]) => (max-min) / 2) : [];
  const frame = Math.min(height*.35,width*.38);
  const closedScale = (small ? Math.min(height,width)*.41 : frame) / radius;
  const flatScale = net ? Math.min(width*.44/flatExtent[0],height*.39/flatExtent[1]) : closedScale;
  const zoom = closedScale + (flatScale - closedScale) * amount;
  const project = point => [width/2 + point[0]*zoom,height/2 - point[1]*zoom,point[2]];
  const entries = faces.map((face,index) => {
    const cameraPoints = face.map(point => rotate(sub(point,target)));
    const normal = cross(sub(cameraPoints[1],cameraPoints[0]),sub(cameraPoints[2],cameraPoints[0]));
    return { index, points:cameraPoints.map(project), normal:scale(normal,1/norm(normal)), depth:mean(cameraPoints)[2] };
  });
  entries.sort((a,b) => a.depth - b.depth);
  const visible = entries.filter(face => face.normal[2] > -1e-8);
  if (small) {
    for (const edge of mesh.edges) {
      const points = [edge.a,edge.b].map(i => project(rotate(orient(mesh.vertices[i]))));
      line(ctx,points,selected ? '#badc8590' : '#91ad9875',.9);
    }
  }
  if (blueprint && amount < .16) {
    for (const edge of mesh.edges) {
      const points = [edge.a,edge.b].map(i => project(rotate(orient(mesh.vertices[i]))));
      line(ctx,points,'#a1c78435',1,[2,4]);
    }
  }
  const shown = amount > .006 ? entries : visible;
  for (const face of shown) {
    const strength = Math.max(0,dot(face.normal,lighting));
    const hue = 119 - Math.round(strength*37);
    trace(ctx,face.points);
    ctx.fillStyle = small ? (selected ? '#36552fbb' : '#25352cd9') :
      `hsl(${hue} ${29+strength*16}% ${17+strength*24}%)`;
    ctx.fill();
    ctx.lineWidth = small ? 1 : 1.6;
    ctx.strokeStyle = small ? (selected ? '#d6f69e' : '#a7beb0') : strength > .59 ? '#e1f9a9' : '#adc983';
    ctx.stroke();
  }
  if (!small) {
    const points = new Map();
    for (const face of shown) {
      for (const corner of face.points) {
        const key = corner.slice(0,2).map(value => value.toFixed(3)).join(',');
        points.set(key,corner);
      }
    }
    for (const corner of points.values()) point(ctx,corner,amount > .98 ? 2 : 2.65,'#e4f7b9','#476138');
  }
  if (net && amount > .995) {
    for (const joint of net.joints) {
      const offsets = [joint.a,joint.b].map(index => mesh.faces[joint.parent].indices.indexOf(index));
      const points = offsets.map(i => project(rotate(sub(faces[joint.parent][i],target))));
      line(ctx,points,'#2f4a2a',2.5);
      line(ctx,points,'#dff5b5',1.25,[4,3]);
    }
  }
}

export function drawXray(canvas, ico, dodeca, camera, layers) {
  const surface = prepare(canvas,false);
  if (!surface) return;
  const { ctx,width,height } = surface;
  guides(ctx,width,height);
  const rotate = projection(camera);
  const zoom = Math.min(width,height) * .371 / Math.max(...dodeca.vertices.map(norm));
  const project = p => {
    const [x,y,z] = rotate(p);
    return [width/2+x*zoom,height/2-y*zoom,z];
  };
  const rects = rectangleVertices.map((vertices,i) => ({i,points:vertices.map(project)}))
    .filter(({i}) => layers.has(['yz','xy','xz'][i]));
  if (layers.has('dodeca')) {
    const vertices = dodeca.vertices.map(project);
    for (const edge of dodeca.edges) line(ctx,[vertices[edge.a],vertices[edge.b]],'#a4b7c59c',1,[4,3]);
  }
  for (const {i,points} of rects) {
    ctx.fillStyle = rectangleColors[i] + '37';
    trace(ctx,points);
    ctx.fill();
  }
  if (layers.has('ico')) {
    const vertices = ico.vertices.map(project);
    for (const edge of ico.edges) {
      const path = [vertices[edge.a],vertices[edge.b]];
      line(ctx,path,mean(path)[2] > 0 ? '#e0f8abd9' : '#b5d98b70',1.25);
    }
    for (const vertex of vertices) point(ctx,vertex,2.5,'#e5fbbc');
  }
  for (const {i,points} of rects) {
    const color = rectangleColors[i];
    line(ctx,[...points,points[0]],color,2);
    for (const vertex of points) point(ctx,vertex,3.1,color,'#141d15');
  }
}
