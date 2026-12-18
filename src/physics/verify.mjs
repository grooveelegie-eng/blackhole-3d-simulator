import { traceNullGeodesic, getBlackHoleMetrics } from './kerrGeodesic.js';

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
  console.log('PASS:', msg);
}

console.log('=== 3D Schwarzschild & Kerr Null Geodesic Physics Verification ===\n');

// 1. Schwarzschild critical impact parameter b_c = 3*sqrt(3) M = 5.1961524227 M
{
  const expectedBc = 3 * Math.sqrt(3);
  let lo = 4.5, hi = 6.0;
  for (let iter = 0; iter < 30; iter++) {
    const mid = 0.5 * (lo + hi);
    const res = traceNullGeodesic({
      origin: [-300, mid, 0],
      direction: [1, 0, 0],
      spin: 0,
      escapeRadius: 310,
      maxSteps: 6000,
      tolerance: 1e-10,
      maxStepSize: 2.0
    });
    if (res.fate === 'captured') lo = mid;
    else hi = mid;
  }
  const foundBc = 0.5 * (lo + hi);
  const err = Math.abs(foundBc - expectedBc);
  console.log(`Schwarzschild b_c: computed = ${foundBc.toFixed(6)} M, exact = ${expectedBc.toFixed(6)} M, err = ${err.toExponential(2)}`);
  assert(err < 0.005, `Schwarzschild critical impact parameter matches 3*sqrt(3)*M within 0.005 M`);
}

// 2. Schwarzschild Einstein deflection angle (4M/b + 15*pi/4 * M^2/b^2)
{
  const b = 40.0;
  const res = traceNullGeodesic({
    origin: [-1000, b, 0],
    direction: [1, 0, 0],
    spin: 0,
    escapeRadius: 1010,
    maxSteps: 6000,
    tolerance: 1e-10,
    maxStepSize: 5.0
  });
  // Analytical deflection from infinity to infinity
  const exactRad = 4.0 / b + (15.0 * Math.PI / 4.0) / (b * b);
  const exactDeg = (exactRad * 180) / Math.PI;
  const errDeg = Math.abs(res.netDeflectionDeg - exactDeg);
  console.log(`Schwarzschild deflection (b=40M): computed = ${res.netDeflectionDeg.toFixed(4)} deg, exact = ${exactDeg.toFixed(4)} deg, H_err = ${res.maxHamiltonianErr.toExponential(2)}`);
  assert(errDeg < 0.05, `Weak-field Einstein deflection angle matches GR within 0.05 deg`);
  assert(res.maxHamiltonianErr < 1e-6, `Null Hamiltonian conserved (< 1e-6)`);
}

// 3. Kerr a = 0.9 equatorial prograde vs retrograde critical impact parameters
{
  const spin = 0.9;
  const metrics = getBlackHoleMetrics(spin);
  // Ray starts at (-300, y0, 0) heading +x.
  // Angular momentum L_z = x * p_y - y * p_x = -y0 * (+1) = -y0.
  // Since spin is +z (CCW in xy), prograde (L_z > 0) has y0 < 0; retrograde (L_z < 0) has y0 > 0!
  const findBc = (signY) => {
    let lo = 1.5, hi = 8.0;
    for (let iter = 0; iter < 28; iter++) {
      const mid = 0.5 * (lo + hi);
      const res = traceNullGeodesic({
        origin: [-300, signY * mid, 0],
        direction: [1, 0, 0],
        spin,
        escapeRadius: 310,
        maxSteps: 6000,
        tolerance: 1e-9,
        maxStepSize: 2.0
      });
      if (res.fate === 'captured') lo = mid;
      else hi = mid;
    }
    return 0.5 * (lo + hi);
  };

  const proBc = findBc(-1);   // y0 < 0 -> L_z > 0 -> prograde
  const retroBc = findBc(+1); // y0 > 0 -> L_z < 0 -> retrograde

  console.log(`Kerr a=0.9 prograde b_c:   computed = ${proBc.toFixed(5)} M, exact = ${metrics.bCritPrograde.toFixed(5)} M`);
  console.log(`Kerr a=0.9 retrograde b_c: computed = ${retroBc.toFixed(5)} M, exact = ${metrics.bCritRetrograde.toFixed(5)} M`);
  assert(Math.abs(proBc - metrics.bCritPrograde) < 0.01, `Kerr prograde critical impact parameter matches Bardeen formula`);
  assert(Math.abs(retroBc - metrics.bCritRetrograde) < 0.01, `Kerr retrograde critical impact parameter matches Bardeen formula`);
}

// 4. 3D Frame-dragging out-of-plane twist (0 for Schwarzschild, > 0 for Kerr!)
{
  const resSchw = traceNullGeodesic({
    origin: [-30, 3.0, 4.5],
    direction: [1, 0, 0],
    spin: 0,
    escapeRadius: 35,
    tolerance: 1e-9
  });
  const resKerr = traceNullGeodesic({
    origin: [-30, 3.0, 4.5],
    direction: [1, 0, 0],
    spin: 0.95,
    escapeRadius: 35,
    tolerance: 1e-9
  });
  console.log(`Out-of-plane deviation: Schwarzschild = ${resSchw.maxOutOfPlane.toExponential(2)} M, Kerr(a=0.95) = ${resKerr.maxOutOfPlane.toFixed(4)} M`);
  assert(resSchw.maxOutOfPlane < 1e-6, `Schwarzschild geodesic remains strictly planar`);
  assert(resKerr.maxOutOfPlane > 0.15, `Kerr a=0.95 geodesic visibly twists out of initial 3D plane`);
}

// 5. Exact polar ray passing directly over north spin pole (theta = 0)
{
  const resPolar = traceNullGeodesic({
    origin: [-30, 0, 5.2],
    direction: [1, 0, 0],
    spin: 0.95,
    escapeRadius: 35,
    tolerance: 1e-9
  });
  console.log(`Polar ray over north pole (a=0.95): fate=${resPolar.fate}, deflection=${resPolar.netDeflectionDeg.toFixed(2)} deg, outOfPlane=${resPolar.maxOutOfPlane.toFixed(4)} M, H_err=${resPolar.maxHamiltonianErr.toExponential(2)}`);
  assert(Number.isFinite(resPolar.netDeflectionDeg) && resPolar.maxHamiltonianErr < 1e-6, `Polar ray over spin axis is completely singularity-free`);
}

console.log('\nAll 3D GR geodesic physics checks PASSED!');
