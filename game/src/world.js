// The race's rules and state, with no drawing and no browser in it: four cars on the circuit,
// arcade car physics, the AI drivers, soft car-to-car contact, lap timing with a half-lap
// anti-cheat gate, the countdown, the standings and the results. step() advances one fixed tick
// and returns what happened as bit flags, so the caller can react without the world knowing
// about screens, sound or pixels.
import { CAR, COUNTDOWN, LAPS, PLAYER, RIVALS, ROAD_HALF_WIDTH, STEP, WORLD } from './config.js';
import { createRandom } from './random.js';
import { createTrack, wrapAngle } from './track.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISH = 'finish';

export const EVENT_GO = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;

const DRIVER_GAP = 38;
const GRID = {
  YOU: { back: 128, lateral: 19 },
  VEX: { back: 58, lateral: -19 },
  NOVA: { back: 58, lateral: 19 },
  GHOST: { back: 128, lateral: -19 },
};

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

function sign(value) {
  return value < 0 ? -1 : 1;
}

export function createWorld(seed) {
  const track = createTrack();
  const cars = [
    makeCar(PLAYER, true),
    ...RIVALS.map((rival) => makeCar(rival, false)),
  ];
  const player = cars[0];

  const state = {
    phase: PHASE_TITLE,
    track,
    cars,
    player,
    standings: cars.slice(),
    playerPosition: cars.length,
    raceElapsed: 0,
    countdown: 0,
    goFlash: 0,
    bestLap: null,
    finishOrder: null,
    decor: [],
    grandstand: null,
    shake: 0,
    seed,
  };

  let decorRandom = createRandom(seed ^ 0x9e3779b9);

  function makeCar(definition, isPlayer) {
    return {
      id: definition.name,
      name: definition.name,
      color: definition.color,
      isPlayer,
      speedFactor: definition.speedFactor,
      lateral: definition.lateral,
      x: 0,
      y: 0,
      heading: 0,
      speed: 0,
      throttle: 0,
      brake: 0,
      steer: 0,
      hint: -1,
      progress: 0,
      prevProgress: 0,
      sample: 0,
      started: false,
      halfPassed: false,
      lap: 0,
      lapStart: 0,
      lastLap: null,
      bestLap: null,
      totalTime: null,
      finished: false,
      offRoad: false,
      rumble: 0,
    };
  }

  function placeOnGrid() {
    for (const car of cars) {
      const slot = GRID[car.name];
      const distance = track.total - slot.back;
      const point = track.offsetAt(distance, slot.lateral);
      const near = track.nearest(point.x, point.y, -1);
      car.x = point.x;
      car.y = point.y;
      car.heading = point.heading;
      car.speed = 0;
      car.throttle = 0;
      car.brake = 0;
      car.steer = 0;
      car.hint = near.index;
      car.progress = near.progress;
      car.prevProgress = near.progress;
      car.sample = near.index;
      car.started = false;
      car.halfPassed = false;
      car.lap = 0;
      car.lapStart = 0;
      car.lastLap = null;
      car.bestLap = null;
      car.totalTime = null;
      car.finished = false;
      car.offRoad = false;
      car.rumble = 0;
    }
    updateStandings();
  }

  function resetTiming() {
    for (const car of cars) {
      car.speed = 0;
      car.throttle = 0;
      car.brake = 0;
      car.steer = 0;
      car.started = false;
      car.halfPassed = false;
      car.lap = 0;
      car.lapStart = 0;
      car.lastLap = null;
      car.bestLap = null;
      car.totalTime = null;
      car.finished = false;
      car.offRoad = false;
      car.rumble = 0;
    }
    state.raceElapsed = 0;
    state.countdown = 0;
    state.goFlash = 0;
    state.bestLap = null;
    state.finishOrder = null;
    state.shake = 0;
    state.playerPosition = cars.length;
    state.standings = cars.slice();
  }

  /** Deterministic scenery: trees, tyre stacks and cones, all kept clear of the racing surface. */
  function buildDecor() {
    decorRandom = createRandom(seed ^ 0x9e3779b9);
    const decor = [];
    const stand = {
      x: 650,
      y: 954,
      angle: 0,
      width: 288,
      depth: 64,
    };
    // The grandstand sits just outside the start line, on the south side of the main straight.
    state.grandstand = stand;

    function clearOfStand(x, y, pad) {
      return Math.abs(x - stand.x) > stand.width / 2 + pad || Math.abs(y - stand.y) > stand.depth / 2 + pad;
    }

    function roadDistance(x, y) {
      return track.nearest(x, y, -1).distance;
    }

    for (let attempt = 0; attempt < 220 && decor.filter((item) => item.type === 'tree').length < 28; attempt += 1) {
      const x = 55 + decorRandom() * (WORLD.width - 110);
      const y = 55 + decorRandom() * (WORLD.height - 110);
      if (roadDistance(x, y) < ROAD_HALF_WIDTH + 36) continue;
      if (!clearOfStand(x, y, 20)) continue;
      decor.push({
        type: 'tree',
        x,
        y,
        size: 12 + decorRandom() * 15,
        tone: decorRandom(),
      });
    }

    for (let index = 0; index < 16; index += 1) {
      const along = decorRandom() * track.total;
      const side = decorRandom() < 0.5 ? -1 : 1;
      const point = track.offsetAt(along, side * (ROAD_HALF_WIDTH + 19 + decorRandom() * 17));
      if (roadDistance(point.x, point.y) < ROAD_HALF_WIDTH + 12) continue;
      if (!clearOfStand(point.x, point.y, 8)) continue;
      decor.push({ type: 'tyres', x: point.x, y: point.y, angle: point.heading, count: 2 + Math.floor(decorRandom() * 3) });
    }

    for (let index = 0; index < 14; index += 1) {
      const along = decorRandom() * track.total;
      const side = decorRandom() < 0.5 ? -1 : 1;
      const point = track.offsetAt(along, side * (ROAD_HALF_WIDTH + 12 + decorRandom() * 12));
      if (roadDistance(point.x, point.y) < ROAD_HALF_WIDTH + 7) continue;
      decor.push({ type: 'cone', x: point.x, y: point.y });
    }

    state.decor = decor;
  }

  function reset() {
    resetTiming();
    placeOnGrid();
    buildDecor();
    state.phase = PHASE_TITLE;
  }

  /** Leave the title screen and lock the grid for the countdown. */
  function startCountdown() {
    resetTiming();
    placeOnGrid();
    state.phase = PHASE_COUNTDOWN;
  }

  /** Skip the lights (used by the staged screenshots) and start the clock. */
  function beginRace() {
    state.phase = PHASE_RACING;
    state.countdown = COUNTDOWN;
    state.goFlash = 0.9;
    state.raceElapsed = 0;
  }

  function raceDistance(car) {
    if (!car.started) return car.progress - track.total;
    return car.lap * track.total + car.progress;
  }

  function compareCars(a, b) {
    if (a.finished && b.finished) return a.totalTime - b.totalTime;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return raceDistance(b) - raceDistance(a);
  }

  function updateStandings() {
    const order = cars.slice().sort(compareCars);
    state.standings = order;
    state.playerPosition = order.indexOf(player) + 1;
  }

  function markFinished(car, time) {
    if (car.finished) return;
    car.finished = true;
    car.totalTime = time;
    car.speed = Math.min(car.speed, 60);
  }

  /** The lap gate: crossing the line only counts after the car has been past half distance. */
  function updateProgress(car, time) {
    const near = track.nearest(car.x, car.y, car.hint);
    car.hint = near.index;
    car.sample = near.index;
    car.progress = near.progress;
    car.offRoad = near.distance > ROAD_HALF_WIDTH;
    car.rumble = car.offRoad ? 1 : 0;

    const crossedForward = car.prevProgress > track.total * 0.7 && car.progress < track.total * 0.3;
    const crossedBackward = car.prevProgress < track.total * 0.3 && car.progress > track.total * 0.7;

    if (crossedForward) {
      if (!car.started) {
        // The short roll from the grid over the line starts lap one; it does not complete a lap.
        car.started = true;
        car.lapStart = 0;
      } else if (!car.finished && car.halfPassed) {
        const lapTime = time - car.lapStart;
        car.lastLap = lapTime;
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lap += 1;
        car.lapStart = time;
        if (car.lap >= LAPS) markFinished(car, time);
      }
      car.halfPassed = false;
    } else if (crossedBackward) {
      // Driving the wrong way over the line does not take a lap away; it just arms the gate again.
      car.halfPassed = false;
    } else if (car.started && car.progress > track.total * 0.5) {
      car.halfPassed = true;
    }

    car.prevProgress = car.progress;
  }

  function drive(dt, controls) {
    if (player.finished) return;
    applyPhysics(player, controls, dt);
  }

  function keepInWorld(car) {
    const margin = 24;
    let hit = false;
    if (car.x < margin) {
      car.x = margin;
      hit = true;
    } else if (car.x > WORLD.width - margin) {
      car.x = WORLD.width - margin;
      hit = true;
    }
    if (car.y < margin) {
      car.y = margin;
      hit = true;
    } else if (car.y > WORLD.height - margin) {
      car.y = WORLD.height - margin;
      hit = true;
    }
    if (hit) car.speed *= 0.7;
  }

  /** One AI driver's controls: chase a look-ahead point on its own line, lift for the bends. */
  function aiDrive(car) {
    const look = 82 + Math.max(0, car.speed) * 0.55;
    const target = track.offsetAt(car.progress + look, car.offRoad ? 0 : car.lateral);
    const diff = wrapAngle(Math.atan2(target.y - car.y, target.x - car.x) - car.heading);
    let steer = clamp(diff * 2.35, -1, 1);

    const bend = track.bendBetween(car.progress + 20, car.progress + 185);
    let targetSpeed = CAR.maxSpeed * car.speedFactor * (1 - Math.min(0.78, bend * 1.02));
    // Light rubber-banding keeps the pack in sight without feeling like a cheat.
    const gap = raceDistance(player) - raceDistance(car);
    targetSpeed *= 1 + clamp(gap / 4800, -0.045, 0.055);

    let throttle = 1;
    let brake = 0;
    if (Math.abs(diff) > 0.55) {
      throttle = 0.12;
      brake = Math.min(0.9, (Math.abs(diff) - 0.55) * 1.8);
    }
    if (car.speed > targetSpeed) {
      throttle = 0;
      if (car.speed > targetSpeed + 30) brake = Math.max(brake, 0.55);
    }
    if (car.offRoad) {
      throttle = 0.7;
      brake = 0;
      steer = clamp(diff * 2.8, -1, 1);
    }
    return { throttle, brake, steer };
  }

  function driveAI(car, dt) {
    if (car.finished) {
      // A finished rival still rolls on at a quiet pace, so it does not park in the racing line.
      const controls = aiDrive(car);
      controls.throttle *= 0.35;
      controls.brake = 0;
      applyPhysics(car, controls, dt);
      return;
    }
    applyPhysics(car, aiDrive(car), dt);
  }

  function applyPhysics(car, controls, dt) {
    const throttle = clamp(controls.throttle, 0, 1);
    const brake = clamp(controls.brake, 0, 1);
    const steer = clamp(controls.steer, -1, 1);

    if (throttle > 0 && car.speed < CAR.maxSpeed) {
      const taper = 1 - 0.55 * Math.max(0, car.speed) / CAR.maxSpeed;
      car.speed += throttle * CAR.accel * taper * dt;
    }
    if (brake > 0) {
      if (car.speed > 0) car.speed -= CAR.brake * brake * dt;
      else car.speed -= CAR.reverseAccel * brake * dt;
    }
    if (throttle === 0 && brake === 0) {
      const amount = CAR.coast * dt;
      if (Math.abs(car.speed) <= amount) car.speed = 0;
      else car.speed -= sign(car.speed) * amount;
    }

    if (car.offRoad) {
      const drag = CAR.offRoadDrag * dt;
      if (Math.abs(car.speed) <= drag) car.speed = 0;
      else car.speed -= sign(car.speed) * drag;
      car.speed = clamp(car.speed, -CAR.maxReverse, CAR.offRoadMax);
    }
    car.speed = clamp(car.speed, -CAR.maxReverse, CAR.maxSpeed);

    const grip = Math.min(1, Math.abs(car.speed) / 110);
    const calm = 1 - 0.32 * Math.min(1, Math.abs(car.speed) / CAR.maxSpeed);
    car.heading += steer * CAR.steerRate * grip * calm * dt * (car.speed < -4 ? -1 : 1);

    car.x += Math.cos(car.heading) * car.speed * dt;
    car.y += Math.sin(car.heading) * car.speed * dt;
    keepInWorld(car);

    car.throttle = throttle;
    car.brake = brake;
    car.steer = steer;
  }

  /** Soft round-car contact: separate the pair, never resolve with a bounce. */
  function separateCars(activeOnly) {
    for (let a = 0; a < cars.length; a += 1) {
      if (activeOnly && cars[a].finished) continue;
      for (let b = a + 1; b < cars.length; b += 1) {
        if (activeOnly && cars[b].finished) continue;
        const one = cars[a];
        const two = cars[b];
        const dx = two.x - one.x;
        const dy = two.y - one.y;
        const distance = Math.hypot(dx, dy);
        if (distance >= DRIVER_GAP || distance < 0.001) continue;
        const push = (DRIVER_GAP - distance) * 0.5;
        const nx = dx / distance;
        const ny = dy / distance;
        one.x -= nx * push;
        one.y -= ny * push;
        two.x += nx * push;
        two.y += ny * push;
        one.speed *= 0.994;
        two.speed *= 0.994;
      }
    }
  }

  function finishRace() {
    // Let the rivals still running complete their laps immediately: the results then hold real
    // total times rather than a guess, and the shot and the real game agree step for step.
    let time = state.raceElapsed;
    let guard = 0;
    const limit = Math.ceil(150 / STEP);
    while (cars.some((car) => !car.finished) && guard < limit) {
      time += STEP;
      guard += 1;
      for (const car of cars) {
        if (car.finished || car.isPlayer) continue;
        driveAI(car, STEP);
      }
      separateCars(true);
      for (const car of cars) {
        if (!car.finished && !car.isPlayer) updateProgress(car, time);
      }
    }
    for (const car of cars) {
      if (car.finished) continue;
      const remaining = Math.max(0, LAPS * track.total - (car.lap * track.total + car.progress));
      markFinished(car, time + remaining / 80);
    }
    state.finishOrder = cars.slice().sort((a, b) => a.totalTime - b.totalTime);
    state.standings = state.finishOrder;
    state.playerPosition = state.finishOrder.indexOf(player) + 1;
    state.shake = 0;
    state.phase = PHASE_FINISH;
  }

  function step(dt, controls) {
    let events = 0;

    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown += dt;
      if (state.countdown >= COUNTDOWN) {
        beginRace();
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.phase !== PHASE_RACING) return events;

    state.raceElapsed += dt;
    state.goFlash = Math.max(0, state.goFlash - dt);
    state.shake = player.offRoad ? Math.max(0, state.shake - dt * 2) : 0;
    if (player.offRoad) state.shake = 1;

    drive(dt, controls);
    for (const car of cars) {
      if (!car.isPlayer) driveAI(car, dt);
    }
    separateCars(false);

    const wasLap = player.lap;
    for (const car of cars) updateProgress(car, state.raceElapsed);
    updateStandings();

    if (player.bestLap !== null) state.bestLap = player.bestLap;
    if (player.lap > wasLap) events |= EVENT_LAP;
    if (player.finished) {
      finishRace();
      events |= EVENT_FINISH;
      state.raceElapsed = player.totalTime;
      updateStandings();
    }
    return events;
  }

  /** A safety net for the screenshot's end scene: close the books if the autopilot runs long. */
  function finishNow() {
    if (state.phase !== PHASE_RACING) return;
    if (!player.finished) {
      const remaining = Math.max(0, LAPS * track.total - (player.lap * track.total + player.progress));
      markFinished(player, state.raceElapsed + remaining / 80);
    }
    finishRace();
    state.raceElapsed = player.totalTime;
    updateStandings();
  }

  reset();
  return { state, reset, startCountdown, beginRace, step, finishNow };
}
