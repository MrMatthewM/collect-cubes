const S = 13;  // must match CUBE_SIZE in GameScene
const G = S + 3; // grid step: 3px gap keeps cubes visually distinct

function rect(cols, rows, ox, oy, colorFn) {
  const cubes = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      cubes.push({ x: ox + c * G, y: oy + r * G, color: colorFn(r, c) });
  return cubes;
}

function fromTemplate(tpl, ox, oy, colorFn) {
  const cubes = [];
  tpl.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell) cubes.push({ x: ox + c * G, y: oy + r * G, color: colorFn(r, c) });
    })
  );
  return cubes;
}

// ── Level 1: 10×10 rectangle, top=white → bottom=red ──────────────────────
const L1_COLORS = [
  0xffffff, 0xfff0c0,  // rows 0–1: white / cream
  0xffe066, 0xffd700,  // rows 2–3: yellow
  0xff9f00, 0xff7700,  // rows 4–5: orange
  0xff4400, 0xff2200,  // rows 6–7: red-orange
  0xff0000, 0xcc0000,  // rows 8–9: red / dark red
];

// ── Level 2: heart shape (100 cubes), top=red → tip=white ─────────────────
// 13 cols wide, 12 rows tall, exactly 100 cubes
const HEART = [
  [0,0,0,1,1,0,0,0,1,1,0,0,0], // 4
  [0,1,1,1,1,1,0,1,1,1,1,1,0], // 10
  [0,1,1,1,1,1,1,1,1,1,1,1,0], // 11
  [1,1,1,1,1,1,1,1,1,1,1,1,1], // 13
  [1,1,1,1,1,1,1,1,1,1,1,1,1], // 13
  [1,1,1,1,1,1,1,1,1,1,1,1,1], // 13
  [0,1,1,1,1,1,1,1,1,1,1,1,0], // 11
  [0,0,1,1,1,1,1,1,1,1,1,0,0], // 9
  [0,0,0,1,1,1,1,1,1,1,0,0,0], // 7
  [0,0,0,0,1,1,1,1,1,0,0,0,0], // 5
  [0,0,0,0,0,1,1,1,0,0,0,0,0], // 3
  [0,0,0,0,0,0,1,0,0,0,0,0,0], // 1
  // total: 4+10+11+13+13+13+11+9+7+5+3+1 = 100
];

const L2_COLORS = [
  0xff0000, // row 0  – red
  0xff1a44, // row 1  – red-pink
  0xff3366, // row 2  – deep pink
  0xff5599, // row 3  – hot pink
  0xff69b4, // row 4  – hot pink
  0xff88c8, // row 5  – medium pink
  0xffaad8, // row 6  – pink
  0xffc4e4, // row 7  – pale pink
  0xffd8ee, // row 8  – very pale pink
  0xffeaf5, // row 9  – near white
  0xfff5fb, // row 10 – near white
  0xffffff, // row 11 – white tip
];

// ── Level 3: 10×10 rectangle, top=dark blue → bottom=cyan/white ───────────
const L3_COLORS = [
  0x1a1aff, 0x2244ff,  // rows 0–1: deep blue
  0x0066ff, 0x0088ff,  // rows 2–3: blue
  0x00aaff, 0x00ccff,  // rows 4–5: sky blue
  0x00ddff, 0x44eeff,  // rows 6–7: cyan
  0x99f5ff, 0xffffff,  // rows 8–9: pale cyan / white
];

export const LEVELS = [
  {
    label: 'Level 1',
    scoop: { width: 65, height: 35 },
    cubes: rect(10, 10, 105, 140, (r) => L1_COLORS[r]),
  },
  {
    label: 'Level 2',
    scoop: { width: 65, height: 35 },
    // heart is 13*13=169px wide; center at (340-169)/2 = 85
    cubes: fromTemplate(HEART, 86, 80, (r) => L2_COLORS[r]),
  },
  {
    label: 'Level 3',
    scoop: { width: 55, height: 30 },
    cubes: rect(10, 10, 105, 140, (r) => L3_COLORS[r]),
  },
];
