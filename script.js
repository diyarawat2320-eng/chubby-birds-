import * as THREE from "https://unpkg.com/three@0.163.0/build/three.module.js";

const GAME = {
  gravity: -24,
  flapForce: 9.2,
  maxFallSpeed: -19,
  baseSpeed: 11.8,
  maxSpeedBoost: 8,
  pipeSpacing: 15,
  pipeGapStart: 7.4,
  pipeGapMin: 4.8,
  worldFloor: -10,
  worldCeiling: 10,
  comboWindow: 2.5,
  levelEveryPoints: 18,
  slowMoDuration: 6,
};

const ui = {
  score: document.getElementById("score"),
  best: document.getElementById("best"),
  combo: document.getElementById("combo"),
  coins: document.getElementById("coins"),
  level: document.getElementById("level"),
  center: document.getElementById("center-panel"),
  over: document.getElementById("game-over"),
  finalScore: document.getElementById("final-score"),
  finalCoins: document.getElementById("final-coins"),
  finalLevel: document.getElementById("final-level"),
  start: document.getElementById("start-btn"),
  restart: document.getElementById("restart-btn"),
  pauseBtn: document.getElementById("pause-btn"),
  pausedTag: document.getElementById("paused-tag"),
  boostMeter: document.getElementById("boost-meter"),
  boostFill: document.getElementById("boost-fill"),
  hint: document.getElementById("hint"),
  toast: document.getElementById("toast"),
  flash: document.getElementById("flash"),
};

const canvas = document.getElementById("game-canvas");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x020617, 34, 100);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 260);
camera.position.set(-9.6, 2.1, 16.6);
camera.lookAt(-0.8, 1, 0);

const hemi = new THREE.HemisphereLight(0x0f172a, 0x020617, 1.2);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfde047, 1.4);
sun.position.set(12, 20, 11);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 22;
sun.shadow.camera.bottom = -22;
scene.add(sun);

const rim = new THREE.PointLight(0x38bdf8, 2.5, 36);
rim.position.set(-12, 4, -6);
scene.add(rim);

const fill = new THREE.PointLight(0xeab308, 1.5, 30);
fill.position.set(4, -1, 10);
scene.add(fill);

const world = new THREE.Group();
scene.add(world);

const cloudBand = new THREE.Group();
const mountainBand = new THREE.Group();
const pipeBand = new THREE.Group();
const collectibleBand = new THREE.Group();
const particleGroup = new THREE.Group();
world.add(mountainBand, cloudBand, pipeBand, collectibleBand, particleGroup);

const pipes = [];
const collectibles = [];
const particles = [];
let pipeCursor = 40;

const shared = {
  pipeGeo: new THREE.CylinderGeometry(2.1, 2.4, 12, 18),
  capGeo: new THREE.TorusGeometry(2.2, 0.24, 12, 34),
  pipeMat: new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.2,
    metalness: 0.8,
  }),
  stripeMat: new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    roughness: 0.2,
    metalness: 0.8,
    emissive: 0xca8a04,
    emissiveIntensity: 0.5,
  }),
  coinMat: new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xeab308,
    emissiveIntensity: 0.5,
    roughness: 0.1,
    metalness: 0.9,
  }),
  featherMat: new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.8,
    roughness: 0.2,
    metalness: 0.3,
  }),
};

const state = {
  phase: "ready",
  score: 0,
  coins: 0,
  level: 1,
  combo: 0,
  best: Number(localStorage.getItem("chubby-best") || 0),
  velocityY: 0,
  lastScoreAt: 0,
  lastTime: performance.now(),
  trailTimer: 0,
  camShake: 0,
  slowMo: 0,
  flash: 0,
  flashTone: "warm",
  toastTimer: 0,
};

ui.best.textContent = String(state.best);

function pulseBadge(node) {
  if (!node) {
    return;
  }
  node.classList.remove("pop");
  void node.offsetWidth;
  node.classList.add("pop");
}

function showToast(text, tone = "warm") {
  ui.toast.textContent = text;
  ui.toast.classList.remove("ice", "show");
  if (tone === "ice") {
    ui.toast.classList.add("ice");
  }
  void ui.toast.offsetWidth;
  ui.toast.classList.add("show");
  state.toastTimer = 1.4;
}

function triggerFlash(tone = "warm", strength = 0.85) {
  state.flashTone = tone;
  state.flash = Math.max(state.flash, strength);
  ui.flash.style.background =
    tone === "ice"
      ? "radial-gradient(circle at 48% 45%, rgba(138,235,255,0.52), rgba(87,177,255,0.08), rgba(87,177,255,0))"
      : "radial-gradient(circle at 48% 45%, rgba(255,220,140,0.52), rgba(255,141,48,0.1), rgba(255,141,48,0))";
}

function currentDifficulty() {
  const levelBoost = (state.level - 1) * 0.95;
  const speed = GAME.baseSpeed + Math.min(GAME.maxSpeedBoost, levelBoost + state.score * 0.015);
  const gap = Math.max(GAME.pipeGapMin, GAME.pipeGapStart - (state.level - 1) * 0.24);
  return { speed, gap };
}

function syncLevel() {
  const nextLevel = 1 + Math.floor(state.score / GAME.levelEveryPoints);
  if (nextLevel !== state.level) {
    state.level = nextLevel;
    ui.level.textContent = String(state.level);
    pulseBadge(ui.level.parentElement);
    showToast(`LEVEL ${state.level}`, "ice");
  }
}

function addScore(amount) {
  state.score += amount;
  ui.score.textContent = String(state.score);
  pulseBadge(ui.score.parentElement);
  syncLevel();
}

function updateCombo(value) {
  state.combo = value;
  ui.combo.textContent = `x${state.combo}`;
  pulseBadge(ui.combo.parentElement);
}

function buildCloud() {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.8,
    metalness: 0.1,
    transparent: true,
    opacity: 0.6,
  });

  for (let i = 0; i < 4; i += 1) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1.2 + Math.random() * 1.1, 14, 14), mat);
    puff.position.set(i * 1.25, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.8);
    puff.scale.y = 0.78;
    group.add(puff);
  }

  group.position.set(15 + Math.random() * 90, 4 + Math.random() * 8, -8 + Math.random() * 18);
  group.userData.speed = 1.2 + Math.random() * 1.8;
  group.userData.spin = (Math.random() - 0.5) * 0.1;
  cloudBand.add(group);
}

function buildMountain() {
  const height = 6 + Math.random() * 6;
  const base = 2.4 + Math.random() * 2;
  const geo = new THREE.ConeGeometry(base, height, 6);
  const hue = 0.6; // Deep blue base
  const sat = 0.4 + Math.random() * 0.2;
  const lum = 0.05 + Math.random() * 0.05; // Very dark mountains
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setHSL(hue, sat, lum),
    roughness: 0.9,
    metalness: 0.1,
  });

  const mount = new THREE.Mesh(geo, mat);
  mount.position.set(5 + Math.random() * 110, GAME.worldFloor + height / 2 - 0.6, -14 + Math.random() * 7);
  mount.rotation.y = Math.random() * Math.PI;
  mount.userData.speed = 0.45 + Math.random() * 0.5;
  mount.receiveShadow = true;
  mountainBand.add(mount);
}

for (let i = 0; i < 18; i += 1) {
  buildCloud();
}

for (let i = 0; i < 14; i += 1) {
  buildMountain();
}

function createBird() {
  const bird = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffb129,
    roughness: 0.48,
    metalness: 0.08,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: 0xffe2a8,
    roughness: 0.68,
    metalness: 0,
  });
  const beakMat = new THREE.MeshStandardMaterial({
    color: 0xff7934,
    roughness: 0.42,
  });
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const eyeDark = new THREE.MeshStandardMaterial({ color: 0x202020 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(1.2, 28, 24), bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.84, 22, 18), bellyMat);
  belly.position.set(0.22, -0.24, 0.86);
  belly.scale.set(1.08, 0.9, 0.64);
  body.add(belly);

  const wingGeo = new THREE.SphereGeometry(0.62, 20, 16);
  const wingL = new THREE.Mesh(wingGeo, bodyMat);
  wingL.position.set(0.22, 0.16, 1.16);
  wingL.scale.set(1.28, 0.5, 0.92);

  const wingR = wingL.clone();
  wingR.position.z = -1.16;

  const wingPivotL = new THREE.Group();
  const wingPivotR = new THREE.Group();
  wingPivotL.position.set(0.1, 0.22, 0.98);
  wingPivotR.position.set(0.1, 0.22, -0.98);
  wingPivotL.add(wingL);
  wingPivotR.add(wingR);
  body.add(wingPivotL, wingPivotR);

  const tailPivot = new THREE.Group();
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.9, 12), bodyMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.set(-1.22, 0.06, 0);
  tailPivot.add(tail);
  body.add(tailPivot);

  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 10), beakMat);
  crest.position.set(0.32, 1.15, 0);
  crest.rotation.z = 0.28;
  body.add(crest);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.9, 18), beakMat);
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(1.34, -0.02, 0);
  body.add(beak);

  const eyeGeo = new THREE.SphereGeometry(0.17, 14, 14);
  const pupilGeo = new THREE.SphereGeometry(0.08, 10, 10);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeWhite);
    eye.position.set(0.88, 0.45, side * 0.44);
    const pupil = new THREE.Mesh(pupilGeo, eyeDark);
    pupil.position.set(0.11, -0.03, side * 0.03);
    eye.add(pupil);
    body.add(eye);
  }

  const aura = new THREE.Mesh(
    new THREE.TorusGeometry(1.46, 0.06, 12, 42),
    new THREE.MeshBasicMaterial({
      color: 0x95e9ff,
      transparent: true,
      opacity: 0,
    })
  );
  aura.rotation.y = Math.PI / 2;
  bird.add(aura);

  bird.add(body);
  bird.position.set(-2.8, 1.2, 0);
  bird.userData = {
    body,
    wingPivotL,
    wingPivotR,
    tailPivot,
    aura,
    flapBlend: 0,
    bobSeed: Math.random() * Math.PI * 2,
  };

  return bird;
}

const bird = createBird();
world.add(bird);

function configurePipe(pipe, gapHint) {
  const gap = THREE.MathUtils.clamp(gapHint + THREE.MathUtils.randFloatSpread(0.6), GAME.pipeGapMin, GAME.pipeGapStart + 0.4);
  const center = THREE.MathUtils.randFloat(-2.5, 4.2);
  const lowerTop = center - gap / 2;
  const upperBottom = center + gap / 2;

  const lowerLen = Math.max(2, lowerTop - GAME.worldFloor + 1);
  const upperLen = Math.max(2, GAME.worldCeiling - upperBottom + 1);

  const lower = pipe.children[0];
  const upper = pipe.children[1];
  const ringLower = pipe.children[2];
  const ringUpper = pipe.children[3];

  lower.scale.y = lowerLen / 12;
  lower.position.y = GAME.worldFloor + lowerLen / 2;

  upper.scale.y = upperLen / 12;
  upper.position.y = GAME.worldCeiling - upperLen / 2;

  ringLower.position.y = lowerTop;
  ringUpper.position.y = upperBottom;

  pipe.userData.center = center;
  pipe.userData.gap = gap;
  pipe.userData.scored = false;
}

function createPipePair(x) {
  const group = new THREE.Group();

  const lower = new THREE.Mesh(shared.pipeGeo, shared.pipeMat);
  lower.castShadow = true;
  lower.receiveShadow = true;

  const upper = lower.clone();

  const ringLower = new THREE.Mesh(shared.capGeo, shared.stripeMat);
  ringLower.rotation.x = Math.PI / 2;
  const ringUpper = ringLower.clone();

  group.add(lower, upper, ringLower, ringUpper);
  group.position.set(x, 0, 0);
  group.userData.swaySeed = Math.random() * Math.PI * 2;

  configurePipe(group, GAME.pipeGapStart);
  pipeBand.add(group);
  pipes.push(group);
}

function clearCollectibles() {
  for (const item of collectibles) {
    collectibleBand.remove(item);
  }
  collectibles.length = 0;
}

function spawnCollectible(x, center, gap) {
  const hasFeather = collectibles.some((item) => item.userData.type === "feather");
  const roll = Math.random();
  const spawnFeather = !hasFeather && roll < 0.14;
  const spawnCoin = roll >= 0.14 && roll < 0.58;

  if (!spawnFeather && !spawnCoin) {
    return;
  }

  const y = center + THREE.MathUtils.randFloat(-gap * 0.28, gap * 0.28);

  if (spawnFeather) {
    const feather = new THREE.Group();

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8), shared.featherMat);
    shaft.rotation.z = Math.PI * 0.38;
    const plume = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), shared.featherMat);
    plume.scale.set(1.3, 0.6, 0.35);
    plume.position.set(0.27, 0.22, 0);

    feather.add(shaft, plume);
    feather.position.set(x, y, THREE.MathUtils.randFloat(-1.1, 1.1));
    feather.userData = {
      type: "feather",
      radius: 1.05,
      bobSeed: Math.random() * Math.PI * 2,
      baseY: y,
    };

    collectibleBand.add(feather);
    collectibles.push(feather);
    return;
  }

  const coin = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.18, 12, 24), shared.coinMat);
  ring.rotation.y = Math.PI / 2;
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff2b4 })
  );

  coin.add(ring, core);
  coin.position.set(x, y, THREE.MathUtils.randFloat(-1.2, 1.2));
  coin.userData = {
    type: "coin",
    radius: 0.9,
    bobSeed: Math.random() * Math.PI * 2,
    baseY: y,
  };

  collectibleBand.add(coin);
  collectibles.push(coin);
}

function seedPipes() {
  for (const pipe of pipes) {
    pipeBand.remove(pipe);
  }
  pipes.length = 0;
  clearCollectibles();

  pipeCursor = 34;
  for (let i = 0; i < 7; i += 1) {
    const x = pipeCursor + i * GAME.pipeSpacing;
    createPipePair(x);
    if (Math.random() < 0.56) {
      const p = pipes[pipes.length - 1];
      spawnCollectible(x + GAME.pipeSpacing * 0.45, p.userData.center, p.userData.gap);
    }
  }
  pipeCursor += 7 * GAME.pipeSpacing;
}

function emitBurst(strength = 10, cool = false) {
  for (let i = 0; i < strength; i += 1) {
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.05 + Math.random() * 0.08, 8, 8),
      new THREE.MeshBasicMaterial({
        color: cool ? (i % 2 ? 0x8eefff : 0x5cb8ff) : i % 2 ? 0xfff4aa : 0xff8f33,
        transparent: true,
        opacity: 1,
      })
    );

    orb.position.copy(bird.position);
    orb.position.x -= 0.72;
    orb.position.y += (Math.random() - 0.5) * 0.7;
    orb.position.z += (Math.random() - 0.5) * 0.8;
    orb.userData = {
      vx: -2.2 - Math.random() * 4,
      vy: (Math.random() - 0.5) * 3.6,
      vz: (Math.random() - 0.5) * 2.2,
      life: 0.4 + Math.random() * 0.55,
    };

    particleGroup.add(orb);
    particles.push(orb);
  }
}

function emitTrail() {
  const p = new THREE.Mesh(
    new THREE.SphereGeometry(0.05 + Math.random() * 0.04, 8, 8),
    new THREE.MeshBasicMaterial({
      color: state.slowMo > 0 ? 0x88e5ff : 0xffd283,
      transparent: true,
      opacity: 0.78,
    })
  );

  p.position.copy(bird.position);
  p.position.x -= 1.0;
  p.position.y += (Math.random() - 0.5) * 0.35;
  p.position.z += (Math.random() - 0.5) * 0.45;

  p.userData = {
    vx: -1.8 - Math.random() * 1.5,
    vy: (Math.random() - 0.5) * 0.9,
    vz: (Math.random() - 0.5) * 0.9,
    life: 0.25 + Math.random() * 0.25,
  };

  particleGroup.add(p);
  particles.push(p);
}

function beginGame() {
  state.phase = "playing";
  ui.center.classList.remove("show");
  ui.over.classList.remove("show");
  ui.pausedTag.classList.remove("show");
  ui.hint.style.opacity = "0.2";
  ui.pauseBtn.textContent = "Pause";
}

function flap() {
  if (state.phase === "ready") {
    beginGame();
  }

  if (state.phase !== "playing") {
    return;
  }

  state.velocityY = GAME.flapForce;
  bird.userData.flapBlend = 1;
  emitBurst(8, state.slowMo > 0);
}

function endGame() {
  if (state.phase !== "playing") {
    return;
  }

  state.phase = "gameover";
  state.camShake = 0.42;
  emitBurst(28);
  triggerFlash("warm", 1);

  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem("chubby-best", String(state.best));
  }

  ui.best.textContent = String(state.best);
  ui.finalScore.textContent = String(state.score);
  ui.finalCoins.textContent = String(state.coins);
  ui.finalLevel.textContent = String(state.level);
  ui.over.classList.add("show");
  ui.hint.style.opacity = "1";
  ui.pauseBtn.textContent = "Pause";
}

function resetGame() {
  state.phase = "ready";
  state.score = 0;
  state.coins = 0;
  state.level = 1;
  state.combo = 0;
  state.velocityY = 0;
  state.lastScoreAt = 0;
  state.camShake = 0;
  state.slowMo = 0;
  state.flash = 0;
  state.toastTimer = 0;
  state.trailTimer = 0;

  bird.position.set(-2.8, 1.2, 0);
  bird.rotation.set(0, 0, 0);
  bird.userData.flapBlend = 0;

  ui.score.textContent = "0";
  ui.coins.textContent = "0";
  ui.level.textContent = "1";
  ui.combo.textContent = "x0";
  ui.best.textContent = String(state.best);
  ui.boostFill.style.width = "0%";
  ui.boostMeter.classList.add("hidden");
  ui.flash.style.opacity = "0";
  ui.toast.classList.remove("show", "ice");
  ui.pausedTag.classList.remove("show");
  ui.over.classList.remove("show");
  ui.center.classList.add("show");
  ui.hint.style.opacity = "1";
  ui.pauseBtn.textContent = "Pause";

  for (const p of particles) {
    particleGroup.remove(p);
  }
  particles.length = 0;

  seedPipes();
}

function togglePause() {
  if (state.phase !== "playing" && state.phase !== "paused") {
    return;
  }

  if (state.phase === "playing") {
    state.phase = "paused";
    ui.pausedTag.classList.add("show");
    ui.pauseBtn.textContent = "Resume";
    ui.hint.style.opacity = "0.55";
    return;
  }

  state.phase = "playing";
  ui.pausedTag.classList.remove("show");
  ui.pauseBtn.textContent = "Pause";
  ui.hint.style.opacity = "0.2";
}

function onScorePipe(pipe, nowSeconds) {
  const withinCombo = nowSeconds - state.lastScoreAt <= GAME.comboWindow;
  const combo = withinCombo ? state.combo + 1 : 1;
  updateCombo(combo);
  state.lastScoreAt = nowSeconds;

  const basePoints = 1 + Math.floor((combo - 1) / 3);
  const nearMiss = Math.abs(bird.position.y - pipe.userData.center) > pipe.userData.gap * 0.5 - 0.95;
  const bonus = nearMiss ? 2 : 0;

  addScore(basePoints + bonus);

  if (nearMiss) {
    triggerFlash("warm", 0.8);
    showToast("NEAR MISS +2", "warm");
    emitBurst(8);
  } else {
    emitBurst(4);
  }
}

function collisionCheck(pipe) {
  const near = Math.abs(pipe.position.x - bird.position.x) < 2.45;
  if (!near) {
    return false;
  }

  const y = bird.position.y;
  const halfGap = pipe.userData.gap / 2;
  const center = pipe.userData.center;
  return y > center + halfGap - 0.68 || y < center - halfGap + 0.68;
}

function updateEnvironment(dtSim, worldSpeed) {
  for (const cloud of cloudBand.children) {
    cloud.position.x -= (cloud.userData.speed + worldSpeed * 0.12) * dtSim;
    cloud.rotation.y += cloud.userData.spin * dtSim;
    if (cloud.position.x < -35) {
      cloud.position.x = 68 + Math.random() * 36;
      cloud.position.y = 4 + Math.random() * 8;
      cloud.position.z = -9 + Math.random() * 19;
    }
  }

  for (const mountain of mountainBand.children) {
    mountain.position.x -= (mountain.userData.speed + worldSpeed * 0.08) * dtSim;
    if (mountain.position.x < -30) {
      mountain.position.x = 98 + Math.random() * 25;
      mountain.position.z = -14 + Math.random() * 7;
    }
  }
}

function updateBird(dtSim, elapsed) {
  if (state.phase === "playing") {
    state.velocityY = Math.max(state.velocityY + GAME.gravity * dtSim, GAME.maxFallSpeed);
    bird.position.y += state.velocityY * dtSim;
    bird.position.z = Math.sin(elapsed * 2.6) * 0.28;

    state.trailTimer += dtSim;
    const trailStep = state.slowMo > 0 ? 0.02 : 0.03;
    while (state.trailTimer > trailStep) {
      emitTrail();
      state.trailTimer -= trailStep;
    }
  } else if (state.phase !== "paused") {
    const hover = 1.2 + Math.sin(elapsed * 2 + bird.userData.bobSeed) * 0.24;
    bird.position.y += (hover - bird.position.y) * Math.min(1, dtSim * 5.2);
    bird.position.z = Math.sin(elapsed * 1.7) * 0.24;
    state.velocityY = 0;
  }

  bird.userData.flapBlend = Math.max(0, bird.userData.flapBlend - dtSim * 3.8);
  const flapPower = 0.35 + bird.userData.flapBlend * 1.4;
  const flapWave = Math.sin(elapsed * 24 * flapPower);
  const wingAngle = flapWave * (0.42 + bird.userData.flapBlend * 0.45);

  bird.userData.wingPivotL.rotation.x = wingAngle;
  bird.userData.wingPivotR.rotation.x = -wingAngle;
  bird.userData.tailPivot.rotation.y = Math.sin(elapsed * 8) * 0.2;

  const liftTilt = THREE.MathUtils.clamp(state.velocityY * 0.04, -0.66, 0.58);
  bird.rotation.z = THREE.MathUtils.lerp(bird.rotation.z, -liftTilt, Math.min(1, dtSim * 8.5));
  bird.rotation.y = Math.sin(elapsed * 2.2) * 0.05;

  const squeeze = 1 + bird.userData.flapBlend * 0.1;
  bird.userData.body.scale.set(1, squeeze, 1 - bird.userData.flapBlend * 0.06);

  const auraTarget = state.slowMo > 0 ? 0.66 : 0;
  bird.userData.aura.material.opacity = THREE.MathUtils.lerp(
    bird.userData.aura.material.opacity,
    auraTarget,
    Math.min(1, dtSim * 5)
  );
  bird.userData.aura.rotation.z += dtSim * 2.2;
}

function recyclePipe(pipe, gapHint) {
  pipe.position.x = pipeCursor;
  pipeCursor += GAME.pipeSpacing;
  configurePipe(pipe, gapHint);

  if (Math.random() < 0.58) {
    spawnCollectible(pipe.position.x + GAME.pipeSpacing * 0.45, pipe.userData.center, pipe.userData.gap);
  }
}

function updatePipes(dtSim, worldSpeed, elapsed, nowSeconds) {
  if (state.phase !== "playing") {
    return;
  }

  const { gap } = currentDifficulty();

  for (const pipe of pipes) {
    pipe.position.x -= worldSpeed * dtSim;
    pipe.rotation.y += dtSim * 0.18;

    const pulse = 1 + Math.sin(elapsed * 4 + pipe.userData.swaySeed) * 0.03;
    pipe.children[2].scale.setScalar(pulse);
    pipe.children[3].scale.setScalar(pulse);

    if (!pipe.userData.scored && pipe.position.x < bird.position.x - 0.62) {
      pipe.userData.scored = true;
      onScorePipe(pipe, nowSeconds);
    }

    if (collisionCheck(pipe)) {
      endGame();
    }

    if (pipe.position.x < -34) {
      recyclePipe(pipe, gap);
    }
  }

  if (bird.position.y < GAME.worldFloor + 0.76 || bird.position.y > GAME.worldCeiling - 0.62) {
    endGame();
  }
}

function collectItem(item) {
  const isFeather = item.userData.type === "feather";

  if (isFeather) {
    state.slowMo = GAME.slowMoDuration;
    triggerFlash("ice", 0.9);
    showToast("FEATHER BOOST", "ice");
    emitBurst(16, true);
    return;
  }

  state.coins += 1;
  ui.coins.textContent = String(state.coins);
  pulseBadge(ui.coins.parentElement);
  addScore(3);
  triggerFlash("warm", 0.5);
  showToast("COIN +3", "warm");
  emitBurst(8);
}

function updateCollectibles(dtSim, worldSpeed, elapsed) {
  for (let i = collectibles.length - 1; i >= 0; i -= 1) {
    const item = collectibles[i];
    item.position.x -= worldSpeed * dtSim;

    const bob = Math.sin(elapsed * 3.2 + item.userData.bobSeed) * 0.02;
    item.position.y = item.userData.baseY + bob;

    if (item.userData.type === "coin") {
      item.rotation.y += dtSim * 6;
      item.rotation.x = Math.sin(elapsed * 4 + item.userData.bobSeed) * 0.26;
    } else {
      item.rotation.z += dtSim * 2.7;
      item.rotation.y = Math.sin(elapsed * 3 + item.userData.bobSeed) * 0.6;
    }

    const dx = item.position.x - bird.position.x;
    const dy = item.position.y - bird.position.y;
    const dz = item.position.z - bird.position.z;
    const hitRadius = item.userData.radius;

    if (dx * dx + dy * dy + dz * dz < hitRadius * hitRadius) {
      collectibleBand.remove(item);
      collectibles.splice(i, 1);
      collectItem(item);
      continue;
    }

    if (item.position.x < -35) {
      collectibleBand.remove(item);
      collectibles.splice(i, 1);
    }
  }
}

function updateParticles(dtSim) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.userData.life -= dtSim;

    if (p.userData.life <= 0) {
      particleGroup.remove(p);
      particles.splice(i, 1);
      continue;
    }

    p.position.x += p.userData.vx * dtSim;
    p.position.y += p.userData.vy * dtSim;
    p.position.z += p.userData.vz * dtSim;

    p.userData.vy -= 4 * dtSim;
    p.material.opacity = Math.max(0, p.userData.life * 1.6);
    const s = p.scale.x * 0.97;
    p.scale.setScalar(s);
  }
}

function updateCamera(dt, elapsed) {
  const wobble = Math.sin(elapsed * 0.78) * 0.2;
  const targetY = 2 + wobble + (bird.position.y - 1.2) * 0.085;
  camera.position.y += (targetY - camera.position.y) * Math.min(1, dt * 2.8);

  if (state.camShake > 0) {
    state.camShake = Math.max(0, state.camShake - dt * 2.2);
    const power = state.camShake * 0.36;
    camera.position.x = -9.6 + (Math.random() - 0.5) * power;
    camera.position.z = 16.6 + (Math.random() - 0.5) * power;
  } else {
    camera.position.x += (-9.6 - camera.position.x) * Math.min(1, dt * 5);
    camera.position.z += (16.6 - camera.position.z) * Math.min(1, dt * 5);
  }

  const targetFov = state.slowMo > 0 ? 54 : 60;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 3.6);
  camera.updateProjectionMatrix();

  camera.lookAt(-1.1, bird.position.y * 0.26 + 0.4, 0);
}

function updateLighting(elapsed) {
  const cycle = (Math.sin(elapsed * 0.09) + 1) * 0.5;
  sun.intensity = 1.18 + cycle * 0.7;
  rim.intensity = 1.4 + (1 - cycle) * 1.6;
  fill.intensity = 0.8 + cycle * 0.55;

  const fogHue = 0.56 + cycle * 0.02;
  const fogLum = 0.62 + cycle * 0.08;
  scene.fog.color.setHSL(fogHue, 0.7, fogLum);
}

function updateBoostUI() {
  if (state.slowMo > 0) {
    const ratio = (state.slowMo / GAME.slowMoDuration) * 100;
    ui.boostFill.style.width = `${Math.max(0, Math.min(100, ratio))}%`;
    ui.boostMeter.classList.remove("hidden");
    return;
  }

  ui.boostFill.style.width = "0%";
  ui.boostMeter.classList.add("hidden");
}

function updateTimers(dt) {
  if (state.phase === "playing" && state.slowMo > 0) {
    state.slowMo = Math.max(0, state.slowMo - dt);
  }

  if (state.flash > 0) {
    state.flash = Math.max(0, state.flash - dt * 2.6);
    ui.flash.style.opacity = String(state.flash);
  }

  if (state.toastTimer > 0) {
    state.toastTimer -= dt;
    if (state.toastTimer <= 0) {
      ui.toast.classList.remove("show");
    }
  }

  if (state.phase === "playing" && state.combo > 0) {
    const now = performance.now() * 0.001;
    if (now - state.lastScoreAt > GAME.comboWindow) {
      updateCombo(0);
    }
  }
}

function startRun() {
  if (state.phase === "gameover") {
    resetGame();
  }

  if (state.phase === "ready") {
    beginGame();
    flap();
  }
}

function onPointerDown(event) {
  const target = event.target;
  if (target instanceof Element && target.closest("button")) {
    return;
  }

  event.preventDefault();

  if (state.phase === "gameover") {
    resetGame();
    beginGame();
    flap();
    return;
  }

  if (state.phase === "paused") {
    return;
  }

  flap();
}

function onKeyDown(event) {
  if (event.code === "KeyP") {
    event.preventDefault();
    togglePause();
    return;
  }

  if (event.code !== "Space") {
    return;
  }

  event.preventDefault();

  if (state.phase === "gameover") {
    resetGame();
    beginGame();
    flap();
    return;
  }

  if (state.phase === "paused") {
    togglePause();
    return;
  }

  flap();
}

document.addEventListener("keydown", onKeyDown, { passive: false });
document.addEventListener("pointerdown", onPointerDown, { passive: false });
ui.start.addEventListener("click", startRun);
ui.restart.addEventListener("click", () => {
  resetGame();
  beginGame();
  flap();
});
ui.pauseBtn.addEventListener("click", togglePause);

function tick(now) {
  const dt = Math.min(0.033, (now - state.lastTime) / 1000);
  state.lastTime = now;

  const elapsed = now * 0.001;
  const { speed } = currentDifficulty();

  updateTimers(dt);
  updateBoostUI();

  const simScale = state.phase === "paused" ? 0 : state.slowMo > 0 ? 0.72 : 1;
  const dtSim = dt * simScale;
  const worldSpeed = speed * (state.slowMo > 0 ? 0.64 : 1);

  updateEnvironment(dtSim, worldSpeed);
  updateBird(dtSim, elapsed);
  updatePipes(dtSim, worldSpeed, elapsed, elapsed);
  updateCollectibles(dtSim, worldSpeed, elapsed);
  updateParticles(dtSim);
  updateCamera(dt, elapsed);
  updateLighting(elapsed);

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

window.addEventListener("resize", () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
});

seedPipes();
resetGame();
requestAnimationFrame((t) => {
  state.lastTime = t;
  tick(t);
});
