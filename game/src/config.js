// Garuda Mail Run — tuning constants, the island route and the day's mail.
// One clear job: every number the rest of the game reads, in one place.

export const GAME_TITLE = 'GARUDA MAIL RUN';
export const GAME_SUBTITLE = 'Dawn Airmail Over the Archipelago · 1936';

// World scale: 1 unit = 1 metre. The archipelago spans ~90 km east-west.
export const WORLD = {
  width: 90000,
  depth: 60000,
  seaLevel: 0,
};

// The mail route. Each island has a short grass strip; the pilot picks the
// next destination at the planning table, so the order is a decision, not a rail.
// stripDx/stripDz move the strip off the island's centre — onto the flat
// coastal fringe, clear of the volcano cones — so a final approach comes in
// over the sea instead of over a crater wall. elevation matches the ground
// where the strip sits, so the strip is a pad, never a bowl or a mesa.
export const ISLANDS = [
  {
    id: 'priok', name: 'Tanjung Priok', short: 'PRIOK', kind: 'port',
    x: 6000, z: 30000, stripHeading: 90, stripLength: 900, stripWidth: 46,
    stripDx: 0, stripDz: 0,
    elevation: 55, landmark: 'harbour cranes and warehouses',
    blurb: 'Home strip. The mail sacks are stacked by the hangar.',
  },
  {
    id: 'krakatau', name: 'Krakatau', short: 'KRAKATAU', kind: 'volcano',
    x: 22000, z: 38000, stripHeading: 35, stripLength: 620, stripWidth: 40,
    stripDx: -1205, stripDz: -1720,
    elevation: 120, landmark: 'the smoking cone of Anak Krakatau',
    blurb: 'A black-sand strip in the shadow of the cone. Short and soft.',
  },
  {
    id: 'bromo', name: 'Bromo', short: 'BROMO', kind: 'volcano',
    x: 42000, z: 18000, stripHeading: 140, stripLength: 700, stripWidth: 42,
    stripDx: -2186, stripDz: 2604,
    elevation: 500, landmark: 'the Tengger caldera, ash-grey and wide',
    blurb: 'High and thin air. Come in slow or the strip runs out.',
  },
  {
    id: 'bali', name: 'Bali', short: 'BALI', kind: 'rice',
    x: 56000, z: 34000, stripHeading: 75, stripLength: 760, stripWidth: 44,
    stripDx: -2898, stripDz: -777,
    elevation: 160, landmark: 'terraced paddies catching the first sun',
    blurb: 'Paddies like green stairs. The strip is cut between them.',
  },
  {
    id: 'lombok', name: 'Lombok', short: 'LOMBOK', kind: 'beach',
    x: 70000, z: 22000, stripHeading: 10, stripLength: 640, stripWidth: 40,
    stripDx: -400, stripDz: -2265,
    elevation: 90, landmark: 'white sand and a turquoise lagoon',
    blurb: 'A coral-sand strip. Pretty, and shorter than it looks.',
  },
  {
    id: 'rajaampat', name: 'Raja Ampat', short: 'RAJA AMPAT', kind: 'islets',
    x: 84000, z: 42000, stripHeading: 115, stripLength: 580, stripWidth: 38,
    stripDx: -2447, stripDz: 1141,
    elevation: 70, landmark: 'mushroom islets rising out of jade water',
    blurb: 'The last sack. A coral strip between the mushroom islets.',
  },
];

// The day's mail: five sacks, each with a weight that moves the centre of
// gravity. Heavy = nose-heavy and sluggish; light = twitchy. The pilot
// chooses the order, so every load is a trade-off against fuel and weather.
export const MAIL_SACKS = [
  { id: 'm1', to: 'krakatau', kg: 42, label: 'Survey maps · 42 kg', urgent: false },
  { id: 'm2', to: 'bromo', kg: 68, label: 'Seed parcels · 68 kg', urgent: false },
  { id: 'm3', to: 'bali', kg: 25, label: 'Love letters · 25 kg', urgent: true },
  { id: 'm4', to: 'lombok', kg: 55, label: 'Medicine chest · 55 kg', urgent: true },
  { id: 'm5', to: 'rajaampat', kg: 80, label: 'Engine parts · 80 kg', urgent: false },
];

// Flight tuning for the old mail plane (a de Havilland-ish biplane with a
// radial engine and fixed gear). Speeds in m/s, altitudes in metres.
export const PLANE = {
  maxSpeed: 62,          // flat out, light, level flight
  cruiseSpeed: 48,
  stallSpeedBase: 19,    // clean stall; CG and flaps move it
  stallSpeedHeavy: 24,   // fully loaded, nose-heavy
  climbRate: 3.2,        // m/s at full throttle, light
  sinkRate: 2.6,
  turnRate: 0.42,        // rad/s at full bank
  maxBank: 0.9,          // radians
  pitchAuthority: 0.45,  // rad/s of pitch at neutral CG
  fuelCapacity: 100,     // litres in the tank
  fuelBurnCruise: 0.055, // litres per second at cruise throttle
  fuelBurnFull: 0.11,    // litres per second at full throttle
  gearSpeedMax: 40,      // touching down faster than this on a short strip hurts
  safeTouchdownSpeed: 26,
  maxLoadKg: 120,        // the hold simply cannot take more
};

// Monsoon weather: drifting cells that shove the plane and shake it.
export const WEATHER = {
  cellCount: 4,
  cellRadius: 5200,
  cellDrift: 260,        // m/s drift across the map
  cellWind: 14,          // m/s push inside a cell
  gust: 6,               // extra random shove
  // The monsoon front closes in over the morning: cells grow and drift faster.
  closingRate: 0.35,     // +35% strength by the end of the day
};

// Scoring.
export const SCORE = {
  deliveryBase: 100,
  urgentBonus: 50,
  softLandingBonus: 40,   // touchdown inside the safe band
  fuelBonusPerLitre: 2,   // fuel left at the end of the day
  timeBonusPerMinute: 5,  // finishing before the monsoon closes in
  crashPenalty: 0,
};

// Dawn: the sun rises through the morning; 0 = first light, 1 = full morning.
export const DAWN = {
  startTimeMinutes: 5 * 60 + 20, // 05:20
  dayLengthMinutes: 95,          // the mail must be done by ~06:55
  sunAzimuth: 95,                // rises in the east
};

export const COLOURS = {
  skyTopStart: '#2b3a6e',
  skyTopEnd: '#7fa8d8',
  skyHorizonStart: '#e8906a',
  skyHorizonEnd: '#f7cf8e',
  seaDeep: '#1d4e6b',
  seaShallow: '#3f8ea6',
  sand: '#e8d9a8',
  jungle: '#2e6b3a',
  jungleDark: '#1f4d2a',
  ash: '#8a8378',
  volcanoRock: '#5a4a42',
  runway: '#c9b48a',
  runwayEdge: '#f2ead2',
};
