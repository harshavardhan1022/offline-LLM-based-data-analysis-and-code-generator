import React, { useEffect, useRef } from "react";

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function getPalette(portal) {
  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-theme") === "dark";

  if (portal === "admin") {
    return isDark
      ? { primary: "#E09A5C", glow: "#F3C28E", core: "#FFF7EE", bgFade: "rgba(20, 23, 22, 0.92)" }
      : { primary: "#9A4F21", glow: "#C9753D", core: "#FFF9F3", bgFade: "rgba(246, 243, 238, 0.92)" };
  }
  return isDark
    ? { primary: "#4CA89B", glow: "#7FD4C7", core: "#F2FFFD", bgFade: "rgba(20, 23, 22, 0.92)" }
    : { primary: "#1D5B53", glow: "#32877C", core: "#F3FFFD", bgFade: "rgba(246, 243, 238, 0.92)" };
}

/**
 * Login animation (inspired by Screen_Recording_2026-11-03_145025.mp4):
 * Luminous oscillating horizontal light-ribbon wave above a calm status label.
 */
function drawLoginWave(ctx, w, h, elapsedMs, palette) {
  ctx.clearRect(0, 0, w, h);
  const t = elapsedMs / 1000;
  const cx = w / 2;
  const cy = h * 0.46;
  const halfWidth = Math.min(w * 0.34, 180);
  const steps = 64;

  // Soft radial bloom behind the wave
  const bloom = ctx.createRadialGradient(cx, cy, 4, cx, cy, halfWidth * 1.15);
  bloom.addColorStop(0, `${palette.glow}38`);
  bloom.addColorStop(0.55, `${palette.primary}18`);
  bloom.addColorStop(1, "transparent");
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, w, h);

  // Subtle diagonal light rays like the reference video
  ctx.save();
  ctx.globalAlpha = 0.22;
  for (const dir of [-1, 1]) {
    const grad = ctx.createLinearGradient(cx, cy, cx + dir * halfWidth * 0.9, cy + 56);
    grad.addColorStop(0, palette.glow);
    grad.addColorStop(1, "transparent");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(cx - dir * 30, cy);
    ctx.lineTo(cx + dir * halfWidth * 0.85, cy + 52);
    ctx.stroke();
  }
  ctx.restore();

  // Compute ribbon top & bottom edges with traveling wave oscillation
  const topPts = [];
  const botPts = [];
  const phase = t * 5.2;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps; // 0..1
    const norm = u * 2 - 1; // -1..1
    const x = cx + norm * halfWidth;
    const env = Math.pow(Math.max(0, 1 - norm * norm), 1.15); // taper smoothly at ends
    const yWave =
      Math.sin(norm * Math.PI * 1.15 + phase) * 15 * env +
      Math.cos(norm * Math.PI * 0.65 - phase * 0.8) * 6 * env;
    const thickness =
      (5 + 7 * Math.abs(Math.sin(u * Math.PI * 1.2 + phase * 0.7))) * env + 0.6;

    topPts.push([x, cy + yWave - thickness]);
    botPts.push([x, cy + yWave + thickness]);
  }

  // Outer glow ribbon
  ctx.save();
  ctx.shadowColor = palette.glow;
  ctx.shadowBlur = 22;
  ctx.fillStyle = palette.primary;
  ctx.beginPath();
  topPts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  for (let i = botPts.length - 1; i >= 0; i--) {
    ctx.lineTo(botPts[i][0], botPts[i][1]);
  }
  ctx.closePath();
  ctx.fill();

  // Crisp bright inner core
  ctx.shadowBlur = 8;
  ctx.fillStyle = palette.core;
  ctx.beginPath();
  topPts.forEach(([x, y], idx) => {
    const midY = (y + botPts[idx][1]) / 2;
    const innerY = lerp(midY, y, 0.52);
    if (idx === 0) ctx.moveTo(x, innerY);
    else ctx.lineTo(x, innerY);
  });
  for (let i = botPts.length - 1; i >= 0; i--) {
    const midY = (topPts[i][1] + botPts[i][1]) / 2;
    const innerY = lerp(midY, botPts[i][1], 0.52);
    ctx.lineTo(botPts[i][0], innerY);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Logout animation (inspired by Video_Project.mp4):
 * Stage 1: Geometric mandala/spirograph core blooms outward
 * Stage 2: Morphs into a glowing circle with an orbiting light orb
 * Stage 3: Morphs smoothly into an infinity loop (∞) with the orb gliding along it
 */
function drawLogoutMorph(ctx, w, h, progress, palette) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h * 0.45;
  const radius = Math.min(w, h) * 0.23;

  // Stage 1 (0 -> 0.34): Expanding rotating geometric mandala
  if (progress < 0.38) {
    const p1 = clamp01(progress / 0.34);
    const fadeOut = progress > 0.26 ? 1 - clamp01((progress - 0.26) / 0.12) : 1;
    const mandalaR = lerp(10, radius * 0.65, easeInOutCubic(p1));
    const petals = 10;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p1 * Math.PI * 0.65);
    ctx.globalAlpha = fadeOut;
    ctx.strokeStyle = palette.glow;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 14;
    ctx.lineWidth = 1.6;

    for (let ring = 0; ring < 2; ring++) {
      const rScale = ring === 0 ? 1 : 0.62;
      const pts = [];
      for (let i = 0; i < petals; i++) {
        const ang = (i / petals) * Math.PI * 2 + ring * 0.31;
        pts.push([Math.cos(ang) * mandalaR * rScale, Math.sin(ang) * mandalaR * rScale]);
      }
      // Connect non-adjacent vertices to form crisp geometric lattice
      ctx.beginPath();
      for (let i = 0; i < petals; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 3) % petals];
        const [x3, y3] = pts[(i + 1) % petals];
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x3, y3);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Stage 2 & 3 (0.26 -> 1.0): Circle morphing into Infinity (∞) with orbiting light orb
  if (progress >= 0.24) {
    const appear = clamp01((progress - 0.24) / 0.14);
    const morphT = easeInOutCubic(clamp01((progress - 0.50) / 0.26));
    const settleFade = progress > 0.90 ? 1 - clamp01((progress - 0.90) / 0.10) : 1;

    const samples = 140;
    const infRx = radius * 1.18;
    const infRy = radius * 0.78;
    const circleR = radius * 0.88;

    const pointAt = (theta) => {
      // Circle point
      const cxPt = Math.cos(theta) * circleR;
      const cyPt = Math.sin(theta) * circleR;

      // Lemniscate of Gerono (clean, symmetric ∞ loop)
      const ixPt = Math.cos(theta) * infRx;
      const iyPt = Math.sin(2 * theta) * (infRy * 0.65);

      return [cx + lerp(cxPt, ixPt, morphT), cy + lerp(cyPt, iyPt, morphT)];
    };

    ctx.save();
    ctx.globalAlpha = appear * settleFade;
    ctx.strokeStyle = palette.primary;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = 18;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const theta = (i / samples) * Math.PI * 2;
      const [px, py] = pointAt(theta);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // Inner bright core stroke
    ctx.strokeStyle = palette.core;
    ctx.shadowBlur = 6;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Orbiting bright orb tracing the path
    const orbTheta = Math.PI + progress * Math.PI * 4.2;
    const [ox, oy] = pointAt(orbTheta);
    const orbGrad = ctx.createRadialGradient(ox, oy, 1, ox, oy, 16);
    orbGrad.addColorStop(0, palette.core);
    orbGrad.addColorStop(0.35, palette.glow);
    orbGrad.addColorStop(1, "transparent");
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(ox, oy, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

export function AuthTransition({ transition }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!transition) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = 340;
    const cssH = 190;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.scale(dpr, dpr);

    const palette = getPalette(transition.portal);
    const duration = transition.mode === "logout" ? 1350 : 1050;
    let rafId = 0;
    const start = performance.now();

    const frame = (now) => {
      const elapsed = now - start;
      const progress = clamp01(elapsed / duration);
      if (transition.mode === "logout") {
        drawLogoutMorph(ctx, cssW, cssH, progress, palette);
      } else {
        drawLoginWave(ctx, cssW, cssH, elapsed, palette);
      }
      if (progress < 1) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(rafId);
  }, [transition]);

  if (!transition) return null;
  const isAdmin = transition.portal === "admin";

  return (
    <div
      className={`auth-transition-veil ${
        transition.mode === "logout" ? "auth-transition-veil--logout" : "auth-transition-veil--login"
      }`}
      aria-live="polite"
      role="status"
    >
      <div className={`auth-transition-stage ${isAdmin ? "auth-transition-stage--admin" : ""}`}>
        <canvas
          ref={canvasRef}
          className="auth-transition-canvas"
          style={{ width: 340, height: 190 }}
          aria-hidden="true"
        />
        <div className="auth-transition-label">{transition.label}</div>
      </div>
    </div>
  );
}
