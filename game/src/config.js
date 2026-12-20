// Lantern Archipelago — shared constants and the three sorties.
// One job: numbers and mission data. No drawing, no physics here.

export const WORLD = {
  seaLevel: 0,
  ceiling: 1400,          // metres; soft cap, the engine wheezes above it
  runwayHalfWidth: 22,    // metres either side of the centreline
  runwayHalfLength: 460,  // strip runs z = -460 .. +460 at x = 0
  runwayHeading: 0,       // runway 36: land heading north
  ringRadius: 46,         // gold sky-rings you thread
  cleanRadius: 17,        // dashed inner guide: thread this for combo
};

export const PLANE = {
  maxSpeed: 118,          // m/s at full throttle, level
  stallSpeed: 26,         // below this the nose drops and she mushes
  rotateSpeed: 34,        // liftoff speed on the strip
  maxBank: 1.05,          // radians
  maxPitch: 0.52,
  turnRate: 0.85,         // heading change per radian of bank, per second
  fuelCapacity: 100,
  fuelBurn: 0.55,         // per second at full throttle
};

// Each sortie: its own light, weather, ring course and cargo story.
// Ring positions are [x east, altitude, z north] in metres.
export const MISSIONS = [
  {
    id: "dawn",
    name: "Dawn Lantern Run",
    cargo: "12 paper lanterns for the harbour festival",
    brief: "Thread every gold ring over the waking islands, then put her down on runway 36.",
    timeOfDay: 0.30,      // 0 midnight .. 0.5 noon .. 1 midnight
    wind: { from: 300, knots: 6, gust: 3 },
    rain: 0,
    fog: 0.10,
    rings: [
      [0, 190, 1500], [900, 300, 1900], [1750, 340, 1100],
      [1800, 265, 250], [950, 230, -650], [380, 200, -950],
    ],
    parSeconds: 210,
  },
  {
    id: "monsoon",
    name: "Monsoon Parcel",
    cargo: "medicine crates for the lighthouse keepers",
    brief: "Gusts, rain squalls and a crosswind on final. Rings first, pride second, runway 36 last.",
    timeOfDay: 0.52,
    wind: { from: 250, knots: 17, gust: 11 },
    rain: 0.85,
    fog: 0.34,
    rings: [
      [-350, 220, 1650], [-1150, 335, 2150], [-2050, 525, 1250],
      [-1850, 305, 150], [-1050, 245, -650], [-380, 205, -1000],
    ],
    parSeconds: 240,
  },
  {
    id: "midnight",
    name: "Midnight Festival Post",
    cargo: "firework fuses, handle like eggs",
    brief: "A starlit archipelago, festival lights below, one lit runway. Bring the fuses home dry.",
    timeOfDay: 0.97,
    wind: { from: 80, knots: 9, gust: 5 },
    rain: 0,
    fog: 0.06,
    rings: [
      [300, 285, 1750], [1150, 435, 2300], [2050, 475, 1250],
      [1950, 365, 150], [1050, 300, -700], [420, 240, -1050],
    ],
    parSeconds: 225,
  },
];

// Palette stops keyed by timeOfDay; render.js lerps between neighbours.
export const SKY_STOPS = [
  { t: 0.00, top: [7, 12, 34], mid: [18, 30, 66], low: [38, 52, 92], sun: [220, 228, 255] },
  { t: 0.25, top: [42, 62, 118], mid: [214, 128, 92], low: [252, 196, 128], sun: [255, 190, 110] },
  { t: 0.50, top: [52, 116, 196], mid: [126, 184, 228], low: [206, 234, 246], sun: [255, 246, 214] },
  { t: 0.75, top: [48, 52, 110], mid: [222, 110, 84], low: [250, 176, 108], sun: [255, 160, 92] },
  { t: 1.00, top: [7, 12, 34], mid: [18, 30, 66], low: [38, 52, 92], sun: [220, 228, 255] },
];

export const CONTROLS = [
  ["W / S", "throttle"],
  ["↑ / ↓", "pitch"],
  ["A / D", "bank"],
  ["G", "gear"],
  ["F", "flaps"],
  ["B / Space", "brake"],
  ["C", "chase / cockpit"],
  ["M", "mouse steer"],
  ["P", "pause"],
  ["R", "restart"],
];

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function headingDeg(rad) {
  const d = ((rad * 180) / Math.PI) % 360;
  return (d + 360) % 360;
}

export function compassName(deg) {
  const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return names[Math.round(deg / 45) % 8];
}
