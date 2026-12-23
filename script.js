(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const headingValue = document.getElementById("headingValue");
  const scoreValue = document.getElementById("scoreValue");
  const timeValue = document.getElementById("timeValue");
  const waveValue = document.getElementById("waveValue");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayDesc = document.getElementById("overlayDesc");
  const startBtn = document.getElementById("startBtn");

  const FOV = 100; // degrees visible across the periscope lens
  const GAME_DURATION = 60;

  const state = {
    running: false,
    heading: 0, // 0..360
    score: 0,
    timeLeft: GAME_DURATION,
    wave: 1,
    targets: [],
    pings: [],
    keys: { left: false, right: false },
    dragging: false,
    lastPointerX: 0,
    flash: 0,
    waveClock: 0,
    embers: Array.from({ length: 34 }, () => ({
      angle: Math.random() * 360,
      y: Math.random(),
      speed: 0.08 + Math.random() * 0.16,
      size: 1.2 + Math.random() * 2.2,
      drift: (Math.random() - 0.5) * 6,
    })),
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
    state.targets = [];
    state.pings = [];
    state.flash = 0;
    ensureTargets();
    updateHud();
    overlay.classList.add("hidden");
  }

  function endGame() {
    state.running = false;
    overlayTitle.textContent = "Watch Complete";
    overlayDesc.textContent = `Final score: ${state.score} points across wave ${state.wave}. Ready for another sweep?`;
    startBtn.textContent = "Restart Periscope";
    overlay.classList.remove("hidden");
  }

  function updateHud() {
    const h = Math.round(wrapAngle(state.heading)) % 360;
    headingValue.textContent = `${String(h).padStart(3, "0")}° ${cardinalFor(h)}`;
    scoreValue.textContent = String(state.score);
    timeValue.textContent = `${Math.max(0, Math.ceil(state.timeLeft))}s`;
    waveValue.textContent = String(state.wave);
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

  function update(dt) {
    state.waveClock += dt;
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.4);

    if (state.running) {
      const turnSpeed = 95;
      if (state.keys.left) state.heading = wrapAngle(state.heading - turnSpeed * dt);
      if (state.keys.right) state.heading = wrapAngle(state.heading + turnSpeed * dt);

      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        for (const e of state.embers) {
        e.y -= e.speed * dt;
        e.angle = wrapAngle(e.angle + e.drift * dt);
        if (e.y < 0) {
          e.y = 1;
          e.angle = Math.random() * 360;
        }
      }

      updateHud();
        endGame();
        return;
      }

      for (const t of state.targets) {
        t.angle = wrapAngle(t.angle + t.speed * dt);
      }

      for (let i = state.pings.length - 1; i >= 0; i--) {
        state.pings[i].r += 260 * dt;
        state.pings[i].alpha -= 1.8 * dt;
        if (state.pings[i].alpha <= 0) state.pings.splice(i, 1);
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
    const platforms = [
      { x: cx - radius * 0.56, y: horizonY + radius * 0.26, w: radius * 0.34, h: 18 },
      { x: cx - radius * 0.16, y: horizonY + radius * 0.14, w: radius * 0.32, h: 18 },
      { x: cx + radius * 0.22, y: horizonY + radius * 0.3, w: radius * 0.34, h: 18 },
      { x: cx - radius * 0.4, y: horizonY + radius * 0.52, w: radius * 0.8, h: 20 },
    ];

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

  initRenderer();
})();
