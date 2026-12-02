// Every tuning number and colour in one place. The circuit lives in a fixed 1600x1000 world;
// the renderer scales that world to the window and letterboxes the rest, so nothing here
// depends on the screen size.

export const WORLD = { width: 1600, height: 1000 };

/** The simulation's fixed step, in seconds: 120 updates a second whatever the display's rate. */
export const STEP = 1 / 120;

/** Laps in a race, and the countdown's length in seconds. */
export const LAPS = 3;
export const COUNTDOWN = 3;

/** The road is this far from the spline centreline on either side. */
export const ROAD_HALF_WIDTH = 52;

/** Car physics: a small top-down car with arcade grip, in world units and seconds. */
export const CAR = {
  length: 50,
  width: 28,
  radius: 19,
  maxSpeed: 300,
  maxReverse: 95,
  accel: 430,
  brake: 760,
  reverseAccel: 220,
  coast: 55,
  offRoadDrag: 640,
  offRoadMax: 125,
  steerRate: 2.55,
};

/** The three rivals, in grid order after the two front-row cars. */
export const RIVALS = [
  { name: 'VEX', color: '#4d8ff7', speedFactor: 0.95, lateral: -16 },
  { name: 'NOVA', color: '#a86bff', speedFactor: 0.89, lateral: 16 },
  { name: 'GHOST', color: '#edf2f4', speedFactor: 0.86, lateral: 0 },
];

export const PLAYER = { name: 'YOU', color: '#ff7a2f', speedFactor: 1, lateral: 0 };

export const PALETTE = {
  backdrop: '#0b0f12',
  grassA: '#2c7a42',
  grassB: '#2f8148',
  grassEdge: '#236033',
  kerbRed: '#d84a3f',
  kerbWhite: '#f3f1e9',
  asphalt: '#2a2e35',
  asphaltDark: '#25292f',
  edge: '#e6edec',
  checkerDark: '#14171c',
  player: '#ff7a2f',
  blue: '#4d8ff7',
  purple: '#a86bff',
  white: '#edf2f4',
  panel: 'rgba(10, 15, 19, 0.84)',
  panelLine: 'rgba(255, 255, 255, 0.10)',
  text: '#f4f7f8',
  muted: '#9aabb3',
  accent: '#ffb43c',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
