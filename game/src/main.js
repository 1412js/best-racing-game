// Boot and the one loop: input is read every frame, the world advances in fixed 1/120 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between title, countdown, racing, paused and finish.
//
// ?seed=N fixes every random choice (default 1). ?shot=start|play|end stages one real frame
// instead of running the loop and sets window.__shotReady for the screenshot.
import { COUNTDOWN, LAPS, STEP } from './config.js';
import { createWorld, EVENT_LAP, PHASE_COUNTDOWN, PHASE_FINISH, PHASE_RACING, PHASE_TITLE } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_FINISH, SCREEN_PAUSED, SCREEN_RACING, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const MAX_STEPS = 40;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(seed);
const renderer = createRenderer(canvas);

/** A tiny WebAudio band: an engine hum, countdown blips and a finish jingle. Created on a gesture. */
function createAudio() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  const context = new AudioCtor();
  const master = context.createGain();
  master.gain.value = 0.55;
  master.connect(context.destination);

  const engine = context.createOscillator();
  engine.type = 'sawtooth';
  engine.frequency.value = 52;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 380;
  filter.Q.value = 1.4;
  const engineGain = context.createGain();
  engineGain.gain.value = 0;
  engine.connect(filter);
  filter.connect(engineGain);
  engineGain.connect(master);
  engine.start();

  function tone(frequency, duration, volume, type, delay) {
    const start = context.currentTime + (delay ?? 0);
    const oscillator = context.createOscillator();
    oscillator.type = type ?? 'square';
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
  }

  return {
    resume() {
      if (context.state === 'suspended') context.resume().catch(() => {});
    },
    engine(speed, active) {
      const now = context.currentTime;
      const target = active ? 0.012 + Math.min(1, speed / 300) * 0.032 : 0;
      engineGain.gain.setTargetAtTime(target, now, 0.08);
      engine.frequency.setTargetAtTime(46 + speed * 0.52, now, 0.08);
    },
    beep(frequency) {
      tone(frequency, 0.16, 0.075, 'square');
    },
    go() {
      tone(880, 0.3, 0.09, 'square');
    },
    jingle() {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
        tone(frequency, 0.24, 0.075, 'triangle', index * 0.13);
      });
    },
    silence() {
      engineGain.gain.setTargetAtTime(0, context.currentTime, 0.04);
    },
  };
}

function runShot(name) {
  const screen = stageShot(name, world);
  renderer.draw(world.state, screen);
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas);
  let paused = false;
  let accumulator = 0;
  let last = performance.now();
  let lastCount = -1;
  let lastPhase = PHASE_TITLE;
  let audio = null;
  let finishAnnounced = false;

  function ensureAudio() {
    if (audio) {
      audio.resume();
      return;
    }
    try {
      audio = createAudio();
      if (audio) audio.resume();
    } catch {
      audio = null;
    }
  }

  function announce(message) {
    status.textContent = message;
  }

  function screenFor() {
    if (paused) return SCREEN_PAUSED;
    if (world.state.phase === PHASE_TITLE) return SCREEN_TITLE;
    if (world.state.phase === PHASE_COUNTDOWN) return SCREEN_COUNTDOWN;
    if (world.state.phase === PHASE_FINISH) return SCREEN_FINISH;
    return SCREEN_RACING;
  }

  function startRace() {
    ensureAudio();
    world.startCountdown();
    paused = false;
    finishAnnounced = false;
    lastCount = -1;
    if (audio) audio.silence();
    announce('Countdown. Three laps.');
  }

  function restartRace() {
    world.reset();
    startRace();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_PAUSE) {
      if (paused) {
        paused = false;
        announce('Resumed.');
      } else if (world.state.phase === PHASE_RACING || world.state.phase === PHASE_COUNTDOWN) {
        paused = true;
        announce('Paused.');
      }
      return;
    }
    if (actions & ACTION_RESTART) {
      restartRace();
      return;
    }
    if (actions & ACTION_CONFIRM) {
      if (screenFor() === SCREEN_TITLE) startRace();
      else if (screenFor() === SCREEN_FINISH) restartRace();
      else if (paused) {
        paused = false;
        announce('Resumed.');
      }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const delta = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    handleActions();

    let events = 0;
    if (!paused && (world.state.phase === PHASE_COUNTDOWN || world.state.phase === PHASE_RACING)) {
      accumulator += delta;
      let steps = 0;
      while (
        accumulator >= STEP &&
        steps < MAX_STEPS &&
        !paused &&
        (world.state.phase === PHASE_COUNTDOWN || world.state.phase === PHASE_RACING)
      ) {
        events |= world.step(STEP, input.controls());
        accumulator -= STEP;
        steps += 1;
      }
      if (steps === MAX_STEPS) accumulator = 0;
    } else {
      accumulator = 0;
    }

    const state = world.state;
    // Countdown blips: one per second, then a brighter note on GO.
    if (state.phase === PHASE_COUNTDOWN) {
      const count = Math.floor(state.countdown);
      if (count !== lastCount) {
        lastCount = count;
        if (audio) audio.beep(430 + count * 70);
        announce(`Starting in ${Math.max(1, COUNTDOWN - count)}.`);
      }
    }
    if (lastPhase === PHASE_COUNTDOWN && state.phase === PHASE_RACING) {
      if (audio) audio.go();
      announce('Go! Three laps.');
    }
    if (state.phase === PHASE_FINISH && !finishAnnounced) {
      finishAnnounced = true;
      if (audio) {
        audio.silence();
        audio.jingle();
      }
      announce(`Race complete. You finished P${state.playerPosition}. Best lap ${state.bestLap?.toFixed(2) ?? '--'} seconds.`);
    }
    if (events & EVENT_LAP && state.phase === PHASE_RACING) {
      announce(`Lap ${Math.min(state.player.lap + 1, LAPS)} of ${LAPS}. Best ${state.bestLap?.toFixed(2) ?? '--'} seconds.`);
    }
    if (audio) {
      const active = (state.phase === PHASE_RACING || state.phase === PHASE_COUNTDOWN) && !paused;
      audio.engine(active ? Math.abs(state.player.speed) : 0, active);
    }
    lastPhase = state.phase;

    renderer.draw(state, screenFor());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (world.state.phase === PHASE_RACING || world.state.phase === PHASE_COUNTDOWN)) {
      paused = true;
      announce('Paused.');
    }
  });

  announce('Dustline GP. Press Enter or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
