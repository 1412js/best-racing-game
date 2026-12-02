// Drawing only: the world's state and the current screen in, pixels out. The 1600x1000 world is
// scaled to fit the window and centred, with the margin filled with the backdrop colour. Grass,
// kerbs, asphalt, the checkered line and the scenery are painted in world units from the same
// spline the cars drive; the HUD and panels sit on top in the same coordinate space.
import { CAR, FONT, LAPS, MONO, PALETTE, ROAD_HALF_WIDTH, WORLD } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACING = 'racing';
export const SCREEN_FINISH = 'finish';
export const SCREEN_PAUSED = 'paused';

const KERB_DASH = 22;

function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  const whole = Math.floor(rest);
  const millis = Math.round((rest - whole) * 1000);
  if (millis === 1000) return `${minutes + 1}:00.000`;
  return `${minutes}:${String(whole).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function ordinal(place) {
  if (place === 1) return '1ST';
  if (place === 2) return '2ND';
  if (place === 3) return '3RD';
  return `${place}TH`;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  let cachedTrack = null;
  let leftEdge = null;
  let rightEdge = null;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / WORLD.width, height / WORLD.height);
    view.x = (width - WORLD.width * view.scale) / 2;
    view.y = (height - WORLD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align = 'left', baseline = 'alphabetic', weight = '400', family = FONT) {
    context.font = `${weight} ${size}px ${family}`;
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + width, y, x + width, y + height, r);
    context.arcTo(x + width, y + height, x, y + height, r);
    context.arcTo(x, y + height, x, y, r);
    context.arcTo(x, y, x + width, y, r);
    context.closePath();
  }

  function panel(x, y, width, height, alpha = 0.84) {
    context.fillStyle = `rgba(10, 15, 19, ${alpha})`;
    roundRect(x, y, width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 1.5;
    context.stroke();
  }

  function tracePolyline(points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index += 1) context.lineTo(points[index].x, points[index].y);
    context.closePath();
  }

  function buildEdges(track) {
    const samples = track.samples;
    const count = samples.length;
    leftEdge = [];
    rightEdge = [];
    for (let index = 0; index < count; index += 1) {
      const before = samples[(index - 1 + count) % count];
      const after = samples[(index + 1) % count];
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const length = Math.hypot(dx, dy) || 1;
      const nx = -dy / length;
      const ny = dx / length;
      const point = samples[index];
      const inset = ROAD_HALF_WIDTH - 7;
      leftEdge.push({ x: point.x + nx * inset, y: point.y + ny * inset });
      rightEdge.push({ x: point.x - nx * inset, y: point.y - ny * inset });
    }
    cachedTrack = track;
  }

  function drawGrass() {
    context.fillStyle = PALETTE.grassA;
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    // Broad mow bands: two greens, alternating every 86 units.
    for (let y = 0; y < WORLD.height; y += 86) {
      if (Math.floor(y / 86) % 2 === 0) continue;
      context.fillStyle = PALETTE.grassB;
      context.fillRect(0, y, WORLD.width, 86);
    }
    // A soft dark frame so the letterboxed world reads as a planted arena.
    const fade = context.createLinearGradient(0, 0, 0, 70);
    fade.addColorStop(0, 'rgba(8, 20, 12, 0.30)');
    fade.addColorStop(1, 'rgba(8, 20, 12, 0)');
    context.fillStyle = fade;
    context.fillRect(0, 0, WORLD.width, 70);
  }

  function drawTrack(track) {
    if (track !== cachedTrack) buildEdges(track);
    const samples = track.samples;
    const roadWidth = ROAD_HALF_WIDTH * 2;

    context.lineJoin = 'round';
    context.lineCap = 'butt';

    // Shadow under the asphalt.
    tracePolyline(samples);
    context.strokeStyle = 'rgba(6, 12, 8, 0.22)';
    context.lineWidth = roadWidth + 30;
    context.stroke();

    // Kerbs: a wide red dashed stroke with a white one filling the gaps.
    tracePolyline(samples);
    context.setLineDash([KERB_DASH, KERB_DASH]);
    context.lineDashOffset = 0;
    context.strokeStyle = PALETTE.kerbRed;
    context.lineWidth = roadWidth + 14;
    context.stroke();
    context.lineDashOffset = KERB_DASH;
    context.strokeStyle = PALETTE.kerbWhite;
    context.lineWidth = roadWidth + 14;
    context.stroke();
    context.setLineDash([]);

    // Asphalt.
    tracePolyline(samples);
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = roadWidth;
    context.stroke();

    // A subtly darker centre wear strip gives the road some depth.
    tracePolyline(samples);
    context.strokeStyle = 'rgba(15, 18, 23, 0.28)';
    context.lineWidth = roadWidth - 34;
    context.stroke();

    // White edge lines, offset from the centreline.
    context.strokeStyle = 'rgba(231, 239, 238, 0.86)';
    context.lineWidth = 3.2;
    tracePolyline(leftEdge);
    context.stroke();
    tracePolyline(rightEdge);
    context.stroke();

    drawStartLine(samples[0], track.headingAt(0));
  }

  function drawStartLine(point, heading) {
    context.save();
    context.translate(point.x, point.y);
    context.rotate(heading);
    const columns = 12;
    const rows = 2;
    const cell = (ROAD_HALF_WIDTH * 2) / columns;
    const depth = 9;
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        context.fillStyle = (row + column) % 2 === 0 ? '#f4f6f2' : PALETTE.checkerDark;
        context.fillRect(-depth + row * depth, -ROAD_HALF_WIDTH + column * cell, depth, cell + 0.6);
      }
    }
    // Crisp white boundary either side of the checker.
    context.fillStyle = 'rgba(244, 246, 242, 0.9)';
    context.fillRect(-depth - 2, -ROAD_HALF_WIDTH, 2, ROAD_HALF_WIDTH * 2);
    context.fillRect(depth, -ROAD_HALF_WIDTH, 2, ROAD_HALF_WIDTH * 2);
    context.restore();
  }

  function drawTree(item) {
    context.fillStyle = 'rgba(6, 18, 9, 0.24)';
    context.beginPath();
    context.ellipse(item.x + 4, item.y + 5, item.size * 0.9, item.size * 0.62, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#4a3421';
    context.fillRect(item.x - 2.5, item.y - 1, 5, item.size * 0.8);
    const canopy = context.createRadialGradient(
      item.x - item.size * 0.34,
      item.y - item.size * 0.44,
      item.size * 0.12,
      item.x,
      item.y - item.size * 0.22,
      item.size,
    );
    canopy.addColorStop(0, '#4ea364');
    canopy.addColorStop(0.55, '#2f7f44');
    canopy.addColorStop(1, '#1d582c');
    context.fillStyle = canopy;
    context.beginPath();
    context.arc(item.x, item.y - item.size * 0.22, item.size, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(12, 48, 22, 0.45)';
    context.lineWidth = 1.6;
    context.stroke();
    // A couple of quiet leaf clumps keep the canopy from looking like a flat disc.
    context.fillStyle = 'rgba(28, 92, 44, 0.35)';
    context.beginPath();
    context.arc(item.x + item.size * 0.34, item.y + item.size * 0.08, item.size * 0.4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(118, 196, 130, 0.26)';
    context.beginPath();
    context.arc(item.x - item.size * 0.36, item.y - item.size * 0.6, item.size * 0.32, 0, Math.PI * 2);
    context.fill();
  }

  function drawTyres(item) {
    context.save();
    context.translate(item.x, item.y);
    context.rotate(item.angle);
    for (let index = 0; index < item.count; index += 1) {
      const x = index * 5 - (item.count - 1) * 2.5;
      const y = -index * 2;
      context.fillStyle = '#15181c';
      context.beginPath();
      context.arc(x, y, 10, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#3c434a';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, 6.5, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  }

  function drawCone(item) {
    context.fillStyle = 'rgba(6, 18, 9, 0.22)';
    context.beginPath();
    context.ellipse(item.x + 2, item.y + 3, 8, 4, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f07a2a';
    context.beginPath();
    context.moveTo(item.x, item.y - 9);
    context.lineTo(item.x + 8, item.y + 6);
    context.lineTo(item.x - 8, item.y + 6);
    context.closePath();
    context.fill();
    context.fillStyle = '#f6f2e8';
    context.fillRect(item.x - 5, item.y - 1, 10, 3);
  }

  function drawDecor(state) {
    for (const item of state.decor) {
      if (item.type === 'tree') drawTree(item);
      else if (item.type === 'tyres') drawTyres(item);
      else drawCone(item);
    }
  }

  function drawGrandstand(stand) {
    context.save();
    context.translate(stand.x, stand.y);
    context.rotate(stand.angle);
    context.fillStyle = 'rgba(6, 18, 9, 0.24)';
    roundRect(-stand.width / 2 + 4, -stand.depth / 2 + 6, stand.width, stand.depth, 6);
    context.fill();
    const base = context.createLinearGradient(0, -stand.depth / 2, 0, stand.depth / 2);
    base.addColorStop(0, '#9aa2a6');
    base.addColorStop(1, '#697176');
    context.fillStyle = base;
    roundRect(-stand.width / 2, -stand.depth / 2, stand.width, stand.depth, 6);
    context.fill();
    // Four rows of spectators under a striped canopy edge.
    const rows = 4;
    const seats = 20;
    for (let row = 0; row < rows; row += 1) {
      for (let seat = 0; seat < seats; seat += 1) {
        const x = -stand.width / 2 + 14 + seat * ((stand.width - 28) / (seats - 1));
        const y = -stand.depth / 2 + 13 + row * 10.5;
        const hue = (row * 7 + seat * 13) % 4;
        context.fillStyle = ['#e05a44', '#4f8fd8', '#f0c24d', '#f2f0e8'][hue];
        context.beginPath();
        context.arc(x, y, 2.7, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.fillStyle = 'rgba(20, 26, 30, 0.55)';
    context.fillRect(-stand.width / 2, -stand.depth / 2, stand.width, 7);
    context.fillStyle = PALETTE.kerbRed;
    context.fillRect(-stand.width / 2, -stand.depth / 2 - 2, stand.width, 2);
    // A dark front banner, inside the footprint so it never runs off the world.
    context.fillStyle = 'rgba(14, 20, 24, 0.82)';
    context.fillRect(-stand.width / 2, stand.depth / 2 - 13, stand.width, 13);
    text('DUSTLINE GP', 0, stand.depth / 2 - 3.2, 9.5, '#f2f0e8', 'center', 'alphabetic', '700');
    context.restore();
  }

  function drawCar(car) {
    context.save();
    context.translate(car.x, car.y);
    context.rotate(car.heading);

    // Shadow.
    context.fillStyle = 'rgba(5, 10, 8, 0.28)';
    context.beginPath();
    context.ellipse(2, 3, CAR.length * 0.55, CAR.width * 0.58, 0, 0, Math.PI * 2);
    context.fill();

    // Wheels.
    context.fillStyle = '#111418';
    for (const x of [-13, 12]) {
      for (const y of [-CAR.width / 2 - 1, CAR.width / 2 - 4]) {
        roundRect(x, y, 10, 5, 2);
        context.fill();
      }
    }

    // Body.
    context.fillStyle = car.color;
    roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 7);
    context.fill();
    context.strokeStyle = 'rgba(8, 12, 14, 0.55)';
    context.lineWidth = 2;
    context.stroke();

    // Cabin and windshield.
    context.fillStyle = 'rgba(17, 24, 30, 0.92)';
    roundRect(-5, -CAR.width / 2 + 4, 16, CAR.width - 8, 4);
    context.fill();
    context.fillStyle = 'rgba(137, 189, 208, 0.35)';
    roundRect(5, -CAR.width / 2 + 5.5, 5, CAR.width - 11, 2);
    context.fill();

    // Nose stripe and rear light bar.
    context.fillStyle = 'rgba(255, 255, 255, 0.68)';
    context.fillRect(13, -2, 8, 4);
    context.fillStyle = 'rgba(255, 255, 255, 0.18)';
    context.fillRect(-CAR.length / 2 + 4, -CAR.width / 2 + 4, 4, CAR.width - 8);

    // Player marker: a small white chevron above the roof.
    if (car.isPlayer) {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.moveTo(-2, -CAR.width / 2 - 7);
      context.lineTo(4, -CAR.width / 2 - 7);
      context.lineTo(1, -CAR.width / 2 - 2);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  function drawCars(state) {
    for (const car of state.cars) if (!car.isPlayer) drawCar(car);
    drawCar(state.player);
  }

  function drawHud(state) {
    const player = state.player;
    const lap = Math.min(player.lap + 1, LAPS);
    const position = state.playerPosition;
    const speed = Math.round(Math.abs(player.speed) * 0.6);

    // Lap + position.
    panel(28, 24, 432, 112);
    text('LAP', 52, 53, 15, PALETTE.muted, 'left', 'alphabetic', '600');
    text(`${lap}/${LAPS}`, 52, 100, 42, PALETTE.text, 'left', 'alphabetic', '700');
    context.fillStyle = PALETTE.panelLine;
    context.fillRect(238, 46, 1.5, 68);
    text('POS', 270, 53, 15, PALETTE.muted, 'left', 'alphabetic', '600');
    text(`P${position}`, 270, 100, 42, PALETTE.accent, 'left', 'alphabetic', '700');

    // Race clock and best lap.
    panel(636, 24, 328, 112);
    text('RACE TIME', 800, 51, 14, PALETTE.muted, 'center', 'alphabetic', '600');
    text(formatTime(state.raceElapsed), 800, 88, 32, PALETTE.text, 'center', 'alphabetic', '600', MONO);
    text(`BEST LAP  ${formatTime(state.bestLap)}`, 800, 116, 15, PALETTE.muted, 'center', 'alphabetic', '500', MONO);

    // Speed.
    panel(1242, 24, 330, 112);
    text('SPEED', 1548, 51, 14, PALETTE.muted, 'right', 'alphabetic', '600');
    text(String(speed), 1502, 102, 58, PALETTE.text, 'right', 'alphabetic', '700', MONO);
    text('km/h', 1548, 100, 17, PALETTE.muted, 'right', 'alphabetic', '500');

    // Live standings.
    const rows = state.standings;
    const panelX = 28;
    const panelY = WORLD.height - 196;
    const panelW = 336;
    const rowH = 31;
    panel(panelX, panelY, panelW, 34 + rows.length * rowH);
    text('STANDINGS', panelX + 20, panelY + 25, 14, PALETTE.muted, 'left', 'alphabetic', '700');
    for (let index = 0; index < rows.length; index += 1) {
      const car = rows[index];
      const y = panelY + 38 + index * rowH;
      if (car.isPlayer) {
        context.fillStyle = 'rgba(255, 122, 47, 0.18)';
        roundRect(panelX + 8, y - 1, panelW - 16, rowH - 3, 6);
        context.fill();
      }
      text(String(index + 1), panelX + 22, y + 19, 16, PALETTE.muted, 'left', 'alphabetic', '600', MONO);
      context.fillStyle = car.color;
      roundRect(panelX + 44, y + 8, 10, 10, 3);
      context.fill();
      text(car.name === 'YOU' ? 'YOU' : car.name, panelX + 66, y + 19, 17, car.isPlayer ? PALETTE.accent : PALETTE.text, 'left', 'alphabetic', car.isPlayer ? '700' : '600');
      const lapText = car.finished ? 'FIN' : `L${Math.min(car.lap + 1, LAPS)}`;
      text(lapText, panelX + panelW - 22, y + 19, 15, PALETTE.muted, 'right', 'alphabetic', '600', MONO);
    }

    text('P PAUSE   ·   R RESTART', WORLD.width - 28, WORLD.height - 20, 14, 'rgba(210, 224, 226, 0.45)', 'right', 'alphabetic', '600');
  }

  function drawVignette(alpha) {
    const gradient = context.createRadialGradient(WORLD.width / 2, WORLD.height / 2, WORLD.height * 0.25, WORLD.width / 2, WORLD.height / 2, WORLD.width * 0.72);
    gradient.addColorStop(0, `rgba(4, 8, 10, 0)`);
    gradient.addColorStop(1, `rgba(4, 8, 10, ${alpha})`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, WORLD.width, WORLD.height);
  }

  function drawTitle(state) {
    context.fillStyle = 'rgba(6, 10, 12, 0.20)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    drawVignette(0.45);

    // A soft radial darkening behind the title, leaving the circuit readable at the edges.
    const stage = context.createRadialGradient(800, 430, 140, 800, 430, 660);
    stage.addColorStop(0, 'rgba(6, 10, 12, 0.58)');
    stage.addColorStop(0.62, 'rgba(6, 10, 12, 0.38)');
    stage.addColorStop(1, 'rgba(6, 10, 12, 0)');
    context.fillStyle = stage;
    context.fillRect(0, 0, WORLD.width, WORLD.height);

    text('THREE LAPS  ·  FOUR CARS  ·  ONE LINE', WORLD.width / 2, 232, 18, PALETTE.accent, 'center', 'alphabetic', '700');
    text('DUSTLINE', WORLD.width / 2, 352, 110, PALETTE.text, 'center', 'alphabetic', '800');
    text('GP', WORLD.width / 2, 460, 96, PALETTE.accent, 'center', 'alphabetic', '800');
    text('A top-down circuit race', WORLD.width / 2, 512, 21, PALETTE.muted, 'center', 'alphabetic', '500');

    panel(560, 556, 480, 62, 0.72);
    text('CLICK OR PRESS ENTER TO RACE', WORLD.width / 2, 596, 23, PALETTE.accent, 'center', 'alphabetic', '700');

    text('↑ / W  accelerate      ↓ / S  brake & reverse      ← → / A D  steer', WORLD.width / 2, 662, 17, 'rgba(232, 240, 241, 0.92)', 'center', 'alphabetic', '500');
    text('P  pause      R  restart', WORLD.width / 2, 691, 17, 'rgba(232, 240, 241, 0.72)', 'center', 'alphabetic', '500');

    if (state.bestLap !== null) text(`BEST LAP  ${formatTime(state.bestLap)}`, WORLD.width / 2, 736, 15, PALETTE.muted, 'center', 'alphabetic', '600', MONO);
  }

  function drawCountdown(state) {
    context.fillStyle = 'rgba(4, 8, 10, 0.20)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    // Three lights above the number.
    const lights = Math.min(3, Math.floor(state.countdown) + 1);
    for (let index = 0; index < 3; index += 1) {
      context.fillStyle = index < lights ? PALETTE.kerbRed : 'rgba(255, 255, 255, 0.16)';
      context.beginPath();
      context.arc(WORLD.width / 2 + (index - 1) * 46, 322, 13, 0, Math.PI * 2);
      context.fill();
    }
    const phase = state.countdown - Math.floor(state.countdown);
    const pop = 1.16 - phase * 0.16;
    const number = String(Math.max(1, 3 - Math.floor(state.countdown)));
    context.save();
    context.translate(WORLD.width / 2, 500);
    context.scale(pop, pop);
    text(number, 0, 0, 150, PALETTE.text, 'center', 'middle', '800');
    context.restore();
    text('HOLD THE LINE', WORLD.width / 2, 620, 17, PALETTE.muted, 'center', 'alphabetic', '600');
  }

  function drawGo() {
    context.fillStyle = 'rgba(4, 8, 10, 0.12)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    text('GO!', WORLD.width / 2, 500, 150, '#8ee27b', 'center', 'middle', '800');
  }

  function drawFinish(state) {
    context.fillStyle = 'rgba(3, 6, 8, 0.62)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    const width = 780;
    const height = 566;
    const x = (WORLD.width - width) / 2;
    const y = (WORLD.height - height) / 2;
    panel(x, y, width, height, 0.92);

    const order = state.finishOrder ?? state.standings;
    const place = state.playerPosition;
    text('RACE COMPLETE', WORLD.width / 2, y + 62, 24, PALETTE.muted, 'center', 'alphabetic', '700');
    text(`YOU FINISHED ${ordinal(place)}`, WORLD.width / 2, y + 118, 46, place === 1 ? PALETTE.accent : PALETTE.text, 'center', 'alphabetic', '800');
    text(`TOTAL  ${formatTime(state.player.totalTime)}   ·   BEST LAP  ${formatTime(state.player.bestLap)}`, WORLD.width / 2, y + 154, 17, PALETTE.muted, 'center', 'alphabetic', '500', MONO);

    // Table header.
    const tableX = x + 64;
    const tableY = y + 190;
    const tableW = width - 128;
    text('POS', tableX + 16, tableY, 13, PALETTE.muted, 'left', 'alphabetic', '700');
    text('DRIVER', tableX + 92, tableY, 13, PALETTE.muted, 'left', 'alphabetic', '700');
    text('BEST LAP', tableX + 402, tableY, 13, PALETTE.muted, 'right', 'alphabetic', '700');
    text('TOTAL', tableX + tableW - 24, tableY, 13, PALETTE.muted, 'right', 'alphabetic', '700');
    context.fillStyle = 'rgba(255, 255, 255, 0.12)';
    context.fillRect(tableX, tableY + 10, tableW, 1.5);

    const rowH = 62;
    for (let index = 0; index < order.length; index += 1) {
      const car = order[index];
      const rowY = tableY + 26 + index * rowH;
      if (car.isPlayer) {
        context.fillStyle = 'rgba(255, 122, 47, 0.18)';
        roundRect(tableX, rowY, tableW, rowH - 8, 9);
        context.fill();
        context.strokeStyle = 'rgba(255, 122, 47, 0.45)';
        context.lineWidth = 1.5;
        context.stroke();
      }
      text(String(index + 1), tableX + 26, rowY + 34, 24, car.isPlayer ? PALETTE.accent : PALETTE.text, 'left', 'alphabetic', '700', MONO);
      context.fillStyle = car.color;
      roundRect(tableX + 64, rowY + 18, 14, 14, 4);
      context.fill();
      text(car.name === 'YOU' ? 'YOU' : car.name, tableX + 92, rowY + 35, 22, car.isPlayer ? PALETTE.accent : PALETTE.text, 'left', 'alphabetic', car.isPlayer ? '700' : '600');
      text(formatTime(car.bestLap), tableX + 402, rowY + 34, 17, PALETTE.muted, 'right', 'alphabetic', '500', MONO);
      text(formatTime(car.totalTime), tableX + tableW - 24, rowY + 35, 19, car.isPlayer ? PALETTE.text : '#d7e1e3', 'right', 'alphabetic', '600', MONO);
    }

    text('PRESS R OR CLICK TO RACE AGAIN', WORLD.width / 2, y + height - 54, 22, PALETTE.accent, 'center', 'alphabetic', '700');
    if (state.player.bestLap !== null) text(`BEST LAP  ${formatTime(state.player.bestLap)}`, WORLD.width / 2, y + height - 24, 14, PALETTE.muted, 'center', 'alphabetic', '500', MONO);
  }

  function drawPaused() {
    context.fillStyle = 'rgba(3, 6, 8, 0.56)';
    context.fillRect(0, 0, WORLD.width, WORLD.height);
    panel(600, 380, 400, 190, 0.92);
    text('PAUSED', WORLD.width / 2, 452, 52, PALETTE.text, 'center', 'alphabetic', '800');
    text('Press P to resume', WORLD.width / 2, 512, 20, PALETTE.muted, 'center', 'alphabetic', '500');
  }

  /**
   * Paint one frame. `screen` is one of the SCREEN_* constants; the world state supplies the
   * track, cars, HUD numbers and results.
   */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.save();
    if (state.shake > 0) {
      context.translate(Math.sin(state.raceElapsed * 76) * 2.4, Math.cos(state.raceElapsed * 61) * 2.1);
    }
    drawGrass();
    drawTrack(state.track);
    drawDecor(state);
    drawGrandstand(state.grandstand);
    drawCars(state);
    context.restore();

    if (screen === SCREEN_TITLE) {
      drawTitle(state);
      return;
    }
    if (screen === SCREEN_FINISH) {
      drawFinish(state);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_COUNTDOWN) drawCountdown(state);
    else if (screen === SCREEN_RACING && state.goFlash > 0) drawGo();
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_RACING) drawVignette(0.18);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
