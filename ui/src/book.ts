/**
 * A small perspective renderer for a bound book. Coordinates in model space
 * run along the spread (x), up (y) and towards the reader (z). Both halves
 * share a spine. Sheets, ink and the ribbon use the same surface function.
 */
type Point = [number, number];
type Surface = (u: number, v: number, offset?: number) => Point;
type Paint = string | CanvasGradient;

const { sin, cos, PI, pow } = Math;
const tau = PI * 2;
const steps = (n: number, fn: (f: number) => Point) =>
  Array.from({ length: n + 1 }, (_, i) => fn(i / n));

// Rounded leaf corners in local page coordinates, ordered back to front.
const sheetUV: Point[] = [
  ...steps(15, (t) => [t * 0.925, -1]),
  ...steps(5, (t) => [
    0.925 + 0.075 * sin((t * PI) / 2),
    -0.88 - 0.12 * cos((t * PI) / 2),
  ]),
  [1, 0.88],
  ...steps(5, (t) => [
    0.925 + 0.075 * cos((t * PI) / 2),
    0.88 + 0.12 * sin((t * PI) / 2),
  ]),
  ...steps(15, (t) => [(1 - t) * 0.925, 1]),
];

export function paintBook(
  c: CanvasRenderingContext2D,
  t: number,
  tilt: Point,
  flip: number,
  dark: boolean,
) {
  const yaw = 0.31 + 0.065 * sin(t * 0.57) + tilt[0] * 0.38;
  const pitch = 0.66 + 0.025 * sin(t * 0.81) + tilt[1] * 0.17;
  const cy = cos(yaw),
    sy = sin(yaw),
    cp = cos(pitch),
    sp = sin(pitch);
  const drift = 4 * sin(t * 1.3);
  const project = (x: number, y: number, z: number): Point => {
    const front = z * cy + x * sy;
    const perspective = 630 / (630 - front * cp - y * sp);
    return [
      218 + (x * cy - z * sy) * perspective,
      124 + (front * sp - y * cp) * perspective + drift,
    ];
  };
  const gradient = (a: Point, b: Point, colors: string[]) => {
    const fill = c.createLinearGradient(...a, ...b);
    colors.forEach((color, i) =>
      fill.addColorStop(i / (colors.length - 1), color),
    );
    return fill;
  };
  function path(points: Point[], fill?: Paint, edge?: Paint, width = 1) {
    c.beginPath();
    c.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) c.lineTo(...points[i]);
    if (fill) {
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    }
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = width;
      c.stroke();
    }
  }
  function mist(x: number, y: number, rx: number, ry: number, color: string) {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    const glow = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    glow.addColorStop(0, color);
    glow.addColorStop(1, color.slice(0, 7) + "00");
    c.fillStyle = glow;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
  function orb(x: number, y: number, r: number, color: string, shade: string) {
    const glass = c.createRadialGradient(x - r * 0.4, y - r * 0.52, 0, x, y, r);
    ["#ffffff", color, shade, color].forEach((a, i) =>
      glass.addColorStop([0, 0.33, 0.81, 1][i], a),
    );
    c.fillStyle = glass;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
    c.lineWidth = 0.9;
    c.strokeStyle = "#ffffffb5";
    c.stroke();
    c.fillStyle = "#ffffffb0";
    c.beginPath();
    c.ellipse(x - r * 0.25, y - r * 0.58, r * 0.37, r * 0.14, -0.46, 0, tau);
    c.fill();
  }
  function gleam(x: number, y: number, r: number, color: string) {
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.moveTo(0, -r);
    for (let i = 0; i < 4; i++) {
      c.quadraticCurveTo(r * 0.1, -r * 0.1, r, 0);
      c.rotate(PI / 2);
    }
    c.fillStyle = color;
    c.fill();
    c.restore();
  }
  c.clearRect(0, 0, 440, 232);
  c.lineJoin = "round";
  c.lineCap = "round";
  mist(214, 209, 124 - drift, 13, dark ? "#5940fa8c" : "#8166e846");
  mist(225, 111, 201, 110, dark ? "#8c7eff54" : "#c8c1ff8a");

  // Orbit paths behind the book give the floating beads a common axis.
  const ring = (i: number, a: number): Point => [
    220 + cos(a) * (i ? 167 : 193) + sin(a) * 9,
    113 + sin(a) * (i ? 53 : 40) + cos(a) * (i ? 52 : -41) + drift * 0.38,
  ];
  for (const i of [0, 1]) {
    const trail = steps(100, (u) => ring(i, tau * u));
    path(
      trail,
      undefined,
      gradient(
        [30, 73],
        [415, 151],
        ["#a79ff538", "#ffffffed", "#ffffffa8", "#8d91f05c"],
      ),
      i ? 1.25 : 1.8,
    );
  }
  const pearl = ring(0, 2.67 + 0.14 * sin(t * 0.71));
  orb(...pearl, 12, "#c5c5ff", "#8974f7");
  orb(361 + sin(t * 0.6) * 6, 45 + cos(t * 1.1) * 6, 9, "#a2f3f4", "#3cbccf");
  orb(
    102 + sin(t * 0.88) * 5,
    55 + sin(t * 1.2) * 6,
    6.6,
    "#fff0c7",
    "#ffa74c",
  );
  gleam(67, 106 + drift, 9 + sin(t * 1.56) * 2, "#9382ff");
  gleam(378, 139 - drift, 12 + sin(t * 1.8) * 3, "#9684fc");
  gleam(330, 177 - drift, 5, "#82baff");
  gleam(132, 166 + drift, 5, "#fff");
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4 + 0.07 * t;
    gleam(
      220 + cos(a) * (148 + 20 * sin(i)),
      111 + sin(a) * 90,
      1.7 + sin(t + i),
      i % 2 ? "#9b93fa" : "#fff",
    );
  }

  const sides = yaw < 0 ? [1, -1] : [-1, 1];
  const surface = (side: number, layer: number): Surface => {
    const cover = layer < 0;
    const thickness = cover ? -6 : 2 + layer * 2.2;
    const width = cover ? 110 : 104 - layer * 0.8;
    return (u, v, offset = 0) => {
      const bend = sin(u * PI) * (cover ? 3 : 5 + layer * 1.65);
      const curl = u * (cover ? 12 : 13 + layer) + bend;
      const flutter =
        layer >= 5 ? u * (1 + cos(t * 1.76 + side + v)) * 1.45 : 0;
      return project(
        side * u * width,
        thickness + curl + flutter + offset,
        (cover ? 66 : 60) * v,
      );
    };
  };

  function sheet(
    s: Surface,
    fill: Paint,
    edge: string,
    depth: number,
    cut: Paint,
  ) {
    const top = sheetUV.map(([u, v]) => s(u, v));
    const bottom = sheetUV.map(([u, v]) => s(u, v, -depth));
    path(bottom, cut, edge, 1.2);
    path([...bottom, ...[...top].reverse()], cut);
    path(top, fill, edge, 0.85);
  }
  // Bound cover and page blocks. Each individual edge remains visible in profile.
  for (const side of sides) {
    const s = surface(side, -1);
    sheet(
      s,
      gradient(s(0, 0), s(1, 0), ["#5441c6", "#9a85ff", "#8871ff"]),
      "#9c9bff",
      7.8,
      gradient(s(0, 0), s(1, 0), ["#4834b1", "#6d51ef", "#7359ea", "#5647c8"]),
    );
    path(
      steps(18, (u) => s(u, 1, -2)),
      undefined,
      "#c3b6ff",
      1.2,
    );
  }
  const hinge = project(0, -5, 66);
  mist(...hinge, 21, 10, "#38278e88");
  for (let layer = 0; layer <= 5; layer++) {
    for (const side of sides) {
      const s = surface(side, layer);
      const face = gradient(
        s(0, 0),
        s(1, 0),
        layer === 5
          ? side === 1
            ? ["#c5c5ed", "#e7eaff", "#f8faff", "#ffffff", "#f2f4ff"]
            : ["#e0ddff", "#fafaff", "#ffffff", "#ffffff", "#ebf1ff"]
          : ["#aca1ed", "#eeeaff", "#c0c1fa", "#f6f4ff"],
      );
      const cut = gradient(s(0, 0), s(1, 0), [
        "#8782db",
        "#cbcefc",
        "#c0c2fb",
        "#eeedff",
      ]);
      sheet(
        s,
        face,
        layer === 5 ? "#ffffff" : "#e9ecff",
        layer === 5 ? 1.3 : 2.4,
        cut,
      );
    }
  }

  // Ink follows the curved page rather than a screen-aligned texture.
  function print(s: Surface, side: number) {
    for (let i = 0; i < 5; i++) {
      const lo = i === 0 && side === -1 ? 0.45 : 0.18;
      const hi = i === 0 && side === 1 ? 0.51 : i === 4 ? 0.62 : 0.81;
      path(
        steps(18, (u) => s(lo + u * (hi - lo), -0.57 + i * 0.235)),
        undefined,
        i ? "#b4b7ef94" : "#8d7dfa",
        i ? 2 : 4.2,
      );
    }
  }
  for (const side of sides) print(surface(side, 5), side);
  const right = surface(1, 5);
  // A satin ribbon drapes over the fore edge and ends in a notched tail.
  const rib = (u: number, v: number): Point =>
    v <= 1
      ? right(u, v, 1.4)
      : right(
          u + (v - 1) * 0.1,
          1 + 0.1 * sin((v - 1) * 2.1),
          1.4 - pow(v - 1, 1.2) * 36,
        );
  const ribbon = [
    ...steps(16, (a) => rib(0.48, 0.73 + a * 1.26)),
    rib(0.55, 1.82),
    ...steps(16, (a) => rib(0.62, 1.99 - a * 1.26)),
  ];
  path(
    ribbon,
    gradient(rib(0.5, 0.73), rib(0.5, 1.98), [
      "#ffbf56",
      "#ffdf76",
      "#ed832c",
      "#ffae41",
    ]),
    "#ffbd61",
    0.6,
  );

  if (flip > 0 && flip < 1) {
    const angle = (PI * (1 - cos(PI * flip))) / 2;
    const leaf: Surface = (u, v, offset = 0) => {
      const a = angle + sin(angle) * (0.24 * (1 - u) + 0.09 * v);
      return project(
        99 * u * cos(a),
        15 + 18 * u + 13 * sin(PI * u) + 83 * u * sin(a) + offset,
        60 * v,
      );
    };
    sheet(
      leaf,
      gradient(leaf(0, 0), leaf(1, 0), ["#bcb8fa", "#f2f4ff", "#fff"]),
      "#fff",
      1,
      "#d4ccff",
    );
    print(leaf, cos(angle) > 0 ? 1 : -1);
  }

  // A faceted four-point light floats above the open book.
  const [sx, sy2] = project(-5, 83 + 4 * sin(t * 1.65), -17);
  const radius = 19 + 1.1 * sin(t * 1.72);
  mist(sx, sy2, 45, 45, "#ffcd759e");
  const pts: Point[] = Array.from({ length: 8 }, (_, i) => {
    const a = (PI * i) / 4 + 0.1 * sin(t * 0.85);
    const r = i % 2 ? radius * 0.34 : radius;
    return [sx + r * cos(a), sy2 + r * 1.17 * sin(a)];
  });
  [
    "#ffa334",
    "#ffbc42",
    "#ffdb68",
    "#fffbd0",
    "#fff6ac",
    "#ffdd6d",
    "#ffba33",
    "#ff8927",
  ].forEach((color, i) => {
    path([pts[i], pts[(i + 1) % 8], [sx, sy2]], color, color, 0.72);
  });
  gleam(sx + 21, sy2 - 15, 6, "#ffbd43");
  gleam(sx - 24, sy2 + 7, 5, "#ffffff");
  orb(
    353 + cos(t * 0.62) * 7,
    182 - 6 * sin(t * 1.1),
    6.3,
    "#ffecc2",
    "#ffae51",
  );
}
