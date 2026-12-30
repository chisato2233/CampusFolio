/** A closed spine carries translucent sheets oriented along its local tangent. */
type Point = [number, number];
type Vector = [number, number, number];
const { PI, sin, cos, hypot, max, min, round } = Math;
const tau = PI * 2;
const count = 306;
export const forms = ["无限环", "双轨", "花结", "波浪"] as const;
export const entranceMs = 2100;

function smooth(value: number) {
  const u = max(0, min(1, value));
  return u * u * (3 - 2 * u);
}

function glass(dark: boolean, tint: number, luma: number, alpha: number) {
  const v = max(0, dark ? luma : 0.27 + 0.66 * luma);
  const t = max(0, min(1, tint));
  const red = dark
    ? v * (1.42 - 0.55 * t + v * 0.42)
    : v * (0.19 + t * 0.51 + v * 0.56);
  const green = dark
    ? v * (0.78 + 0.17 * cos(t * tau + 0.4) + v * 0.27)
    : v * (0.98 - t * 0.39 + v * 0.2);
  const blue = dark ? v * (0.5 + 1.02 * t + v * 0.35) : v * 1.26 + 0.13;
  return `rgba(${round(red * 255)},${round(green * 255)},${round(blue * 255)},${alpha})`;
}

// The same parameter indexes the sheets on all four paths. Blending their
// coordinates preserves the ordering around the loop, including at crossings.
const spine = Array.from({ length: count }, (_, index) => {
  const a = (tau * index) / count;
  const paths: Vector[] = [
    [155 * sin(a), 51 * sin(2 * a), 61 * cos(a) - 50 * sin(2 * a)],
    [
      (124 + 32 * cos(3 * a)) * sin(2 * a),
      (56 + 24 * cos(3 * a)) * cos(2 * a),
      66 * sin(3 * a) - 30 * cos(2 * a),
    ],
    [
      (115 + 39 * cos(5 * a)) * sin(a),
      (59 + 24 * cos(5 * a)) * cos(a),
      68 * sin(5 * a) + 24 * cos(2 * a),
    ],
    [
      152 * sin(a),
      33 * cos(a) + 38 * sin(3 * a),
      75 * sin(2 * a) - 42 * cos(a),
    ],
  ];
  const angle = 0.5 * a - 0.3 + 0.6 * cos(3 * a - 0.5);
  const tone = 0.5 + 0.42 * sin(a - 0.44) + 0.13 * sin(4 * a + 0.1);
  // Two fronts start half a turn apart, at the two crossings in depth.
  const arc = (index % (count / 2)) / (count / 2);
  return { a, paths, angle, tone, arc };
});

export function createScene(shape = 0) {
  return {
    weights: forms.map((_, i) => Number(i === shape)),
    // 0 is the compact book above the composer, 1 the full interactive model.
    expansion: 1,
    entrance: 1,
    height: 232,
    scale: 1,
    pointer: null as Point | null,
    yaw: 0,
    pitch: 0,
    // A damped chain. One displacement and velocity per slice, in curve order.
    lift: new Float32Array(count),
    velocity: new Float32Array(count),
  };
}
export type Scene = ReturnType<typeof createScene>;

// Trace the same perspective-projected spine as the sheets. The filament
// and its moving tip stay attached even while the camera is turning.
function traceLight(
  c: CanvasRenderingContext2D,
  pages: { project: (p: number, q: number) => Point }[],
  head: number,
  dark: boolean,
) {
  const half = count / 2;
  const fade = 1 - smooth((head - 0.96) / 0.21);
  if (!fade) return;
  c.save();
  c.lineCap = "round";
  if (dark) c.globalCompositeOperation = "lighter";
  for (const start of [0, half]) {
    const color =
      start === 0
        ? dark
          ? "#ce9bff"
          : "#6744cb"
        : dark
          ? "#ffab71"
          : "#008fbe";
    const point = (u: number): Point => {
      const index = start + half * u;
      const i = Math.floor(index);
      const f = index - i;
      const a = pages[i % count].project(0, 0);
      const b = pages[(i + 1) % count].project(0, 0);
      return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])];
    };
    const [x, y] = point(head);
    // A pair of filaments peel away from the tip in the screen-space
    // normal direction, then disappear under the widening stack.
    const trail = Array.from({ length: 49 }, (_, j) =>
      point(max(0, head - j * 0.005)),
    );
    for (const side of [-1, 1]) {
      c.strokeStyle = color;
      c.globalAlpha = 0.67 * fade;
      c.lineWidth = 0.34;
      c.beginPath();
      c.moveTo(x, y);
      for (let j = 1; j < trail.length && j * 0.005 <= head; j++) {
        const [u, v] = trail[j];
        const dx = trail[j - 1][0] - u,
          dy = trail[j - 1][1] - v;
        const spread = side * j * 0.31 * sin(0.09 * j - head * 6 + side * 0.6);
        const k = spread / max(0.01, hypot(dx, dy));
        c.lineTo(u - dy * k, v + dx * k);
      }
      c.stroke();
    }
    // Each spark stays anchored to its launch point as the camera moves.
    c.fillStyle = color;
    for (let j = 0; j < half; j++) {
      const age = head - j / half;
      if (age < 0 || age > 0.35) continue;
      const angle = j * 2.4 + start;
      const distance = (95 + 60 * sin(j * 127)) * age;
      const [u, v] = pages[start + j].project(0, 0);
      const size = 0.4 + 0.56 * cos(angle * 7) ** 2;
      c.globalAlpha = fade * (1 - age / 0.35);
      c.fillRect(
        u + cos(angle) * distance,
        v + sin(angle) * distance,
        size,
        size,
      );
    }
    for (const [width, opacity] of [
      [6, 0.09],
      [1.6, 0.46],
      [0.54, 1],
    ]) {
      c.strokeStyle = width < 1 && dark ? "#fff7ed" : color;
      c.globalAlpha = opacity * fade;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x, y);
      for (let j = 1; j <= 36; j++) c.lineTo(...trail[j]);
      c.stroke();
    }
    c.globalAlpha = fade;
    const halo = c.createRadialGradient(x, y, 0, x, y, 26);
    halo.addColorStop(0, dark ? "#fff9ed" : "#ffffff");
    halo.addColorStop(0.09, color);
    halo.addColorStop(0.35, color + "48");
    halo.addColorStop(0.7, color + "0c");
    halo.addColorStop(1, color + "00");
    c.fillStyle = halo;
    c.fillRect(x - 26, y - 26, 52, 52);
    c.fillStyle = dark ? "#fff6ef" : color;
    c.beginPath();
    c.moveTo(x - 19, y);
    c.quadraticCurveTo(x, y - 0.5, x, y - 6);
    c.quadraticCurveTo(x, y - 0.5, x + 19, y);
    c.quadraticCurveTo(x, y + 0.5, x, y + 6);
    c.quadraticCurveTo(x, y + 0.5, x - 19, y);
    c.fill();
  }
  c.restore();
}

// Advance at most four small steps after a slow frame. Neighbour coupling
// propagates a brush stroke along the ribbon, even after the cursor has left.
function ripple(scene: Scene, force: number[], seconds: number) {
  const { lift, velocity } = scene;
  const steps = min(4, Math.ceil(seconds * 120));
  const dt = min((seconds * 120) / steps, 1);
  for (let step = 0; step < steps; step++) {
    for (let i = 0; i < count; i++) {
      const curve =
        lift[(i + count - 1) % count] + lift[(i + 1) % count] - 2 * lift[i];
      velocity[i] +=
        dt *
        (0.48 * curve + 0.026 * (force[i] - lift[i]) - 0.113 * velocity[i]);
    }
    for (let i = 0; i < count; i++) lift[i] += dt * velocity[i];
  }
}

export function paintBook(
  c: CanvasRenderingContext2D,
  t: number,
  tilt: Point,
  flip: number,
  dark: boolean,
  scene?: Scene,
  seconds = 0,
) {
  const progress = flip > 0 && flip < 1 ? flip : 0;
  const wave = sin(PI * progress);
  const height = scene?.height ?? 232;
  const expansion = scene?.expansion ?? 0;
  const entrance = scene?.entrance ?? 1;
  const head = entrance * 1.82 + 0.14 * sin(PI * entrance);
  const orbit = (1 - entrance) ** 2;
  const bank = orbit * sin(PI * entrance);
  const portrait = scene ? max(0, min(1, (height - 272) / 250)) : 0;
  const yaw =
    0.24 * bank +
    (0.12 + 0.26 * expansion) * tilt[0] +
    0.032 * sin(0.44 * t) +
    (scene?.yaw ?? 0);
  const pitch =
    0.006 * (1 - orbit) -
    0.21 * bank +
    (scene?.pitch ?? 0) +
    (0.068 + 0.212 * expansion) * tilt[1] +
    0.025 * sin(t * 0.57);
  const roll =
    -0.11 -
    0.48 * orbit -
    0.9 * portrait +
    0.022 * tilt[0] +
    0.022 * cos(t * 0.41) +
    wave * 0.26 * expansion;
  const cx = cos(yaw),
    sx = sin(yaw),
    cy = cos(pitch),
    sy = sin(pitch);
  const cr = cos(roll),
    sr = sin(roll);
  let scale = 1;
  const y0 = height / 2 + (1 - expansion) * 2 * sin(0.94 * t);
  const twist = 0.24 * sin(t * 0.69) + 0.18 * tilt[1];
  const camera = (x: number, y: number, z: number): Vector => {
    const dx = x * cx + z * sx,
      depth = z * cx - x * sx,
      dy = y * cy - depth * sy;
    return [dx * cr - dy * sr, dx * sr + dy * cr, depth * cy + y * sy];
  };
  const path = spine.map(({ a, paths }): Vector => {
    if (!scene) return paths[0];
    let x = 0,
      y = 0,
      z = 0;
    for (let k = 0; k < forms.length; k++) {
      const mix = scene.weights[k];
      x += mix * paths[k][0];
      y += mix * paths[k][1];
      z += mix * paths[k][2];
    }
    const breath = expansion * sin(3 * a - 1.3 * t);
    return [
      x + 3.8 * breath,
      y + expansion * 5 * sin(2 * a + 0.86 * t) + wave * 14 * breath,
      z + 11 * breath + expansion * wave * 46 * cos(3 * a + tau * progress),
    ];
  });
  if (scene && seconds > 0) {
    const pointer = scene.pointer;
    const force = path.map((point) => {
      if (!pointer) return 0;
      const [x, y, z] = camera(...point);
      const k = (scene.scale * 1550) / (1550 - z);
      const dx = (x * k - pointer[0]) / scene.scale,
        dy = (y * k - pointer[1]) / scene.scale;
      return Math.exp(-(dx * dx + dy * dy) / 1600);
    });
    ripple(scene, force, seconds);
  }
  if (scene) {
    for (let i = 0; i < count; i++) {
      const a = spine[i].a;
      const up = scene.lift[i];
      path[i][0] += up * 10 * sin(a);
      path[i][1] += up * 15 * sin(2 * a);
      path[i][2] += up * 39;
    }
  }
  let halfWidth = 1,
    halfHeight = 1;
  const pages = spine.map(({ a, angle, tone, arc }, i) => {
    const age = head - arc;
    const opened = entrance < 1 ? smooth((age - 0.027) / 0.49) : 1;
    const unfold = opened + 0.18 * sin(PI * opened);
    const glint =
      entrance < 1 ? max(0, 1 - Math.abs(age - 0.54) / 0.2) ** 2 : 0;
    const lift = scene?.lift[i] ?? 0;
    const [x, y, z] = path[i];
    const prev = path[(i + count - 1) % count],
      next = path[(i + 1) % count];
    const tx = next[0] - prev[0],
      ty = next[1] - prev[1],
      tz = next[2] - prev[2];
    const d = max(1e-6, hypot(tx, ty)),
      h = hypot(d, tz);
    const bend =
      angle +
      (1 - opened) * PI * 0.86 +
      twist +
      wave * 0.84 * cos(2 * a - tau * progress) +
      lift * 1.35 +
      expansion * 0.21 * sin(4 * a - 1.7 * t);
    const side = (angle: number, size: number): Vector => {
      const w = (size * cos(angle)) / d,
        v = (size * sin(angle)) / h;
      return camera(
        -ty * w - (v * tz * tx) / d,
        tx * w - (v * tz * ty) / d,
        v * d,
      );
    };
    const across = side(bend, (13 + lift * 5) * unfold),
      along = side(bend + PI / 2, (29 + lift * 9) * unfold);
    const center = camera(x, y, z);
    const project = (p: number, q: number): Point => {
      const depth = center[2] + p * across[2] + q * along[2];
      const k = (scale * 1550) / (1550 - depth);
      return [
        220 + k * (center[0] + p * across[0] + q * along[0]),
        y0 + k * (center[1] + p * across[1] + q * along[1]),
      ];
    };
    // Conservative perspective bounds fit the entire glass edge even during
    // full turns, strong strokes and intermediate combinations of curves.
    const closest = center[2] + Math.abs(across[2]) + Math.abs(along[2]);
    const k = 1550 / (1550 - closest);
    halfWidth = max(
      halfWidth,
      k * (Math.abs(center[0]) + Math.abs(across[0]) + Math.abs(along[0])),
    );
    halfHeight = max(
      halfHeight,
      k * (Math.abs(center[1]) + Math.abs(across[1]) + Math.abs(along[1])),
    );
    return { a, tone, lift, z: center[2], project, opened, glint };
  });
  if (scene) {
    const cap = min(
      (211 + portrait * 2) / halfWidth,
      (height * 0.475) / halfHeight,
    );
    const target = min(cap, 1 + expansion * (0.08 + portrait * 0.63));
    scale = scene.scale =
      seconds > 0
        ? min(cap, scene.scale + (target - scene.scale) * min(1, seconds * 6))
        : target;
  } else scale = min(1, 112 / halfHeight, 216 / halfWidth);
  c.clearRect(0, 0, 440, height);
  c.lineJoin = "round";
  if (entrance < 1) traceLight(c, pages, head, dark);
  // Back-to-front reference planes let light through many leaves at a time.
  for (const { a, tone, project, lift, opened, glint } of pages.sort(
    (a, b) => a.z - b.z,
  )) {
    if (!opened) continue;
    // Wide softbox reflections and a narrow moving highlight.
    const phase = a * 3 - 0.38 - twist + yaw * 1.5 + lift * 0.85;
    const spec = Math.pow(Math.abs(cos(phase)), 18);
    const flash = Math.pow(Math.abs(cos(5 * a + 0.42 - t * 0.29 - wave)), 54);
    const l =
      0.36 +
      0.23 * glint +
      0.24 * (1 - opened) +
      0.15 * sin(phase + 0.3) +
      0.255 * spec +
      flash * 0.18 +
      Math.min(0.23, Math.abs(lift) * 0.2);
    const glaze = (lum: number, alpha: number) =>
      glass(dark, tone, l * lum, alpha * min(1, opened * 8));
    c.beginPath();
    // Rounded corners in local sheet coordinates also foreshorten at the rim.
    c.moveTo(...project(-1, -0.91));
    c.quadraticCurveTo(...project(-1, -1), ...project(-0.84, -1));
    c.lineTo(...project(0.84, -1));
    c.quadraticCurveTo(...project(1, -1), ...project(1, -0.91));
    c.lineTo(...project(1, 0.91));
    c.quadraticCurveTo(...project(1, 1), ...project(0.84, 1));
    c.lineTo(...project(-0.84, 1));
    c.quadraticCurveTo(...project(-1, 1), ...project(-1, 0.91));
    c.closePath();
    const p = project(-1, -1),
      q = project(1, 1);
    const face = c.createLinearGradient(...p, ...q);
    face.addColorStop(0, glaze(1.35, 0.54));
    face.addColorStop(0.15, glaze(0.72, 0.46));
    face.addColorStop(0.36, glaze(0.55, 0.56));
    face.addColorStop(0.62, glaze(1.1, 0.31));
    face.addColorStop(0.87, glaze(1.35, 0.53));
    face.addColorStop(1, glaze(0.65, 0.63));
    c.fillStyle = face;
    c.fill();
    const edge = c.createLinearGradient(
      ...project(-1, 0.75),
      ...project(1, -0.75),
    );
    edge.addColorStop(0, glaze(2.4, 0.94));
    edge.addColorStop(0.25, glaze(1.2, 0.83));
    edge.addColorStop(0.5, glaze(2.5, 0.96));
    edge.addColorStop(0.84, glaze(1.13, 0.86));
    edge.addColorStop(1, glaze(2.04, 0.98));
    c.strokeStyle = edge;
    c.lineWidth = 0.89 - 0.17 * expansion;
    c.stroke();
  }
}
