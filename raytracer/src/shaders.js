'use strict';

// Fullscreen triangle generated from the vertex index: no buffers needed.
const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Path tracer: each frame adds one sample per pixel to a running average.
const TRACE = `#version 300 es
precision highp float;
precision highp int;

#define MAX_SPHERES 16
#define MAX_BOXES 8
#define PI 3.14159265359
#define DIFFUSE 0
#define METAL 1
#define GLASS 2
#define LIGHT 3

uniform sampler2D uPrev;
uniform vec2 uRes;
uniform int uFrame, uBounces, uSphereCount, uBoxCount;
uniform vec3 uEye, uRight, uUp, uForward;
uniform float uFov, uAperture, uFocus;
uniform vec3 uSkyTop, uSkyBottom;
uniform bool uFloor;

uniform vec4 uSphere[MAX_SPHERES];      // xyz = centre, w = radius
uniform vec4 uSphereCol[MAX_SPHERES];   // rgb = colour, a = material
uniform float uSphereRough[MAX_SPHERES];
uniform vec3 uBoxMin[MAX_BOXES], uBoxMax[MAX_BOXES];
uniform vec4 uBoxCol[MAX_BOXES];
uniform float uBoxRough[MAX_BOXES];

out vec4 outColor;
uint seed;

float rnd() {                            // PCG hash
  seed = seed * 747796405u + 2891336453u;
  uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
  return float((w >> 22u) ^ w) / 4294967296.0;
}

vec3 randomUnit() {
  float z = rnd() * 2.0 - 1.0, a = rnd() * 2.0 * PI, r = sqrt(max(0.0, 1.0 - z * z));
  return vec3(r * cos(a), r * sin(a), z);
}

struct Hit { float t; vec3 n; vec3 col; int mat; float rough; int sphere; };

float hitSphere(vec3 ro, vec3 rd, vec4 s) {
  vec3 oc = ro - s.xyz;
  float b = dot(oc, rd);
  vec3 q = oc - b * rd;                  // numerically stable discriminant
  float h = s.w * s.w - dot(q, q);
  if (h < 0.0) return -1.0;
  h = sqrt(h);
  float t = -b - h;
  return t > 0.001 ? t : -b + h;
}

float hitBox(vec3 ro, vec3 rd, vec3 lo, vec3 hi, out vec3 n) {
  vec3 inv = 1.0 / rd;
  vec3 a = (lo - ro) * inv, b = (hi - ro) * inv;
  vec3 mn = min(a, b), mx = max(a, b);
  float tn = max(max(mn.x, mn.y), mn.z), tf = min(min(mx.x, mx.y), mx.z);
  if (tn > tf || tf < 0.001) return -1.0;
  bool inside = tn < 0.001;
  float t = inside ? tf : tn;
  vec3 c = inside ? vec3(equal(mx, vec3(t))) : vec3(equal(mn, vec3(t)));
  n = c * -sign(rd);                     // faces the ray
  if (inside) n = -n;                    // make it point outward
  return t;
}

bool intersect(vec3 ro, vec3 rd, out Hit h) {
  h.t = 1e20;
  h.sphere = -1;
  for (int i = 0; i < uSphereCount; i++) {
    float t = hitSphere(ro, rd, uSphere[i]);
    if (t > 0.001 && t < h.t) {
      h = Hit(t, (ro + rd * t - uSphere[i].xyz) / uSphere[i].w, uSphereCol[i].rgb,
              int(uSphereCol[i].a), uSphereRough[i], i);
    }
  }
  for (int i = 0; i < uBoxCount; i++) {
    vec3 n;
    float t = hitBox(ro, rd, uBoxMin[i], uBoxMax[i], n);
    if (t > 0.001 && t < h.t) h = Hit(t, n, uBoxCol[i].rgb, int(uBoxCol[i].a), uBoxRough[i], -1);
  }
  if (uFloor && rd.y < -1e-5) {
    float t = -ro.y / rd.y;
    if (t > 0.001 && t < h.t) {
      vec3 p = ro + rd * t;
      float c = mod(floor(p.x) + floor(p.z), 2.0);
      h = Hit(t, vec3(0, 1, 0), mix(vec3(0.15), vec3(0.75), c), DIFFUSE, 0.0, -1);
    }
  }
  return h.t < 1e20;
}

// Shadow rays: sample each spherical light over the solid angle it covers.
// Partly blocked lights produce soft shadows.
vec3 directLight(vec3 p, vec3 n) {
  vec3 sum = vec3(0);
  for (int i = 0; i < uSphereCount; i++) {
    if (int(uSphereCol[i].a) != LIGHT) continue;
    vec3 to = uSphere[i].xyz - p;
    float d2 = dot(to, to), r2 = uSphere[i].w * uSphere[i].w;
    if (d2 <= r2) continue;
    float cosMax = sqrt(1.0 - r2 / d2);
    float z = 1.0 - rnd() * (1.0 - cosMax), a = rnd() * 2.0 * PI, r = sqrt(max(0.0, 1.0 - z * z));
    vec3 w = normalize(to);
    vec3 u = normalize(cross(abs(w.x) > 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0), w));
    vec3 l = u * r * cos(a) + cross(w, u) * r * sin(a) + w * z;
    float nl = dot(n, l);
    if (nl <= 0.0) continue;
    Hit s;
    if (intersect(p, l, s) && s.sphere == i) {
      // (albedo/pi) * L * cos / pdf, with pdf = 1 / (2pi (1 - cosMax))
      sum += uSphereCol[i].rgb * nl * 2.0 * (1.0 - cosMax);
    }
  }
  return sum;
}

vec3 sky(vec3 d) { return mix(uSkyBottom, uSkyTop, clamp(d.y, 0.0, 1.0)); }

vec3 trace(vec3 ro, vec3 rd) {
  vec3 radiance = vec3(0), through = vec3(1);
  bool sharp = true;                     // did the last bounce skip light sampling?
  for (int bounce = 0; bounce <= uBounces; bounce++) {
    Hit h;
    if (!intersect(ro, rd, h)) { radiance += through * sky(rd); break; }
    if (h.mat == LIGHT) {
      // Box lights are not sampled by directLight, so always count them.
      if (sharp || h.sphere < 0) radiance += through * h.col;
      break;
    }
    if (bounce == uBounces) break;

    vec3 p = ro + rd * h.t;
    bool front = dot(rd, h.n) < 0.0;
    vec3 n = front ? h.n : -h.n;

    if (h.mat == DIFFUSE) {
      p += n * 0.001;
      through *= h.col;
      radiance += through * directLight(p, n);
      rd = normalize(n + randomUnit());  // cosine-weighted bounce
      sharp = false;
    } else if (h.mat == METAL) {
      p += n * 0.001;
      rd = normalize(reflect(rd, n) + h.rough * randomUnit());
      if (dot(rd, n) <= 0.0) break;
      through *= h.col;
      sharp = true;
    } else {                             // glass, index of refraction 1.5
      float eta = front ? 1.0 / 1.5 : 1.5;
      float cosI = min(dot(-rd, n), 1.0);
      vec3 refr = refract(rd, n, eta);
      float c = front ? cosI : sqrt(max(0.0, 1.0 - eta * eta * (1.0 - cosI * cosI)));
      float fresnel = 0.04 + 0.96 * pow(1.0 - c, 5.0);
      if (dot(refr, refr) == 0.0 || rnd() < fresnel) {
        rd = reflect(rd, n);
        p += n * 0.001;
      } else {
        rd = normalize(refr);
        p -= n * 0.001;
        through *= h.col;
      }
      sharp = true;
    }
    ro = p;

    if (bounce > 2) {                    // Russian roulette
      float keep = clamp(max(through.r, max(through.g, through.b)), 0.05, 1.0);
      if (rnd() > keep) break;
      through /= keep;
    }
  }
  return radiance;
}

void main() {
  uvec2 px = uvec2(gl_FragCoord.xy);
  seed = px.x * 1973u + px.y * 9277u + uint(uFrame) * 26699u + 1u;
  rnd();

  vec2 jitter = vec2(rnd(), rnd()) - 0.5;  // anti-aliasing
  vec2 uv = ((gl_FragCoord.xy + jitter) * 2.0 - uRes) / uRes.y;
  vec3 dir = uForward + (uv.x * uRight + uv.y * uUp) * uFov;
  vec3 target = uEye + dir * uFocus;       // thin-lens depth of field
  float a = rnd() * 2.0 * PI, r = sqrt(rnd()) * uAperture;
  vec3 ro = uEye + uRight * r * cos(a) + uUp * r * sin(a);

  vec3 col = min(trace(ro, normalize(target - ro)), vec3(20.0));  // clamp fireflies
  vec3 prev = texelFetch(uPrev, ivec2(px), 0).rgb;
  outColor = vec4(mix(prev, col, 1.0 / float(uFrame + 1)), 1.0);
}`;

// Tone map and gamma-correct the accumulated image.
const DISPLAY = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec2 uCanvas;
uniform float uExposure;
out vec4 outColor;
void main() {
  vec3 c = texture(uImage, gl_FragCoord.xy / uCanvas).rgb * uExposure;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);  // ACES fit
  outColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;
