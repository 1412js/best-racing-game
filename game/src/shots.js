// The screenshot scenes behind ?shot=start|play|end. Each scene resets the real world and then
// drives it forward with the real rules: an autopilot presses the player's throttle, steers at a
// look-ahead point on the spline and brakes when the heading error grows. Nothing is posed by
// hand, so the same seed always paints the same frame.
import { COUNTDOWN, STEP } from './config.js';
import { PHASE_RACING } from './world.js';
import { SCREEN_FINISH, SCREEN_RACING, SCREEN_TITLE } from './render.js';
import { wrapAngle } from './track.js';

const ZERO = { throttle: 0, brake: 0, steer: 0 };

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

/** A steady, cautious line: full throttle on straights, brake into the bends. */
function autopilot(car, track) {
  const speed = Math.max(0, car.speed);
  const look = 72 + speed * 0.5;
  const target = track.offsetAt(car.progress + look, 0);
  const diff = wrapAngle(Math.atan2(target.y - car.y, target.x - car.x) - car.heading);
  let steer = clamp(diff * 2.8, -1, 1);

  const bend = track.bendBetween(car.progress + 20, car.progress + 180);
  const targetSpeed = 300 * (1 - Math.min(0.80, Math.max(0, bend - 0.04) * 1.06));
  let throttle = 1;
  let brake = 0;
  if (Math.abs(diff) > 0.4) {
    throttle = 0.15;
    brake = Math.min(0.95, (Math.abs(diff) - 0.4) * 1.9);
  }
  if (speed > targetSpeed) {
    throttle = 0;
    if (speed > targetSpeed + 25) brake = Math.max(brake, 0.6);
  }
  return { throttle, brake, steer };
}

function skipCountdown(world) {
  world.startCountdown();
  const steps = Math.ceil((COUNTDOWN + 0.05) / STEP);
  for (let index = 0; index < steps && world.state.phase !== PHASE_RACING; index += 1) {
    world.step(STEP, ZERO);
  }
}

/**
 * Set the world to the named scene and return the screen to draw: start (title over the grid),
 * play (mid-race, player on lap two) or end (the results after three laps).
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') return SCREEN_TITLE;

  skipCountdown(world);
  const player = world.state.player;

  if (name === 'play') {
    // Reach the middle of the race first, then wait for a fast, clean moment on lap two.
    while (world.state.raceElapsed < 57 && world.state.phase === PHASE_RACING) {
      world.step(STEP, autopilot(player, world.state.track));
    }
    let guard = 0;
    while (
      world.state.phase === PHASE_RACING &&
      world.state.raceElapsed < 74 &&
      (player.lap !== 1 || player.speed < 245) &&
      guard < 30 / STEP
    ) {
      world.step(STEP, autopilot(player, world.state.track));
      guard += 1;
    }
    return SCREEN_RACING;
  }

  // End: drive the whole race with the autopilot and let the world settle the rivals' times.
  let guard = 0;
  const limit = Math.ceil(240 / STEP);
  while (world.state.phase === PHASE_RACING && !player.finished && guard < limit) {
    world.step(STEP, autopilot(player, world.state.track));
    guard += 1;
  }
  if (!player.finished) world.finishNow();
  return SCREEN_FINISH;
}
