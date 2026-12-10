// Landing animation: a tilted 3D view of Nouakchott drawn on a canvas, no libraries.
// The land is a dot grid that glows near pricier districts, each district is a
// light column (taller = pricier; illustrative only), and light travels along
// arcs between neighbours. Drag sideways to turn it.

// Rough district positions on a 300 x 260 plan, north up, coast on the left.
const POS = {
  tevragh_zeina: [98, 90], teyarett: [134, 42], dar_naim: [206, 58],
  ksar: [154, 108], toujounine: [250, 118], sebkha: [88, 156],
  el_mina: [106, 208], arafat: [170, 172], riyadh: [182, 230],
};
const LINKS = [
  ["tevragh_zeina", "ksar"], ["teyarett", "tevragh_zeina"], ["ksar", "dar_naim"],
  ["ksar", "toujounine"], ["ksar", "arafat"], ["tevragh_zeina", "sebkha"],
  ["sebkha", "el_mina"], ["arafat", "el_mina"], ["arafat", "riyadh"],
];
// Atlantic coastline as [y, x] points on the same plan.
const COAST = [[0, 58], [60, 49], [120, 46], [180, 52], [260, 70]];

const GREEN = [0, 169, 92];
const MINT = [125, 214, 165];
const GOLD = [227, 179, 65];
const OCEAN = [38, 128, 150];

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const clamp01 = (p) => Math.max(0, Math.min(1, p));
const ease = (p) => 1 - (1 - clamp01(p)) ** 3;
const toWorld = ([x, y]) => [(x - 160) / 100, (y - 135) / 100];

function coastX(y) {
  for (let i = 1; i < COAST.length; i++) {
    const [y0, x0] = COAST[i - 1], [y1, x1] = COAST[i];
    if (y <= y1) return x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
  }
  return COAST[COAST.length - 1][1];
}

export function cityMap({ names, peaks, label, note }) {
  const wrap = document.createElement("div");
  wrap.className = "map";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  const caption = document.createElement("span");
  caption.className = "map-note";
  caption.textContent = note;
  wrap.append(canvas, caption);
  const ctx = canvas.getContext?.("2d");
  if (!ctx) return wrap;

  const districts = Object.keys(POS).map((code, i) => {
    const [x, z] = toWorld(POS[code]);
    const top = code === "tevragh_zeina";
    return { i, x, z, h: peaks[code] / 100, name: names[code], color: top ? GOLD : GREEN };
  });

  // Ground dots, with a "heat" that rises near the pricier districts.
  const dots = [];
  for (let y = 3; y < 260; y += 5) {
    for (let x = 3; x < 300; x += 5) {
      const [wx, wz] = toWorld([x, y]);
      let heat = 0;
      for (const d of districts) heat += d.h * Math.exp(-((wx - d.x) ** 2 + (wz - d.z) ** 2) / 0.045);
      dots.push({ x: wx, z: wz, land: x > coastX(y) + 1, heat: clamp01(heat), r: Math.hypot(wx, wz) });
    }
  }
  const coast = [];
  for (let y = 0; y <= 260; y += 5) coast.push(toWorld([coastX(y), y]));
  const links = LINKS.map(([a, b]) => [districts[Object.keys(POS).indexOf(a)], districts[Object.keys(POS).indexOf(b)]]);

  const calm = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const start = performance.now();
  let drag = 0, lastX = null;
  canvas.addEventListener("pointerdown", (e) => { lastX = e.clientX; });
  canvas.addEventListener("pointermove", (e) => {
    if (lastX === null) return;
    drag += (e.clientX - lastX) * 0.006;
    lastX = e.clientX;
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) {
    canvas.addEventListener(type, () => { lastX = null; });
  }

  function frame(now) {
    if (!wrap.isConnected) return; // the landing was replaced: stop
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const t = calm ? 8000 : now - start;
    const yaw = (calm ? 0 : Math.sin(t / 6000) * 0.32) + drag;
    const pitch = 0.95;
    const cY = Math.cos(yaw), sY = Math.sin(yaw), cP = Math.cos(pitch), sP = Math.sin(pitch);
    const focal = w * 1.12, cx = w / 2, cy = h * 0.56, dist = 4;
    const project = (x, y, z) => {
      const x1 = x * cY - z * sY, z1 = x * sY + z * cY;
      const y2 = y * cP - z1 * sP, z2 = y * sP + z1 * cP;
      const s = focal / (dist - z2);
      return [cx + x1 * s, cy - y2 * s, s, z2];
    };

    // 1. Ground: dots appear in a wave from the centre, then shimmer.
    const reveal = ease(t / 2000) * 2.4;
    ctx.globalCompositeOperation = "lighter";
    for (const d of dots) {
      if (d.r > reveal) continue;
      const rim = Math.max(0, 1 - (reveal - d.r) / 0.18);
      const fade = clamp01((2.3 - d.r) / 0.7); // soft edge of the plan
      const [sx, sy, s] = project(d.x, 0, d.z);
      let color, alpha, size;
      if (d.land) {
        const twinkle = 0.85 + 0.15 * Math.sin(t / 900 + d.x * 9 + d.z * 7);
        color = mix(GREEN, d.heat > 0.55 ? GOLD : MINT, d.heat);
        alpha = ((0.26 + d.heat * 0.7) * twinkle + rim * 0.7) * fade;
        size = s * (0.017 + d.heat * 0.012);
      } else {
        const wave = 0.5 + 0.5 * Math.sin(t / 650 - d.x * 7 + d.z * 2);
        color = OCEAN;
        alpha = (0.08 + wave * 0.3 + rim * 0.5) * fade;
        size = s * 0.014;
      }
      ctx.fillStyle = rgba(color, alpha);
      ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
    }

    // 2. Coastline.
    if (reveal > 0.5) {
      ctx.beginPath();
      coast.forEach(([x, z], k) => {
        const [sx, sy] = project(x, 0, z);
        if (k) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      });
      ctx.strokeStyle = rgba(GREEN, 0.35 * ease((reveal - 0.5) * 2));
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = rgba(MINT, 0.9 * ease((reveal - 0.5) * 2));
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 3. Arcs between neighbours, with light travelling along them.
    const arcsIn = ease((t - 2400) / 900);
    if (arcsIn > 0) {
      links.forEach(([a, b], k) => {
        const point = (u) => project(a.x + (b.x - a.x) * u, 0.5 * 4 * u * (1 - u) * 0.55, a.z + (b.z - a.z) * u);
        ctx.beginPath();
        for (let u = 0; u <= 1.0001; u += 0.05) {
          const [sx, sy] = point(u);
          if (u) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
        }
        ctx.strokeStyle = rgba(MINT, 0.28 * arcsIn);
        ctx.lineWidth = 1;
        ctx.stroke();
        const head = (t / 2600 + k * 0.29) % 1;
        for (let j = 0; j < 10; j++) {
          const u = head - j * 0.018;
          if (u < 0) break;
          const [sx, sy, s] = point(u);
          ctx.fillStyle = rgba(j ? MINT : [235, 255, 244], (1 - j / 10) * 0.9 * arcsIn);
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(0.6, s * 0.012 * (1 - j / 12)), 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    // 4. District columns, far ones first.
    const order = districts
      .map((d) => ({ d, depth: project(d.x, 0, d.z)[3] }))
      .sort((p, q) => p.depth - q.depth);
    const labels = [];
    for (const { d } of order) {
      const grow = ease((t - 900 - d.i * 120) / 1200);
      if (grow <= 0) continue;
      const height = d.h * 0.95 * grow * (1 + 0.03 * Math.sin(t / 700 + d.i));
      const [bx, by, s] = project(d.x, 0, d.z);
      const [tx, ty] = project(d.x, height, d.z);

      // Ground ripple.
      const phase = (t / 2200 + d.i * 0.23) % 1;
      ctx.beginPath();
      for (let k = 0; k <= 24; k++) {
        const angle = (k / 24) * Math.PI * 2;
        const r = 0.04 + phase * 0.2;
        const [sx, sy] = project(d.x + Math.cos(angle) * r, 0, d.z + Math.sin(angle) * r);
        if (k) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
      }
      ctx.strokeStyle = rgba(d.color, (1 - phase) * 0.6 * grow);
      ctx.lineWidth = 1;
      ctx.stroke();

      // Base glow.
      const base = ctx.createRadialGradient(bx, by, 0, bx, by, s * 0.14);
      base.addColorStop(0, rgba(d.color, 0.55 * grow));
      base.addColorStop(1, rgba(d.color, 0));
      ctx.fillStyle = base;
      ctx.fillRect(bx - s * 0.14, by - s * 0.14, s * 0.28, s * 0.28);

      // Beam: a wide soft glow, then a bright core.
      const beam = ctx.createLinearGradient(bx, by, tx, ty);
      beam.addColorStop(0, rgba(d.color, 0.9));
      beam.addColorStop(1, rgba(d.color, 0.25));
      ctx.lineCap = "round";
      ctx.strokeStyle = beam;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = Math.max(12, s * 0.1);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = Math.max(6, s * 0.045);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(3, s * 0.022);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();

      // Cap.
      const cap = ctx.createRadialGradient(tx, ty, 0, tx, ty, s * 0.1);
      cap.addColorStop(0, "rgba(255,255,255,0.95)");
      cap.addColorStop(0.3, rgba(d.color, 0.8));
      cap.addColorStop(1, rgba(d.color, 0));
      ctx.fillStyle = cap;
      ctx.fillRect(tx - s * 0.1, ty - s * 0.1, s * 0.2, s * 0.2);

      labels.push([d.name, tx, ty, ease((grow - 0.6) / 0.4), d.color === GOLD]);
    }

    // 5. Labels on top, drawn normally so they stay crisp.
    ctx.globalCompositeOperation = "source-over";
    ctx.textAlign = "center";
    for (const [name, x, y, alpha, top] of labels) {
      if (alpha <= 0) continue;
      ctx.font = `700 ${top ? 13 : 11}px "Readex Pro", system-ui, sans-serif`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(0,0,0,${0.8 * alpha})`;
      ctx.strokeText(name, x, y - 10);
      ctx.fillStyle = top ? rgba(GOLD, alpha) : `rgba(241,245,242,${alpha})`;
      ctx.fillText(name, x, y - 10);
    }

    if (!calm) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return wrap;
}
