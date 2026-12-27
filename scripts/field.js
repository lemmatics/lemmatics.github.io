import * as marks from './marks.js';

const MARK_COLOR = '#ebb012';
const MATH_TAU = Math.PI * 2;

const HIDDEN_MARK_CHANCE = 1 / 8;
const HIDDEN_MARK_INDEX = 1;
const MARK_GRID_SIZE = 512;
const MARK_HEIGHT_SHARE = 1 / 8;
const MARK_MAX_WIDTH_SHARE = 0.44;
const MARK_MIN_PIXELS = 128;
const PROJECT_MARK_INDEX = 0;

const CLOUD_HEIGHT_SHARE = 1 / 2;
const MAX_DRIFT_RADIUS = 135;
const MIN_DRIFT_RADIUS = 8;

const ARRIVAL_PROGRESS = 0.9;
const CLOUD_SECONDS = 4;
const DISSOLVING_SPEED = 0.6;
const FORMING_SECONDS = 1.3;
const GROWTH_START_PROGRESS = 0.85;
const HOLDING_SECONDS = 4;
const LONGEST_STEP_SECONDS = 0.05;
const MARK_CHANGE_SPEED = 8;
const MAX_GATHERING_ACCELERATION = 6;
const MEASUREMENT_LIMIT = 16;
const MIN_GATHERING_ACCELERATION = 3;
const REDUCED_MOTION_MEASUREMENT_LIMIT = 1;

const GROWN_PARTICLE_SIZE = 20;
const LARGE_SCREEN_PARTICLE_COUNT = 3000;
const MAX_PIXEL_RATIO = 2;
const MAX_SLIP_PACE = 200;
const PARTICLE_MAX_PIXELS = 3.5;
const PARTICLE_MIN_PIXELS = 1.3;
const SMALL_SCREEN_MAX_PIXELS = 560;
const SMALL_SCREEN_PARTICLE_COUNT = 1800;

const MAIN_BUTTON = 0;
const POINTER_FADE_SPEED = 5;
const POINTER_PUSH_PIXELS = 32;
const POINTER_REACH_PIXELS = 128;

const CLOUD_GRID_SIZE = MARK_GRID_SIZE + MAX_DRIFT_RADIUS * 2;
const MARK_CENTER = MARK_GRID_SIZE / 2;
const MEASURED_SECONDS = FORMING_SECONDS + HOLDING_SECONDS;

const canvas = document.getElementById('field');
const context = canvas.getContext('2d');
const layer = document.createElement('canvas');
const layerContext = layer.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const markShapes = [combinePaths(marks.PROJECT_LOGO_PATHS), combinePaths(marks.HIDDEN_LOGO_PATHS)];
const particles = createParticles();

const view = { width: 0, height: 0, pixelRatio: 1, markScale: 1, cloudScale: 1, centerX: 0, centerY: 0 };
const cycle = { markIndex: PROJECT_MARK_INDEX, isMeasured: false, measurementCount: 0, elapsed: 0, progress: 0, markBalance: PROJECT_MARK_INDEX };
const pointer = { x: 0, y: 0, isPresent: false, presence: 0 };
const timer = { frameRequest: 0, isRunning: false, previousFrame: 0, seconds: 0 };

function randomBetween(low, high) {
  return low + Math.random() * (high - low);
}

function mix(from, to, amount) {
  return from + (to - from) * amount;
}

function smoothStep(start, end, value) {
  const amount = Math.min(1, Math.max(0, (value - start) / (end - start)));

  return amount * amount * (3 - 2 * amount);
}

function approachRate(speed, seconds) {
  return 1 - Math.exp(-seconds * speed);
}

function combinePaths(paths) {
  const combined = new Path2D();

  for (const path of paths) {
    combined.addPath(new Path2D(path));
  }

  return combined;
}

function scatterInside(shape, count) {
  const points = [];

  while (points.length < count) {
    const x = randomBetween(0, MARK_GRID_SIZE);
    const y = randomBetween(0, MARK_GRID_SIZE);

    if (context.isPointInPath(shape, x, y, 'evenodd')) {
      points.push({ x: x - MARK_CENTER, y: y - MARK_CENTER });
    }
  }

  return points;
}

function createParticle(projectHome, hiddenHome) {
  const angle = randomBetween(0, MATH_TAU);
  const distance = randomBetween(100, 700);
  const size = mix(PARTICLE_MIN_PIXELS, PARTICLE_MAX_PIXELS, Math.random() ** 1.25);
  const slipDistance = Math.hypot(hiddenHome.x - projectHome.x, hiddenHome.y - projectHome.y);

  return {
    x: 0,
    y: 0,
    offsetX: Math.cos(angle) * distance,
    offsetY: Math.sin(angle) * distance,
    homes: [projectHome, hiddenHome],
    phase: randomBetween(0, MATH_TAU),
    slipSpeed: Math.min(randomBetween(0.35, 0.9), MAX_SLIP_PACE / slipDistance),
    driftRadius: mix(MIN_DRIFT_RADIUS, MAX_DRIFT_RADIUS, Math.random() ** 2.4),
    followSpeed: randomBetween(3.4, 7),
    size,
    gatheringAcceleration: randomBetween(MIN_GATHERING_ACCELERATION, MAX_GATHERING_ACCELERATION),
    growthDelay: Math.random(),
  };
}

function createParticles() {
  const isSmallScreen = Math.min(innerWidth, innerHeight) < SMALL_SCREEN_MAX_PIXELS;
  const count = isSmallScreen ? SMALL_SCREEN_PARTICLE_COUNT : LARGE_SCREEN_PARTICLE_COUNT;
  const projectHomes = scatterInside(markShapes[PROJECT_MARK_INDEX], count);
  const hiddenHomes = scatterInside(markShapes[HIDDEN_MARK_INDEX], count);

  return projectHomes.map((home, index) => createParticle(home, hiddenHomes[index]));
}

function isLastMeasurement() {
  const limit = reducedMotion.matches ? REDUCED_MOTION_MEASUREMENT_LIMIT : MEASUREMENT_LIMIT;

  return cycle.isMeasured && cycle.measurementCount >= limit;
}

function isFinished() {
  return isLastMeasurement() && cycle.elapsed > MEASURED_SECONDS;
}

function chooseMark() {
  if (isLastMeasurement()) {
    return PROJECT_MARK_INDEX;
  }

  return Math.random() < HIDDEN_MARK_CHANCE ? HIDDEN_MARK_INDEX : PROJECT_MARK_INDEX;
}

function measure() {
  cycle.measurementCount += 1;
  cycle.isMeasured = true;
  cycle.elapsed = 0;
  cycle.markIndex = chooseMark();
}

function release() {
  cycle.isMeasured = false;
  cycle.elapsed = 0;
}

function switchPhase() {
  if (cycle.isMeasured) {
    release();
  } else {
    measure();
  }
}

function updateCycle(seconds) {
  const phaseSeconds = cycle.isMeasured ? MEASURED_SECONDS : CLOUD_SECONDS;

  cycle.elapsed += seconds;

  if (cycle.elapsed > phaseSeconds && !isLastMeasurement()) {
    switchPhase();
  }

  if (cycle.isMeasured) {
    cycle.progress = Math.min(1, cycle.progress + seconds / FORMING_SECONDS);
  } else {
    cycle.progress = mix(cycle.progress, 0, approachRate(DISSOLVING_SPEED, seconds));
  }

  cycle.markBalance = mix(cycle.markBalance, cycle.markIndex, approachRate(MARK_CHANGE_SPEED, seconds));
}

function updatePointer(seconds) {
  const presence = pointer.isPresent ? 1 : 0;

  pointer.presence = mix(pointer.presence, presence, approachRate(POINTER_FADE_SPEED, seconds));
}

function findLooseness(particle) {
  const journey = Math.min(1, cycle.progress / ARRIVAL_PROGRESS);

  return 1 - journey ** particle.gatheringAcceleration;
}

function findMarkBalance(particle, looseness) {
  const wave = 0.5 + 0.5 * Math.sin(timer.seconds * particle.slipSpeed + particle.phase);

  return mix(cycle.markBalance, smoothStep(0.35, 0.65, wave), looseness);
}

function findCloudTarget(particle, looseness) {
  const swell = mix(1, view.cloudScale, looseness);
  const drift = particle.driftRadius * view.cloudScale * looseness;
  const balance = findMarkBalance(particle, looseness);
  const [projectHome, hiddenHome] = particle.homes;

  return {
    x: mix(projectHome.x, hiddenHome.x, balance) * swell + Math.cos(timer.seconds * 0.7 + particle.phase * 3) * drift,
    y: mix(projectHome.y, hiddenHome.y, balance) * swell + Math.sin(timer.seconds * 0.6 + particle.phase * 5) * drift,
  };
}

function pushFromPointer(target) {
  const offsetX = target.x - (pointer.x - view.centerX) / view.markScale;
  const offsetY = target.y - (pointer.y - view.centerY) / view.markScale;
  const distance = Math.hypot(offsetX, offsetY);
  const reach = POINTER_REACH_PIXELS / view.markScale;

  if (distance === 0 || distance >= reach) {
    return target;
  }

  const closeness = 1 - distance / reach;
  const push = POINTER_PUSH_PIXELS / view.markScale * closeness ** 2 * pointer.presence;

  return { x: target.x + offsetX / distance * push, y: target.y + offsetY / distance * push };
}

function moveParticle(particle, seconds) {
  const looseness = findLooseness(particle);
  const target = findCloudTarget(particle, looseness);
  const displaced = pushFromPointer(target);
  const rate = approachRate(particle.followSpeed, seconds);

  particle.offsetX = mix(particle.offsetX, displaced.x - target.x, rate);
  particle.offsetY = mix(particle.offsetY, displaced.y - target.y, rate);
  particle.x = target.x + particle.offsetX * looseness;
  particle.y = target.y + particle.offsetY * looseness;
}

function findParticleGrowth(particle) {
  const growth = (cycle.progress - GROWTH_START_PROGRESS) / (1 - GROWTH_START_PROGRESS);

  return smoothStep(0, 1, growth * 1.7 - particle.growthDelay * 0.7);
}

function useScreenCoordinates() {
  context.setTransform(view.pixelRatio, 0, 0, view.pixelRatio, 0, 0);
}

function useMarkCoordinates(target, scale, centerX, centerY) {
  target.setTransform(scale, 0, 0, scale, centerX - MARK_CENTER * scale, centerY - MARK_CENTER * scale);
}

function traceCircle(target, centerX, centerY, diameter) {
  const radius = diameter / 2;

  target.moveTo(centerX + radius, centerY);
  target.arc(centerX, centerY, radius, 0, MATH_TAU);
}

function traceParticle(particle) {
  const x = view.centerX + particle.x * view.markScale;
  const y = view.centerY + particle.y * view.markScale;

  traceCircle(context, x, y, particle.size * (1 - findParticleGrowth(particle)));
}

function drawCloud() {
  context.beginPath();

  for (const particle of particles) {
    traceParticle(particle);
  }

  context.fill();
}

function fillLayerWithParticles(scale, centerX, centerY) {
  layerContext.setTransform(1, 0, 0, 1, 0, 0);
  layerContext.globalCompositeOperation = 'source-over';
  layerContext.clearRect(0, 0, layer.width, layer.height);
  layerContext.fillStyle = MARK_COLOR;
  layerContext.beginPath();

  for (const particle of particles) {
    const growth = findParticleGrowth(particle);

    if (growth > 0) {
      const size = GROWN_PARTICLE_SIZE * scale * growth;

      traceCircle(layerContext, centerX + particle.x * scale, centerY + particle.y * scale, size);
    }
  }

  layerContext.fill();
}

function trimLayerToMark(scale, centerX, centerY) {
  layerContext.globalCompositeOperation = 'destination-in';
  useMarkCoordinates(layerContext, scale, centerX, centerY);
  layerContext.fill(markShapes[cycle.markIndex], 'evenodd');
}

function drawFormingMark() {
  const scale = view.markScale * view.pixelRatio;
  const canvasCenterX = view.centerX * view.pixelRatio;
  const canvasCenterY = view.centerY * view.pixelRatio;
  const left = Math.round(canvasCenterX - layer.width / 2);
  const top = Math.round(canvasCenterY - layer.height / 2);

  fillLayerWithParticles(scale, canvasCenterX - left, canvasCenterY - top);
  trimLayerToMark(scale, canvasCenterX - left, canvasCenterY - top);

  context.setTransform(1, 0, 0, 1, 0, 0);
  context.drawImage(layer, left, top);
}

function drawFinishedMark() {
  const { pixelRatio, markScale, centerX, centerY } = view;

  useMarkCoordinates(context, markScale * pixelRatio, centerX * pixelRatio, centerY * pixelRatio);
  context.fill(markShapes[cycle.markIndex], 'evenodd');
}

function drawScene() {
  useScreenCoordinates();
  context.clearRect(0, 0, view.width, view.height);
  context.fillStyle = MARK_COLOR;

  if (cycle.progress === 1) {
    drawFinishedMark();

    return;
  }

  drawCloud();

  if (cycle.progress > GROWTH_START_PROGRESS) {
    drawFormingMark();
  }
}

function updateView() {
  view.width = innerWidth;
  view.height = innerHeight;
  view.pixelRatio = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO);
  view.centerX = view.width / 2;
  view.centerY = view.height / 2;

  const markSize = Math.max(MARK_MIN_PIXELS, view.height * MARK_HEIGHT_SHARE);
  const cloudSize = Math.min(view.width, view.height * CLOUD_HEIGHT_SHARE);

  view.markScale = Math.min(view.width * MARK_MAX_WIDTH_SHARE, markSize) / MARK_GRID_SIZE;
  view.cloudScale = cloudSize / CLOUD_GRID_SIZE / view.markScale;

  canvas.width = Math.round(view.width * view.pixelRatio);
  canvas.height = Math.round(view.height * view.pixelRatio);

  const layerSize = Math.ceil((MARK_GRID_SIZE + 20) * view.markScale * view.pixelRatio / 2) * 2;

  layer.width = layerSize;
  layer.height = layerSize;
}

function showFinishedScene() {
  for (const particle of particles) {
    moveParticle(particle, 0);
  }

  drawScene();
}

function finish() {
  cancelAnimationFrame(timer.frameRequest);
  timer.isRunning = false;

  cycle.markIndex = PROJECT_MARK_INDEX;
  cycle.isMeasured = true;
  cycle.measurementCount = MEASUREMENT_LIMIT;
  cycle.elapsed = MEASURED_SECONDS + LONGEST_STEP_SECONDS;
  cycle.progress = 1;
  cycle.markBalance = PROJECT_MARK_INDEX;

  showFinishedScene();
}

function animate(now) {
  const seconds = Math.min(LONGEST_STEP_SECONDS, Math.max(0, now - timer.previousFrame) / 1000);

  timer.previousFrame = now;
  timer.seconds += seconds;

  updateCycle(seconds);
  updatePointer(seconds);

  for (const particle of particles) {
    moveParticle(particle, seconds);
  }

  drawScene();

  if (isFinished()) {
    timer.isRunning = false;
  } else {
    timer.frameRequest = requestAnimationFrame(animate);
  }
}

function play() {
  timer.isRunning = true;
  timer.previousFrame = performance.now();
  timer.frameRequest = requestAnimationFrame(animate);
}

function restart() {
  cycle.measurementCount = 0;
  switchPhase();

  if (!timer.isRunning) {
    play();
  }
}

function handleMotionChange() {
  if (reducedMotion.matches) {
    finish();
  } else if (!timer.isRunning) {
    restart();
  }
}

function handleResize() {
  updateView();

  if (!timer.isRunning) {
    showFinishedScene();
  }
}

function handlePress(event) {
  if (event.button === MAIN_BUTTON) {
    restart();
  }
}

function handlePointerMove(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.isPresent = true;
}

function handlePointerLeave() {
  pointer.isPresent = false;
}

function start() {
  updateView();
  addEventListener('resize', handleResize);
  canvas.addEventListener('pointerdown', handlePress);
  addEventListener('pointermove', handlePointerMove);
  document.documentElement.addEventListener('pointerleave', handlePointerLeave);
  reducedMotion.addEventListener('change', handleMotionChange);

  if (reducedMotion.matches) {
    finish();
  } else {
    play();
  }
}

start();
