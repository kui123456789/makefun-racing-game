// The renderer: a camera that follows the player car, the circuit painted from its sampled
// centreline, cars drawn as distinct silhouettes, and the HUD (lap, speed, position, time,
// boost, minimap) in screen space. Screens: title, countdown, play, paused, finish.

import { CAR, PALETTE, RACE_LAPS, TRACK_HALF, VIEW, WORLD } from './config.js';
import { PHASE_COUNTDOWN, Race } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_FINISH = 'finish';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Trees and tyre stacks placed once, away from the tarmac. */
function scatterDecor(track, random) {
  const decor = [];
  for (let i = 0; i < 90; i += 1) {
    const x = random.range(80, WORLD.width - 80);
    const y = random.range(80, WORLD.height - 80);
    if (track.nearest(x, y).distance < TRACK_HALF + 70) continue;
    decor.push({ kind: random.next() < 0.75 ? 'tree' : 'tyres', x, y, r: random.range(10, 22) });
  }
  return decor;
}

export function createRenderer(canvas, track, random) {
  const ctx = canvas.getContext('2d');
  const decor = scatterDecor(track, random);
  /** Drift sparks and smoke, screen-space world particles that fade. */
  const particles = [];
  /** Skid marks left by drifting cars: {x, y, angle, life}. */
  const skids = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = VIEW.width * dpr;
    canvas.height = VIEW.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize);

  /** Camera: centred on the player, clamped so the view never leaves the world. */
  function cameraFor(player) {
    const x = Math.max(VIEW.width / 2, Math.min(WORLD.width - VIEW.width / 2, player.x));
    const y = Math.max(VIEW.height / 2, Math.min(WORLD.height - VIEW.height / 2, player.y));
    return { x: x - VIEW.width / 2, y: y - VIEW.height / 2 };
  }

  function drawTrack(cam) {
    // Grass.
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(cam.x - 40, cam.y - 40, VIEW.width + 80, VIEW.height + 80);
    // Mown stripes, wide bands across the infield.
    ctx.fillStyle = PALETTE.grassDark;
    for (let y = 0; y < WORLD.height; y += 160) {
      ctx.fillRect(cam.x - 40, y, VIEW.width + 80, 80);
    }
    // Decorations.
    for (const d of decor) {
      if (d.x < cam.x - 40 || d.x > cam.x + VIEW.width + 40) continue;
      if (d.y < cam.y - 40 || d.y > cam.y + VIEW.height + 40) continue;
      if (d.kind === 'tree') {
        ctx.fillStyle = '#14532d';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1d6b3a';
        ctx.beginPath();
        ctx.arc(d.x - d.r * 0.25, d.y - d.r * 0.25, d.r * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#222';
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#eee';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 0.55, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const samples = track.samples;
    // White edge, then the tarmac ribbon over it.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < samples.length; i += 1) ctx.lineTo(samples[i].x, samples[i].y);
    ctx.closePath();
    ctx.strokeStyle = PALETTE.tarmacEdge;
    ctx.lineWidth = TRACK_HALF * 2 + 8;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.tarmac;
    ctx.lineWidth = TRACK_HALF * 2;
    ctx.stroke();
    // Centre dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Kerbs: alternating red/white ticks on both edges.
    for (let i = 0; i < samples.length; i += 4) {
      const s = samples[i];
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const red = (i / 4) % 2 === 0;
      ctx.strokeStyle = red ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.lineWidth = 7;
      for (const side of [-1, 1]) {
        const ex = s.x + nx * TRACK_HALF * side;
        const ey = s.y + ny * TRACK_HALF * side;
        ctx.beginPath();
        ctx.moveTo(ex - Math.cos(s.angle) * 10, ey - Math.sin(s.angle) * 10);
        ctx.lineTo(ex + Math.cos(s.angle) * 10, ey + Math.sin(s.angle) * 10);
        ctx.stroke();
      }
    }
    // Start line: a chequered band across the ribbon at distance 0.
    const start = track.samples[0];
    const sx = -Math.sin(start.angle);
    const sy = Math.cos(start.angle);
    for (let row = -3; row < 3; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? PALETTE.startLine : PALETTE.startCheck;
        const cx = start.x + sx * row * 20 - Math.cos(start.angle) * (col * 9 - 9);
        const cy = start.y + sy * row * 20 - Math.sin(start.angle) * (col * 9 - 9);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start.angle);
        ctx.fillRect(-10, -9, 20, 18);
        ctx.restore();
      }
    }
    // Boost pads: glowing chevrons on the tarmac.
    for (const pad of track.boostPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
      ctx.beginPath();
      ctx.moveTo(-34, -26);
      ctx.lineTo(-8, 0);
      ctx.lineTo(-34, 26);
      ctx.lineTo(-20, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, -26);
      ctx.lineTo(20, 0);
      ctx.lineTo(-6, 26);
      ctx.lineTo(8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawSkids() {
    for (const skid of skids) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, skid.life / 2.5) * 0.5;
      ctx.translate(skid.x, skid.y);
      ctx.rotate(skid.angle);
      ctx.fillStyle = '#141414';
      ctx.fillRect(-14, -3, 28, 6);
      ctx.restore();
    }
  }

  /** One car: a low open-wheel silhouette — nose, cockpit, halo, rear wing — in its colour. */
  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(2, 4, CAR.length / 2 + 3, CAR.width / 2 + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#101010';
    const wheel = { w: 12, h: 7 };
    for (const [wx, wy] of [[14, -13], [14, 13], [-14, -13], [-14, 13]]) {
      ctx.fillRect(wx - wheel.w / 2, wy - wheel.h / 2, wheel.w, wheel.h);
    }
    // Nose and body.
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(CAR.length / 2, 0);
    ctx.lineTo(CAR.length / 2 - 10, -CAR.width / 2 + 3);
    ctx.lineTo(-CAR.length / 2 + 8, -CAR.width / 2);
    ctx.lineTo(-CAR.length / 2, -CAR.width / 2 + 4);
    ctx.lineTo(-CAR.length / 2, CAR.width / 2 - 4);
    ctx.lineTo(-CAR.length / 2 + 8, CAR.width / 2);
    ctx.lineTo(CAR.length / 2 - 10, CAR.width / 2 - 3);
    ctx.closePath();
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = car.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.45)';
    ctx.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Cockpit and halo.
    ctx.fillStyle = '#101418';
    ctx.beginPath();
    ctx.ellipse(2, 0, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(2, 0, 11, 8.5, 0, -0.6, Math.PI + 0.6);
    ctx.stroke();
    // Player stripe so the eye finds its own car in a pack.
    if (car.isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, -2, CAR.length / 2 - 8, 4);
    }
    // Boost flame.
    if (car.boost > 0) {
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.moveTo(-CAR.length / 2 - 2, -6);
      ctx.lineTo(-CAR.length / 2 - 18 - Math.random() * 10, 0);
      ctx.lineTo(-CAR.length / 2 - 2, 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Name tag above rivals.
    if (!car.isPlayer) {
      ctx.fillStyle = 'rgba(10,14,20,0.75)';
      ctx.font = '600 11px ' + FONT;
      const w = ctx.measureText(car.name).width + 10;
      ctx.fillRect(car.x - w / 2, car.y - 40, w, 16);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(car.name, car.x, car.y - 32);
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** A panel helper for HUD blocks. */
  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function drawHud(race, bestMs) {
    const player = race.player;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Top left: lap and position.
    panel(16, 14, 210, 86);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 30px ' + FONT;
    ctx.fillText(`LAP ${race.playerLap}/${RACE_LAPS}`, 30, 48);
    ctx.font = '700 20px ' + FONT;
    ctx.fillStyle = PALETTE.hudGold;
    const place = player.place ?? 4;
    const suffix = place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th';
    ctx.fillText(`${place}${suffix} / ${race.cars.length}`, 30, 82);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 13px ' + FONT;
    ctx.fillText('CINDER LOOP', 130, 82);
    // Top right: race clock and best.
    panel(VIEW.width - 226, 14, 210, 86);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '700 26px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(Race.formatTime(race.timeMs), VIEW.width - 30, 48);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 13px ' + FONT;
    ctx.fillText(bestMs ? `BEST ${Race.formatTime(bestMs)}` : 'BEST —', VIEW.width - 30, 80);
    ctx.textAlign = 'left';
    // Bottom right: speed and boost.
    panel(VIEW.width - 226, VIEW.height - 104, 210, 88);
    const kmh = Math.round((Math.abs(player.speed) / CAR.topSpeed) * 312);
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = '800 44px ' + FONT;
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh), VIEW.width - 78, VIEW.height - 44);
    ctx.font = '700 15px ' + FONT;
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.fillText('km/h', VIEW.width - 30, VIEW.height - 44);
    // Boost bar.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(VIEW.width - 210, VIEW.height - 30, 178, 8);
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(VIEW.width - 210, VIEW.height - 30, 178 * Math.max(0, Math.min(1, player.boost / 1.4)), 8);
    ctx.textAlign = 'left';
    // Minimap, bottom left.
    const mapW = 190;
    const mapH = 120;
    const mapX = 16;
    const mapY = VIEW.height - mapH - 16;
    panel(mapX - 8, mapY - 8, mapW + 16, mapH + 16);
    const sx = mapW / (track.maxX - track.minX);
    const sy = mapH / (track.maxY - track.minY);
    const scale = Math.min(sx, sy);
    const ox = mapX + (mapW - (track.maxX - track.minX) * scale) / 2;
    const oy = mapY + (mapH - (track.maxY - track.minY) * scale) / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      const px = ox + (s.x - track.minX) * scale;
      const py = oy + (s.y - track.minY) * scale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(ox + (car.x - track.minX) * scale, oy + (car.y - track.minY) * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    // Centre flash message (LAP 2, FINAL LAP, FINISH).
    if (race.message && race.timeMs < race.messageUntil) {
      ctx.font = '800 44px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const w = ctx.measureText(race.message).width + 48;
      ctx.fillRect(VIEW.width / 2 - w / 2, 118, w, 62);
      ctx.fillStyle = PALETTE.hudGold;
      ctx.fillText(race.message, VIEW.width / 2, 162);
      ctx.textAlign = 'left';
    }
  }

  function drawCountdownLights(race) {
    const cx = VIEW.width / 2;
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(cx - 130, 24, 260, 64, 12);
    ctx.fill();
    for (let i = 0; i < 3; i += 1) {
      const lit = race.lights > i;
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.arc(cx - 72 + i * 72, 56, 22, 0, Math.PI * 2);
      ctx.fill();
      if (lit) {
        ctx.fillStyle = 'rgba(255,59,48,0.35)';
        ctx.beginPath();
        ctx.arc(cx - 72 + i * 72, 56, 28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawTitle(race, bestMs) {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.title;
    ctx.font = '900 84px ' + FONT;
    ctx.fillText('EMBER CIRCUIT', VIEW.width / 2, 210);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 26px ' + FONT;
    ctx.fillText('Sunset Grand Prix  ·  Cinder Loop  ·  3 laps, 4 cars', VIEW.width / 2, 258);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 18px ' + FONT;
    ctx.fillText('Arrows / WASD — drive    ·    Space — drift    ·    P — pause', VIEW.width / 2, 300);
    ctx.fillText('Hit the cyan chevrons for boost. Stay on the tarmac — dirt is slow.', VIEW.width / 2, 330);
    // START button.
    ctx.fillStyle = PALETTE.player;
    ctx.beginPath();
    ctx.roundRect(VIEW.width / 2 - 130, 380, 260, 64, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px ' + FONT;
    ctx.fillText('START RACE', VIEW.width / 2, 422);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 15px ' + FONT;
    ctx.fillText('or press Enter', VIEW.width / 2, 472);
    if (bestMs) {
      ctx.fillStyle = PALETTE.hudGold;
      ctx.font = '700 18px ' + FONT;
      ctx.fillText(`Best race: ${Race.formatTime(bestMs)}`, VIEW.width / 2, 512);
    }
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.66)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 64px ' + FONT;
    ctx.fillText('PAUSED', VIEW.width / 2, 330);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 20px ' + FONT;
    ctx.fillText('P or Esc to resume  ·  Enter to restart', VIEW.width / 2, 380);
    ctx.textAlign = 'left';
  }

  function drawFinish(race, bestMs) {
    ctx.fillStyle = 'rgba(6, 10, 18, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    const playerPlace = race.results.find((r) => r.car.isPlayer)?.place ?? 4;
    ctx.fillStyle = playerPlace === 1 ? PALETTE.hudGold : '#ffffff';
    ctx.font = '900 56px ' + FONT;
    ctx.fillText(playerPlace === 1 ? 'YOU WIN!' : 'RACE OVER', VIEW.width / 2, 130);
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 18px ' + FONT;
    ctx.fillText('Cinder Loop  ·  3 laps', VIEW.width / 2, 164);
    // Results table.
    const tableX = VIEW.width / 2 - 260;
    const tableY = 200;
    const rowH = 52;
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(tableX, tableY, 520, rowH * race.results.length + 16, 12);
    ctx.fill();
    race.results.forEach((r, i) => {
      const y = tableY + 16 + i * rowH;
      ctx.textAlign = 'left';
      ctx.fillStyle = r.car.color;
      ctx.beginPath();
      ctx.arc(tableX + 40, y + 18, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 22px ' + FONT;
      ctx.fillText(`${r.place}.  ${r.car.name}`, tableX + 62, y + 26);
      ctx.textAlign = 'right';
      ctx.fillStyle = i === 0 ? PALETTE.hudGold : PALETTE.hudMuted;
      ctx.font = '700 22px ' + FONT;
      const gap = i === 0 ? Race.formatTime(r.timeMs) : `+${((r.timeMs - race.results[0].timeMs) / 1000).toFixed(3)}s`;
      ctx.fillText(gap, tableX + 500, y + 26);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudMuted;
    ctx.font = '600 18px ' + FONT;
    ctx.fillText('Press Enter to race again', VIEW.width / 2, tableY + rowH * race.results.length + 62);
    if (bestMs) {
      ctx.fillStyle = PALETTE.hudGold;
      ctx.fillText(`Best race: ${Race.formatTime(bestMs)}`, VIEW.width / 2, tableY + rowH * race.results.length + 92);
    }
    ctx.textAlign = 'left';
  }

  /** Spawn drift sparks at a car's rear wheels. */
  function spawnDriftSparks(car) {
    if (!car.drifting) return;
    const backX = car.x - Math.cos(car.angle) * 16;
    const backY = car.y - Math.sin(car.angle) * 16;
    for (let i = 0; i < 2; i += 1) {
      particles.push({
        x: backX + (Math.random() - 0.5) * 18,
        y: backY + (Math.random() - 0.5) * 18,
        size: 2 + Math.random() * 2.5,
        color: Math.random() < 0.6 ? '#ffb347' : '#ff5340',
        life: 0.4,
        max: 0.4,
      });
    }
    skids.push({ x: backX, y: backY, angle: car.angle, life: 2.5 });
    if (skids.length > 220) skids.splice(0, skids.length - 220);
  }

  return {
    /** Paint one frame. `screen` is one of the SCREEN_* constants. */
    draw(race, screen, bestMs) {
      const cam = cameraFor(race.player);
      // On the title screen the START button covers the middle of the frame, so drop the
      // camera: the grid then shows below the button instead of behind it.
      const viewCam = screen === SCREEN_TITLE ? { x: cam.x, y: cam.y - 150 } : cam;
      ctx.save();
      // World space, translated by the camera.
      ctx.translate(-viewCam.x, -viewCam.y);
      drawTrack(viewCam);
      drawSkids();
      // Far cars first so the player draws on top in a pack.
      const sorted = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
      for (const car of sorted) {
        spawnDriftSparks(car);
        drawCar(car);
      }
      // Update particles.
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        particles[i].life -= 1 / 60;
        if (particles[i].life <= 0) particles.splice(i, 1);
      }
      for (let i = skids.length - 1; i >= 0; i -= 1) {
        skids[i].life -= 1 / 60;
        if (skids[i].life <= 0) skids.splice(i, 1);
      }
      drawParticles();
      ctx.restore();

      // Screen space: HUD and overlays.
      if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
        drawHud(race, bestMs);
      }
      if (race.phase === PHASE_COUNTDOWN) drawCountdownLights(race);
      if (screen === SCREEN_TITLE) drawTitle(race, bestMs);
      if (screen === SCREEN_PAUSED) drawPaused();
      if (screen === SCREEN_FINISH) drawFinish(race, bestMs);
    },
  };
}
