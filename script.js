(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const headingValue = document.getElementById("headingValue");
  const scoreValue = document.getElementById("scoreValue");
  const timeValue = document.getElementById("timeValue");
  const waveValue = document.getElementById("waveValue");
  const sampleValue = document.getElementById("sampleValue");
  const activityValue = document.getElementById("activityValue");
  const activityFill = document.getElementById("activityFill");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");

  const FOV = 100; // degrees visible across the periscope lens
  const GAME_DURATION = 60;

  const state = {
    running: false,
    heading: 0, // 0..360
    score: 0,
    timeLeft: GAME_DURATION,
    wave: 1,
    level: 1,
    targets: [],
    pings: [],
    popups: [],
    hazards: [],
    lives: 3,
    invuln: 0,
    keys: { left: false, right: false, up: false, down: false },
    dragging: false,
    lastPointerX: 0,
    flash: 0,
    waveClock: 0,
    activity: 0, // 0..100 volcanic activity meter
    embers: Array.from({ length: 34 }, () => ({
      angle: Math.random() * 360,
      y: Math.random(),
      speed: 0.08 + Math.random() * 0.16,
      size: 1.2 + Math.random() * 2.2,
      drift: (Math.random() - 0.5) * 6,
    })),
    explorer: {
      x: 0,        // normalized horizontal position within chamber (-0.88..0.88)
      y: 0,        // vertical height offset above main platform (0..115)
      vx: 0,
      vy: 0,
      speed: 1.15, // normalized horizontal units per second
      vSpeed: 150, // vertical pixels per second
      facing: 1,   // 1 = right, -1 = left
      grounded: true,
      stride: 0,
      width: 20,
      height: 34,
    },
    sample: {
      x: 0.48,
      y: 12,
      radius: 11,
      points: 250,
      collectedCount: 0,
    },
  };

  const viewport = {
    width: 0,
    height: 0,
    dpr: 1,
    cx: 0,
    cy: 0,
    radius: 0,
    horizonY: 0,
  };
  let lastTime = 0;
  let rafId = 0;

  function resize() {
    const shell = canvas.parentElement || document.documentElement;
    const rect = shell.getBoundingClientRect();
    viewport.dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewport.width = Math.max(1, Math.floor(rect.width || window.innerWidth));
    viewport.height = Math.max(1, Math.floor(rect.height || window.innerHeight));
    viewport.cx = viewport.width / 2;
    viewport.cy = viewport.height / 2;
    viewport.radius = Math.max(80, Math.min(viewport.width, viewport.height) * 0.43);
    viewport.horizonY = viewport.cy + viewport.radius * 0.04;

    canvas.width = Math.floor(viewport.width * viewport.dpr);
    canvas.height = Math.floor(viewport.height * viewport.dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
  }

  function wrapAngle(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function signedAngleDiff(a, b) {
    let diff = wrapAngle(a) - wrapAngle(b);
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    return diff;
  }

  function cardinalFor(deg) {
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(wrapAngle(deg) / 45) % 8];
  }

  function spawnTarget() {
    const kind = Math.random() < 0.72 ? "vessel" : "beacon";
    const speedBase = 4 + state.wave * 1.6;
    const dir = Math.random() < 0.5 ? -1 : 1;
    state.targets.push({
      id: Math.random().toString(36).slice(2),
      angle: Math.random() * 360,
      speed: dir * (speedBase + Math.random() * 5),
      kind,
      distance: 0.45 + Math.random() * 0.45, // 0..1 horizon scale
      locked: false,
      points: kind === "beacon" ? 150 : 100,
    });
  }

  function ensureTargets() {
    const desired = Math.min(3 + state.wave, 8);
    while (state.targets.length < desired) {
      spawnTarget();
    }
  }

  function resetGame() {
    state.running = true;
    state.heading = 0;
    state.score = 0;
    state.timeLeft = GAME_DURATION;
    state.wave = 1;
    state.level = 1;
    state.targets = [];
    state.pings = [];
    state.popups = [];
    state.hazards = [];
    state.lives = 3;
    state.invuln = 0;
    state.flash = 0;
    state.activity = 0;
    state.explorer.x = 0;
    state.explorer.y = 0;
    state.explorer.vx = 0;
    state.explorer.vy = 0;
    state.explorer.facing = 1;
    state.explorer.grounded = true;
    state.explorer.stride = 0;
    state.sample.collectedCount = 0;
    // Easy Level 1: place the first glowing sample right on the safe walking platform
    state.sample.x = 0.42;
    state.sample.y = 8;
    ensureTargets();
    updateHud();
    overlay.classList.add("hidden");
  }

  function endGame(reason = "time") {
    state.running = false;
    if (reason === "eruption") {
      overlayTitle.textContent = "Volcanic Eruption!";
    } else if (reason === "lives") {
      overlayTitle.textContent = "Expedition Lost";
    } else {
      overlayTitle.textContent = "Time Expired!";
    }
    overlayDesc.textContent = `Final score: ${state.score} points • Samples retrieved: ${state.sample.collectedCount}. Ready for another sweep?`;
    startBtn.textContent = "Restart Periscope";
    overlay.classList.remove("hidden");
  }

  function winGame() {
    state.running = false;
    const timeBonus = Math.max(0, Math.ceil(state.timeLeft)) * 10;
    state.score += timeBonus;
    updateHud();
    overlayTitle.textContent = "Mission Complete!";
    overlayDesc.textContent = `You retrieved all ${state.sample.collectedCount} volcanic samples! Time bonus: +${timeBonus} • Final score: ${state.score}.`;
    startBtn.textContent = "Play Again";
    overlay.classList.remove("hidden");
  }

  function updateHud() {
    const h = Math.round(wrapAngle(state.heading)) % 360;
    headingValue.textContent = `${String(h).padStart(3, "0")}° ${cardinalFor(h)}`;
    scoreValue.textContent = String(state.score);
    const secs = Math.max(0, Math.ceil(state.timeLeft));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    timeValue.textContent = `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
    timeValue.classList.toggle("urgent", state.running && secs <= 10);
    const near = state.running && isNearSample();
    sampleValue.textContent = `${state.sample.collectedCount} • ${near ? "PRESS E" : "SEEKING"}`;
    sampleValue.classList.toggle("ready", near);
    waveValue.textContent = String(state.wave);
    const pct = Math.round(state.activity);
    activityValue.textContent = `${pct}%`;
    activityFill.style.width = `${pct}%`;
  }

  function triggerPing() {
    if (!state.running) return;
    state.pings.push({ r: 10, alpha: 0.9 });

    let bestIndex = -1;
    let bestDiff = 7; // hit window in degrees
    state.targets.forEach((t, i) => {
      const diff = Math.abs(signedAngleDiff(t.angle, state.heading));
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIndex = i;
      }
    });

    if (bestIndex >= 0) {
      const hit = state.targets[bestIndex];
      state.score += hit.points;
      state.flash = 0.35;
      state.targets.splice(bestIndex, 1);
      state.wave = 1 + Math.floor(state.score / 500);
      ensureTargets();
      for (const e of state.embers) {
        e.y -= e.speed * dt;
        e.angle = wrapAngle(e.angle + e.drift * dt);
        if (e.y < 0) {
          e.y = 1;
          e.angle = Math.random() * 360;
        }
      }

      updateHud();
    }
  }

  function getPlatforms() {
    const { cx, radius, horizonY } = viewport;
    const shifting = state.level >= 2;
    const t = state.waveClock;
    const shiftX1 = shifting ? Math.sin(t * 1.4) * radius * 0.1 : 0;
    const shiftY2 = shifting ? Math.sin(t * 1.8 + 1.2) * radius * 0.08 : 0;
    const shiftX3 = shifting ? Math.cos(t * 1.5 + 0.6) * radius * 0.1 : 0;
    return [
      { x: cx - radius * 0.56 + shiftX1, y: horizonY + radius * 0.26, w: radius * 0.34, h: 18 },
      { x: cx - radius * 0.16, y: horizonY + radius * 0.14 + shiftY2, w: radius * 0.32, h: 18 },
      { x: cx + radius * 0.22 + shiftX3, y: horizonY + radius * 0.3, w: radius * 0.34, h: 18 },
      { x: cx - radius * 0.4, y: horizonY + radius * 0.52, w: radius * 0.8, h: 20 },
    ];
  }

  function getSolidObstacles() {
    const { cx, cy, radius } = viewport;
    const platforms = getPlatforms();
    return [
      // Left and right rocky cavern wall bounds
      { x: cx - radius, y: cy - radius, w: radius * 0.3, h: radius * 2 },
      { x: cx + radius * 0.7, y: cy - radius, w: radius * 0.3, h: radius * 2 },
      // Upper cavern arch ceiling
      { x: cx - radius, y: cy - radius, w: radius * 2, h: radius * 0.22 },
      // Upper stone platforms as solid environment objects
      platforms[0],
      platforms[1],
      platforms[2],
    ];
  }

  function rectsOverlap(a, b) {
    return (
      a.x < b.x + b.w &&
      a.x + a.w > b.x &&
      a.y < b.y + b.h &&
      a.y + a.h > b.y
    );
  }

  function getExplorerRect(xNorm, yOffset) {
    const mainPlat = getPlatforms()[3];
    const ex = state.explorer;
    const centerX = mainPlat.x + mainPlat.w * 0.5 + xNorm * (mainPlat.w * 0.48);
    const footY = mainPlat.y - yOffset;
    return {
      x: centerX - ex.width * 0.5,
      y: footY - ex.height,
      w: ex.width,
      h: ex.height,
    };
  }

  function spawnSample() {
    // Place the volcanic sample along the accessible lower chamber floor
    let candidate = (Math.random() * 1.44) - 0.72;
    if (Math.abs(candidate - state.explorer.x) < 0.28) {
      candidate = state.explorer.x >= 0 ? -0.58 : 0.58;
    }
    state.sample.x = candidate;
    state.sample.y = 8 + Math.random() * 18;
  }

  function getSampleRect() {
    const mainPlat = getPlatforms()[3];
    const s = state.sample;
    const cx = mainPlat.x + mainPlat.w * 0.5 + s.x * (mainPlat.w * 0.48);
    const cy = mainPlat.y - s.y - s.radius;
    return {
      x: cx - s.radius,
      y: cy - s.radius,
      w: s.radius * 2,
      h: s.radius * 2,
      cx,
      cy,
    };
  }

  function isNearSample() {
    const exRect = getExplorerRect(state.explorer.x, state.explorer.y);
    const sampleRect = getSampleRect();
    const dx = (exRect.x + exRect.w * 0.5) - sampleRect.cx;
    const dy = (exRect.y + exRect.h * 0.5) - sampleRect.cy;
    return Math.hypot(dx, dy) <= 58;
  }

  function collectSample() {
    if (!state.running || !isNearSample()) return;
    const sampleRect = getSampleRect();
    state.score += state.sample.points;
    state.sample.collectedCount += 1;
    state.flash = 0.42;
    state.wave = 1 + Math.floor(state.score / 500);
    if (state.level === 1) {
      // Advance to harder Level 2 with a tighter countdown and shifting platforms
      state.level = 2;
      state.timeLeft = 40;
      spawnHazards();
      state.popups.push({
        x: viewport.cx,
        y: viewport.cy - 40,
        text: "LEVEL 2!",
        alpha: 1.2,
      });
    } else if (state.sample.collectedCount >= 2) {
      // Clear victory condition once the Level 2 sample is retrieved
      winGame();
      return;
    }
    state.popups.push({
      x: sampleRect.cx,
      y: sampleRect.cy - 18,
      text: `+${state.sample.points}`,
      alpha: 1,
    });
    spawnSample();
    updateHud();
  }

  function spawnHazards() {
    state.hazards = [
      { x: -0.5, y: 0.25, vx: 0.42, radius: 10, phase: 0 },
      { x: 0.45, y: 0.58, vx: -0.38, radius: 10, phase: 1.8 },
    ];
  }

  function getHazardRect(h) {
    const mainPlat = getPlatforms()[3];
    const maxY = Math.max(80, viewport.radius * 0.56);
    const cx = mainPlat.x + mainPlat.w * 0.5 + h.x * (mainPlat.w * 0.48);
    const cy = mainPlat.y - (h.y * maxY) - h.radius;
    return {
      x: cx - h.radius * 0.85,
      y: cy - h.radius * 0.85,
      w: h.radius * 1.7,
      h: h.radius * 1.7,
      cx,
      cy,
    };
  }

  function update(dt) {
    state.waveClock += dt;
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.4);
    if (state.invuln > 0) state.invuln = Math.max(0, state.invuln - dt);

    if (state.running) {
      const turnSpeed = 95;
      if (state.keys.left) state.heading = wrapAngle(state.heading - turnSpeed * dt);
      if (state.keys.right) state.heading = wrapAngle(state.heading + turnSpeed * dt);

      // Update explorer character 4-way movement clamped to game boundaries
      const ex = state.explorer;
      const moveX = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
      const moveY = (state.keys.up ? 1 : 0) - (state.keys.down ? 1 : 0);

      ex.vx = moveX * ex.speed;
      ex.vy = moveY * ex.vSpeed;

      if (moveX !== 0) ex.facing = moveX;
      if (moveX !== 0 || moveY !== 0) {
        ex.stride += dt * 10;
      } else {
        ex.stride = 0;
      }

      const maxY = Math.max(80, viewport.radius * 0.56);
      const obstacles = getSolidObstacles();

      // Resolve horizontal movement against solid environment objects
      const nextX = Math.max(-0.88, Math.min(0.88, ex.x + ex.vx * dt));
      const rectX = getExplorerRect(nextX, ex.y);
      if (!obstacles.some((o) => rectsOverlap(rectX, o))) {
        ex.x = nextX;
      }

      // Resolve vertical movement against solid environment objects
      const nextY = Math.max(0, Math.min(maxY, ex.y + ex.vy * dt));
      const rectY = getExplorerRect(ex.x, nextY);
      if (!obstacles.some((o) => rectsOverlap(rectY, o))) {
        ex.y = nextY;
      }

      ex.grounded = ex.y <= 0.5;

      state.timeLeft -= dt;
      // Gradually build volcanic activity (gentle on Level 1, faster on Level 2+)
      const activityRate = state.level === 1 ? 0.8 : 2.4 + (state.wave - 1) * 0.35;
      state.activity = Math.min(100, state.activity + activityRate * dt);
      if (state.activity >= 100) {
        updateHud();
        endGame("eruption");
        return;
      }
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        updateHud();
        endGame("time");
        return;
      }

      for (const e of state.embers) {
        e.y -= e.speed * dt;
        e.angle = wrapAngle(e.angle + e.drift * dt);
        if (e.y < 0) {
          e.y = 1;
          e.angle = Math.random() * 360;
        }
      }
      }

      for (const t of state.targets) {
        t.angle = wrapAngle(t.angle + t.speed * dt);
      }

      for (let i = state.pings.length - 1; i >= 0; i--) {
        state.pings[i].r += 260 * dt;
        state.pings[i].alpha -= 1.8 * dt;
        if (state.pings[i].alpha <= 0) state.pings.splice(i, 1);
      }

      for (let i = state.popups.length - 1; i >= 0; i--) {
        state.popups[i].y -= 42 * dt;
        state.popups[i].alpha -= 1.2 * dt;
        if (state.popups[i].alpha <= 0) state.popups.splice(i, 1);
      }

      // Move environmental magma hazards and check fair collisions (Level 2+)
      if (state.level >= 2) {
        const exRect = getExplorerRect(ex.x, ex.y);
        for (const h of state.hazards) {
          h.x += h.vx * dt;
          if (h.x > 0.84) {
            h.x = 0.84;
            h.vx = -Math.abs(h.vx);
          } else if (h.x < -0.84) {
            h.x = -0.84;
            h.vx = Math.abs(h.vx);
          }
          h.y = 0.14 + (Math.sin(state.waveClock * 2.2 + h.phase) * 0.5 + 0.5) * 0.5;

          if (state.invuln <= 0 && rectsOverlap(exRect, getHazardRect(h))) {
            state.lives -= 1;
            state.invuln = 1.4; // Fair brief invulnerability window after hit
            state.flash = 0.5;
            state.popups.push({
              x: exRect.x + exRect.w * 0.5,
              y: exRect.y - 12,
              text: "-1 LIFE",
              alpha: 1.1,
            });
            if (state.lives <= 0) {
              endGame("lives");
              return;
            }
          }
        }
      }

      for (const e of state.embers) {
        e.y -= e.speed * dt;
        e.angle = wrapAngle(e.angle + e.drift * dt);
        if (e.y < 0) {
          e.y = 1;
          e.angle = Math.random() * 360;
        }
      }

      updateHud();
    }
  }

  function drawScene() {
    const { width, height, cx, cy, radius, horizonY } = viewport;

    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Smoky volcanic sky gradient
    const skyGrad = ctx.createLinearGradient(0, cy - radius, 0, horizonY);
    skyGrad.addColorStop(0, "#0b0506");
    skyGrad.addColorStop(0.55, "#260c09");
    skyGrad.addColorStop(0.85, "#4d170c");
    skyGrad.addColorStop(1, "#7c2610");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius + horizonY - cy);

    // Distant volcanic mountain range (parallax with heading)
    const drawPeak = (peakAngle, peakWidth, peakHeight, color, hasLava) => {
      const diff = signedAngleDiff(peakAngle, state.heading);
      if (Math.abs(diff) > FOV * 0.85) return;
      const px = cx + (diff / (FOV * 0.5)) * radius;
      const halfW = (peakWidth / (FOV * 0.5)) * radius;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(px - halfW, horizonY + 8);
      ctx.lineTo(px - halfW * 0.16, horizonY - peakHeight);
      ctx.lineTo(px + halfW * 0.16, horizonY - peakHeight);
      ctx.lineTo(px + halfW, horizonY + 8);
      ctx.closePath();
      ctx.fill();

      if (hasLava) {
        // Glowing caldera rim
        const glow = 0.75 + Math.sin(state.waveClock * 4.5) * 0.2;
        const rimGrad = ctx.createRadialGradient(
          px, horizonY - peakHeight, 4,
          px, horizonY - peakHeight, halfW * 0.45
        );
        rimGrad.addColorStop(0, `rgba(255, 195, 70, ${glow})`);
        rimGrad.addColorStop(0.5, `rgba(255, 78, 22, ${glow * 0.5})`);
        rimGrad.addColorStop(1, "rgba(255, 50, 0, 0)");
        ctx.fillStyle = rimGrad;
        ctx.beginPath();
        ctx.arc(px, horizonY - peakHeight, halfW * 0.45, 0, Math.PI * 2);
        ctx.fill();

        // Lava rivers flowing down the slope
        ctx.strokeStyle = `rgba(255, 120, 32, ${0.85})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(px - 6, horizonY - peakHeight + 4);
        ctx.quadraticCurveTo(px - halfW * 0.22, horizonY - peakHeight * 0.45, px - halfW * 0.35, horizonY + 4);
        ctx.moveTo(px + 8, horizonY - peakHeight + 4);
        ctx.quadraticCurveTo(px + halfW * 0.18, horizonY - peakHeight * 0.5, px + halfW * 0.42, horizonY + 4);
        ctx.stroke();
      }
    };

    drawPeak(15, 28, radius * 0.34, "#1b0b0a", false);
    drawPeak(65, 36, radius * 0.48, "#140807", true);
    drawPeak(140, 30, radius * 0.3, "#1d0c0a", false);
    drawPeak(210, 42, radius * 0.52, "#120706", true);
    drawPeak(300, 32, radius * 0.38, "#1a0a09", false);

    // Molten magma basin
    const seaGrad = ctx.createLinearGradient(0, horizonY, 0, cy + radius);
    seaGrad.addColorStop(0, "#471409");
    seaGrad.addColorStop(0.35, "#260a07");
    seaGrad.addColorStop(1, "#0d0404");
    ctx.fillStyle = seaGrad;
    ctx.fillRect(cx - radius, horizonY, radius * 2, radius * 1.1);

    // Glowing magma cracks / ripples
    ctx.strokeStyle = "rgba(255, 122, 36, 0.32)";
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 6; i++) {
      const y = horizonY + 18 + i * 28;
      ctx.beginPath();
      for (let x = cx - radius; x <= cx + radius; x += 24) {
        const waveOffset = Math.sin((x * 0.022) + state.waveClock * (1.1 + i * 0.15) + i) * 3.5;
        if (x === cx - radius) ctx.moveTo(x, y + waveOffset);
        else ctx.lineTo(x, y + waveOffset);
      }
      ctx.stroke();
    }

    // Volcanic chamber: rocky side walls and stalactite ceiling
    const wallColor = "#160a09";
    const wallEdge = "rgba(255, 118, 42, 0.28)";

    ctx.fillStyle = wallColor;
    // Left rocky wall
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy - radius);
    ctx.lineTo(cx - radius * 0.72, cy - radius);
    ctx.lineTo(cx - radius * 0.8, cy - radius * 0.45);
    ctx.lineTo(cx - radius * 0.68, cy - radius * 0.1);
    ctx.lineTo(cx - radius * 0.78, cy + radius * 0.22);
    ctx.lineTo(cx - radius * 0.64, cy + radius * 0.55);
    ctx.lineTo(cx - radius * 0.74, cy + radius);
    ctx.lineTo(cx - radius, cy + radius);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = wallEdge;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Right rocky wall
    ctx.beginPath();
    ctx.moveTo(cx + radius, cy - radius);
    ctx.lineTo(cx + radius * 0.72, cy - radius);
    ctx.lineTo(cx + radius * 0.82, cy - radius * 0.4);
    ctx.lineTo(cx + radius * 0.69, cy - radius * 0.06);
    ctx.lineTo(cx + radius * 0.8, cy + radius * 0.26);
    ctx.lineTo(cx + radius * 0.66, cy + radius * 0.58);
    ctx.lineTo(cx + radius * 0.76, cy + radius);
    ctx.lineTo(cx + radius, cy + radius);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Upper cavern arch with jagged rocks
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy - radius);
    ctx.lineTo(cx + radius, cy - radius);
    ctx.lineTo(cx + radius * 0.78, cy - radius * 0.74);
    ctx.lineTo(cx + radius * 0.48, cy - radius * 0.86);
    ctx.lineTo(cx + radius * 0.2, cy - radius * 0.78);
    ctx.lineTo(cx - radius * 0.08, cy - radius * 0.88);
    ctx.lineTo(cx - radius * 0.36, cy - radius * 0.77);
    ctx.lineTo(cx - radius * 0.68, cy - radius * 0.85);
    ctx.closePath();
    ctx.fill();

    // Safe walking stone platforms suspended above the glowing lava
    const platforms = getPlatforms();

    for (const p of platforms) {
      // Warm lava bounce glow underneath platform
      const glowGrad = ctx.createLinearGradient(0, p.y + p.h, 0, p.y + p.h + 18);
      glowGrad.addColorStop(0, "rgba(255, 110, 32, 0.45)");
      glowGrad.addColorStop(1, "rgba(255, 70, 0, 0)");
      ctx.fillStyle = glowGrad;
      ctx.fillRect(p.x + 6, p.y + p.h, p.w - 12, 18);

      // Rocky platform underside
      ctx.fillStyle = "#2b1613";
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.w, p.y);
      ctx.lineTo(p.x + p.w - 10, p.y + p.h + 6);
      ctx.lineTo(p.x + p.w * 0.68, p.y + p.h + 2);
      ctx.lineTo(p.x + p.w * 0.32, p.y + p.h + 7);
      ctx.lineTo(p.x + 12, p.y + p.h + 4);
      ctx.closePath();
      ctx.fill();

      // Safe walkable top ledge highlight
      ctx.fillStyle = "#5c4033";
      ctx.fillRect(p.x, p.y, p.w, 6);
      ctx.strokeStyle = "#d4894a";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x + 2, p.y + 1);
      ctx.lineTo(p.x + p.w - 2, p.y + 1);
      ctx.stroke();
    }

    // Draw glowing volcanic sample crystal for the explorer to collect
    const sampleRect = getSampleRect();
    const sBob = Math.sin(state.waveClock * 4.2) * 4;
    const sx = sampleRect.cx;
    const sy = sampleRect.cy + sBob;
    const sr = state.sample.radius;
    const sGlow = 0.7 + Math.sin(state.waveClock * 6) * 0.25;

    const aura = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr * 2.5);
    aura.addColorStop(0, `rgba(255, 220, 110, ${sGlow * 0.9})`);
    aura.addColorStop(0.5, `rgba(255, 92, 24, ${sGlow * 0.55})`);
    aura.addColorStop(1, "rgba(255, 60, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Faceted volcanic crystal
    ctx.fillStyle = "#ff6a1a";
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr * 1.15);
    ctx.lineTo(sx + sr * 0.85, sy);
    ctx.lineTo(sx, sy + sr * 1.15);
    ctx.lineTo(sx - sr * 0.85, sy);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#ffe082";
    ctx.beginPath();
    ctx.moveTo(sx, sy - sr * 0.7);
    ctx.lineTo(sx + sr * 0.4, sy - sr * 0.05);
    ctx.lineTo(sx, sy + sr * 0.45);
    ctx.lineTo(sx - sr * 0.35, sy - sr * 0.05);
    ctx.closePath();
    ctx.fill();

    // Prompt badge when explorer is close enough to press E
    if (state.running && isNearSample()) {
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(18, 7, 6, 0.85)";
      ctx.beginPath();
      ctx.roundRect(sx - 38, sy - sr * 2.9, 76, 18, 4);
      ctx.fill();
      ctx.strokeStyle = "#ff9a3c";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#ffe082";
      ctx.fillText("[E] Collect", sx, sy - sr * 2.9 + 12.5);
    }

    // Draw moving environmental magma hazards (Level 2+)
    if (state.level >= 2) {
      for (const h of state.hazards) {
        const hr = getHazardRect(h);
        const glow = ctx.createRadialGradient(hr.cx, hr.cy, 2, hr.cx, hr.cy, h.radius * 2.1);
        glow.addColorStop(0, "rgba(255, 210, 90, 0.9)");
        glow.addColorStop(0.5, "rgba(255, 72, 18, 0.6)");
        glow.addColorStop(1, "rgba(255, 40, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(hr.cx, hr.cy, h.radius * 2.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#3a140d";
        ctx.beginPath();
        ctx.arc(hr.cx, hr.cy, h.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#ff8533";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Draw visible explorer character standing on the main lower walking platform
    const mainPlat = platforms[3];
    const ex = state.explorer;
    const exX = mainPlat.x + mainPlat.w * 0.5 + ex.x * (mainPlat.w * 0.48);
    const exFootY = mainPlat.y - ex.y;
    const bob = ex.grounded && Math.abs(ex.vx) > 0.01 ? Math.abs(Math.sin(ex.stride)) * 3 : 0;
    const legSwing = ex.grounded && Math.abs(ex.vx) > 0.01 ? Math.sin(ex.stride) * 5 : 0;

    ctx.save();
    if (state.invuln > 0 && Math.floor(state.invuln * 10) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }
    ctx.translate(exX, exFootY - bob);
    ctx.scale(ex.facing, 1);

    // Subtle ground shadow when close to platform
    if (ex.y < 30) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.beginPath();
      ctx.ellipse(0, ex.y + bob + 2, 11, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Headlamp glow beam
    const beamGrad = ctx.createLinearGradient(6, -28, 44, -22);
    beamGrad.addColorStop(0, "rgba(255, 224, 130, 0.38)");
    beamGrad.addColorStop(1, "rgba(255, 190, 90, 0)");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(6, -29);
    ctx.lineTo(44, -40);
    ctx.lineTo(44, -14);
    ctx.lineTo(6, -25);
    ctx.closePath();
    ctx.fill();

    // Backpack
    ctx.fillStyle = "#4d2f1e";
    ctx.fillRect(-10, -23, 7, 13);

    // Boots / legs
    ctx.strokeStyle = "#2b1b14";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-2, -10);
    ctx.lineTo(-2 + legSwing, -1);
    ctx.moveTo(3, -10);
    ctx.lineTo(3 - legSwing, -1);
    ctx.stroke();

    // Coat / torso
    ctx.fillStyle = "#b85d2b";
    ctx.beginPath();
    ctx.roundRect(-6, -24, 12, 15, 3);
    ctx.fill();

    // Scarf / collar accent
    ctx.fillStyle = "#ff9a3c";
    ctx.fillRect(-6, -24, 12, 3);

    // Head & explorer helmet
    ctx.fillStyle = "#f2cfb1";
    ctx.beginPath();
    ctx.arc(1, -29, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#d4894a";
    ctx.beginPath();
    ctx.arc(0, -31, 6.2, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-7, -31.5, 15, 2.2);

    // Glowing headlamp bulb
    ctx.fillStyle = "#fff1a8";
    ctx.beginPath();
    ctx.arc(6.5, -31.5, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Rising embers across the viewport
    for (const e of state.embers) {
      const diff = signedAngleDiff(e.angle, state.heading);
      if (Math.abs(diff) > FOV * 0.6) continue;
      const ex = cx + (diff / (FOV * 0.5)) * radius;
      const ey = (cy - radius) + e.y * (radius * 2);
      ctx.fillStyle = "rgba(255, 180, 70, 0.65)";
      ctx.beginPath();
      ctx.arc(ex, ey, e.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant volcanic horizon line
    ctx.strokeStyle = "rgba(255, 130, 48, 0.6)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - radius, horizonY);
    ctx.lineTo(cx + radius, horizonY);
    ctx.stroke();

    // Targets in FOV
    for (const t of state.targets) {
      const diff = signedAngleDiff(t.angle, state.heading);
      if (Math.abs(diff) > FOV * 0.6) continue;

      const x = cx + (diff / (FOV * 0.5)) * radius;
      const scale = 0.65 + (1 - t.distance) * 0.7;
      const y = horizonY - (t.kind === "beacon" ? 12 : 4);

      if (t.kind === "vessel") {
        // Hull
        ctx.fillStyle = "#0b1a1f";
        ctx.beginPath();
        ctx.moveTo(x - 22 * scale, y);
        ctx.lineTo(x + 22 * scale, y);
        ctx.lineTo(x + 15 * scale, y + 9 * scale);
        ctx.lineTo(x - 16 * scale, y + 9 * scale);
        ctx.closePath();
        ctx.fill();

        // Superstructure
        ctx.fillRect(x - 8 * scale, y - 10 * scale, 14 * scale, 10 * scale);
        ctx.fillStyle = "#ff9a3c";
        ctx.fillRect(x - 2 * scale, y - 14 * scale, 3 * scale, 4 * scale);
      } else {
        // Thermal vent beacon
        ctx.fillStyle = "#d4894a";
        ctx.fillRect(x - 5 * scale, y - 14 * scale, 10 * scale, 18 * scale);
        const pulse = 0.6 + Math.sin(state.waveClock * 6) * 0.4;
        ctx.fillStyle = `rgba(255, 110, 40, ${pulse})`;
        ctx.beginPath();
        ctx.arc(x, y - 18 * scale, 5 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ping shockwaves
    for (const p of state.pings) {
      ctx.strokeStyle = `rgba(255, 154, 60, ${Math.max(0, p.alpha)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, p.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hit flash
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 140, 50, ${state.flash * 0.25})`;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }

    // Floating score popups
    for (const pop of state.popups) {
      ctx.font = "bold 16px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = `rgba(255, 224, 130, ${Math.max(0, pop.alpha)})`;
      ctx.fillText(pop.text, pop.x, pop.y);
    }

    // Level objective banner inside the chamber
    if (state.running) {
      const hintY = cy - radius + 62;
      const text = state.level === 1
        ? "LEVEL 1 • SAFE ROOM: Collect the glowing sample [E]"
        : "LEVEL 2 • SHIFTING CHAMBER: Collect samples before time runs out!";
      const boxW = state.level === 1 ? 356 : 420;
      ctx.font = "bold 11px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(18, 7, 6, 0.78)";
      ctx.beginPath();
      ctx.roundRect(cx - boxW / 2, hintY - 12, boxW, 20, 5);
      ctx.fill();
      ctx.strokeStyle = state.level === 1 ? "rgba(255, 154, 60, 0.55)" : "rgba(255, 77, 46, 0.75)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = state.level === 1 ? "#ffe082" : "#ff9e7d";
      ctx.fillText(text, cx, hintY + 2);

      // Shield/life pips below the banner during Level 2+
      if (state.level >= 2) {
        const startX = cx - 22;
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = i < state.lives ? "#ff6a1a" : "rgba(255, 110, 40, 0.2)";
          ctx.beginPath();
          ctx.arc(startX + i * 22, hintY + 20, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#ffd6a0";
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    }

    // Crosshair reticle
    ctx.strokeStyle = "rgba(255, 168, 76, 0.85)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - radius * 0.85, cy);
    ctx.lineTo(cx - 24, cy);
    ctx.moveTo(cx + 24, cy);
    ctx.lineTo(cx + radius * 0.85, cy);
    ctx.moveTo(cx, cy - radius * 0.85);
    ctx.lineTo(cx, cy - 24);
    ctx.moveTo(cx, cy + 24);
    ctx.lineTo(cx, cy + radius * 0.85);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();

    // Inner compass tick strip
    ctx.font = "11px Consolas, monospace";
    ctx.textAlign = "center";
    const startDeg = Math.floor((state.heading - FOV * 0.5) / 10) * 10;
    for (let deg = startDeg; deg <= state.heading + FOV * 0.5; deg += 10) {
      const diff = signedAngleDiff(deg, state.heading);
      const x = cx + (diff / (FOV * 0.5)) * radius;
      const major = wrapAngle(deg) % 30 === 0;
      const tickTop = cy - radius + 14;
      ctx.strokeStyle = major ? "rgba(201, 161, 90, 0.9)" : "rgba(201, 161, 90, 0.45)";
      ctx.beginPath();
      ctx.moveTo(x, tickTop);
      ctx.lineTo(x, tickTop + (major ? 14 : 8));
      ctx.stroke();

      if (major) {
        const label = wrapAngle(deg) % 90 === 0 ? cardinalFor(deg) : String(wrapAngle(deg));
        ctx.fillStyle = "rgba(232, 241, 238, 0.85)";
        ctx.fillText(label, x, tickTop + 28);
      }
    }

    ctx.restore();

    // Outer charred bronze periscope bezel
    ctx.strokeStyle = "#d4894a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255, 110, 40, 0.3)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 10, 0, Math.PI * 2);
    ctx.stroke();
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;
    update(dt);
    drawScene();
    rafId = requestAnimationFrame(loop);
  }

  function initRenderer() {
    resize();
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      const observer = new ResizeObserver(resize);
      observer.observe(canvas.parentElement);
    }
    ensureTargets();
    updateHud();
    if (rafId) cancelAnimationFrame(rafId);
    lastTime = 0;
    rafId = requestAnimationFrame(loop);
  }

  // Input handlers
  window.addEventListener("resize", resize);

  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") state.keys.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") state.keys.right = true;
    if (e.code === "ArrowUp" || e.code === "KeyW") state.keys.up = true;
    if (e.code === "ArrowDown" || e.code === "KeyS") state.keys.down = true;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "KeyE" && state.running) {
      collectSample();
    }
    if (e.code === "Space" || e.code === "Enter") {
      if (state.running) {
        e.preventDefault();
        triggerPing();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") state.keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") state.keys.right = false;
    if (e.code === "ArrowUp" || e.code === "KeyW") state.keys.up = false;
    if (e.code === "ArrowDown" || e.code === "KeyS") state.keys.down = false;
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (!state.running) return;
    state.dragging = true;
    state.lastPointerX = e.clientX;
    triggerPing();
  });

  window.addEventListener("pointermove", (e) => {
    if (!state.running || !state.dragging) return;
    const dx = e.clientX - state.lastPointerX;
    state.lastPointerX = e.clientX;
    state.heading = wrapAngle(state.heading - dx * 0.25);
  });

  window.addEventListener("pointerup", () => {
    state.dragging = false;
  });

  startBtn.addEventListener("click", resetGame);
  restartBtn.addEventListener("click", resetGame);

  initRenderer();
})();
