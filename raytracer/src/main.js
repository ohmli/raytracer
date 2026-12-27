'use strict';

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });

function fail(message) {
  $('stats').textContent = message;
  throw new Error(message);
}
if (!gl) fail('This browser does not support WebGL2.');
if (!gl.getExtension('EXT_color_buffer_float')) fail('This GPU cannot render to float textures.');

function program(fragment) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) fail(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) fail(gl.getProgramInfoLog(p));
  const cache = {};
  return { p, u: (name) => (cache[name] ??= gl.getUniformLocation(p, name)) };
}

const tracer = program(TRACE);
const display = program(DISPLAY);

let targets = [], width = 0, height = 0, frame = 0;
let scene, cam;

function makeTarget(w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  return { tex, fbo };
}

const reset = () => { frame = 0; };

function resize() {
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
  const scale = +$('scale').value;
  width = Math.max(1, Math.round(canvas.width * scale));
  height = Math.max(1, Math.round(canvas.height * scale));
  for (const t of targets) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
  targets = [makeTarget(width, height), makeTarget(width, height)];
  reset();
}

function loadScene(name) {
  scene = SCENES[name];
  cam = structuredClone(scene.camera);
  gl.useProgram(tracer.p);
  const u = tracer.u;
  gl.uniform1i(u('uSphereCount'), scene.spheres.length);
  gl.uniform1i(u('uBoxCount'), scene.boxes.length);
  gl.uniform1i(u('uFloor'), scene.floor);
  gl.uniform3fv(u('uSkyTop'), scene.skyTop);
  gl.uniform3fv(u('uSkyBottom'), scene.skyBottom);
  scene.spheres.forEach((s, i) => {
    gl.uniform4f(u(`uSphere[${i}]`), ...s.pos, s.r);
    gl.uniform4f(u(`uSphereCol[${i}]`), ...s.color, s.mat);
    gl.uniform1f(u(`uSphereRough[${i}]`), s.rough);
  });
  scene.boxes.forEach((b, i) => {
    gl.uniform3fv(u(`uBoxMin[${i}]`), b.min);
    gl.uniform3fv(u(`uBoxMax[${i}]`), b.max);
    gl.uniform4f(u(`uBoxCol[${i}]`), ...b.color, b.mat);
    gl.uniform1f(u(`uBoxRough[${i}]`), b.rough);
  });
  reset();
}

function setCamera() {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const forward = [-sy * cp, -sp, -cy * cp];
  const u = tracer.u;
  gl.uniform3f(u('uEye'), ...cam.target.map((t, i) => t - forward[i] * cam.dist));
  gl.uniform3f(u('uForward'), ...forward);
  gl.uniform3f(u('uRight'), cy, 0, -sy);
  gl.uniform3f(u('uUp'), -sy * sp, cp, -cy * sp);
  gl.uniform1f(u('uFocus'), cam.dist);
  gl.uniform1f(u('uFov'), 0.45);
}

let last = performance.now(), count = 0;
function render(now) {
  requestAnimationFrame(render);
  if (frame >= 4000) return;  // converged: let the GPU rest
  const [prev, next] = [targets[frame % 2], targets[(frame + 1) % 2]];

  gl.useProgram(tracer.p);
  setCamera();
  gl.uniform2f(tracer.u('uRes'), width, height);
  gl.uniform1i(tracer.u('uFrame'), frame);
  gl.uniform1i(tracer.u('uBounces'), +$('bounces').value);
  gl.uniform1f(tracer.u('uAperture'), +$('aperture').value);
  gl.bindTexture(gl.TEXTURE_2D, prev.tex);
  gl.bindFramebuffer(gl.FRAMEBUFFER, next.fbo);
  gl.viewport(0, 0, width, height);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  frame++;
  show(next);

  count++;
  if (now - last > 500) {
    $('stats').textContent =
      `${width}×${height} · ${frame} samples/px · ${Math.round(count * 1000 / (now - last))} fps`;
    last = now;
    count = 0;
  }
}

function show(target) {
  gl.useProgram(display.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.bindTexture(gl.TEXTURE_2D, target.tex);
  gl.uniform2f(display.u('uCanvas'), canvas.width, canvas.height);
  gl.uniform1f(display.u('uExposure'), +$('exposure').value);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// --- Controls ---
for (const name of Object.keys(SCENES)) $('scene').add(new Option(name));
$('scene').onchange = (e) => loadScene(e.target.value);

for (const input of document.querySelectorAll('input[type=range]')) {
  const out = input.nextElementSibling;
  out.value = input.value;
  input.oninput = () => {
    out.value = input.value;
    if (input.id === 'scale') resize();
    else if (input.id === 'exposure') show(targets[frame % 2]);
    else reset();
  };
}

const pointers = new Map();
const zoom = (factor) => {
  cam.dist = Math.min(20, Math.max(2, cam.dist * factor));
  reset();
};
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
};
canvas.onpointerup = canvas.onpointercancel = (e) => pointers.delete(e.pointerId);
canvas.onpointermove = (e) => {
  const old = pointers.get(e.pointerId);
  if (!old) return;
  if (pointers.size === 1) {
    cam.yaw -= (e.clientX - old.clientX) * 0.006;
    cam.pitch = Math.min(1.4, Math.max(0.02, cam.pitch + (e.clientY - old.clientY) * 0.006));
    reset();
  } else {
    const other = [...pointers.values()].find((p) => p.pointerId !== e.pointerId);
    const dist = (a) => Math.hypot(a.clientX - other.clientX, a.clientY - other.clientY);
    zoom(dist(old) / Math.max(1, dist(e)));
  }
  pointers.set(e.pointerId, e);
};
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom(Math.exp(e.deltaY * 0.001));
}, { passive: false });

$('save').onclick = () => canvas.toBlob((blob) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'render.png';
  a.click();
  URL.revokeObjectURL(a.href);
});

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  $('stats').textContent = 'GPU reset. Reload the page and lower the resolution.';
});
new ResizeObserver(resize).observe(canvas);
resize();
loadScene($('scene').value);
requestAnimationFrame(render);
