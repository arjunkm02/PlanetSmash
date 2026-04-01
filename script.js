// ============================================================
// PLANET SMASH — Complete Game Engine
// ============================================================
"use strict";

// ── GLOBALS ───────────────────────────────────────────────
const THREE = window.THREE;
const gsap = window.gsap;

let scene, camera, renderer, clock;
let planet, planetMesh, atmosphereMesh, cloudMesh;
let stars, starField;
let particles = [];
let projectiles = [];
let blackHoles = [];
let alienUFOs = [];
let laserBeams = [];
let damageDecals = [];

let currentWeapon = "laser";
let destructionPct = 0;
let isMouseDown = false;
let isDragging = false;
let lastMousePos = { x: 0, y: 0 };
let mousePos = { x: 0, y: 0 };
let mouseWorld = new THREE.Vector3();
let frameCount = 0;
let lastFPSTime = performance.now();
let fps = 60;
let isLaserFiring = false;
let laserStartTime = 0;
let meteorShowerActive = false;
let gameDestroyed = false;

const PLANET_RADIUS = 2.5;
const MAX_PARTICLES = 800;
const DAMAGE_STAGES = [0, 20, 45, 70, 90, 100];

// Damage canvas for texture painting
let damageCanvas, damageCtx, damageTexture;

// ── INIT ──────────────────────────────────────────────────
function init() {
  setupRenderer();
  setupScene();
  setupLights();
  createStarField();
  createPlanet();
  setupEventListeners();
  setupUI();
  animate();

  // Fake loading
  const fill = document.querySelector(".loader-fill");
  let prog = 0;
  const interval = setInterval(() => {
    prog += Math.random() * 15 + 5;
    if (prog >= 100) {
      prog = 100;
      clearInterval(interval);
      setTimeout(() => {
        document.getElementById("loading-screen").classList.add("hidden");
        logEvent("🌍 Planet Earth initialized. Ready for destruction.", "info");
      }, 400);
    }
    fill.style.width = prog + "%";
  }, 120);
}

function setupRenderer() {
  const canvas = document.getElementById("game-canvas");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
}

function setupScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000008);
  scene.fog = new THREE.FogExp2(0x000008, 0.015);

  camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.1,
    500,
  );
  camera.position.set(0, 0, 7);

  clock = new THREE.Clock();
}

function setupLights() {
  const ambient = new THREE.AmbientLight(0x111133, 0.8);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff5e0, 2.5);
  sun.position.set(8, 4, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  // Rim light
  const rim = new THREE.DirectionalLight(0x002244, 0.5);
  rim.position.set(-6, -2, -4);
  scene.add(rim);
}

// ── STAR FIELD ────────────────────────────────────────────
function createStarField() {
  const geometry = new THREE.BufferGeometry();
  const count = 4000;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = 80 + Math.random() * 120;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);
    sizes[i] = Math.random() * 2 + 0.5;

    const c = new THREE.Color();
    const hue =
      Math.random() < 0.85 ? 0.6 + Math.random() * 0.15 : Math.random();
    c.setHSL(hue, 0.3 + Math.random() * 0.5, 0.7 + Math.random() * 0.3);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 0.8,
    vertexColors: true,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.9,
  });

  stars = new THREE.Points(geometry, material);
  scene.add(stars);
}

// ── PLANET CREATION ───────────────────────────────────────
function createPlanet() {
  // Damage canvas
  damageCanvas = document.createElement("canvas");
  damageCanvas.width = 1024;
  damageCanvas.height = 512;
  damageCtx = damageCanvas.getContext("2d");
  damageCtx.fillStyle = "black";
  damageCtx.fillRect(0, 0, 1024, 512);
  damageTexture = new THREE.CanvasTexture(damageCanvas);

  // Planet group
  planet = new THREE.Group();
  scene.add(planet);

  // Main sphere
  const geo = new THREE.SphereGeometry(PLANET_RADIUS, 64, 64);

  // Generate a procedural Earth-like texture
  const baseCanvas = generatePlanetTexture();
  const baseTexture = new THREE.CanvasTexture(baseCanvas);
  const bumpCanvas = generateBumpMap();
  const bumpTexture = new THREE.CanvasTexture(bumpCanvas);

  const mat = new THREE.MeshStandardMaterial({
    map: baseTexture,
    bumpMap: bumpTexture,
    bumpScale: 0.08,
    roughness: 0.75,
    metalness: 0.05,
  });

  // Damage layer via second material using alphaMap approach
  // We blend a second mesh on top for damage
  planetMesh = new THREE.Mesh(geo, mat);
  planetMesh.castShadow = true;
  planetMesh.receiveShadow = true;
  planet.add(planetMesh);

  // Damage overlay mesh
  const damageGeo = new THREE.SphereGeometry(PLANET_RADIUS + 0.002, 64, 64);
  const damageMat = new THREE.MeshStandardMaterial({
    alphaMap: damageTexture,
    transparent: true,
    map: createDamageColorMap(),
    roughness: 1,
    metalness: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const damageMesh = new THREE.Mesh(damageGeo, damageMat);
  planet.add(damageMesh);
  planet.damageMesh = damageMesh;
  planet.damageMat = damageMat;

  // Atmosphere glow
  const atmGeo = new THREE.SphereGeometry(PLANET_RADIUS + 0.12, 32, 32);
  const atmMat = new THREE.MeshPhongMaterial({
    color: 0x4499ff,
    transparent: true,
    opacity: 0.18,
    side: THREE.FrontSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  atmosphereMesh = new THREE.Mesh(atmGeo, atmMat);
  planet.add(atmosphereMesh);

  // Outer glow
  const outerGeo = new THREE.SphereGeometry(PLANET_RADIUS + 0.35, 32, 32);
  const outerMat = new THREE.MeshPhongMaterial({
    color: 0x113366,
    transparent: true,
    opacity: 0.07,
    side: THREE.BackSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outerGlow = new THREE.Mesh(outerGeo, outerMat);
  planet.add(outerGlow);
  planet.outerGlow = outerGlow;

  // Cloud layer
  const cloudCanvas = generateCloudTexture();
  const cloudTex = new THREE.CanvasTexture(cloudCanvas);
  const cloudGeo = new THREE.SphereGeometry(PLANET_RADIUS + 0.05, 48, 48);
  const cloudMat = new THREE.MeshStandardMaterial({
    map: cloudTex,
    alphaMap: cloudTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
  });
  cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
  planet.add(cloudMesh);
}

function generatePlanetTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext("2d");

  // Ocean
  ctx.fillStyle = "#0a2a5e";
  ctx.fillRect(0, 0, 1024, 512);

  // Ocean variation
  for (let i = 0; i < 200; i++) {
    const x = Math.random() * 1024,
      y = Math.random() * 512;
    const r = Math.random() * 60 + 10;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(20, 80, 160, 0.3)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Continents
  const continents = [
    { x: 200, y: 180, w: 180, h: 130 },
    { x: 380, y: 150, w: 120, h: 180 },
    { x: 550, y: 200, w: 200, h: 120 },
    { x: 150, y: 330, w: 130, h: 100 },
    { x: 700, y: 260, w: 140, h: 100 },
    { x: 820, y: 180, w: 100, h: 140 },
    { x: 650, y: 100, w: 80, h: 60 },
    { x: 100, y: 100, w: 90, h: 80 },
  ];

  continents.forEach((cont) => {
    for (let j = 0; j < 8; j++) {
      const ox = cont.x + (Math.random() - 0.5) * cont.w;
      const oy = cont.y + (Math.random() - 0.5) * cont.h;
      const rx = cont.w * (0.3 + Math.random() * 0.4);
      const ry = cont.h * (0.3 + Math.random() * 0.4);
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(rx, ry));
      const green =
        Math.random() > 0.4
          ? `rgba(40,${100 + Math.random() * 60},30,0.9)`
          : `rgba(${100 + Math.random() * 50},${80 + Math.random() * 30},20,0.9)`;
      g.addColorStop(0, green);
      g.addColorStop(0.6, "rgba(30,80,20,0.4)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(ox, oy, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Ice caps
  const gN = ctx.createLinearGradient(0, 0, 0, 80);
  gN.addColorStop(0, "rgba(220,235,255,0.95)");
  gN.addColorStop(1, "rgba(220,235,255,0)");
  ctx.fillStyle = gN;
  ctx.fillRect(0, 0, 1024, 80);

  const gS = ctx.createLinearGradient(0, 430, 0, 512);
  gS.addColorStop(0, "rgba(220,235,255,0)");
  gS.addColorStop(1, "rgba(220,235,255,0.95)");
  ctx.fillStyle = gS;
  ctx.fillRect(0, 430, 1024, 82);

  return c;
}

function generateBumpMap() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#444";
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 600; i++) {
    const x = Math.random() * 512,
      y = Math.random() * 256;
    const r = Math.random() * 20 + 2;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const v = Math.floor(Math.random() * 120 + 80);
    g.addColorStop(0, `rgb(${v},${v},${v})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function generateCloudTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 120; i++) {
    const x = Math.random() * 512,
      y = Math.random() * 256;
    const r = Math.random() * 50 + 10;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.4 + Math.random() * 0.4})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function createDamageColorMap() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  // Fire / lava colors for damage
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.2, "#ffaa00");
  g.addColorStop(0.5, "#ff4400");
  g.addColorStop(0.75, "#880000");
  g.addColorStop(1, "#110000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

// ── EVENTS ────────────────────────────────────────────────
function setupEventListeners() {
  const canvas = document.getElementById("game-canvas");

  canvas.addEventListener("mousedown", onMouseDown);
  canvas.addEventListener("mousemove", onMouseMove);
  canvas.addEventListener("mouseup", onMouseUp);
  canvas.addEventListener("wheel", onWheel);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      onMouseDown(touchToMouse(e));
    },
    { passive: false },
  );
  canvas.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
      onMouseMove(touchToMouse(e));
    },
    { passive: false },
  );
  canvas.addEventListener(
    "touchend",
    (e) => {
      e.preventDefault();
      onMouseUp(touchToMouse(e));
    },
    { passive: false },
  );

  window.addEventListener("resize", onResize);
  window.addEventListener("keydown", onKeyDown);
}

function touchToMouse(e) {
  const t = e.touches[0] || e.changedTouches[0];
  return {
    clientX: t.clientX,
    clientY: t.clientY,
    button: 0,
    preventDefault: () => {},
  };
}

function onMouseDown(e) {
  if (e.button === 2) return;
  isMouseDown = true;
  isDragging = false;
  lastMousePos = { x: e.clientX, y: e.clientY };

  if (currentWeapon === "laser") {
    isLaserFiring = true;
    laserStartTime = clock.getElapsedTime();
  } else {
    fireWeapon(e.clientX, e.clientY);
  }
}

function onMouseMove(e) {
  mousePos.x = e.clientX;
  mousePos.y = e.clientY;

  // Update crosshair
  const ch = document.getElementById("crosshair");
  ch.style.left = e.clientX + "px";
  ch.style.top = e.clientY + "px";

  if (isMouseDown) {
    const dx = e.clientX - lastMousePos.x;
    const dy = e.clientY - lastMousePos.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) isDragging = true;

    if (isDragging && currentWeapon !== "laser") {
      // Rotate planet
      planet.rotation.y += dx * 0.008;
      planet.rotation.x += dy * 0.008;
      planet.rotation.x = Math.max(
        -Math.PI / 2.5,
        Math.min(Math.PI / 2.5, planet.rotation.x),
      );
    }

    lastMousePos = { x: e.clientX, y: e.clientY };
  }
}

function onMouseUp(e) {
  isMouseDown = false;
  isLaserFiring = false;
  clearLaserBeams();
}

function onWheel(e) {
  camera.position.z += e.deltaY * 0.01;
  camera.position.z = Math.max(3.5, Math.min(14, camera.position.z));
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function onKeyDown(e) {
  const keys = {
    1: "laser",
    2: "missile",
    3: "asteroid",
    4: "blackhole",
    5: "alien",
    6: "nuke",
  };
  if (keys[e.key]) selectWeapon(keys[e.key]);
  if (e.key === "r" || e.key === "R") resetPlanet();
  if (e.key === "m" || e.key === "M") startMeteorShower();
}

// ── UI SETUP ──────────────────────────────────────────────
function setupUI() {
  document.querySelectorAll(".weapon-btn").forEach((btn) => {
    btn.addEventListener("click", () => selectWeapon(btn.dataset.weapon));
  });
  document.getElementById("reset-btn").addEventListener("click", resetPlanet);
  document
    .getElementById("meteor-btn")
    .addEventListener("click", startMeteorShower);
}

function selectWeapon(w) {
  currentWeapon = w;
  isLaserFiring = false;
  clearLaserBeams();
  document
    .querySelectorAll(".weapon-btn")
    .forEach((b) => b.classList.toggle("active", b.dataset.weapon === w));
  const ch = document.getElementById("crosshair");
  ch.className = `weapon-${w}`;

  const names = {
    laser: "Laser Beam",
    missile: "Nuclear Missile",
    asteroid: "Asteroid Strike",
    blackhole: "Black Hole",
    alien: "Alien Invasion",
    nuke: "Planet Buster Nuke",
  };
  logEvent(`⚙ Weapon selected: ${names[w]}`, "info");
}

// ── RAYCASTING ────────────────────────────────────────────
function getHitPoint(clientX, clientY) {
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObject(planetMesh);
  if (hits.length > 0) return hits[0];
  return null;
}

function getScreenToWorld(clientX, clientY, z = 0) {
  const ndc = new THREE.Vector2(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const t = new THREE.Vector3();
  raycaster.ray.at(camera.position.z - z, t);
  return t;
}

// ── WEAPONS ───────────────────────────────────────────────
function fireWeapon(clientX, clientY) {
  if (gameDestroyed) return;
  switch (currentWeapon) {
    case "missile":
      fireMissile(clientX, clientY);
      break;
    case "asteroid":
      fireAsteroid(clientX, clientY);
      break;
    case "blackhole":
      spawnBlackHole(clientX, clientY);
      break;
    case "alien":
      spawnAlienUFO();
      break;
    case "nuke":
      fireNuke(clientX, clientY);
      break;
  }
}

// LASER
function updateLaser(delta) {
  if (!isLaserFiring || currentWeapon !== "laser") return;
  clearLaserBeams();

  const hit = getHitPoint(mousePos.x, mousePos.y);
  if (!hit) return;

  // Create laser beam visual (line from off-screen to hit point)
  const startPos = new THREE.Vector3()
    .copy(camera.position)
    .normalize()
    .multiplyScalar(15);
  startPos.add(
    new THREE.Vector3(
      (Math.random() - 0.5) * 0.1,
      (Math.random() - 0.5) * 0.1,
      0,
    ),
  );

  const points = [startPos, hit.point];
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({
    color: 0xff2200,
    linewidth: 2,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Line(geo, mat);
  scene.add(beam);
  laserBeams.push(beam);

  // Glow sphere at impact
  const glowGeo = new THREE.SphereGeometry(
    0.08 + Math.sin(clock.getElapsedTime() * 20) * 0.02,
    8,
    8,
  );
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xff6600,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.copy(hit.point);
  scene.add(glow);
  laserBeams.push(glow);

  // Apply damage
  const uvPoint = hit.uv;
  if (uvPoint) {
    paintDamage(
      uvPoint.x,
      uvPoint.y,
      8,
      0.4 + Math.sin(clock.getElapsedTime() * 15) * 0.1,
    );
    addDestruction(0.04 * delta);
  }

  // Particles
  if (Math.random() < 0.4) {
    spawnExplosionParticles(hit.point, 2, 0xff4400, 0.4);
  }

  // Dynamic light flash
  flashExplosionLight(hit.point, 0xff4400, 0.5, 0.1);
}

function clearLaserBeams() {
  laserBeams.forEach((b) => {
    scene.remove(b);
    b.geometry?.dispose();
    b.material?.dispose();
  });
  laserBeams = [];
}

// MISSILE
function fireMissile(clientX, clientY) {
  const hit = getHitPoint(clientX, clientY);
  const target = hit
    ? hit.point.clone()
    : getScreenToWorld(clientX, clientY, 0);

  const startPos = new THREE.Vector3(
    (Math.random() - 0.5) * 12,
    (Math.random() - 0.5) * 8,
    camera.position.z + 2,
  );

  const missileGeo = new THREE.ConeGeometry(0.06, 0.25, 6);
  const missileMat = new THREE.MeshStandardMaterial({
    color: 0xaaaaaa,
    metalness: 0.9,
    roughness: 0.2,
    emissive: 0x222222,
  });
  const missile = new THREE.Mesh(missileGeo, missileMat);
  missile.position.copy(startPos);
  const dir = new THREE.Vector3().subVectors(target, startPos).normalize();
  missile.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  scene.add(missile);

  // Trail
  const trail = createTrail(0xff6600, 0.05);
  scene.add(trail);

  const speed = 8;
  projectiles.push({
    mesh: missile,
    trail,
    target: target.clone(),
    velocity: dir.multiplyScalar(speed),
    type: "missile",
    radius: 0.7,
    power: 1.0,
    hit: !!hit,
    hitUV: hit ? hit.uv : null,
  });

  logEvent("🚀 Missile launched!", "warn");
}

// NUKE
function fireNuke(clientX, clientY) {
  const hit = getHitPoint(clientX, clientY);
  const target = hit
    ? hit.point.clone()
    : getScreenToWorld(clientX, clientY, 0);

  const startPos = new THREE.Vector3(
    (Math.random() - 0.5) * 10,
    6 + Math.random() * 4,
    camera.position.z,
  );

  const geo = new THREE.SphereGeometry(0.18, 12, 12);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x334455,
    metalness: 0.8,
    roughness: 0.3,
    emissive: 0x001122,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(startPos);
  scene.add(mesh);

  const trail = createTrail(0x00aaff, 0.08);
  scene.add(trail);

  const dir = new THREE.Vector3().subVectors(target, startPos).normalize();
  projectiles.push({
    mesh,
    trail,
    target: target.clone(),
    velocity: dir.multiplyScalar(6),
    type: "nuke",
    radius: 1.8,
    power: 3.0,
    hit: !!hit,
    hitUV: hit ? hit.uv : null,
  });

  logEvent("💣 PLANET BUSTER LAUNCHED!", "danger");
}

// ASTEROID
function fireAsteroid(clientX, clientY) {
  const hit = getHitPoint(clientX, clientY);
  const target = hit
    ? hit.point.clone()
    : getScreenToWorld(clientX, clientY, 0);

  const angle = Math.random() * Math.PI * 2;
  const dist = 18;
  const startPos = new THREE.Vector3(
    Math.cos(angle) * dist,
    (Math.random() - 0.5) * dist * 0.6,
    Math.sin(angle) * dist * 0.5 + camera.position.z * 0.5,
  );

  const size = 0.2 + Math.random() * 0.3;
  const geo = new THREE.DodecahedronGeometry(size, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(
      0.4 + Math.random() * 0.2,
      0.3 + Math.random() * 0.1,
      0.2,
    ),
    roughness: 0.95,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(startPos);
  mesh.rotation.set(
    Math.random() * Math.PI,
    Math.random() * Math.PI,
    Math.random() * Math.PI,
  );
  scene.add(mesh);

  const dir = new THREE.Vector3().subVectors(target, startPos).normalize();
  projectiles.push({
    mesh,
    trail: null,
    target: target.clone(),
    velocity: dir.multiplyScalar(7 + Math.random() * 4),
    type: "asteroid",
    radius: 0.5 + size,
    power: 0.8,
    hit: !!hit,
    hitUV: hit ? hit.uv : null,
    rotSpeed: new THREE.Vector3(
      Math.random(),
      Math.random(),
      Math.random(),
    ).multiplyScalar(3),
    size,
  });

  logEvent("☄️ Asteroid inbound!", "warn");
}

// BLACK HOLE
function spawnBlackHole(clientX, clientY) {
  const worldPos = getScreenToWorld(clientX, clientY, 2);

  const geo = new THREE.SphereGeometry(0.3, 16, 16);
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(worldPos);
  scene.add(mesh);

  // Event horizon ring
  const ringGeo = new THREE.TorusGeometry(0.5, 0.06, 8, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xaa00ff,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.copy(worldPos);
  scene.add(ring);

  // Glow
  const glowGeo = new THREE.SphereGeometry(0.8, 16, 16);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0x220044,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.copy(worldPos);
  scene.add(glow);

  blackHoles.push({
    mesh,
    ring,
    glow,
    position: worldPos.clone(),
    life: 5.0,
    maxLife: 5.0,
    pullRadius: 4.0,
    power: 0.8,
    angle: 0,
  });

  logEvent("🕳️ Black hole spawned! Gravity pulling...", "warn");
  screenShake(0.3);
}

// ALIEN
let alienActive = false;
function spawnAlienUFO() {
  if (alienActive) {
    logEvent("👾 Alien already attacking!", "info");
    return;
  }
  alienActive = true;

  // UFO body
  const bodyGeo = new THREE.SphereGeometry(0.4, 16, 8);
  bodyGeo.scale(1, 0.35, 1);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x88ff88,
    metalness: 0.7,
    roughness: 0.3,
    emissive: 0x004400,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);

  const domeGeo = new THREE.SphereGeometry(0.2, 12, 8);
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x00ffaa,
    metalness: 0.5,
    roughness: 0.1,
    emissive: 0x002211,
    transparent: true,
    opacity: 0.85,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.y = 0.18;

  // Lights ring
  const lightRingGeo = new THREE.TorusGeometry(0.42, 0.03, 6, 20);
  const lightRingMat = new THREE.MeshBasicMaterial({
    color: 0x00ff88,
    blending: THREE.AdditiveBlending,
  });
  const lightRing = new THREE.Mesh(lightRingGeo, lightRingMat);

  const ufoGroup = new THREE.Group();
  ufoGroup.add(body);
  ufoGroup.add(dome);
  ufoGroup.add(lightRing);

  const side = Math.random() > 0.5 ? 1 : -1;
  ufoGroup.position.set(side * 6, 3 + Math.random() * 2, 1);
  scene.add(ufoGroup);

  alienUFOs.push({
    group: ufoGroup,
    life: 12.0,
    fireTimer: 0,
    fireInterval: 0.8,
    orbitAngle: Math.atan2(ufoGroup.position.y, ufoGroup.position.x),
    orbitRadius: 5.5,
    orbitSpeed: 0.5,
    beams: [],
  });

  logEvent("👾 ALIEN INVASION! UFO detected!", "alien");
  screenShake(0.2);
}

// ── PROJECTILE UPDATE ─────────────────────────────────────
function updateProjectiles(delta) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.mesh.position.addScaledVector(p.velocity, delta);

    if (p.rotSpeed) {
      p.mesh.rotation.x += p.rotSpeed.x * delta;
      p.mesh.rotation.y += p.rotSpeed.y * delta;
      p.mesh.rotation.z += p.rotSpeed.z * delta;
    }

    // Update trail
    if (p.trail) updateTrail(p.trail, p.mesh.position.clone());

    // Check planet hit
    const distToPlanet = p.mesh.position.distanceTo(planet.position);
    if (distToPlanet < PLANET_RADIUS + 0.2) {
      explode(p);
      scene.remove(p.mesh);
      if (p.trail) scene.remove(p.trail);
      p.mesh.geometry?.dispose();
      p.mesh.material?.dispose();
      projectiles.splice(i, 1);
      continue;
    }

    // Out of bounds
    if (p.mesh.position.length() > 25) {
      scene.remove(p.mesh);
      if (p.trail) scene.remove(p.trail);
      projectiles.splice(i, 1);
    }
  }
}

function explode(p) {
  const pos = p.mesh.position.clone();
  const radius = p.radius;
  const power = p.power;

  // Find UV at impact point
  const dir = new THREE.Vector3().subVectors(pos, planet.position).normalize();
  const phi = Math.acos(dir.y);
  const theta = Math.atan2(dir.z, dir.x) + Math.PI;
  const uv = { x: theta / (Math.PI * 2), y: 1 - phi / Math.PI };

  paintDamage(uv.x, uv.y, radius * 60, power);
  addDestruction(radius * power * 3);

  // Particles
  const count = Math.floor(30 * power);
  const color =
    p.type === "nuke" ? 0x00aaff : p.type === "missile" ? 0xff6600 : 0xff4400;
  spawnExplosionParticles(pos, count, color, 2.5 * power);

  // Shockwave ring
  spawnShockwave(pos, radius * 0.4);

  // Screen shake
  screenShake(power * 0.4);

  // Flash
  flashScreen(power);

  // Dynamic light
  flashExplosionLight(pos, color, 3 * power, 0.6);

  // Log
  const msgs = {
    nuke: "💥 NUCLEAR DETONATION!",
    missile: "💥 Missile impact!",
    asteroid: "☄️ Asteroid impact!",
    blackhole: "",
  };
  if (msgs[p.type]) logEvent(msgs[p.type], "danger");
}

// ── PAINT DAMAGE ──────────────────────────────────────────
function paintDamage(u, v, radius, strength) {
  const x = u * 1024;
  const y = (1 - v) * 512;
  const r = Math.max(radius, 4);

  const g = damageCtx.createRadialGradient(x, y, 0, x, y, r);
  const a = Math.min(strength, 1);
  g.addColorStop(0, `rgba(255,255,255,${a})`);
  g.addColorStop(0.4, `rgba(200,150,0,${a * 0.7})`);
  g.addColorStop(1, "rgba(0,0,0,0)");
  damageCtx.fillStyle = g;
  damageCtx.beginPath();
  damageCtx.arc(x, y, r, 0, Math.PI * 2);
  damageCtx.fill();

  damageTexture.needsUpdate = true;
}

// ── DESTRUCTION METER ─────────────────────────────────────
function addDestruction(amount) {
  if (gameDestroyed) return;
  destructionPct = Math.min(100, destructionPct + amount);
  const fill = document.getElementById("destruction-fill");
  const pct = document.getElementById("destruction-pct");
  fill.style.width = destructionPct + "%";
  pct.textContent = Math.floor(destructionPct) + "%";

  if (destructionPct >= 100) triggerPlanetDestruction();
  else if (destructionPct > 80) {
    fill.style.boxShadow = "0 0 10px #ff2244";
    fill.style.background = "linear-gradient(90deg, #ff4400, #ff0000)";
  } else if (destructionPct > 50) {
    fill.style.boxShadow = "0 0 6px #ff6600";
    fill.style.background = "linear-gradient(90deg, #ffaa00, #ff4400)";
  }

  // Damage atmosphere
  if (atmosphereMesh) {
    const opacity = Math.max(0, 0.18 - destructionPct * 0.0015);
    atmosphereMesh.material.opacity = opacity;
  }
}

function triggerPlanetDestruction() {
  if (gameDestroyed) return;
  gameDestroyed = true;
  logEvent("💀 PLANET DESTROYED!", "danger");

  // Massive explosion sequence
  const positions = [];
  for (let i = 0; i < 20; i++) {
    const pos = new THREE.Vector3(
      (Math.random() - 0.5) * PLANET_RADIUS * 2,
      (Math.random() - 0.5) * PLANET_RADIUS * 2,
      (Math.random() - 0.5) * PLANET_RADIUS * 2,
    );
    positions.push(pos);
  }

  let i = 0;
  const seq = setInterval(() => {
    if (i >= positions.length) {
      clearInterval(seq);
      // Final explosion
      spawnExplosionParticles(planet.position, 200, 0xff6600, 8);
      spawnShockwave(planet.position, 3);
      flashScreen(5);
      screenShake(2);
      gsap.to(planet.scale, {
        x: 0.01,
        y: 0.01,
        z: 0.01,
        duration: 1.5,
        ease: "back.in",
        onComplete: showDeathScreen,
      });
      return;
    }
    const p = positions[i++];
    p.add(planet.position);
    spawnExplosionParticles(p, 30, 0xff4400, 3);
    spawnShockwave(p, 0.8);
    screenShake(0.5);
    flashScreen(1.5);
  }, 150);
}

function showDeathScreen() {
  let div = document.getElementById("death-screen");
  if (!div) {
    div = document.createElement("div");
    div.id = "death-screen";
    div.innerHTML = `
      <div class="death-title">PLANET DESTROYED</div>
      <div style="font-family:Rajdhani;color:#ff4444;letter-spacing:0.2em;font-size:1.2rem">100% DESTRUCTION ACHIEVED</div>
      <button onclick="resetPlanet()" style="margin-top:20px;padding:12px 32px;background:rgba(255,34,68,0.15);border:1px solid #ff2244;color:#ff2244;font-family:Orbitron;font-size:0.9rem;letter-spacing:0.2em;cursor:pointer;border-radius:6px;transition:all 0.2s" onmouseover="this.style.background='rgba(255,34,68,0.3)'" onmouseout="this.style.background='rgba(255,34,68,0.15)'">↺ RESPAWN PLANET</button>
    `;
    div.style.cssText =
      "position:fixed;inset:0;background:radial-gradient(ellipse,rgba(255,50,0,0.3),rgba(0,0,0,0.95));display:flex;align-items:center;justify-content:center;flex-direction:column;gap:16px;z-index:500;";
    document.body.appendChild(div);
  }
  div.style.display = "flex";
  gsap.fromTo(div, { opacity: 0 }, { opacity: 1, duration: 1 });
}

// ── BLACK HOLE UPDATE ─────────────────────────────────────
function updateBlackHoles(delta) {
  for (let i = blackHoles.length - 1; i >= 0; i--) {
    const bh = blackHoles[i];
    bh.life -= delta;
    bh.angle += delta * 1.5;

    bh.ring.rotation.z = bh.angle;
    bh.ring.rotation.x = Math.sin(bh.angle * 0.5) * 0.5;

    const lifeRatio = bh.life / bh.maxLife;
    bh.glow.material.opacity = 0.3 * lifeRatio;

    // Grow then shrink
    const scale = lifeRatio < 0.2 ? lifeRatio / 0.2 : 1;
    bh.mesh.scale.setScalar(scale);
    bh.ring.scale.setScalar(scale);
    bh.glow.scale.setScalar(scale);

    // Pull planet particles / add damage
    if (bh.life > 0) {
      const distToPlanet = bh.position.distanceTo(planet.position);
      if (distToPlanet < bh.pullRadius) {
        const pullStr = (1 - distToPlanet / bh.pullRadius) * bh.power;
        addDestruction(pullStr * 0.3 * delta);
        // Visual pull on planet rotation
        planet.rotation.y += pullStr * 0.02 * delta;

        // Shoot damage particles toward BH
        if (Math.random() < pullStr * 0.5) {
          spawnBlackHoleParticle(bh.position);
        }
      }
    }

    if (bh.life <= 0) {
      scene.remove(bh.mesh);
      scene.remove(bh.ring);
      scene.remove(bh.glow);
      blackHoles.splice(i, 1);
      logEvent("🌀 Black hole collapsed", "info");
    }
  }
}

function spawnBlackHoleParticle(bhPos) {
  // Pick random point on planet surface
  const phi = Math.random() * Math.PI;
  const theta = Math.random() * Math.PI * 2;
  const surfacePos = new THREE.Vector3(
    PLANET_RADIUS * Math.sin(phi) * Math.cos(theta),
    PLANET_RADIUS * Math.sin(phi) * Math.sin(theta),
    PLANET_RADIUS * Math.cos(phi),
  ).add(planet.position);

  const geo = new THREE.SphereGeometry(0.03 + Math.random() * 0.04, 4, 4);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setHSL(Math.random() * 0.1 + 0.05, 1, 0.7),
    blending: THREE.AdditiveBlending,
    transparent: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(surfacePos);
  scene.add(mesh);

  particles.push({
    mesh,
    life: 0.8 + Math.random() * 0.5,
    maxLife: 1.3,
    isBHParticle: true,
    target: bhPos.clone(),
    speed: 3 + Math.random() * 4,
  });
}

// ── ALIEN UPDATE ──────────────────────────────────────────
function updateAliens(delta) {
  for (let i = alienUFOs.length - 1; i >= 0; i--) {
    const ufo = alienUFOs[i];
    ufo.life -= delta;
    ufo.orbitAngle += delta * ufo.orbitSpeed;

    // Orbit around planet
    ufo.group.position.x = Math.cos(ufo.orbitAngle) * ufo.orbitRadius;
    ufo.group.position.y = Math.sin(ufo.orbitAngle * 0.7) * 2.5;
    ufo.group.position.z =
      Math.sin(ufo.orbitAngle) * ufo.orbitRadius * 0.3 + 0.5;
    ufo.group.rotation.y += delta * 2;

    // Fire beams
    ufo.fireTimer += delta;
    if (ufo.fireTimer > ufo.fireInterval) {
      ufo.fireTimer = 0;
      fireAlienBeam(ufo);
    }

    // Remove old beams
    for (let j = ufo.beams.length - 1; j >= 0; j--) {
      ufo.beams[j].life -= delta;
      if (ufo.beams[j].life <= 0) {
        scene.remove(ufo.beams[j].mesh);
        ufo.beams.splice(j, 1);
      } else {
        ufo.beams[j].mesh.material.opacity = ufo.beams[j].life / 0.4;
      }
    }

    if (ufo.life <= 0) {
      spawnExplosionParticles(ufo.group.position.clone(), 20, 0x00ff88, 2);
      scene.remove(ufo.group);
      ufo.beams.forEach((b) => scene.remove(b.mesh));
      alienUFOs.splice(i, 1);
      alienActive = false;
      logEvent("💥 UFO destroyed!", "danger");
    }
  }
}

function fireAlienBeam(ufo) {
  // Random hit on planet
  const phi = Math.random() * Math.PI;
  const theta = Math.random() * Math.PI * 2;
  const hitPos = new THREE.Vector3(
    PLANET_RADIUS * Math.sin(phi) * Math.cos(theta),
    PLANET_RADIUS * Math.sin(phi) * Math.sin(theta),
    PLANET_RADIUS * Math.cos(phi),
  );

  const points = [ufo.group.position.clone(), hitPos];
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({
    color: 0x00ff88,
    linewidth: 2,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
  });
  const beam = new THREE.Line(geo, mat);
  scene.add(beam);
  ufo.beams.push({ mesh: beam, life: 0.4 });

  // Damage
  const uvX = theta / (Math.PI * 2);
  const uvY = 1 - phi / Math.PI;
  paintDamage(uvX, uvY, 20, 0.5);
  addDestruction(0.5);
  spawnExplosionParticles(hitPos, 5, 0x00ff88, 1);
}

// ── PARTICLES ─────────────────────────────────────────────
function spawnExplosionParticles(pos, count, color, speed) {
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    if (particles.length >= MAX_PARTICLES) break;
    const geo = new THREE.SphereGeometry(0.02 + Math.random() * 0.06, 4, 4);
    const mat = new THREE.MeshBasicMaterial({
      color: c.clone().offsetHSL(0, 0, Math.random() * 0.3 - 0.1),
      transparent: true,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    scene.add(mesh);

    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * speed * 2,
      (Math.random() - 0.5) * speed * 2,
      (Math.random() - 0.5) * speed * 2,
    );
    const life = 0.5 + Math.random() * 1.0;
    particles.push({
      mesh,
      vel,
      life,
      maxLife: life,
      gravity: -1.5 + Math.random() * 3,
    });
  }
}

function updateParticles(delta) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= delta;

    if (p.isBHParticle) {
      // Move toward black hole target
      const dir = new THREE.Vector3()
        .subVectors(p.target, p.mesh.position)
        .normalize();
      p.mesh.position.addScaledVector(dir, p.speed * delta);
    } else {
      p.vel.y += p.gravity * delta;
      p.mesh.position.addScaledVector(p.vel, delta);
    }

    const t = p.life / p.maxLife;
    p.mesh.material.opacity = t;
    p.mesh.scale.setScalar(0.3 + t * 0.7);

    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.geometry?.dispose();
      p.mesh.material?.dispose();
      particles.splice(i, 1);
    }
  }
}

// ── SHOCKWAVE ─────────────────────────────────────────────
function spawnShockwave(pos, radius) {
  const geo = new THREE.RingGeometry(0.01, 0.1, 32);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(geo, mat);
  ring.position.copy(pos);

  // Orient toward camera
  ring.lookAt(camera.position);
  scene.add(ring);

  gsap.to(ring.scale, {
    x: radius * 15,
    y: radius * 15,
    z: 1,
    duration: 0.6,
    ease: "power2.out",
  });
  gsap.to(mat, {
    opacity: 0,
    duration: 0.6,
    ease: "power2.in",
    onComplete: () => {
      scene.remove(ring);
      geo.dispose();
      mat.dispose();
    },
  });
}

// ── SCREEN SHAKE ──────────────────────────────────────────
function screenShake(intensity) {
  const amt = Math.min(intensity, 2);
  gsap.to(camera.position, {
    x: camera.position.x + (Math.random() - 0.5) * amt * 0.3,
    y: camera.position.y + (Math.random() - 0.5) * amt * 0.3,
    duration: 0.05,
    yoyo: true,
    repeat: Math.floor(amt * 6),
    ease: "none",
    onComplete: () => {
      gsap.to(camera.position, {
        x: 0,
        y: 0,
        duration: 0.2,
        ease: "power2.out",
      });
    },
  });
}

// ── FLASH SCREEN ──────────────────────────────────────────
function flashScreen(intensity) {
  const ov = document.getElementById("flash-overlay");
  const a = Math.min(intensity * 0.2, 0.8);
  gsap.killTweensOf(ov);
  gsap.fromTo(
    ov,
    { opacity: a },
    { opacity: 0, duration: 0.3 + intensity * 0.1, ease: "power2.out" },
  );
}

// ── DYNAMIC EXPLOSION LIGHT ───────────────────────────────
function flashExplosionLight(pos, color, intensity, duration) {
  const light = new THREE.PointLight(color, intensity, 8);
  light.position.copy(pos);
  scene.add(light);
  gsap.to(light, {
    intensity: 0,
    duration,
    ease: "power2.out",
    onComplete: () => scene.remove(light),
  });
}

// ── TRAIL SYSTEM ──────────────────────────────────────────
function createTrail(color, size) {
  const points = Array.from({ length: 20 }, () => new THREE.Vector3());
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
  });
  const line = new THREE.Line(geo, mat);
  line.trailPoints = points.map(() => new THREE.Vector3());
  return line;
}

function updateTrail(trail, pos) {
  trail.trailPoints.unshift(pos.clone());
  if (trail.trailPoints.length > 20) trail.trailPoints.pop();
  const geo = trail.geometry;
  geo.setFromPoints(trail.trailPoints);
  geo.attributes.position.needsUpdate = true;
}

// ── METEOR SHOWER ─────────────────────────────────────────
function startMeteorShower() {
  if (meteorShowerActive) return;
  meteorShowerActive = true;
  logEvent("☄️ METEOR SHOWER INCOMING!", "danger");

  let count = 0;
  const total = 15 + Math.floor(Math.random() * 10);
  const interval = setInterval(
    () => {
      if (count++ >= total) {
        clearInterval(interval);
        meteorShowerActive = false;
        return;
      }
      const angle = Math.random() * Math.PI * 2;
      const px = Math.cos(angle) * PLANET_RADIUS;
      const py = (Math.random() - 0.5) * PLANET_RADIUS * 2;
      fireAsteroidAt(px, py);
    },
    200 + Math.random() * 300,
  );
}

function fireAsteroidAt(px, py) {
  const target = new THREE.Vector3(px, py, 0);
  const side = Math.random() > 0.5 ? 1 : -1;
  const startPos = new THREE.Vector3(
    side * (14 + Math.random() * 4),
    (Math.random() - 0.5) * 10,
    1,
  );
  const size = 0.1 + Math.random() * 0.2;
  const geo = new THREE.DodecahedronGeometry(size, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x886644,
    roughness: 0.95,
    metalness: 0.05,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(startPos);
  mesh.rotation.set(
    Math.random() * Math.PI,
    Math.random() * Math.PI,
    Math.random() * Math.PI,
  );
  scene.add(mesh);

  const dir = new THREE.Vector3().subVectors(target, startPos).normalize();
  projectiles.push({
    mesh,
    trail: null,
    target,
    velocity: dir.multiplyScalar(9 + Math.random() * 5),
    type: "asteroid",
    radius: 0.35 + size,
    power: 0.5,
    hit: true,
    hitUV: null,
    rotSpeed: new THREE.Vector3(
      Math.random(),
      Math.random(),
      Math.random(),
    ).multiplyScalar(4),
    size,
  });
}

// ── PLANET RESET ──────────────────────────────────────────
function resetPlanet() {
  destructionPct = 0;
  gameDestroyed = false;

  // Clear damage canvas
  damageCtx.fillStyle = "black";
  damageCtx.fillRect(0, 0, 1024, 512);
  damageTexture.needsUpdate = true;

  // Reset stats bar
  document.getElementById("destruction-fill").style.width = "0%";
  document.getElementById("destruction-pct").textContent = "0%";
  const fill = document.getElementById("destruction-fill");
  fill.style.background = "linear-gradient(90deg, #00ff88, #ff6600, #ff2244)";
  fill.style.boxShadow = "0 0 6px #00ff88";

  // Reset planet scale and rotation
  gsap.to(planet.scale, {
    x: 1,
    y: 1,
    z: 1,
    duration: 1.2,
    ease: "elastic.out",
  });
  gsap.to(planet.rotation, { x: 0, y: 0, z: 0, duration: 1.0 });

  if (atmosphereMesh) atmosphereMesh.material.opacity = 0.18;

  // Clear projectiles
  projectiles.forEach((p) => {
    scene.remove(p.mesh);
    if (p.trail) scene.remove(p.trail);
  });
  projectiles = [];

  // Clear black holes
  blackHoles.forEach((bh) => {
    scene.remove(bh.mesh);
    scene.remove(bh.ring);
    scene.remove(bh.glow);
  });
  blackHoles = [];

  // Clear aliens
  alienUFOs.forEach((ufo) => {
    scene.remove(ufo.group);
    ufo.beams.forEach((b) => scene.remove(b.mesh));
  });
  alienUFOs = [];
  alienActive = false;

  // Clear particles
  particles.forEach((p) => scene.remove(p.mesh));
  particles = [];

  // Clear laser
  clearLaserBeams();

  // Hide death screen
  const ds = document.getElementById("death-screen");
  if (ds) ds.style.display = "none";

  logEvent("🌍 Planet restored. Destruction reset.", "info");

  screenShake(0.1);
  gsap.from(planet.scale, {
    x: 0.1,
    y: 0.1,
    z: 0.1,
    duration: 1.5,
    ease: "elastic.out(1, 0.4)",
  });
}

// ── EVENT LOG ─────────────────────────────────────────────
const eventLog = [];
function logEvent(msg, type = "info") {
  const log = document.getElementById("event-log");
  const item = document.createElement("div");
  item.className = `event-item ${type}`;
  item.textContent = msg;
  log.prepend(item);

  eventLog.push(item);
  if (eventLog.length > 5) {
    const old = eventLog.shift();
    gsap.to(old, { opacity: 0, duration: 0.3, onComplete: () => old.remove() });
  }

  gsap.from(item, { opacity: 0, x: -15, duration: 0.3 });
  setTimeout(() => {
    gsap.to(item, {
      opacity: 0,
      duration: 0.5,
      onComplete: () => {
        item.remove();
        const idx = eventLog.indexOf(item);
        if (idx > -1) eventLog.splice(idx, 1);
      },
    });
  }, 4000);
}

// ── FPS COUNTER ───────────────────────────────────────────
function updateFPS() {
  frameCount++;
  const now = performance.now();
  if (now - lastFPSTime >= 500) {
    fps = Math.round((frameCount * 1000) / (now - lastFPSTime));
    frameCount = 0;
    lastFPSTime = now;
    document.getElementById("fps-counter").textContent = fps;
  }
}

// ── MAIN LOOP ─────────────────────────────────────────────
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  // Idle planet rotation
  if (!gameDestroyed) {
    planet.rotation.y += delta * 0.08;
    if (cloudMesh) cloudMesh.rotation.y += delta * 0.12;
    stars.rotation.y += delta * 0.002;
  }

  // Pulsing atmosphere
  if (atmosphereMesh && !gameDestroyed) {
    atmosphereMesh.material.opacity =
      0.18 - destructionPct * 0.0015 + Math.sin(elapsed * 1.5) * 0.01;
  }

  updateLaser(delta);
  updateProjectiles(delta);
  updateBlackHoles(delta);
  updateAliens(delta);
  updateParticles(delta);

  updateFPS();

  renderer.render(scene, camera);
}

// Make reset accessible from inline onclick
window.resetPlanet = resetPlanet;

// ── START ─────────────────────────────────────────────────
init();
