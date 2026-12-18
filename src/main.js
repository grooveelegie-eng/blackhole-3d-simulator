import './style.css';
import * as THREE from 'three';
import { BlackHoleScene } from './scene/BlackHoleScene.js';
import { RayVisualizer } from './scene/RayVisualizer.js';
import { BlackHoleObserverView } from './scene/BlackHoleObserverView.js';
import { ControlPanel, PRESETS, OBSERVER_PRESETS } from './ui/ControlPanel.js';

const raysContainer = document.getElementById('canvas-container');
const observerContainer = document.getElementById('observer-container');

const bhScene = new BlackHoleScene(raysContainer);
const rayViz = new RayVisualizer(bhScene.scene);
const observerView = new BlackHoleObserverView(observerContainer);

// Initial landing state: Unified 3D Overlay (Real Kerr Black Hole + 3D Geodesic Rays!)
const initialRayPreset = PRESETS[2]; // 克爾 3D 渦旋扭曲 (shows Kerr D-shadow + Doppler disk + 3D twisted rays!)
const initialObsPreset = OBSERVER_PRESETS[0]; // 星際效應 84°

const state = {
  mode: initialRayPreset.config.mode,
  spin: 0.9,
  impactH: 5.203,
  impactV: 0.0,
  ringRadius: 6.2,
  ringCount: 28,
  gridSize: 7,
  gridHalfSpan: 8.5,
  compareImpact: 4.8,
  sphereType: 'shell',
  sphereAimAngle: 15.2,
  sphereCount: 52,
  sphereStarCone: 48,
  emitterDist: 22,
  emitterAzimuth: 180,
  emitterElevation: 8,
  colorMode: 'fate',
  showStraightRef: true,
  showPlaneDrop: true,
  progressiveTrail: false
};

const observerState = {
  ...initialObsPreset.observer,
  occludeRays: true
};

let viewMode = 'overlay'; // 'overlay' | 'rays' | 'observer' | 'split'
let isPlaying = true;
let playbackSpeed = 1.0;
let simTime = 0;
let maxTime = 60;
let lastRayCameraSignature = '';

const CAMERA_PRESETS = {
  iso: [15, 7, 23],
  top: [0.01, 32, 0.01],
  side: [0, 3.5, 30],
  front: [30, 3.5, 0]
};

let panel = null;

function syncObserverOptionsEverywhere() {
  observerView.setOptions(observerState);
  bhScene.setOverlayOptions(observerState);
}

function rebuildSimulation({ resetTime = false, camera = null } = {}) {
  bhScene.updateSpin(state.spin);
  observerView.setSpin(state.spin);

  const summary = rayViz.rebuild(state);
  maxTime = summary.maxTime;
  if (resetTime) {
    simTime = 0;
    rayViz.updateAnimation(0);
  }
  if (camera) {
    bhScene.animateCameraTo(camera, [0, 0, 0], 0.8);
  }
  if (panel) {
    panel.updateTelemetry(summary);
    panel.updateTimeDisplay(simTime, maxTime);
  }
}

function applyObserverCameraTo3DScene() {
  if (viewMode === 'split' || viewMode === 'overlay') {
    const pos = observerView.getThreeCameraPosition();
    bhScene.cameraAnim = null;
    bhScene.camera.position.set(pos[0], pos[1], pos[2]);
    bhScene.controls.target.set(0, 0, 0);
    bhScene.controls.update();
    lastRayCameraSignature = `${pos[0].toFixed(3)},${pos[1].toFixed(3)},${pos[2].toFixed(3)}`;
  }
}

function syncSphericalReadoutFrom3DCamera() {
  const pos = bhScene.camera.position.clone().sub(bhScene.controls.target);
  const dist = Math.max(8.5, Math.min(55.0, pos.length()));
  const inclinationDeg = (Math.acos(THREE.MathUtils.clamp(pos.y / dist, -1, 1)) * 180) / Math.PI;
  const azimuthDeg = ((Math.atan2(pos.z, pos.x) * 180) / Math.PI + 360) % 360;
  observerState.inclinationDeg = inclinationDeg;
  observerState.azimuthDeg = azimuthDeg;
  observerState.distance = dist;
  if (panel) {
    panel.syncObserverCameraReadout({ inclinationDeg, azimuthDeg, distance: dist });
  }
}

observerView.onUserOrbit = (spherical) => {
  Object.assign(observerState, spherical);
  if (panel) panel.syncObserverCameraReadout(spherical);
  applyObserverCameraTo3DScene();
};

panel = new ControlPanel(state, observerState, {
  onViewModeChange(nextMode) {
    viewMode = nextMode;
    bhScene.setOverlayEnabled(viewMode === 'overlay');

    if (viewMode === 'split') {
      observerView.syncFromThreeCamera(bhScene.camera, bhScene.controls.target);
      panel.syncObserverCameraReadout({
        inclinationDeg: observerView.inclinationDeg,
        azimuthDeg: observerView.azimuthDeg,
        distance: observerView.distance
      });
    } else if (viewMode === 'observer') {
      observerView.setSpin(state.spin);
      observerView.setCameraSpherical(
        observerState.inclinationDeg,
        observerState.azimuthDeg,
        observerState.distance
      );
      syncObserverOptionsEverywhere();
    } else if (viewMode === 'overlay') {
      syncObserverOptionsEverywhere();
      syncSphericalReadoutFrom3DCamera();
    }

    requestAnimationFrame(() => {
      bhScene.onResize();
      observerView.resize();
    });
  },
  onConfigChange(newCfg, opts) {
    Object.assign(state, newCfg);
    rebuildSimulation(opts);
  },
  onObserverPreset(spin, obsCfg, { alignEinstein = false } = {}) {
    state.spin = spin;
    Object.assign(observerState, obsCfg);
    observerView.setSpin(spin);
    observerView.setCameraSpherical(
      observerState.inclinationDeg,
      observerState.azimuthDeg,
      observerState.distance
    );
    syncObserverOptionsEverywhere();
    applyObserverCameraTo3DScene();
    if (alignEinstein) {
      observerView.alignEinsteinSourceBehindBH();
      bhScene.alignOverlayEinsteinSource();
    }
    rebuildSimulation({ resetTime: false });
  },
  onObserverCameraChange(obsCfg) {
    Object.assign(observerState, obsCfg);
    observerView.setCameraSpherical(
      observerState.inclinationDeg,
      observerState.azimuthDeg,
      observerState.distance
    );
    applyObserverCameraTo3DScene();
    panel.syncObserverCameraReadout({
      inclinationDeg: observerView.inclinationDeg,
      azimuthDeg: observerView.azimuthDeg,
      distance: observerView.distance
    });
  },
  onObserverOptionsChange(obsCfg, { alignEinstein = false } = {}) {
    Object.assign(observerState, obsCfg);
    syncObserverOptionsEverywhere();
    if (alignEinstein) {
      observerView.alignEinsteinSourceBehindBH();
      bhScene.alignOverlayEinsteinSource();
    }
  },
  onAlignEinstein() {
    observerView.alignEinsteinSourceBehindBH();
    bhScene.alignOverlayEinsteinSource();
  },
  onQualityChange(quality) {
    bhScene.setQualityPreset(quality);
    observerView.setQualityPreset(quality);
  },
  onPanelToggle() {
    requestAnimationFrame(() => {
      bhScene.onResize();
      observerView.resize();
    });
  },
  onLayerToggle(key, visible) {
    bhScene.setLayerVisibility(key, visible);
  },
  onPlayStateChange(playing) {
    isPlaying = playing;
  },
  onReplay() {
    simTime = 0;
    rayViz.updateAnimation(0);
    if (!isPlaying) panel.setPlaying(true);
  },
  onSpeedChange(speed) {
    playbackSpeed = speed;
  },
  onScrubTime(t) {
    simTime = t;
    rayViz.updateAnimation(simTime);
    panel.updateTimeDisplay(simTime, maxTime);
  },
  onCameraPreset(presetName) {
    const pos = CAMERA_PRESETS[presetName];
    if (pos) bhScene.animateCameraTo(pos, [0, 0, 0], 0.7);
  }
});

// Initialize unified overlay mode cleanly at an iconic 3D tilted angle (~76° inclination)
observerView.setSpin(state.spin);
observerView.setCameraSpherical(
  observerState.inclinationDeg,
  observerState.azimuthDeg,
  observerState.distance
);
syncObserverOptionsEverywhere();
bhScene.setOverlayEnabled(true);
bhScene.camera.position.set(14, 6.2, 23);
bhScene.controls.update();
bhScene.alignOverlayEinsteinSource();
observerView.alignEinsteinSourceBehindBH();

// In overlay mode, turn off equatorial grid & photon wireframe by default? Keep photon sphere subtle & grid on so 3D depth shines!
rebuildSimulation({ resetTime: true });
syncSphericalReadoutFrom3DCamera();

window.addEventListener('resize', () => {
  bhScene.onResize();
  observerView.resize();
});

// Main animation loop
let lastTs = null;
let elapsed = 0;
let fpsFrames = 0;
let fpsAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  if (lastTs === null) lastTs = now;
  const dt = Math.max(0, Math.min(0.05, (now - lastTs) / 1000));
  lastTs = now;
  elapsed += dt;

  // Lightweight rolling FPS meter (updates twice per second)
  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    panel.updateFPS(fpsFrames / fpsAccum);
    fpsFrames = 0;
    fpsAccum = 0;
  }

  if (viewMode === 'overlay' || viewMode === 'rays' || viewMode === 'split') {
    if (isPlaying) {
      simTime += dt * 14.0 * playbackSpeed;
      if (simTime > maxTime) {
        simTime = 0;
      }
      rayViz.updateAnimation(simTime);
      panel.updateTimeDisplay(simTime, maxTime);
    }
    bhScene.update(dt, elapsed);

    const p = bhScene.camera.position;
    const sig = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
    if (sig !== lastRayCameraSignature) {
      lastRayCameraSignature = sig;
      if (viewMode === 'split') {
        observerView.syncFromThreeCamera(bhScene.camera, bhScene.controls.target);
        panel.syncObserverCameraReadout({
          inclinationDeg: observerView.inclinationDeg,
          azimuthDeg: observerView.azimuthDeg,
          distance: observerView.distance
        });
      } else if (viewMode === 'overlay') {
        syncSphericalReadoutFrom3DCamera();
      }
    }
  }

  if (viewMode === 'split' || viewMode === 'observer') {
    observerView.render(elapsed);
  }
}

requestAnimationFrame(animate);
