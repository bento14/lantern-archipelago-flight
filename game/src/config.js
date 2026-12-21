// config.js — sortie definitions, palettes and flight constants.
// One job: every number the rest of the game tunes by lives here.

export const VIEW = { width: 1280, height: 800, focal: 900 };

export const FLIGHT = {
  rotateKnots: 65,        // lift-off speed on runway 36
  stallKnots: 52,         // clean stall; flaps lower it
  flapStallRelief: 9,
  maxKnots: 168,
  cruiseThrottle: 0.72,
  fuelBurnPerSecond: 0.16,
  gravitySink: 2.1,       // m/s of sink at cruise, power off
  thermalLift: 4.6,       // m/s inside a marked thermal column
  ringRadius: 34,         // metres, gold sky-ring
  cleanCentreRadius: 13,  // metres, dashed inner guide
  padRadius: 46,          // metres, cargo drop pad
};

export const RUNWAY = {
  name: "36",
  x: 0, z: -420,          // threshold of runway 36, heading north
  length: 720, width: 46,
  heading: 0,             // radians, 0 = north
};

// Four sorties, four different jobs: rings in calm dawn air, rings in a
// monsoon, rings at night over the lit festival town, and a sunset cargo
// run where parcels are dropped by parachute onto lit pads between rings.
export const SORTIES = [
  {
    id: "dawn",
    name: "Dawn Lantern Run",
    brief: "First light, a gentle sea breeze. Thread six gold rings, then land on runway 36.",
    rings: 6, pads: 0, fuel: 82, parSeconds: 300,
    windFromDeg: 300, windKnots: 6, gustKnots: 0,
    rain: 0, night: 0, fireworks: false,
    palette: {
      skyTop: "#3d5a8f", skyMid: "#c97e63", skyLow: "#f2b879",
      sea: "#1d5f73", seaDeep: "#123c52", sun: "#ffe9b8", sunY: 0.34,
      land: "#4d7c4a", landHigh: "#7fae5f", sand: "#e8cf9a",
      cloud: "rgba(255,236,214,0.85)", haze: "rgba(242,184,121,0.16)",
    },
  },
  {
    id: "monsoon",
    name: "Monsoon Parcel",
    brief: "Rain squalls and gusting crosswind. Six rings, less fuel, no dawdling.",
    rings: 6, pads: 0, fuel: 64, parSeconds: 300,
    windFromDeg: 250, windKnots: 17, gustKnots: 11,
    rain: 1, night: 0.25, fireworks: false,
    palette: {
      skyTop: "#33475e", skyMid: "#5d7488", skyLow: "#93a7ad",
      sea: "#24586b", seaDeep: "#16394a", sun: "#d8e2e2", sunY: 0.22,
      land: "#3f6b45", landHigh: "#64945c", sand: "#cdbb92",
      cloud: "rgba(196,210,216,0.9)", haze: "rgba(147,167,173,0.28)",
    },
  },
  {
    id: "midnight",
    name: "Midnight Festival Post",
    brief: "Stars, lit windows, fireworks over the harbour. Six rings, land by the PAPI.",
    rings: 6, pads: 0, fuel: 78, parSeconds: 315,
    windFromDeg: 40, windKnots: 8, gustKnots: 2,
    rain: 0, night: 1, fireworks: true,
    palette: {
      skyTop: "#060d24", skyMid: "#12244a", skyLow: "#27436e",
      sea: "#0d2c46", seaDeep: "#071c30", sun: "#f4f1de", sunY: 0.18,
      land: "#1e3d33", landHigh: "#2f5a44", sand: "#8d8266",
      cloud: "rgba(120,140,180,0.5)", haze: "rgba(39,67,110,0.2)",
    },
  },
  {
    id: "sunset",
    name: "Sunset Cargo Drop",
    brief: "Golden hour. Drop three parcels by parachute onto the lit pads, thread four rings, come home.",
    rings: 4, pads: 3, fuel: 74, parSeconds: 330,
    windFromDeg: 330, windKnots: 9, gustKnots: 3,
    rain: 0, night: 0.12, fireworks: false,
    palette: {
      skyTop: "#4a4a86", skyMid: "#c65d63", skyLow: "#f7a65c",
      sea: "#275f78", seaDeep: "#173f57", sun: "#ffd9a0", sunY: 0.4,
      land: "#55763f", landHigh: "#8aa854", sand: "#eecf96",
      cloud: "rgba(255,214,190,0.88)", haze: "rgba(247,166,92,0.18)",
    },
  },
];

export const CONTROLS_LINE =
  "W/S throttle · ↑/↓ pitch · A/D bank · G gear · F flaps · X drop parcel · " +
  "B/Space brake · C camera · M mouse-steer · P pause · R restart";

export function sortieById(id) {
  return SORTIES.find((s) => s.id === id) || SORTIES[0];
}
