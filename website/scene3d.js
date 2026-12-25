/* ==========================================================================
   GitAI — Ultra-Lightweight Procedural 3D Model Engine (Zero Dependencies)
   Renders an interactive, DPR-crisp 3D sculpture on <canvas> with:
   - True perspective projection & Z-depth painter's sorting
   - Directional Lambert + rim shading in warm archival palette:
     Espresso Charcoal (#181614), Ivory (#FCFBF8), Vermilion (#D94126),
     Antique Ochre (#B57718). Zero dark blue, zero light green.
   - 3 interactive modes: DAG Core · MCP Cube · Orbital
   - Mouse/touch drag-to-orbit with inertia damping + GSAP ScrollTrigger hook
   - 0 KB external .glb/.gltf downloads, instant load (< 1 ms)
   ========================================================================== */

(function () {
  "use strict";

  const canvas = document.getElementById("gitai-3d-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const reducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const modeBtns = document.querySelectorAll("[data-3d-mode]");
  const spinBtn = document.getElementById("btn-3d-spin");
  const resetBtn = document.getElementById("btn-3d-reset");
  const modeLabel = document.getElementById("scene3d-mode-label");
  const hudAngles = document.getElementById("scene3d-angles");

  const PALETTE = {
    vermilion: "#D94126",
    vermilionSoft: "rgba(217, 65, 38, 0.36)",
    ochre: "#B57718",
    ochreLight: "#E0A955",
    ochreSoft: "rgba(181, 119, 24, 0.34)",
    ivory: "#FCFBF8",
    chalk: "#F4F0E8",
    lineMuted: "rgba(244, 240, 232, 0.16)",
    shadow: "rgba(0, 0, 0, 0.38)",
  };

  /* ------------------------------------------------------------------------
     State & Camera
     ------------------------------------------------------------------------ */
  let width = 640;
  let height = 420;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let mode = "dag"; // "dag" | "mcp" | "orbital"
  let autoSpin = !reducedMotion;
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;

  let rotX = 0.42;
  let rotY = -0.55;
  let velX = 0;
  let velY = 0;
  let scrollTiltX = 0;
  let scrollSpinY = 0;
  let hoverX = 0;
  let hoverY = 0;
  let time = 0;
  let visible = true;
  let rafId = null;

  // Exposed lightweight control object so GSAP ScrollTrigger can drive tilt/spin
  window.GITAI_3D = {
    setScrollProgress(p) {
      scrollTiltX = (p - 0.5) * 0.48;
      scrollSpinY = p * 0.85;
    },
    setMode(m) {
      if (["dag", "mcp", "orbital"].includes(m)) applyMode(m);
    },
    pulse() {
      velY += 0.045;
      velX -= 0.012;
    },
  };

  /* ------------------------------------------------------------------------
     Geometry Builders
     ------------------------------------------------------------------------ */
  function buildOctahedron(scale) {
    const verts = [
      [0, scale, 0],
      [scale, 0, 0],
      [0, 0, scale],
      [-scale, 0, 0],
      [0, 0, -scale],
      [0, -scale, 0],
    ];
    const faces = [
      [0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1],
      [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4],
    ];
    return { verts, faces };
  }

  function buildIcosahedron(scale) {
    const t = (1 + Math.sqrt(5)) / 2;
    const raw = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ];
    const verts = raw.map(([x, y, z]) => {
      const l = Math.hypot(x, y, z);
      return [(x / l) * scale, (y / l) * scale, (z / l) * scale];
    });
    const faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    return { verts, faces };
  }

  function buildCube(s) {
    const verts = [
      [-s, -s, -s], [s, -s, -s], [s, s, -s], [-s, s, -s],
      [-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s],
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const faces = [
      [0, 3, 2, 1], [4, 5, 6, 7],
      [0, 1, 5, 4], [2, 3, 7, 6],
      [1, 2, 6, 5], [0, 4, 7, 3],
    ];
    return { verts, edges, faces };
  }

  const icoCore = buildIcosahedron(0.62);
  const octCore = buildOctahedron(0.66);
  const outerCube = buildCube(1.22);
  const innerCube = buildCube(0.64);

  // Git DAG lattice nodes: main spine + feature branch + release branch
  const dagNodes = [
    // Main branch (ivory/vermilion spine)
    { p: [-1.45, 0.35, 0.0], r: 0.095, c: PALETTE.chalk, label: "init" },
    { p: [-0.85, 0.15, 0.18], r: 0.105, c: PALETTE.vermilion, label: "auth" },
    { p: [-0.22, -0.05, 0.02], r: 0.115, c: PALETTE.chalk, label: "mcp" },
    { p: [0.42, 0.12, -0.14], r: 0.11, c: PALETTE.vermilion, label: "route" },
    { p: [1.02, 0.25, 0.08], r: 0.12, c: PALETTE.vermilion, label: "v0.1.4" },
    { p: [1.55, 0.15, -0.04], r: 0.095, c: PALETTE.chalk, label: "HEAD" },
    // Feature branch (ochre arc)
    { p: [-0.6, 0.85, 0.55], r: 0.085, c: PALETTE.ochreLight, label: "feat" },
    { p: [0.05, 0.98, 0.42], r: 0.095, c: PALETTE.ochreLight, label: "rag" },
    { p: [0.68, 0.72, 0.28], r: 0.085, c: PALETTE.ochreLight, label: "guard" },
    // Sub-branch (back depth plane — git_server & github_server)
    { p: [-0.55, -0.82, -0.62], r: 0.088, c: PALETTE.vermilion, label: "git_srv" },
    { p: [0.18, -0.92, -0.58], r: 0.095, c: PALETTE.ochreLight, label: "gh_srv" },
    { p: [0.88, -0.66, -0.45], r: 0.085, c: PALETTE.chalk, label: "fernet" },
  ];

  const dagEdges = [
    [0, 1, PALETTE.chalk],
    [1, 2, PALETTE.vermilion],
    [2, 3, PALETTE.chalk],
    [3, 4, PALETTE.vermilion],
    [4, 5, PALETTE.vermilion],
    // Feature branch fork & merge
    [1, 6, PALETTE.ochreLight],
    [6, 7, PALETTE.ochreLight],
    [7, 8, PALETTE.ochreLight],
    [8, 4, PALETTE.ochreLight],
    // Sub-branch fork & merge
    [0, 9, PALETTE.vermilion],
    [9, 10, PALETTE.vermilion],
    [10, 11, PALETTE.ochreLight],
    [11, 5, PALETTE.chalk],
    // Cross lattice links to core feel
    [2, 7, PALETTE.lineMuted],
    [2, 10, PALETTE.lineMuted],
    [3, 8, PALETTE.lineMuted],
  ];

  // 12 MCP Tool orbit nodes for MCP Cube mode (6 git_server ochre + 6 github_server vermilion)
  const mcpToolPoints = Array.from({ length: 12 }, (_, i) => {
    const isGithub = i >= 6;
    const localIdx = i % 6;
    const angle = (localIdx / 6) * Math.PI * 2;
    const ringRadius = isGithub ? 1.56 : 1.18;
    const yOff = isGithub ? Math.sin(angle * 2) * 0.28 : -Math.sin(angle * 2) * 0.24;
    return {
      baseAngle: angle,
      radius: ringRadius,
      yOff,
      tilt: isGithub ? 0.52 : -0.48,
      color: isGithub ? PALETTE.vermilion : PALETTE.ochreLight,
      server: isGithub ? "gh" : "git",
    };
  });

  /* ------------------------------------------------------------------------
     Math & Projection Helpers
     ------------------------------------------------------------------------ */
  function rotatePoint(p, rx, ry) {
    const cosY = Math.cos(ry);
    const sinY = Math.sin(ry);
    const x1 = p[0] * cosY + p[2] * sinY;
    const z1 = -p[0] * sinY + p[2] * cosY;

    const cosX = Math.cos(rx);
    const sinX = Math.sin(rx);
    const y2 = p[1] * cosX - z1 * sinX;
    const z2 = p[1] * sinX + z1 * cosX;

    return [x1, y2, z2];
  }

  function project(p) {
    const fov = 4.2;
    const dist = 4.65;
    const z = p[2] + dist;
    const scale = (Math.min(width, height) * 0.295 * fov) / Math.max(0.8, z);
    return {
      x: width / 2 + p[0] * scale,
      y: height / 2 - p[1] * scale,
      z: p[2],
      scale,
    };
  }

  function shadeHex(baseRgb, intensity, rim) {
    const r = Math.min(255, Math.round(baseRgb[0] * intensity + rim * 217));
    const g = Math.min(255, Math.round(baseRgb[1] * intensity + rim * 65));
    const b = Math.min(255, Math.round(baseRgb[2] * intensity + rim * 38));
    return `rgb(${r},${g},${b})`;
  }

  function drawSolid(mesh, rx, ry, baseRgb, edgeColor, alpha) {
    const transformed = mesh.verts.map((v) => rotatePoint(v, rx, ry));
    const projected = transformed.map(project);
    const lightDir = [-0.45, 0.72, 0.52];

    const sortedFaces = mesh.faces
      .map((f) => {
        const a = transformed[f[0]];
        const b = transformed[f[1]];
        const c = transformed[f[2]];
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const nx = ab[1] * ac[2] - ab[2] * ac[1];
        const ny = ab[2] * ac[0] - ab[0] * ac[2];
        const nz = ab[0] * ac[1] - ab[1] * ac[0];
        const nLen = Math.hypot(nx, ny, nz) || 1;
        const nn = [nx / nLen, ny / nLen, nz / nLen];
        const avgZ = f.reduce((sum, idx) => sum + transformed[idx][2], 0) / f.length;
        return { f, nn, avgZ };
      })
      .filter((item) => item.nn[2] > -0.25)
      .sort((a, b) => a.avgZ - b.avgZ);

    ctx.save();
    ctx.globalAlpha = alpha;
    sortedFaces.forEach(({ f, nn }) => {
      const dot = Math.max(0.18, nn[0] * lightDir[0] + nn[1] * lightDir[1] + nn[2] * lightDir[2]);
      const rim = Math.pow(Math.max(0, 1 - Math.abs(nn[2])), 2.2) * 0.24;
      ctx.beginPath();
      f.forEach((idx, i) => {
        const pt = projected[idx];
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.fillStyle = shadeHex(baseRgb, dot, rim);
      ctx.fill();
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawRing(radius, rx, ry, tiltX, tiltZ, color, lineWidth, dashed) {
    const segs = 72;
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    if (dashed) ctx.setLineDash([4, 6]);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      let p = [Math.cos(a) * radius, 0, Math.sin(a) * radius];
      // Ring tilt
      const ct = Math.cos(tiltX);
      const st = Math.sin(tiltX);
      p = [p[0], p[1] * ct - p[2] * st, p[1] * st + p[2] * ct];
      const cz = Math.cos(tiltZ);
      const sz = Math.sin(tiltZ);
      p = [p[0] * cz - p[1] * sz, p[0] * sz + p[1] * cz, p[2]];
      const pt = project(rotatePoint(p, rx, ry));
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawFloorShadow() {
    const grad = ctx.createRadialGradient(
      width / 2,
      height * 0.84,
      10,
      width / 2,
      height * 0.84,
      Math.min(width, height) * 0.36
    );
    grad.addColorStop(0, "rgba(0,0,0,0.42)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(width / 2, height * 0.84, Math.min(width, height) * 0.34, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ------------------------------------------------------------------------
     Mode Renderers
     ------------------------------------------------------------------------ */
  function renderDagMode(rx, ry) {
    drawRing(1.62, rx, ry, 0.25, 0.12, "rgba(244,240,232,0.1)", 1, true);
    drawSolid(icoCore, rx + time * 0.12, ry - time * 0.16, [52, 46, 40], "rgba(217,65,38,0.68)", 0.9);

    const rotNodes = dagNodes.map((n) => {
      const rp = rotatePoint(n.p, rx, ry);
      return { ...n, rp, pt: project(rp) };
    });

    // Draw edges with traveling pulse particles
    dagEdges.forEach(([i, j, color], edgeIdx) => {
      const a = rotNodes[i].pt;
      const b = rotNodes[j].pt;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = color;
      ctx.globalAlpha = color === PALETTE.lineMuted ? 0.5 : 0.78;
      ctx.lineWidth = color === PALETTE.lineMuted ? 1 : 1.7;
      ctx.stroke();

      // Animated data pulse along branch edges
      if (color !== PALETTE.lineMuted && !reducedMotion) {
        const t = ((time * 0.42 + edgeIdx * 0.23) % 1);
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = PALETTE.ivory;
        ctx.beginPath();
        ctx.arc(px, py, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    ctx.globalAlpha = 1;

    // Sort nodes back-to-front
    rotNodes.sort((a, b) => a.rp[2] - b.rp[2]);
    rotNodes.forEach((n) => {
      const rPx = Math.max(4, n.r * n.pt.scale * 0.88);
      // Warm halo for accent nodes
      if (n.c !== PALETTE.chalk) {
        const halo = ctx.createRadialGradient(n.pt.x, n.pt.y, 1, n.pt.x, n.pt.y, rPx * 2.5);
        halo.addColorStop(0, n.c === PALETTE.vermilion ? PALETTE.vermilionSoft : PALETTE.ochreSoft);
        halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(n.pt.x, n.pt.y, rPx * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(n.pt.x, n.pt.y, rPx, 0, Math.PI * 2);
      ctx.fillStyle = n.c;
      ctx.fill();
      ctx.strokeStyle = "#181614";
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Tiny crisp monospace label for front-facing nodes
      if (n.rp[2] > -0.35) {
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillStyle = "rgba(244,240,232,0.82)";
        ctx.fillText(n.label, n.pt.x + rPx + 6, n.pt.y + 3);
      }
    });
  }

  function renderMcpCubeMode(rx, ry) {
    // Inner espresso solid core
    drawSolid(innerCube, -rx * 0.65, -ry * 0.8 + time * 0.25, [48, 42, 36], "rgba(224,169,85,0.65)", 0.88);

    // Outer precision wireframe cube
    const outerRot = outerCube.verts.map((v) => rotatePoint(v, rx, ry));
    const outerProj = outerRot.map(project);
    outerCube.edges.forEach(([i, j]) => {
      const a = outerProj[i];
      const b = outerProj[j];
      const depth = (outerRot[i][2] + outerRot[j][2]) / 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = depth > 0 ? PALETTE.vermilion : "rgba(244,240,232,0.28)";
      ctx.lineWidth = depth > 0 ? 1.8 : 1.1;
      ctx.stroke();
    });

    // Vertex pins
    outerProj.forEach((pt, idx) => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, outerRot[idx][2] > 0 ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = outerRot[idx][2] > 0 ? PALETTE.chalk : PALETTE.ochre;
      ctx.fill();
    });

    // 12 orbiting MCP tools (6 git_server ochre + 6 github_server vermilion)
    const centerPt = project([0, 0, 0]);
    const orbiting = mcpToolPoints.map((tp) => {
      const a = tp.baseAngle + time * (tp.server === "gh" ? 0.34 : -0.28);
      let p = [Math.cos(a) * tp.radius, tp.yOff, Math.sin(a) * tp.radius];
      const ct = Math.cos(tp.tilt);
      const st = Math.sin(tp.tilt);
      p = [p[0], p[1] * ct - p[2] * st, p[1] * st + p[2] * ct];
      const rp = rotatePoint(p, rx, ry);
      return { ...tp, rp, pt: project(rp) };
    });

    orbiting.sort((a, b) => a.rp[2] - b.rp[2]);
    orbiting.forEach((o) => {
      ctx.beginPath();
      ctx.moveTo(centerPt.x, centerPt.y);
      ctx.lineTo(o.pt.x, o.pt.y);
      ctx.strokeStyle = o.server === "gh" ? "rgba(217,65,38,0.26)" : "rgba(224,169,85,0.24)";
      ctx.lineWidth = 1;
      ctx.stroke();

      const r = o.rp[2] > 0 ? 6.4 : 4.2;
      ctx.beginPath();
      ctx.arc(o.pt.x, o.pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = o.color;
      ctx.fill();
      ctx.strokeStyle = "#181614";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });
  }

  function renderOrbitalMode(rx, ry) {
    drawRing(1.58, rx, ry, 0.55 + Math.sin(time * 0.4) * 0.12, 0.25, PALETTE.vermilion, 2, false);
    drawRing(1.26, rx, ry, -0.68, 0.45 + time * 0.22, PALETTE.ochreLight, 1.8, false);
    drawRing(0.98, rx, ry, 0.18 + time * 0.18, -0.82, "rgba(244,240,232,0.52)", 1.3, true);

    drawSolid(octCore, rx + time * 0.22, ry + time * 0.3, [46, 41, 37], "rgba(217,65,38,0.88)", 0.96);

    // 5 orbiting Groq failover beacons
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + time * 0.55;
      let p = [Math.cos(a) * 1.58, 0, Math.sin(a) * 1.58];
      const tx = 0.55 + Math.sin(time * 0.4) * 0.12;
      const tz = 0.25;
      const ct = Math.cos(tx), st = Math.sin(tx);
      p = [p[0], p[1] * ct - p[2] * st, p[1] * st + p[2] * ct];
      const cz = Math.cos(tz), sz = Math.sin(tz);
      p = [p[0] * cz - p[1] * sz, p[0] * sz + p[1] * cz, p[2]];
      const pt = project(rotatePoint(p, rx, ry));

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, i === 0 ? 7.2 : 5, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? PALETTE.vermilion : i % 2 === 0 ? PALETTE.ochreLight : PALETTE.ivory;
      ctx.fill();
      ctx.strokeStyle = "#181614";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  /* ------------------------------------------------------------------------
     Loop, Resize & Pointer Controls
     ------------------------------------------------------------------------ */
  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    width = Math.max(280, Math.round(rect.width));
    height = Math.max(260, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function renderFrame() {
    if (!visible) {
      rafId = requestAnimationFrame(renderFrame);
      return;
    }

    if (!isDragging) {
      if (autoSpin) rotY += 0.0042;
      rotX += velX;
      rotY += velY;
      velX *= 0.93;
      velY *= 0.93;
    }
    if (!reducedMotion) time += 0.016;

    const finalRx = rotX + scrollTiltX + hoverY * 0.16;
    const finalRy = rotY + scrollSpinY + hoverX * 0.22;

    ctx.clearRect(0, 0, width, height);

    // Subtle warm radial spotlight on espresso canvas
    const bgGlow = ctx.createRadialGradient(width * 0.5, height * 0.44, 24, width * 0.5, height * 0.48, width * 0.52);
    bgGlow.addColorStop(0, "rgba(217, 65, 38, 0.09)");
    bgGlow.addColorStop(0.55, "rgba(181, 119, 24, 0.03)");
    bgGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, width, height);

    drawFloorShadow();

    if (mode === "dag") renderDagMode(finalRx, finalRy);
    else if (mode === "mcp") renderMcpCubeMode(finalRx, finalRy);
    else renderOrbitalMode(finalRx, finalRy);

    if (hudAngles) {
      const dx = Math.round((((finalRx * 180) / Math.PI) % 360 + 360) % 360);
      const dy = Math.round((((finalRy * 180) / Math.PI) % 360 + 360) % 360);
      hudAngles.textContent = `X ${dx}° · Y ${dy}°`;
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  function applyMode(nextMode) {
    mode = nextMode;
    modeBtns.forEach((b) => {
      b.classList.toggle("active", b.dataset["3dMode"] === nextMode);
    });
    if (modeLabel) {
      const labels = {
        dag: "Git DAG Lattice · Live Branch Pulses",
        mcp: "MCP Twin-Server Cube · 12 Orbiting Tools",
        orbital: "Groq Failover Gyroscope · 5-Model Chain",
      };
      modeLabel.textContent = labels[nextMode] || labels.dag;
    }
    velY += 0.032;
  }

  modeBtns.forEach((b) => {
    b.addEventListener("click", () => applyMode(b.dataset["3dMode"]));
  });

  if (spinBtn) {
    spinBtn.addEventListener("click", () => {
      autoSpin = !autoSpin;
      spinBtn.textContent = autoSpin ? "Pause" : "Spin";
      spinBtn.setAttribute("aria-pressed", String(autoSpin));
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      rotX = 0.42;
      rotY = -0.55;
      velX = 0;
      velY = 0;
    });
  }

  // Pointer drag-to-orbit (mouse + touch)
  canvas.addEventListener("pointerdown", (e) => {
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("grabbing");
  });

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    hoverX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    hoverY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    if (!isDragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    velY = dx * 0.008;
    velX = dy * 0.008;
    rotY += velY;
    rotX = Math.max(-1.35, Math.min(1.35, rotX + velX));
  });

  const endDrag = () => {
    isDragging = false;
    canvas.classList.remove("grabbing");
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", () => {
    hoverX = 0;
    hoverY = 0;
    endDrag();
  });

  // Pause rendering when scrolled off-screen to stay ultra battery-friendly
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0].isIntersecting;
      },
      { threshold: 0.02 }
    );
    io.observe(canvas);
  }

  window.addEventListener("resize", resize);
  resize();
  applyMode("dag");
  if (spinBtn) spinBtn.textContent = autoSpin ? "Pause" : "Spin";
  renderFrame();
})();
