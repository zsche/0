import { byId, solids, makeNet } from './psolids-geometry.js';
import { drawSolid, drawXray, standardView, xrayView } from './psolids-render.js';

const get = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const blankCamera = {x:0,y:0,z:0};
const readButton = (button, pressed) => button.setAttribute('aria-pressed', String(pressed));

function watch(canvas, draw) {
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
}

function rotateCanvas(canvas, approach) {
  let gesture = null;
  canvas.addEventListener('pointerdown', event => {
    if (gesture || (event.pointerType === 'mouse' && event.button !== 0)) return;
    gesture = { id:event.pointerId, x:event.clientX, y:event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    approach((event.clientX - gesture.x)*.009,(event.clientY - gesture.y)*.009);
    gesture.x = event.clientX;
    gesture.y = event.clientY;
  });
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(name,event => {
      if (gesture?.id === event.pointerId) gesture = null;
    });
  }
  canvas.addEventListener('keydown', event => {
    const moves = { ArrowLeft:[-.13,0],ArrowRight:[.13,0],ArrowUp:[0,-.13],ArrowDown:[0,.13] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    approach(...move);
  });
}

function turn(camera, dx, dy) {
  camera.y = (camera.y + dx) % (2*Math.PI);
  camera.x = (camera.x + dy) % (2*Math.PI);
}

const solidButtons = new Map();
const netCache = new Map();
const explore = { solid:byId('dodeca'), amount:0, drag:{...blankCamera}, animation:0 };
const mainCanvas = get('main-model');
const slider = get('fold-slider');

function displayExplore() {
  const { solid, amount, drag } = explore;
  const camera = {
    x:standardView.x*(1-amount) + drag.x,
    y:standardView.y*(1-amount) + drag.y,
    z:standardView.z*(1-amount) + drag.z
  };
  drawSolid(mainCanvas,solid.mesh,{ net:netCache.get(solid.id), amount, camera, blueprint:true });
}

function updateFold() {
  const percentage = Math.round(explore.amount*100);
  slider.value = String(percentage);
  const reading = percentage + '% unfolded';
  slider.setAttribute('aria-valuetext',reading);
  get('fold-reading').textContent = reading;
  get('fold-state').textContent = percentage === 100 ? 'FLAT NET' : percentage === 0 ? '3D MODEL' : 'FOLDING NET';
  get('drag-tip').textContent = percentage === 100 ? 'Dashed lines mark hinges' : 'Drag to rotate';
  readButton(get('show-solid'),percentage === 0);
  readButton(get('show-net'),percentage === 100);
  displayExplore();
}

function animateFold(target) {
  cancelAnimationFrame(explore.animation);
  const initial = explore.amount;
  explore.drag = {...blankCamera};
  if (reducedMotion.matches || initial === target) {
    explore.amount = target;
    updateFold();
    return;
  }
  const start = performance.now();
  function tick(now) {
    const time = Math.min(1,(now-start)/650);
    explore.amount = initial + (target-initial) * (time*time*(3-2*time));
    updateFold();
    if (time < 1) explore.animation = requestAnimationFrame(tick);
  }
  explore.animation = requestAnimationFrame(tick);
}

function propertyRow([name,value]) {
  const row = document.createElement('div');
  const title = document.createElement('dt');
  const data = document.createElement('dd');
  title.textContent = name;
  data.textContent = value;
  row.append(title,data);
  return row;
}

function chooseSolid(solid) {
  cancelAnimationFrame(explore.animation);
  explore.solid = solid;
  explore.drag = {...blankCamera};
  if (!netCache.has(solid.id)) netCache.set(solid.id,makeNet(solid.mesh));
  get('solid-title').textContent = solid.name;
  get('stats').replaceChildren(...[
    ['Faces',solid.faces],['Edges',solid.edges],['Vertices',solid.vertices],
    ['Face shape',solid.shape],['Faces per vertex',solid.meeting],['Rotations',solid.rotations]
  ].map(propertyRow));
  get('euler-reading').textContent = `${solid.vertices} − ${solid.edges} + ${solid.faces} = 2`;
  get('solid-note').textContent = solid.note;
  const dualLink = get('dual-link');
  const usesXray = ['ico','dodeca'].includes(solid.id);
  dualLink.href = usesXray ? '#xray' : '#compare';
  dualLink.textContent = usesXray ? 'See the two solids in X-ray' : 'Compare with its dual';
  mainCanvas.setAttribute('aria-label',solid.name + ' model. Drag or use arrow keys to rotate.');
  for (const [id,{button,canvas}] of solidButtons) {
    const selected = id === solid.id;
    readButton(button,selected);
    drawSolid(canvas,byId(id).mesh,{ small:true, selected });
  }
  updateFold();
}

for (const solid of solids) {
  const button = document.createElement('button');
  button.className = 'solid-button';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  const label = document.createElement('span');
  const name = document.createElement('strong');
  const shortName = document.createElement('strong');
  const count = document.createElement('small');
  name.textContent = solid.name;
  name.className = 'solid-full';
  shortName.textContent = solid.name.split('hedron')[0];
  shortName.className = 'solid-short';
  button.setAttribute('aria-label', solid.name + ', ' + solid.faces + ' faces');
  count.textContent = solid.faces + ' faces';
  label.append(name,shortName,count);
  button.append(canvas,label);
  button.addEventListener('click',() => chooseSolid(solid));
  get('solid-list').append(button);
  solidButtons.set(solid.id,{button,canvas});
  watch(canvas,() => drawSolid(canvas,solid.mesh,{small:true,selected:explore.solid === solid}));
}
drawSolid(get('logo'),byId('dodeca').mesh,{small:true,selected:true});
watch(mainCanvas,displayExplore);
rotateCanvas(mainCanvas,(dx,dy) => {
  turn(explore.drag,dx,dy);
  displayExplore();
});
get('show-solid').addEventListener('click',() => animateFold(0));
get('show-net').addEventListener('click',() => animateFold(1));
get('reset-main').addEventListener('click',() => {
  explore.drag = {...blankCamera};
  displayExplore();
});
slider.addEventListener('input',() => {
  cancelAnimationFrame(explore.animation);
  explore.amount = Number(slider.value)/100;
  explore.drag = {...blankCamera};
  updateFold();
});
chooseSolid(explore.solid);

const xrayCanvas = get('xray-model');
let xrayCamera = {...xrayView};
let viewedAxis = '';
const axes = Array.from(get('axes').querySelectorAll('button'));
const layerInputs = Array.from(get('layers').querySelectorAll('input'));
const axisCameras = {
  x:{ x:0,y:-Math.PI/2,z:0 },
  y:{ x:Math.PI/2,y:0,z:0 },
  z:blankCamera
};

function displayXray() {
  const layers = new Set(layerInputs.filter(input => input.checked).map(input => input.value));
  drawXray(xrayCanvas,byId('ico').mesh,byId('dodeca').mesh,xrayCamera,layers);
  for (const button of axes) readButton(button,button.dataset.axis === viewedAxis);
}
watch(xrayCanvas,displayXray);
rotateCanvas(xrayCanvas,(dx,dy) => {
  viewedAxis = '';
  turn(xrayCamera,dx,dy);
  displayXray();
});
get('reset-xray').addEventListener('click',() => {
  viewedAxis = '';
  xrayCamera = {...xrayView};
  displayXray();
});
for (const input of layerInputs) input.addEventListener('change',displayXray);
for (const button of axes) button.addEventListener('click',() => {
  viewedAxis = button.dataset.axis;
  xrayCamera = {...axisCameras[viewedAxis]};
  displayXray();
});

const comparisons = ['a','b'].map(letter => ({
  canvas:get('compare-model-' + letter), picker:get('compare-' + letter),
  title:get('compare-title-' + letter), camera:{...standardView}
}));
const comparisonRows = [
  ['Faces',solid => solid.faces],['Edges',solid => solid.edges],['Vertices',solid => solid.vertices],
  ['Face shape',solid => solid.shape],['Faces per vertex',solid => solid.meeting],
  ['Rotational symmetries',solid => solid.rotations],
  ['Total symmetries',solid => solid.rotations*2],
  ['Dual solid',solid => byId(solid.dual).name]
];

function drawComparison({canvas,picker,camera}) {
  drawSolid(canvas,byId(picker.value).mesh,{camera});
}

function refreshComparison() {
  const selection = comparisons.map(item => {
    const solid = byId(item.picker.value);
    item.title.textContent = solid.name;
    item.canvas.setAttribute('aria-label',solid.name + ' model. Drag or use arrow keys to rotate.');
    drawComparison(item);
    return solid;
  });
  get('compare-rows').replaceChildren(...comparisonRows.map(([label,value]) => {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.append(heading);
    for (const solid of selection) {
      const cell = row.insertCell();
      cell.textContent = value(solid);
    }
    return row;
  }));
}

comparisons.forEach((item,index) => {
  item.picker.replaceChildren(...solids.map(solid => new Option(solid.name,solid.id)));
  item.picker.value = ['dodeca','ico'][index];
  item.picker.addEventListener('change',refreshComparison);
  watch(item.canvas,() => drawComparison(item));
  rotateCanvas(item.canvas,(dx,dy) => {
    turn(item.camera,dx,dy);
    drawComparison(item);
  });
});
get('compare-dual').addEventListener('click',() => {
  comparisons[1].picker.value = byId(comparisons[0].picker.value).dual;
  refreshComparison();
});
refreshComparison();

const auditCanvas = get('audit-view');
const audit = { mode:'identify', round:null, score:0, attempted:0, camera:{...standardView} };
try {
  const saved = JSON.parse(localStorage.getItem('curt-geometry-audit') ?? 'null');
  if (saved && Number.isSafeInteger(saved.attempted) && Number.isSafeInteger(saved.score) &&
      saved.score >= 0 && saved.attempted >= saved.score) {
    audit.score = saved.score;
    audit.attempted = saved.attempted;
  }
} catch { /* Practice remains available when storage is disabled. */ }

const clues = [
  {get:s=>s.faces, text:n=>`It has ${n} faces.`, label:'face count'},
  {get:s=>s.edges, text:n=>`It has ${n} edges.`, label:'edge count'},
  {get:s=>s.vertices, text:n=>`It has ${n} vertices.`, label:'vertex count'},
  {get:s=>s.shape, text:n=>`Every face is a regular ${n.toLowerCase()}.`, label:'face shape'},
  {get:s=>s.meeting, text:n=>`${n} faces meet at each vertex.`, label:'faces per vertex'},
  {get:s=>s.rotations, text:n=>`It has ${n} rotational symmetries.`, label:'rotation count'}
];

const pick = items => items[Math.floor(Math.random()*items.length)];
function shuffle(items) {
  const result = [...items];
  for (let i=result.length-1; i>0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
}

function drawAudit() {
  if (!audit.round) return;
  drawSolid(auditCanvas,audit.round.solid.mesh,{camera:audit.camera});
}

function updateScore() {
  get('score').textContent = `${audit.score} / ${audit.attempted} correct`;
}

function finishAudit(guess, pressed) {
  if (audit.round.done) return;
  const { solid, expected, fact } = audit.round;
  audit.round.done = true;
  audit.attempted++;
  const right = guess === expected;
  if (right) audit.score++;
  updateScore();
  try {
    localStorage.setItem('curt-geometry-audit',JSON.stringify({score:audit.score,attempted:audit.attempted}));
  } catch { /* The session score is still available. */ }

  for (const answer of get('answers').querySelectorAll('button')) {
    answer.disabled = true;
    if (answer.dataset.answer === expected) answer.classList.add('correct');
  }
  if (!right) pressed.classList.add('wrong');
  const detail = fact ? fact.text(fact.get(solid)) :
    `The ${solid.name.toLowerCase()} has ${solid.faces} faces, ${solid.edges} edges, and ${solid.vertices} vertices.`;
  get('feedback').textContent = `${right ? 'Correct.' : 'The answer is ' + get('answers').querySelector('.correct').textContent + '.'} ${detail}`;
  get('audit-cover').hidden = true;
  auditCanvas.hidden = false;
  auditCanvas.setAttribute('aria-label',solid.name + ' model. Drag or use arrow keys to rotate.');
  get('audit-caption').textContent = solid.name;
  get('next-round').hidden = false;
  drawAudit();
}

function nextAudit(focus = false) {
  const previous = audit.round;
  const solid = pick(solids.filter(item=>item !== previous?.solid));
  audit.camera = {...standardView};
  const identify = audit.mode === 'identify';
  let statements, expected, fact;
  if (identify) {
    const pairs = clues.flatMap((first,index) => clues.slice(index+1).map(second => [first,second]));
    const unique = pairs.filter(pair => solids.every(other => other === solid || pair.some(clue => clue.get(other) !== clue.get(solid))));
    const signature = pair => pair.map(item=>item.label).join();
    const selection = pick(unique.filter(pair=>signature(pair)!==previous?.signature));
    statements = selection.map(clue => clue.text(clue.get(solid)));
    audit.round = {solid, expected:solid.id, signature:signature(selection)};
  } else {
    fact = pick(clues.filter(clue=>clue !== previous?.fact));
    const valid = Math.random() >= .5;
    const actual = fact.get(solid);
    const different = [...new Set(solids.map(fact.get))].filter(value=>value !== actual);
    statements = [fact.text(valid ? actual : pick(different))];
    expected = valid ? 'true' : 'false';
    audit.round = {solid, expected, fact};
  }
  const prompt = get('game-prompt');
  prompt.textContent = identify ? 'Which solid matches both clues?' : `Does this claim fit a ${solid.name.toLowerCase()}?`;
  get('clues').replaceChildren(...statements.map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  const choices = identify ? shuffle(solids).map(item=>[item.id,item.name]) : [['true','True'],['false','False']];
  get('answers').replaceChildren(...choices.map(([key,label]) => {
    const button = document.createElement('button');
    button.className = 'secondary';
    button.textContent = label;
    button.dataset.answer = key;
    button.addEventListener('click',()=>finishAudit(key,button));
    return button;
  }));
  get('next-round').hidden = true;
  get('audit-cover').hidden = false;
  auditCanvas.hidden = true;
  get('feedback').textContent = '';
  get('audit-caption').textContent = identify ? 'Use the clues to identify the solid.' : 'Check the claim against the solid’s properties.';
  if (focus) prompt.focus();
}

function changeAudit(mode) {
  if (mode === audit.mode) return;
  audit.mode = mode;
  readButton(get('identify-mode'),mode === 'identify');
  readButton(get('verify-mode'),mode === 'verify');
  nextAudit();
}

watch(auditCanvas,drawAudit);
rotateCanvas(auditCanvas,(dx,dy) => {
  turn(audit.camera,dx,dy);
  drawAudit();
});
get('identify-mode').addEventListener('click',() => changeAudit('identify'));
get('verify-mode').addEventListener('click',() => changeAudit('verify'));
get('next-round').addEventListener('click',() => nextAudit(true));
updateScore();
nextAudit();

const navigation = Array.from(document.querySelectorAll('.tabs a'));
function activate() {
  const requested = location.hash.slice(1);
  const active = ['xray','compare','audit'].includes(requested) ? requested : 'explore';
  for (const link of navigation) {
    const id = link.hash.slice(1);
    get(id).hidden = id !== active;
    if (id === active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (active === 'explore') displayExplore();
  if (active === 'xray') displayXray();
  if (active === 'compare') refreshComparison();
  if (active === 'audit') drawAudit();
}

for (const link of [...navigation,document.querySelector('.brand'),get('dual-link')]) {
  link.addEventListener('click',event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.id === 'dual-link' && link.hash === '#compare') {
      comparisons[0].picker.value = explore.solid.id;
      comparisons[1].picker.value = explore.solid.dual;
    }
    if (link.hash !== location.hash) history.pushState(null,'',link.hash);
    activate();
    if (link.id === 'dual-link') document.querySelector('.tabs a[aria-current]').focus();
  });
}
window.addEventListener('hashchange',activate);
activate();
