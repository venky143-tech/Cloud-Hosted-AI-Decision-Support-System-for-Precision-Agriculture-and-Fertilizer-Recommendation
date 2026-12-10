import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Droplets,
  Layers,
  Power,
  RotateCcw,
} from 'lucide-react';
import { FieldProfile } from '../data/agriData';
import { LiveWeatherData } from '../utils/farmLogic';

interface Farm3DSceneViewProps {
  field: FieldProfile;
  fields: FieldProfile[];
  onSelectField: (fieldId: string) => void;
  onTogglePump: () => void;
  weather: LiveWeatherData | null;
}

type CameraPresetId = 'overview' | 'pump' | 'probes' | 'aerial';
type OverlayMode = 'health' | 'moisture' | 'irrigation';

interface ProbeNode {
  id: string;
  label: string;
  zone: string;
  x: number;
  z: number;
  moistureOffset: number;
  phOffset: number;
  tempOffset: number;
}

const PROBE_NODES: ProbeNode[] = [
  { id: 'probe-nw', label: 'Probe N-01', zone: 'North-West Furrow', x: -7.5, z: -5.2, moistureOffset: 2.1, phOffset: 0.1, tempOffset: -0.4 },
  { id: 'probe-ne', label: 'Probe N-02', zone: 'North-East Canopy', x: 7.2, z: -5.0, moistureOffset: -1.6, phOffset: -0.1, tempOffset: 0.5 },
  { id: 'probe-sw', label: 'Probe S-03', zone: 'South-West Drain', x: -7.2, z: 5.4, moistureOffset: 3.4, phOffset: 0.0, tempOffset: -0.2 },
  { id: 'probe-se', label: 'Probe S-04', zone: 'South-East Ridge', x: 7.4, z: 5.2, moistureOffset: -3.2, phOffset: -0.2, tempOffset: 0.8 },
];

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { label: 'Overview', pos: [22.5, 16, 24.5], target: [-1.2, -0.5, 2.4] },
  pump: { label: 'Pump Station', pos: [-9.5, 5.2, 1.8], target: [-15.2, 2.2, -5.8] },
  probes: { label: 'Sensor Array', pos: [14.5, 5.8, 12.5], target: [0.5, 1.4, 0.5] },
  aerial: { label: 'Aerial Top', pos: [0.2, 31, 9.5], target: [0, 0, 0] },
};

function createSoilTextures(soilType: string): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const palette: Record<string, [string, string, string]> = {
    Loamy: ['#5b4331', '#4a3525', '#6e523c'],
    Black: ['#38322e', '#2a2521', '#49403b'],
    Red: ['#7c4430', '#633322', '#92533c'],
    Sandy: ['#8d7552', '#755f40', '#a38964'],
    Clayey: ['#675445', '#524236', '#7b6554'],
  };
  const [base, ridgeDark, ridgeLight] = palette[soilType] ?? palette.Loamy;

  cctx.fillStyle = base;
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Cultivated soil furrows
  const stripeCount = 12;
  const stripeH = size / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const y = i * stripeH;
    const grad = cctx.createLinearGradient(0, y, 0, y + stripeH);
    grad.addColorStop(0, ridgeDark);
    grad.addColorStop(0.45, ridgeLight);
    grad.addColorStop(1, ridgeDark);
    cctx.fillStyle = grad;
    cctx.fillRect(0, y, size, stripeH);

    const bGrad = bctx.createLinearGradient(0, y, 0, y + stripeH);
    bGrad.addColorStop(0, '#383838');
    bGrad.addColorStop(0.5, '#dcdcdc');
    bGrad.addColorStop(1, '#383838');
    bctx.fillStyle = bGrad;
    bctx.fillRect(0, y, size, stripeH);
  }

  // Subtle organic soil grain speckles
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const r = (i % 2) + 1;
    cctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
    cctx.fillRect(x, y, r, r);
    bctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)';
    bctx.fillRect(x, y, r, r);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(4, 3);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 3);

  return { colorMap, bumpMap };
}

function createGaugeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 6;
  ctx.stroke();

  // Pressure arc
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(64, 64, 42, Math.PI * 0.8, Math.PI * 1.9);
  ctx.stroke();

  ctx.strokeStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(64, 64, 42, Math.PI * 1.9, Math.PI * 2.2);
  ctx.stroke();

  // Needle
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(94, 42);
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(64, 64, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BAR', 64, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(12, 26, 18, 0.55)');
  grad.addColorStop(0.6, 'rgba(12, 26, 18, 0.22)');
  grad.addColorStop(1, 'rgba(12, 26, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function terrainHeightAt(x: number, z: number): number {
  const distFromCenter = Math.max(Math.abs(x) - 18, Math.abs(z) - 14, 0);
  if (distFromCenter <= 0) return 0;
  const hill =
    Math.sin(x * 0.08) * Math.cos(z * 0.08) * 1.4 +
    Math.min(distFromCenter * 0.12, 5.2);
  return Math.max(0, hill);
}

export const Farm3DSceneView: React.FC<Farm3DSceneViewProps> = ({
  field,
  fields,
  onSelectField,
  onTogglePump,
  weather,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [overlayMode, setOverlayMode] = useState<OverlayMode>('health');
  const [selectedProbeId, setSelectedProbeId] = useState<string>(PROBE_NODES[0].id);
  const [controlsOpen, setControlsOpen] = useState<boolean>(true);
  const [isSoftGlState, setIsSoftGlState] = useState<boolean>(false);

  // Sync live React props into refs so WebGL scene never tears down on UI updates
  const liveStateRef = useRef({
    field,
    overlayMode,
    selectedProbeId,
  });
  liveStateRef.current = {
    field,
    overlayMode,
    selectedProbeId,
  };

  // Trigger camera transition imperatively without remounting WebGL
  const cameraGoalRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.overview.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.overview.target),
  });

  const soilMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const soilTexturesRef = useRef<{ colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } | null>(null);
  const updateVisualsFnRef = useRef<(() => void) | null>(null);

  const selectedProbe = useMemo(
    () => PROBE_NODES.find((p) => p.id === selectedProbeId) ?? PROBE_NODES[0],
    [selectedProbeId]
  );

  const probeMetrics = useMemo(() => {
    const moisture = Math.max(8, Math.min(96, Number((field.soilMoisture + selectedProbe.moistureOffset).toFixed(1))));
    const ph = Math.max(4.5, Math.min(8.8, Number((field.phLevel + selectedProbe.phOffset).toFixed(1))));
    const temp = Number((field.soilTemp + selectedProbe.tempOffset).toFixed(1));
    const status =
      moisture < field.moistureThreshold
        ? 'Needs Water'
        : moisture > 78
        ? 'Saturated'
        : 'Optimal';
    return { moisture, ph, temp, status };
  }, [field.soilMoisture, field.phLevel, field.soilTemp, field.moistureThreshold, selectedProbe]);

  const applyCameraPreset = (presetId: CameraPresetId) => {
    setCameraPreset(presetId);
    const preset = CAMERA_PRESETS[presetId];
    cameraGoalRef.current.pos.set(...preset.pos);
    cameraGoalRef.current.target.set(...preset.target);
    cameraGoalRef.current.active = true;
  };

  // Keyboard shortcut 'H' to toggle controls dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setControlsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Refresh dynamic colors & materials when field/overlay/probe changes
  useEffect(() => {
    updateVisualsFnRef.current?.();
  }, [
    field.id,
    field.soilMoisture,
    field.soilHealthScore,
    field.moistureThreshold,
    field.pumpOn,
    overlayMode,
    selectedProbeId,
  ]);

  // Swap procedural soil texture when soilType changes
  useEffect(() => {
    const mat = soilMaterialRef.current;
    if (!mat) return;
    const prev = soilTexturesRef.current;
    const next = createSoilTextures(field.soilType);
    mat.map = next.colorMap;
    mat.bumpMap = next.bumpMap;
    mat.needsUpdate = true;
    soilTexturesRef.current = next;
    if (prev) {
      prev.colorMap.dispose();
      prev.bumpMap.dispose();
    }
  }, [field.soilType]);

  // Mount Three.js scene once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    // 1. Detect software WebGL via WEBGL_debug_renderer_info (never user agent)
    const probeCanvas = document.createElement('canvas');
    const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    let rendererStr = '';
    if (probeGl) {
      const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        rendererStr = String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
      const loseCtx = probeGl.getExtension('WEBGL_lose_context');
      loseCtx?.loseContext();
    }
    const isSoftwareGl = /swiftshader|llvmpipe|softpipe|mesa|software/i.test(rendererStr);
    setIsSoftGlState(isSoftwareGl);

    // 2. Renderer setup
    const width = Math.max(mount.clientWidth, 320);
    const height = Math.max(mount.clientHeight, 320);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'farm-3d-canvas');
    mount.appendChild(renderer.domElement);

    // 3. Scene, Sky Horizon & Fog
    const skyColor = new THREE.Color('#cfe6de');
    const scene = new THREE.Scene();
    scene.background = skyColor;
    scene.fog = new THREE.FogExp2(skyColor.getHex(), 0.0105);

    // Studio/outdoor PBR reflections via RoomEnvironment (same on GPU and software GL)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.65;

    // 4. Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.25, 220);
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.minDistance = 6;
    controls.maxDistance = 54;
    controls.update();

    const cancelCameraTransition = () => {
      cameraGoalRef.current.active = false;
    };
    controls.addEventListener('start', cancelCameraTransition);

    // 5. Warm Key Sun Light + Cool Hemisphere Fill
    const hemiLight = new THREE.HemisphereLight('#d6f1ff', '#536847', 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff2d6', 2.05);
    sunLight.position.set(22, 28, 16);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 6;
      sunLight.shadow.camera.far = 75;
      sunLight.shadow.camera.left = -26;
      sunLight.shadow.camera.right = 26;
      sunLight.shadow.camera.top = 22;
      sunLight.shadow.camera.bottom = -22;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);

    // Track disposable resources
    const disposables: { dispose: () => void }[] = [pmremGenerator, envRT];
    const track = <T extends { dispose: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };

    const shadowTex = track(createContactShadowTexture());
    const contactShadowMat = track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    const contactShadowGeo = track(new THREE.CircleGeometry(1, 16));
    contactShadowGeo.rotateX(-Math.PI / 2);

    const addContactShadow = (x: number, y: number, z: number, radius: number) => {
      const m = new THREE.Mesh(contactShadowGeo, contactShadowMat);
      m.position.set(x, y + 0.02, z);
      m.scale.set(radius, 1, radius);
      scene.add(m);
    };

    // 6. Extending Outdoor Terrain (natural horizon perimeter, never a box in a void)
    const outerGeo = track(new THREE.PlaneGeometry(170, 170, 36, 36));
    outerGeo.rotateX(-Math.PI / 2);
    const posAttr = outerGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, terrainHeightAt(vx, vz));
    }
    outerGeo.computeVertexNormals();
    const meadowMat = track(
      new THREE.MeshStandardMaterial({
        color: '#6d9458',
        roughness: 0.92,
        metalness: 0.0,
      })
    );
    const outerTerrain = new THREE.Mesh(outerGeo, meadowMat);
    outerTerrain.receiveShadow = !isSoftwareGl;
    scene.add(outerTerrain);

    // Cultivated Raised Field Parcel (disjoint Y offset +0.06 so zero Z-fighting)
    const initialSoilTex = createSoilTextures(liveStateRef.current.field.soilType);
    soilTexturesRef.current = initialSoilTex;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    initialSoilTex.colorMap.anisotropy = maxAniso;

    const soilMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: initialSoilTex.colorMap,
        bumpMap: initialSoilTex.bumpMap,
        bumpScale: 0.14,
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    soilMaterialRef.current = soilMat;

    const parcelGeo = track(new THREE.BoxGeometry(24.5, 0.24, 18.5));
    const parcelMesh = new THREE.Mesh(parcelGeo, soilMat);
    parcelMesh.position.set(0, 0.12, 0);
    parcelMesh.receiveShadow = !isSoftwareGl;
    scene.add(parcelMesh);

    // Subtle dirt service access road linking Pump Station to field edge
    const roadMat = track(
      new THREE.MeshStandardMaterial({ color: '#b7a488', roughness: 0.95, metalness: 0 })
    );
    const roadGeo = track(new THREE.BoxGeometry(3.2, 0.05, 19.5));
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.position.set(-14.6, 0.03, 0.5);
    roadMesh.receiveShadow = !isSoftwareGl;
    scene.add(roadMesh);

    // 7. Split-Rail Timber Perimeter Fence
    const woodMat = track(
      new THREE.MeshStandardMaterial({ color: '#8a623f', roughness: 0.86, metalness: 0.02 })
    );
    const postGeo = track(new THREE.BoxGeometry(0.18, 1.05, 0.18));
    const railLongGeo = track(new THREE.BoxGeometry(26.2, 0.1, 0.09));
    const railSideGeo = track(new THREE.BoxGeometry(0.09, 0.1, 20.2));

    const fenceGroup = new THREE.Group();
    for (let x = -13; x <= 13; x += 3.25) {
      for (const z of [-10.1, 10.1]) {
        const p = new THREE.Mesh(postGeo, woodMat);
        p.position.set(x, 0.52, z);
        p.castShadow = !isSoftwareGl;
        fenceGroup.add(p);
      }
    }
    for (let z = -7; z <= 7; z += 3.5) {
      const pRight = new THREE.Mesh(postGeo, woodMat);
      pRight.position.set(13.1, 0.52, z);
      pRight.castShadow = !isSoftwareGl;
      fenceGroup.add(pRight);
    }
    for (const z of [-10.1, 10.1]) {
      for (const y of [0.42, 0.82]) {
        const r = new THREE.Mesh(railLongGeo, woodMat);
        r.position.set(0, y, z);
        fenceGroup.add(r);
      }
    }
    for (const y of [0.42, 0.82]) {
      const rRight = new THREE.Mesh(railSideGeo, woodMat);
      rRight.position.set(13.1, y, 0);
      fenceGroup.add(rRight);
    }
    scene.add(fenceGroup);

    // 8. Composite Windbreak Trees around Outer Horizon Perimeter (4 parts each)
    const trunkMat = track(
      new THREE.MeshStandardMaterial({ color: '#5d422c', roughness: 0.9, metalness: 0 })
    );
    const foliageMatA = track(
      new THREE.MeshStandardMaterial({ color: '#2b6a38', roughness: 0.78, metalness: 0.02 })
    );
    const foliageMatB = track(
      new THREE.MeshStandardMaterial({ color: '#397d42', roughness: 0.72, metalness: 0.02 })
    );
    const trunkGeo = track(new THREE.CylinderGeometry(0.24, 0.38, 2.2, 8));
    const coneLowGeo = track(new THREE.ConeGeometry(1.85, 2.8, 9));
    const coneMidGeo = track(new THREE.ConeGeometry(1.45, 2.4, 9));
    const coneTopGeo = track(new THREE.ConeGeometry(0.95, 1.8, 9));

    const treeCoords: [number, number, number][] = [
      [-23, -15, 1.15],
      [-17, -18, 0.95],
      [-9, -19, 1.2],
      [2, -19, 1.05],
      [13, -18, 1.18],
      [21, -14, 1.0],
      [22, -4, 1.12],
      [23, 7, 0.96],
      [19, 16, 1.15],
      [-22, 14, 1.08],
      [-25, 2, 1.0],
    ];
    for (const [tx, tz, sc] of treeCoords) {
      const ty = terrainHeightAt(tx, tz);
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.1;
      trunk.castShadow = !isSoftwareGl;
      const c1 = new THREE.Mesh(coneLowGeo, foliageMatA);
      c1.position.y = 2.6;
      c1.castShadow = !isSoftwareGl;
      const c2 = new THREE.Mesh(coneMidGeo, foliageMatB);
      c2.position.y = 4.0;
      c2.castShadow = !isSoftwareGl;
      const c3 = new THREE.Mesh(coneTopGeo, foliageMatA);
      c3.position.y = 5.1;
      tree.add(trunk, c1, c2, c3);
      tree.position.set(tx, ty, tz);
      tree.scale.setScalar(sc);
      scene.add(tree);
      addContactShadow(tx, ty, tz, 2.1 * sc);
    }

    // 9. Hero Landmark: Composite Water Pump & Storage Tank Station (11 distinct parts)
    const pumpStation = new THREE.Group();
    pumpStation.position.set(-15.5, 0, -5.8);

    const concreteMat = track(
      new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.92, metalness: 0.04 })
    );
    const tankEnamelMat = track(
      new THREE.MeshStandardMaterial({ color: '#e2ece9', roughness: 0.34, metalness: 0.35 })
    );
    const steelTrimMat = track(
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.32, metalness: 0.72 })
    );
    const pumpBodyMat = track(
      new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.42, metalness: 0.48 })
    );
    const pipeMat = track(
      new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.3, metalness: 0.55 })
    );
    const solarGlassMat = track(
      new THREE.MeshStandardMaterial({ color: '#172554', roughness: 0.14, metalness: 0.65 })
    );
    const pumpStatusBeaconMat = track(
      new THREE.MeshStandardMaterial({
        color: '#22c55e',
        emissive: '#16a34a',
        emissiveIntensity: 0.85,
        roughness: 0.25,
      })
    );

    // Part 1: Concrete foundation slab
    const slab = new THREE.Mesh(track(new THREE.BoxGeometry(5.0, 0.32, 4.4)), concreteMat);
    slab.position.set(0, 0.16, 0);
    slab.receiveShadow = !isSoftwareGl;
    slab.castShadow = !isSoftwareGl;
    pumpStation.add(slab);

    // Part 2: Main Water Storage Tank cylinder
    const tankBody = new THREE.Mesh(track(new THREE.CylinderGeometry(1.45, 1.5, 3.6, 20)), tankEnamelMat);
    tankBody.position.set(-0.7, 2.12, -0.35);
    tankBody.castShadow = !isSoftwareGl;
    pumpStation.add(tankBody);

    // Part 3: Domed Lathe top cap on tank
    const domePts = [
      new THREE.Vector2(1.48, 0),
      new THREE.Vector2(1.32, 0.28),
      new THREE.Vector2(0.85, 0.55),
      new THREE.Vector2(0.28, 0.72),
      new THREE.Vector2(0.0, 0.76),
    ];
    const tankDome = new THREE.Mesh(track(new THREE.LatheGeometry(domePts, 20)), steelTrimMat);
    tankDome.position.set(-0.7, 3.92, -0.35);
    pumpStation.add(tankDome);

    // Part 4 & 5: Tank steel reinforcement rings
    const ringGeo = track(new THREE.TorusGeometry(1.49, 0.055, 8, 24));
    ringGeo.rotateX(Math.PI / 2);
    for (const ry of [1.2, 2.8]) {
      const band = new THREE.Mesh(ringGeo, steelTrimMat);
      band.position.set(-0.7, ry, -0.35);
      pumpStation.add(band);
    }

    // Part 6: Sight-glass level gauge tube
    const gaugeGlassMat = track(
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.3, roughness: 0.15 })
    );
    const sightTube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 10)), gaugeGlassMat);
    sightTube.position.set(0.82, 2.0, -0.35);
    pumpStation.add(sightTube);

    // Part 7: Electric Centrifugal Pump Housing & Motor
    const pumpMotor = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.45, 1.35, 14)), pumpBodyMat);
    pumpMotor.rotation.z = Math.PI / 2;
    pumpMotor.position.set(1.35, 0.78, 0.75);
    pumpMotor.castShadow = !isSoftwareGl;
    pumpStation.add(pumpMotor);

    const pumpImpeller = new THREE.Mesh(track(new THREE.CylinderGeometry(0.55, 0.55, 0.36, 14)), steelTrimMat);
    pumpImpeller.rotation.z = Math.PI / 2;
    pumpImpeller.position.set(0.65, 0.78, 0.75);
    pumpStation.add(pumpImpeller);

    // Part 8: Control Cabinet with Procedural Pressure Gauge Dial & Beacon
    const cabinet = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 1.35, 0.65)), steelTrimMat);
    cabinet.position.set(1.55, 1.0, -1.15);
    cabinet.castShadow = !isSoftwareGl;
    pumpStation.add(cabinet);

    const gaugeTex = track(createGaugeTexture());
    const gaugeMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, map: gaugeTex, roughness: 0.3 }));
    const gaugeDial = new THREE.Mesh(track(new THREE.CircleGeometry(0.24, 18)), gaugeMat);
    gaugeDial.rotation.y = Math.PI / 2;
    gaugeDial.position.set(1.99, 1.25, -1.15);
    pumpStation.add(gaugeDial);

    const beacon = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.13, 0.22, 12)), pumpStatusBeaconMat);
    beacon.position.set(1.55, 1.79, -1.15);
    pumpStation.add(beacon);

    // Part 9: Curved TubeGeometry Supply Pipe connecting Pump into Field Manifold
    const pipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.7, 0.8, 0.9),
      new THREE.Vector3(0.6, 0.8, 0.75),
      new THREE.Vector3(2.1, 0.8, 0.75),
      new THREE.Vector3(3.1, 0.36, 1.9),
      new THREE.Vector3(3.4, 0.3, 5.8),
    ]);
    const mainPipe = new THREE.Mesh(track(new THREE.TubeGeometry(pipeCurve, 24, 0.13, 10, false)), pipeMat);
    mainPipe.castShadow = !isSoftwareGl;
    pumpStation.add(mainPipe);

    // Part 10 & 11: Tilted Solar Power Mast on Station
    const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.1, 3.6, 10)), steelTrimMat);
    mast.position.set(1.75, 2.0, -1.5);
    pumpStation.add(mast);

    const solarPanelFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.7, 0.08, 1.1)), steelTrimMat);
    solarPanelFrame.position.set(1.75, 3.85, -1.5);
    solarPanelFrame.rotation.x = 0.42;
    pumpStation.add(solarPanelFrame);

    const solarCellFace = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 0.03, 0.96)), solarGlassMat);
    solarCellFace.position.set(1.75, 3.9, -1.5);
    solarCellFace.rotation.x = 0.42;
    pumpStation.add(solarCellFace);

    scene.add(pumpStation);
    addContactShadow(-15.5, 0, -5.8, 3.6);

    // 10. Irrigation Drip Lateral Lines & Sprinkler Risers across the Field
    const lateralMat = track(
      new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.45, metalness: 0.3 })
    );
    const lateralGeo = track(new THREE.CylinderGeometry(0.055, 0.055, 23.4, 8));
    lateralGeo.rotateZ(Math.PI / 2);
    const riserGeo = track(new THREE.CylinderGeometry(0.045, 0.06, 0.95, 8));
    const nozzleGeo = track(new THREE.CylinderGeometry(0.11, 0.05, 0.12, 8));

    const sprinklerPositions: [number, number][] = [];
    const lateralZs = [-6.2, -2.05, 2.05, 6.2];
    for (const lz of lateralZs) {
      const pipe = new THREE.Mesh(lateralGeo, lateralMat);
      pipe.position.set(0, 0.28, lz);
      scene.add(pipe);
      for (const sx of [-6.5, 0, 6.5]) {
        const riser = new THREE.Mesh(riserGeo, steelTrimMat);
        riser.position.set(sx, 0.72, lz);
        const nozzle = new THREE.Mesh(nozzleGeo, pipeMat);
        nozzle.position.set(sx, 1.24, lz);
        scene.add(riser, nozzle);
        sprinklerPositions.push([sx, lz]);
      }
    }

    // Animated Water Spray InstancedMesh (visible & animating when pumpOn === true)
    const dropletsPerSprinkler = 14;
    const totalDroplets = sprinklerPositions.length * dropletsPerSprinkler;
    const dropletGeo = track(new THREE.SphereGeometry(0.075, 6, 6));
    const dropletMat = track(
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0ea5e9',
        emissiveIntensity: 0.35,
        roughness: 0.12,
        transparent: true,
        opacity: 0.85,
      })
    );
    const sprayMesh = new THREE.InstancedMesh(dropletGeo, dropletMat, totalDroplets);
    sprayMesh.frustumCulled = false;
    scene.add(sprayMesh);

    // 11. Instanced Crop Rows (~216 crops across 9 furrowed rows)
    const cropPositions: { x: number; z: number; scale: number; rot: number; variance: number }[] = [];
    for (let rz = -7.6; rz <= 7.6; rz += 1.9) {
      for (let cx = -10.8; cx <= 10.8; cx += 0.94) {
        // Leave slight clearing directly around probe collars
        const tooCloseToProbe = PROBE_NODES.some(
          (p) => Math.hypot(cx - p.x, rz - p.z) < 1.15
        );
        if (tooCloseToProbe) continue;
        const hash = Math.abs(Math.sin(cx * 12.9898 + rz * 78.233) * 43758.5453) % 1;
        cropPositions.push({
          x: cx + (hash - 0.5) * 0.16,
          z: rz + (((hash * 7) % 1) - 0.5) * 0.12,
          scale: 0.85 + hash * 0.32,
          rot: hash * Math.PI * 2,
          variance: (hash - 0.5) * 14,
        });
      }
    }

    // Sculpted 5-blade arching crop tuft BufferGeometry (reads organically like wheat/corn foliage)
    const bladePositions: number[] = [];
    const addBlade = (angle: number, lean: number, height: number, width: number) => {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const px = -sa * width;
      const pz = ca * width;
      const midR = lean * 0.48;
      const tipR = lean;
      const b0: [number, number, number] = [-px, 0, -pz];
      const b1: [number, number, number] = [px, 0, pz];
      const m0: [number, number, number] = [ca * midR - px * 0.65, height * 0.56, sa * midR - pz * 0.65];
      const m1: [number, number, number] = [ca * midR + px * 0.65, height * 0.56, sa * midR + pz * 0.65];
      const tip: [number, number, number] = [ca * tipR, height, sa * tipR];
      // Lower quad (2 triangles) + upper tip triangle
      bladePositions.push(...b0, ...b1, ...m1, ...b0, ...m1, ...m0, ...m0, ...m1, ...tip);
    };
    addBlade(0.0, 0.34, 0.96, 0.11);
    addBlade(1.26, 0.38, 0.88, 0.11);
    addBlade(2.51, 0.32, 0.94, 0.11);
    addBlade(3.77, 0.36, 0.86, 0.11);
    addBlade(5.03, 0.35, 0.92, 0.11);
    addBlade(0.6, 0.1, 1.08, 0.08); // central upright shoot

    const cropGeo = track(new THREE.BufferGeometry());
    cropGeo.setAttribute('position', new THREE.Float32BufferAttribute(bladePositions, 3));
    cropGeo.computeVertexNormals();

    const cropMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
    );
    const cropInstanced = new THREE.InstancedMesh(cropGeo, cropMat, cropPositions.length);
    cropInstanced.castShadow = !isSoftwareGl;
    cropInstanced.receiveShadow = !isSoftwareGl;
    cropInstanced.frustumCulled = false;

    const _dummy = new THREE.Object3D();
    const _color = new THREE.Color();
    cropPositions.forEach((cp, idx) => {
      _dummy.position.set(cp.x, 0.24, cp.z);
      _dummy.rotation.set(0, cp.rot, 0);
      _dummy.scale.set(cp.scale, cp.scale * (0.95 + (idx % 3) * 0.08), cp.scale);
      _dummy.updateMatrix();
      cropInstanced.setMatrixAt(idx, _dummy.matrix);
    });
    cropInstanced.instanceMatrix.needsUpdate = true;
    cropInstanced.computeBoundingSphere();
    scene.add(cropInstanced);

    // 12. 4 Clickable Composite IoT Sensor Probe Towers (6 parts each)
    const probeInteractables: THREE.Object3D[] = [];
    const probeBeaconMats = new Map<string, THREE.MeshStandardMaterial>();
    const probeSelectionRings = new Map<string, THREE.Mesh>();

    const collarGeo = track(new THREE.CylinderGeometry(0.28, 0.34, 0.18, 12));
    const poleGeo = track(new THREE.CylinderGeometry(0.06, 0.075, 2.0, 10));
    const boxGeo = track(new THREE.BoxGeometry(0.46, 0.56, 0.34));
    const capGeo = track(new THREE.BoxGeometry(0.56, 0.06, 0.44));
    const antennaGeo = track(new THREE.CylinderGeometry(0.015, 0.02, 0.65, 6));
    const beaconRingGeo = track(new THREE.TorusGeometry(0.18, 0.045, 8, 16));
    beaconRingGeo.rotateX(Math.PI / 2);
    const selectRingGeo = track(new THREE.RingGeometry(0.58, 0.78, 24));
    selectRingGeo.rotateX(-Math.PI / 2);

    const probeHousingMat = track(
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.36, metalness: 0.15 })
    );
    const selectRingMat = track(
      new THREE.MeshBasicMaterial({ color: '#10b981', side: THREE.DoubleSide })
    );

    for (const node of PROBE_NODES) {
      const group = new THREE.Group();
      group.position.set(node.x, 0.24, node.z);
      group.userData = { probeId: node.id };

      const collar = new THREE.Mesh(collarGeo, steelTrimMat);
      collar.position.y = 0.09;

      const pole = new THREE.Mesh(poleGeo, steelTrimMat);
      pole.position.y = 1.05;
      pole.castShadow = !isSoftwareGl;

      const housing = new THREE.Mesh(boxGeo, probeHousingMat);
      housing.position.y = 1.55;
      housing.castShadow = !isSoftwareGl;

      const solarCap = new THREE.Mesh(capGeo, solarGlassMat);
      solarCap.position.y = 1.98;
      solarCap.rotation.x = 0.25;

      const antenna = new THREE.Mesh(antennaGeo, steelTrimMat);
      antenna.position.set(0.16, 2.25, -0.06);

      const bMat = track(
        new THREE.MeshStandardMaterial({
          color: '#22c55e',
          emissive: '#16a34a',
          emissiveIntensity: 0.75,
          roughness: 0.25,
        })
      );
      probeBeaconMats.set(node.id, bMat);
      const bRing = new THREE.Mesh(beaconRingGeo, bMat);
      bRing.position.y = 1.12;

      const sRing = new THREE.Mesh(selectRingGeo, selectRingMat);
      sRing.position.y = 0.04;
      sRing.visible = node.id === liveStateRef.current.selectedProbeId;
      probeSelectionRings.set(node.id, sRing);

      // Invisible generous hit-target cylinder for reliable click picking
      const hitMesh = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.65, 0.65, 2.5, 8)),
        track(new THREE.MeshBasicMaterial({ visible: false }))
      );
      hitMesh.position.y = 1.25;
      hitMesh.userData = { probeId: node.id };
      probeInteractables.push(hitMesh);

      group.add(collar, pole, housing, solarCap, antenna, bRing, sRing, hitMesh);
      scene.add(group);
      addContactShadow(node.x, 0.24, node.z, 0.72);
    }

    // Dynamic update function for crop colors, probe beacons, and pump beacon
    const updateSceneVisuals = () => {
      const { field: f, overlayMode: mode, selectedProbeId: activeProbe } = liveStateRef.current;

      // Pump status beacon
      if (f.pumpOn) {
        pumpStatusBeaconMat.color.set('#22c55e');
        pumpStatusBeaconMat.emissive.set('#16a34a');
        pumpStatusBeaconMat.emissiveIntensity = 0.95;
        lateralMat.color.set('#0284c7');
      } else {
        pumpStatusBeaconMat.color.set('#f59e0b');
        pumpStatusBeaconMat.emissive.set('#b45309');
        pumpStatusBeaconMat.emissiveIntensity = 0.4;
        lateralMat.color.set('#334155');
      }

      // Update crop colors based on live field telemetry + overlay mode
      for (let i = 0; i < cropPositions.length; i++) {
        const cp = cropPositions[i];
        if (mode === 'moisture') {
          const localMoisture = f.soilMoisture + cp.variance * 0.45;
          if (localMoisture < f.moistureThreshold) {
            _color.set('#b45309'); // dry warm amber
          } else if (localMoisture > 68) {
            _color.set('#0f766e'); // saturated deep teal
          } else {
            _color.set('#15803d'); // ideal deep green
          }
        } else if (mode === 'irrigation') {
          _color.set(f.pumpOn ? '#047857' : '#3f6212');
        } else {
          // Crop health overlay — rich natural agronomic greens
          const score = f.soilHealthScore + cp.variance * 0.35;
          if (score >= 85) {
            _color.setHSL(0.32 + cp.variance * 0.0025, 0.58, 0.24);
          } else if (score >= 70) {
            _color.setHSL(0.24 + cp.variance * 0.0025, 0.56, 0.28);
          } else {
            _color.set('#a16207');
          }
        }
        cropInstanced.setColorAt(i, _color);
      }
      if (cropInstanced.instanceColor) {
        cropInstanced.instanceColor.needsUpdate = true;
      }

      // Probe beacons & ground selection ring
      for (const node of PROBE_NODES) {
        const m = f.soilMoisture + node.moistureOffset;
        const mat = probeBeaconMats.get(node.id);
        if (mat) {
          if (m < f.moistureThreshold) {
            mat.color.set('#f59e0b');
            mat.emissive.set('#d97706');
          } else {
            mat.color.set('#22c55e');
            mat.emissive.set('#16a34a');
          }
        }
        const sRing = probeSelectionRings.get(node.id);
        if (sRing) {
          sRing.visible = node.id === activeProbe;
        }
      }

      sprayMesh.visible = f.pumpOn;
    };

    updateVisualsFnRef.current = updateSceneVisuals;
    updateSceneVisuals();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // 13. Raycaster for Probe Selection (raycasts ONLY against the 4 probe hit meshes)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const setPointerFromEvent = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      setPointerFromEvent(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(probeInteractables, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 6) return; // user was orbiting
      setPointerFromEvent(e);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(probeInteractables, false);
      if (hits.length > 0) {
        const probeId = hits[0].object.userData?.probeId as string | undefined;
        if (probeId) {
          setSelectedProbeId(probeId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // 14. ResizeObserver
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 280);
        const h = Math.max(Math.floor(entry.contentRect.height), 280);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    ro.observe(mount);

    // 15. Animation Loop — Paced via afterDraw() on software GL, rAF on GPU
    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    const _sprayDummy = new THREE.Object3D();

    const afterDraw = (next: () => void) => {
      const gl = renderer.getContext();
      if (!(gl instanceof WebGL2RenderingContext)) {
        timerId = window.setTimeout(next, 120);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        timerId = window.setTimeout(next, 120);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) {
          gl.deleteSync(sync);
          timerId = window.setTimeout(next, 85);
        } else {
          timerId = window.setTimeout(poll, 16);
        }
      };
      poll();
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      elapsed += dt;

      // Smooth exponential camera preset transition
      if (cameraGoalRef.current.active) {
        const lambda = 5.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraGoalRef.current.pos.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraGoalRef.current.pos.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraGoalRef.current.pos.z, lambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraGoalRef.current.target.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraGoalRef.current.target.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraGoalRef.current.target.z, lambda, dt);
        if (
          camera.position.distanceTo(cameraGoalRef.current.pos) < 0.08 &&
          controls.target.distanceTo(cameraGoalRef.current.target) < 0.08
        ) {
          cameraGoalRef.current.active = false;
        }
      }

      // Animate irrigation water spray arcs when pump is ON
      if (liveStateRef.current.field.pumpOn) {
        let idx = 0;
        for (let s = 0; s < sprinklerPositions.length; s++) {
          const [sx, sz] = sprinklerPositions[s];
          const baseSpin = elapsed * 2.2 + s * 0.9;
          for (let d = 0; d < dropletsPerSprinkler; d++) {
            const phase = (elapsed * 1.45 + d / dropletsPerSprinkler) % 1;
            const angle = baseSpin + (d % 4) * (Math.PI / 2);
            const radius = phase * 2.45;
            const arcY = 1.24 + Math.sin(phase * Math.PI) * 1.15 - phase * 0.85;
            _sprayDummy.position.set(
              sx + Math.cos(angle) * radius,
              Math.max(0.28, arcY),
              sz + Math.sin(angle) * radius
            );
            const dropScale = 0.7 + (1 - phase) * 0.65;
            _sprayDummy.scale.setScalar(dropScale);
            _sprayDummy.updateMatrix();
            sprayMesh.setMatrixAt(idx++, _sprayDummy.matrix);
          }
        }
        sprayMesh.instanceMatrix.needsUpdate = true;
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
      controls.removeEventListener('start', cancelCameraTransition);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      if (soilTexturesRef.current) {
        soilTexturesRef.current.colorMap.dispose();
        soilTexturesRef.current.bumpMap.dispose();
        soilTexturesRef.current = null;
      }
      soilMaterialRef.current = null;
      updateVisualsFnRef.current = null;
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <section
      aria-label="3D Farm Digital Twin"
      className="relative w-full h-[calc(100vh-7.5rem)] min-h-[580px] rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-[#cfe6de]"
      data-testid="farm-3d-viewport"
      data-pump-state={field.pumpOn ? 'on' : 'off'}
      data-overlay-mode={overlayMode}
      data-software-gl={isSoftGlState ? 'true' : 'false'}
    >
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Minimal Top-Left Title Strip (solid/translucent fill, no backdrop-blur) */}
      <div className="pointer-events-none absolute top-4 left-4 flex flex-wrap items-center gap-2">
        <div className="pointer-events-auto rounded-xl bg-slate-900/90 text-white px-3.5 py-2 border border-white/10 shadow-md">
          <div className="flex items-center gap-2">
            <h1 className="font-display text-sm font-bold tracking-tight">
              3D Digital Twin — {field.name}
            </h1>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                field.pumpOn ? 'bg-emerald-500/25 text-emerald-200' : 'bg-amber-500/25 text-amber-200'
              }`}
            >
              Pump {field.pumpOn ? 'ON' : 'OFF'}
            </span>
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5">
            {field.crop} · {field.acres} ac · {field.soilType} Soil · Drag to orbit, click any sensor tower
            {weather ? ` · ${weather.current.temperatureC}°C ${weather.current.condition}` : ''}
          </p>
        </div>
      </div>

      {/* Single Collapsible Bottom Control Dock (NO backdrop-blur over WebGL) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-4xl flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => setControlsOpen((prev) => !prev)}
          aria-expanded={controlsOpen}
          className="px-3.5 py-1.5 rounded-full bg-slate-900/92 hover:bg-slate-800 text-white text-xs font-semibold border border-white/15 shadow-md flex items-center gap-1.5 cursor-pointer"
        >
          {controlsOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Controls (H)</span>
            </>
          )}
        </button>

        {controlsOpen && (
          <div className="w-full rounded-2xl bg-slate-900/92 text-white border border-white/15 shadow-xl p-3.5 space-y-3">
            {/* Row 1: Field, Camera Views, Overlay Modes, Pump Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="twin3d-field-select" className="sr-only">
                  Select Field Parcel
                </label>
                <select
                  id="twin3d-field-select"
                  value={field.id}
                  onChange={(e) => onSelectField(e.target.value)}
                  className="bg-slate-800 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-white/15 focus:outline-none focus:ring-2 focus:ring-emerald-400 cursor-pointer"
                >
                  {fields.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.crop})
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 bg-slate-800/90 p-1 rounded-lg border border-white/10">
                  <Camera className="w-3.5 h-3.5 text-emerald-300 mx-1" aria-hidden="true" />
                  {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((presetKey) => (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() => applyCameraPreset(presetKey)}
                      className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                        cameraPreset === presetKey
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {CAMERA_PRESETS[presetKey].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-800/90 p-1 rounded-lg border border-white/10">
                  <Layers className="w-3.5 h-3.5 text-sky-300 mx-1" aria-hidden="true" />
                  {(
                    [
                      { id: 'health', label: 'Crop Health' },
                      { id: 'moisture', label: 'Moisture' },
                      { id: 'irrigation', label: 'Irrigation' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setOverlayMode(m.id)}
                      className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                        overlayMode === m.id
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onTogglePump}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    field.pumpOn
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-slate-700 hover:bg-slate-600 text-slate-100'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{field.pumpOn ? 'Stop Pump' : 'Start Pump'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => applyCameraPreset('overview')}
                  aria-label="Reset camera view"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Row 2: Active IoT Probe Inspector Bar */}
            <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                <span className="text-slate-400 font-medium mr-1">Inspect Probe:</span>
                {PROBE_NODES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProbeId(p.id)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                      selectedProbeId === p.id
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-transparent'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <span className="text-slate-300">
                  <strong className="text-white">{selectedProbe.zone}</strong>
                </span>
                <span className="flex items-center gap-1 text-sky-300 font-semibold">
                  <Droplets className="w-3 h-3" />
                  {probeMetrics.moisture}%
                </span>
                <span className="text-slate-200">pH {probeMetrics.ph}</span>
                <span className="text-slate-200">{probeMetrics.temp}°C</span>
                <span className="text-slate-300">Battery {field.batteryLevel}%</span>
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    probeMetrics.status === 'Optimal'
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {probeMetrics.status}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
