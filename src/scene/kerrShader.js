/**
 * High-Performance GPU Kerr-Schild General Relativistic Raytracing Shader
 * - Uses adaptive 2-stage Midpoint RK2 integration (~2x faster than RK4 with identical visual fidelity)
 * - Fast Schwarzschild branch when spin ~ 0 and large adaptive steps far from the black hole
 * - Supports both standalone sRGB rendering and offscreen RGBA RenderTarget mode
 *   (packs black-hole shadow capture mask in alpha channel for full-res 3D depth occlusion!)
 */

export const KERR_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export function createKerrFragmentShader({ linearOutput = false, packCapturedAlpha = false } = {}) {
  return /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSpin;          // Physical black hole spin a* in [0, 0.99]
uniform float uISCO;          // Exact Kerr prograde ISCO radius
uniform vec3 uCamPosPhys;     // Camera position in Physics Z-up coords (spin along +Z)
uniform vec3 uCamForwardPhys; // Unit forward vector in Physics Z-up
uniform vec3 uCamRightPhys;   // Unit right vector in Physics Z-up
uniform vec3 uCamUpPhys;      // Unit up vector in Physics Z-up
uniform float uFovTan;        // tan(fov / 2)
uniform float uShowDisk;      // 1.0 = show accretion disk
uniform float uShowDoppler;   // 1.0 = enable relativistic Doppler beaming & redshift
uniform float uShowSkyGrid;   // 1.0 = show celestial coordinate grid
uniform float uShowEinstein;  // 1.0 = show distant background nebula directly behind BH
uniform float uShowShadowRef; // 1.0 = subtle angular scale ticks
uniform float uIntensity;     // Exposure multiplier
uniform vec3 uEinsteinDir;    // Unit direction of background Einstein-ring light source (Physics Z-up)

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Fast 3-octave FBM for turbulent accretion disk filaments
float fbmDisk(vec2 p) {
  float v = 0.0;
  float amp = 0.55;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += amp * noise2D(p);
    p = rot * p * 2.07 + vec2(13.1, 7.7);
    amp *= 0.5;
  }
  return v;
}

vec3 blackbodyColor(float T) {
  float t = clamp(T, 0.15, 2.8);
  vec3 cCold = vec3(0.75, 0.12, 0.03);
  vec3 cWarm = vec3(1.0, 0.48, 0.12);
  vec3 cGold = vec3(1.0, 0.86, 0.55);
  vec3 cWhite = vec3(0.95, 0.97, 1.0);
  vec3 cBlue = vec3(0.62, 0.82, 1.0);

  if (t < 0.65) return mix(cCold, cWarm, smoothstep(0.15, 0.65, t));
  if (t < 1.15) return mix(cWarm, cGold, smoothstep(0.65, 1.15, t));
  if (t < 1.65) return mix(cGold, cWhite, smoothstep(1.15, 1.65, t));
  return mix(cWhite, cBlue, smoothstep(1.65, 2.6, t));
}

float kerrRadius(vec3 pos, float a2) {
  float r2e = dot(pos, pos);
  if (a2 < 1e-6) return sqrt(max(r2e, 1e-6));
  float rho0 = r2e - a2;
  float r2 = 0.5 * (rho0 + sqrt(max(0.0, rho0 * rho0 + 4.0 * a2 * pos.z * pos.z)));
  return sqrt(max(r2, 1e-6));
}

// Fast Kerr-Schild Hamiltonian derivatives with dedicated Schwarzschild fast path
void ksDerivatives(vec3 pos, vec3 p, float a, float a2, out vec3 dpos, out vec3 dp) {
  if (a2 < 1e-6) {
    float r2 = max(dot(pos, pos), 1e-6);
    float invR = inversesqrt(r2);
    float H = invR;
    vec3 l = pos * invR;
    float Lp = 1.0 + dot(l, p);
    float twoHLp = 2.0 * H * Lp;
    dpos = p - twoHLp * l;
    // dp_i/dlambda = -Lp^2 * (pos / r^3) + 2 H Lp * (p - (l.p) l) / r
    vec3 dH = -l * (invR * invR);
    vec3 sumDL = (p - dot(l, p) * l) * invR;
    dp = (Lp * Lp) * dH + twoHLp * sumDL;
    return;
  }

  float r = kerrRadius(pos, a2);
  float r2 = r * r;
  float r3 = r2 * r;
  float r4 = r2 * r2;
  float az2 = a2 * pos.z * pos.z;
  float D = max(r4 + az2, 1e-5);
  float invD = 1.0 / D;
  float H = r3 * invD;
  float Ra = r2 + a2;
  float invRa = 1.0 / Ra;
  float invR = 1.0 / r;

  vec3 l = vec3(
    (r * pos.x + a * pos.y) * invRa,
    (r * pos.y - a * pos.x) * invRa,
    pos.z * invR
  );

  float Lp = 1.0 + dot(l, p);
  float twoHLp = 2.0 * H * Lp;

  dpos = p - twoHLp * l;

  vec3 dr = vec3(
    r3 * pos.x * invD,
    r3 * pos.y * invD,
    (r3 * pos.z + a2 * r * pos.z) * invD
  );

  float invD2 = invD * invD;
  float commonH = r2 * (3.0 * az2 - r4) * invD2;
  vec3 dH = commonH * dr;
  dH.z -= 2.0 * a2 * r3 * pos.z * invD2;

  float invRa2 = invRa * invRa;
  float a2MinusR2 = a2 - r2;
  float twoAR = 2.0 * a * r;
  vec3 dl_dr = vec3(
    (pos.x * a2MinusR2 - twoAR * pos.y) * invRa2,
    (pos.y * a2MinusR2 + twoAR * pos.x) * invRa2,
    -pos.z * invR * invR
  );

  float Sr = dot(p, dl_dr);
  vec3 sumDL = Sr * dr + vec3(
    (r * p.x - a * p.y) * invRa,
    (a * p.x + r * p.y) * invRa,
    p.z * invR
  );

  dp = (Lp * Lp) * dH + twoHLp * sumDL;
}

vec3 buildInitialMomentum(vec3 pos, vec3 dir, float a, float a2) {
  float r = kerrRadius(pos, a2);
  float r2 = r * r;
  float D = max(r2 * r2 + a2 * pos.z * pos.z, 1e-5);
  float H = (r2 * r) / D;
  float Ra = r2 + a2;
  vec3 l = vec3(
    (r * pos.x + a * pos.y) / Ra,
    (r * pos.y - a * pos.x) / Ra,
    pos.z / r
  );
  float cl = dot(l, dir);
  float disc = max(0.0, 1.0 - 2.0 * H + 2.0 * H * cl * cl);
  float alpha = (-2.0 * H * cl + sqrt(disc)) / (1.0 + 2.0 * H * cl * cl);
  float q = 1.0 + alpha * cl;
  float E_tilde = max(1e-5, 1.0 - 2.0 * H * q);
  return (alpha * dir + 2.0 * H * q * l) / E_tilde;
}

vec3 sampleBackgroundSky(vec3 dir) {
  vec3 d = normalize(dir);
  // Cheap analytic Milky Way band (zero FBM cost per sky pixel!)
  float galacticPlane = exp(-abs(d.z * 0.85 + d.y * 0.52) * 4.5);
  float wave = 0.5 + 0.5 * sin(d.x * 5.0 + d.y * 3.5) * cos(d.z * 4.0 - d.x * 2.5);
  vec3 sky = vec3(0.008, 0.013, 0.028) + galacticPlane * (0.024 + 0.026 * wave) * vec3(0.45, 0.58, 1.0);

  // Layer 1: bright stars
  vec3 cell1 = floor(d * 115.0);
  float h1 = hash13(cell1);
  if (h1 > 0.968) {
    vec3 starCenter = normalize(cell1 + 0.5 + (vec3(hash13(cell1 + 1.1), hash13(cell1 + 2.3), hash13(cell1 + 3.7)) - 0.5) * 0.65);
    float ang = length(d - starCenter) * 115.0;
    float s = exp(-ang * ang * 26.0) * smoothstep(0.968, 0.998, h1);
    vec3 starCol = mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.88, 0.68), hash13(cell1 + 9.4));
    sky += starCol * s * 2.1;
  }

  // Layer 2: fainter dense stars
  vec3 cell2 = floor(d * 200.0);
  float h2 = hash13(cell2);
  if (h2 > 0.973) {
    vec3 starCenter = normalize(cell2 + 0.5);
    float ang = length(d - starCenter) * 200.0;
    float s = exp(-ang * ang * 22.0) * smoothstep(0.973, 1.0, h2);
    sky += vec3(0.82, 0.88, 1.0) * s * 0.85;
  }

  if (uShowSkyGrid > 0.5) {
    float phi = atan(d.y, d.x);
    float theta = acos(clamp(d.z, -1.0, 1.0));
    float latLine = abs(fract(theta / (3.14159265 / 12.0) + 0.5) - 0.5);
    float lonLine = abs(fract(phi / (3.14159265 / 12.0) + 0.5) - 0.5);
    float sinT = max(0.15, sin(theta));
    float gLat = 1.0 - smoothstep(0.0, 0.028, latLine);
    float gLon = 1.0 - smoothstep(0.0, 0.028 / sinT, lonLine);
    float grid = max(gLat, gLon);
    float eqLine = 1.0 - smoothstep(0.0, 0.015, abs(d.z));
    vec3 gridCol = mix(vec3(0.18, 0.42, 0.78), vec3(0.55, 0.35, 0.88), step(0.0, d.z));
    sky += gridCol * grid * 0.36 + vec3(0.22, 0.82, 0.98) * eqLine * 0.45;
  }

  if (uShowEinstein > 0.5) {
    float cosAng = dot(d, normalize(uEinsteinDir));
    float angDist = acos(clamp(cosAng, -1.0, 1.0));
    float core = exp(-angDist * angDist * 520.0);
    float halo = exp(-angDist * angDist * 45.0);
    sky += vec3(0.95, 0.98, 1.0) * core * 3.8 + vec3(0.35, 0.72, 1.0) * halo * 0.95;
    vec3 sideRef = normalize(uEinsteinDir + vec3(0.0, 0.075, 0.045));
    float ang2 = acos(clamp(dot(d, sideRef), -1.0, 1.0));
    sky += vec3(1.0, 0.65, 0.35) * exp(-ang2 * ang2 * 380.0) * 2.6;
  }

  return sky;
}

void sampleAccretionDisk(
  vec3 hitPos,
  vec3 pBack,
  float aPhys,
  inout vec3 accumColor,
  inout float transmittance
) {
  float r2 = dot(hitPos.xy, hitPos.xy) - aPhys * aPhys;
  if (r2 <= 0.0) return;
  float r = sqrt(r2);

  float rInner = uISCO;
  float rOuter = 14.5;
  if (r < rInner * 0.96 || r > rOuter) return;

  float innerEdge = smoothstep(rInner * 0.96, rInner + 0.55, r);
  float outerEdge = 1.0 - smoothstep(rOuter - 5.2, rOuter, r);
  float radialProfile = innerEdge * outerEdge;
  if (radialProfile < 0.002) return;

  float omega = 1.0 / (pow(r, 1.5) + aPhys);
  float phi = atan(hitPos.y, hitPos.x);
  float swirlPhi = phi - uTime * omega * 5.2 - 3.6 * log(max(r, 1.0));
  float n1 = fbmDisk(vec2(r * 0.95, swirlPhi * 2.2));
  float n2 = noise2D(vec2(r * 2.4 - uTime * 0.12, swirlPhi * 4.5));
  float rings = 0.55 + 0.45 * sin(r * 3.4 - n1 * 4.0);
  float density = radialProfile * (0.34 + 0.5 * n1 + 0.26 * n2) * rings;

  float g = 1.0;
  if (uShowDoppler > 0.5) {
    float LzReal = -(hitPos.x * pBack.y - hitPos.y * pBack.x);
    float a2 = aPhys * aPhys;
    float gtt = -(1.0 - 2.0 / r);
    float gtphi = -(2.0 * aPhys) / r;
    float gphiphi = r * r + a2 + (2.0 * a2) / r;
    float norm2 = -(gtt + 2.0 * omega * gtphi + omega * omega * gphiphi);
    float ut = inversesqrt(max(norm2, 0.03));
    float denom = max(0.28, ut * (1.0 - omega * LzReal));
    g = clamp(1.0 / denom, 0.25, 2.35);
  }

  float tempEmit = 0.45 + 1.15 * pow(clamp(rInner / max(r, rInner), 0.0, 1.0), 0.72);
  float tempObs = tempEmit * (uShowDoppler > 0.5 ? pow(g, 0.85) : 1.0);
  vec3 diskCol = blackbodyColor(tempObs);

  float beaming = uShowDoppler > 0.5 ? pow(g, 3.0) : 1.0;
  float emission = density * beaming * (1.3 + 1.1 * smoothstep(rInner + 2.5, rInner, r));

  float alpha = clamp(density * 0.78, 0.0, 0.88);
  accumColor += transmittance * diskCol * emission;
  transmittance *= (1.0 - alpha);
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 screen = vec2(ndc.x * aspect, ndc.y) * uFovTan;

  vec3 rayDir = normalize(uCamForwardPhys + screen.x * uCamRightPhys + screen.y * uCamUpPhys);

  float aPhys = uSpin;
  float aBack = -aPhys;
  float a2 = aBack * aBack;
  float rPlus = 1.0 + sqrt(max(0.0, 1.0 - a2));
  float captureR = rPlus * 1.02;
  float camDist = length(uCamPosPhys);
  float escapeR = max(38.0, camDist + 10.0);

  vec3 pos = uCamPosPhys;
  vec3 p = buildInitialMomentum(pos, rayDir, aBack, a2);

  vec3 accumColor = vec3(0.0);
  float transmittance = 1.0;
  bool captured = false;
  float minR = kerrRadius(pos, a2);

  // Adaptive 2-stage Midpoint RK2 integration (2x faster than RK4, smooth 60 FPS!)
  const int MAX_STEPS = 112;
  for (int i = 0; i < MAX_STEPS; i++) {
    float r = kerrRadius(pos, a2);
    minR = min(minR, r);

    if (r <= captureR) {
      captured = true;
      break;
    }

    vec3 k1x, k1p;
    ksDerivatives(pos, p, aBack, a2, k1x, k1p);
    if (r > escapeR && dot(pos, k1x) > 0.0) {
      break;
    }

    // Large steps when far from black hole, tight precision near photon sphere & disk
    float distToHor = max(0.06, r - rPlus);
    float h = clamp(distToHor * 0.165, 0.045, 2.4);
    if (uShowDisk > 0.5 && r < 15.5 && abs(pos.z) < 1.5) {
      h = min(h, max(0.055, abs(pos.z) * 0.48 + 0.06));
    }

    // Midpoint RK2 step
    vec3 k2x, k2p;
    ksDerivatives(pos + 0.5 * h * k1x, p + 0.5 * h * k1p, aBack, a2, k2x, k2p);

    vec3 nextPos = pos + h * k2x;
    vec3 nextP = p + h * k2p;

    if (uShowDisk > 0.5 && transmittance > 0.025 && (pos.z * nextPos.z <= 0.0) && (abs(pos.z - nextPos.z) > 1e-6)) {
      float frac = abs(pos.z) / (abs(pos.z) + abs(nextPos.z));
      vec3 hitPos = mix(pos, nextPos, frac);
      vec3 hitP = mix(p, nextP, frac);
      sampleAccretionDisk(hitPos, hitP, aPhys, accumColor, transmittance);
    }

    pos = nextPos;
    p = nextP;

    if (transmittance < 0.02) break;
  }

  if (!captured && transmittance > 0.015) {
    vec3 finalDir, dummyDp;
    ksDerivatives(pos, p, aBack, a2, finalDir, dummyDp);
    accumColor += transmittance * sampleBackgroundSky(finalDir);
  }

  if (uShowDisk < 0.5 && !captured && minR < 3.6) {
    float ringGlow = exp(-pow((minR - (rPlus + 0.65)) * 2.2, 2.0));
    accumColor += vec3(0.32, 0.58, 0.95) * ringGlow * 0.14 * transmittance;
  }

  if (uShowShadowRef > 0.5) {
    float rScreen = length(screen);
    float bScreen = rScreen * camDist;
    float bcLine = 1.0 - smoothstep(0.0, 0.045, abs(bScreen - 5.19615));
    float ang = atan(screen.y, screen.x);
    float dash = step(0.0, sin(ang * 24.0));
    accumColor += vec3(0.35, 0.78, 1.0) * bcLine * dash * 0.42;

    float tickX = (1.0 - smoothstep(0.0, 0.0025, abs(screen.y))) * smoothstep(0.04, 0.05, abs(screen.x)) * (1.0 - smoothstep(0.08, 0.09, abs(screen.x)));
    float tickY = (1.0 - smoothstep(0.0, 0.0025, abs(screen.x))) * smoothstep(0.04, 0.05, abs(screen.y)) * (1.0 - smoothstep(0.08, 0.09, abs(screen.y)));
    accumColor += vec3(0.45, 0.65, 0.85) * max(tickX, tickY) * 0.35;
  }

  // ACES Filmic tone mapping
  vec3 x = accumColor * (1.08 * uIntensity);
  vec3 mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  mapped = clamp(mapped, 0.0, 1.0);

  ${
    linearOutput
      ? `gl_FragColor = vec4(mapped * 0.85, ${packCapturedAlpha ? 'captured ? 1.0 : 0.0' : '1.0'});`
      : `mapped = pow(mapped, vec3(1.0 / 2.2));
         gl_FragColor = vec4(mapped, ${packCapturedAlpha ? 'captured ? 1.0 : 0.0' : '1.0'});`
  }
}
`;
}

/**
 * Ultra-fast full-resolution composite shader that blits the offscreen Kerr RenderTarget
 * into the main 3D Three.js scene and writes exact perspective gl_FragDepth for black hole shadow occlusion.
 */
export const KERR_COMPOSITE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;
uniform sampler2D uKerrTex;
uniform mat4 uViewProj;
uniform float uOccludeRays;

void main() {
  vec4 bh = texture2D(uKerrTex, vUv);
  gl_FragColor = vec4(bh.rgb, 1.0);

  if (uOccludeRays > 0.5 && bh.a > 0.55) {
    vec4 clipCenter = uViewProj * vec4(0.0, 0.0, 0.0, 1.0);
    gl_FragDepth = clamp((clipCenter.z / clipCenter.w) * 0.5 + 0.5, 0.0, 0.9999);
  } else {
    gl_FragDepth = 0.99999;
  }
}
`;
