// ============================================================================
// rogue-ts: Core Types, Constants, Enums, Interfaces, and Data Tables
// A faithful TypeScript port of the classic C Rogue game
// ============================================================================

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const MAXROOMS = 9;
export const MAXTHINGS = 9;
export const MAXOBJ = 9;
export const MAXPACK = 23;
export const MAXTRAPS = 10;
export const AMULETLEVEL = 26;
export const NUMLINES = 24;
export const NUMCOLS = 80;
export const STATLINE = 23;
export const HEALTIME = 30;
export const HUHDURATION = 20;
export const HUNGERTIME = 1300;
export const MORETIME = 150;
export const STOMACHSIZE = 2000;
export const STARVETIME = 850;
export const LAMPDIST = 3;
export const BOLT_LENGTH = 6;
export const WANDERTIME = 70;
export const BEARTIME = 3;
export const SLEEPTIME = 5;
export const HOLDTIME = 2;

// Map dimensions for the places array (matches C INDEX macro: (x<<5)+y)
// x ranges 0..79, y ranges 0..31, so we need 80*32 = 2560 entries
export const MAXLINES = 32;
export const PLACES_SIZE = NUMCOLS * MAXLINES;

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export enum TileChar {
  PASSAGE = "#",
  DOOR = "+",
  FLOOR = ".",
  PLAYER = "@",
  TRAP = "^",
  STAIRS = "%",
  GOLD = "*",
  POTION = "!",
  SCROLL = "?",
  FOOD = ":",
  WEAPON = ")",
  ARMOR = "]",
  AMULET = ",",
  RING = "=",
  STICK = "/",
  WALL_V = "|",
  WALL_H = "-",
  SPACE = " ",
}

export enum RoomFlag {
  ISDARK = 0x01,
  ISGONE = 0x02,
  ISMAZE = 0x04,
}

export enum ObjFlag {
  ISCURSED = 0x01,
  ISKNOW = 0x02,
  ISMISL = 0x04,
  ISMANY = 0x08,
  ISFOUND = 0x10,
  ISPROT = 0x20,
}

export enum CreatureFlag {
  CANHUH = 0x0001,
  CANSEE = 0x0002,
  ISBLIND = 0x0004,
  ISCANC = 0x0008,
  ISLEVIT = 0x0008,
  ISFOUND = 0x0010,
  ISGREED = 0x0020,
  ISHASTE = 0x0040,
  ISTARGET = 0x0080,
  ISHELD = 0x0100,
  ISHUH = 0x0200,
  ISINVIS = 0x0400,
  ISMEAN = 0x0800,
  ISHALU = 0x0800,
  ISREGEN = 0x1000,
  ISRUN = 0x2000,
  SEEMONST = 0x4000,
  ISFLY = 0x4000,
  ISSLOW = 0x8000,
}

export enum TrapType {
  DOOR = 0,
  ARROW = 1,
  SLEEP = 2,
  BEAR = 3,
  TELEP = 4,
  DART = 5,
  RUST = 6,
  MYST = 7,
}

export enum PotionType {
  CONFUSE = 0,
  LSD = 1,
  POISON = 2,
  STRENGTH = 3,
  SEEINVIS = 4,
  HEALING = 5,
  MFIND = 6,
  TFIND = 7,
  RAISE = 8,
  XHEAL = 9,
  HASTE = 10,
  RESTORE = 11,
  BLIND = 12,
  LEVIT = 13,
}

export enum ScrollType {
  CONFUSE = 0,
  MAP = 1,
  HOLD = 2,
  SLEEP = 3,
  ENCHARM = 4,
  IDENT = 5,
  SCARE = 6,
  FDET = 7,
  TELEP = 8,
  ENCH = 9,
  CREATE = 10,
  REMOVE = 11,
  AGGR = 12,
  NOP = 13,
  GENOCIDE = 14,
  DCURSE = 15,
  CURING = 16,
  PROTECT = 17,
}

export enum WeaponType {
  MACE = 0,
  SWORD = 1,
  BOW = 2,
  ARROW = 3,
  DAGGER = 4,
  TWOSWORD = 5,
  DART = 6,
  SHIRAKEN = 7,
  SPEAR = 8,
  FLAME = 9,
}

export enum ArmorType {
  LEATHER = 0,
  RING_MAIL = 1,
  STUDDED_LEATHER = 2,
  SCALE_MAIL = 3,
  CHAIN_MAIL = 4,
  SPLINT_MAIL = 5,
  BANDED_MAIL = 6,
  PLATE_MAIL = 7,
}

export enum RingType {
  PROTECT = 0,
  ADDSTR = 1,
  SUSTSTR = 2,
  SEARCH = 3,
  SEEINVIS = 4,
  NOP = 5,
  AGGR = 6,
  ADDHIT = 7,
  ADDDAM = 8,
  REGEN = 9,
  DIGEST = 10,
  TELEPORT = 11,
  STEALTH = 12,
  SUSTARM = 13,
}

export enum StickType {
  LIGHT = 0,
  INVIS = 1,
  BOLT = 2,
  HIT = 3,
  MISS = 4,
  HASTE_MONSTER = 5,
  SLOW_MONSTER = 6,
  DRAIN = 7,
  NOP = 8,
  TELAWAY = 9,
  TELTO = 10,
  CANCEL = 11,
  POLYMORPH = 12,
  NOTHING = 13,
}

export enum HungerState {
  SATISFIED = 0,
  HUNGRY = 1,
  WEAK = 2,
  FAINT = 3,
}

// Map flags (stored in the flags field of MapCell)
export enum MapFlag {
  F_PASS = 0x80,
  F_SEEN = 0x40,
  F_DROPPED = 0x20,
  F_LOCKED = 0x20,
  F_REAL = 0x10,
  F_PNUM = 0x0f,
  F_TMASK = 0x07,
}

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

export interface Coord {
  x: number;
  y: number;
}

export interface Stats {
  str: number;
  exp: number;
  lvl: number;
  arm: number;
  hpt: number;
  dmg: string;
  maxhp: number;
}

export interface Room {
  pos: Coord; // upper-left corner
  max: Coord; // size (width, height)
  gold: Coord; // where the gold is
  goldval: number;
  flags: number;
  nexits: number;
  exits: Coord[];
}

export interface MapCell {
  ch: string;
  flags: number;
  monst: Creature | null;
}

export interface Creature {
  pos: Coord;
  turn: boolean;
  type: string;
  disguise: string;
  oldch: string;
  dest: Coord | null;
  flags: number;
  stats: Stats;
  room: Room | null;
  pack: Item[];
}

export interface Item {
  type: string;
  pos: Coord;
  text: string;
  launch: number;
  packch: string;
  damage: string;
  hurldmg: string;
  count: number;
  which: number;
  hplus: number;
  dplus: number;
  arm: number;
  flags: number;
  group: number;
  label: string;
}

export interface MonsterDef {
  name: string;
  carry: number;
  flags: number;
  stats: Stats;
}

export interface ObjInfo {
  name: string;
  prob: number;
  worth: number;
  guess: string;
  know: boolean;
}

export interface DelayedAction {
  type: number;
  func: (() => void) | null;
  arg: number;
  time: number;
}

// ---------------------------------------------------------------------------
// Utility Functions
// ---------------------------------------------------------------------------

/** Seedable PRNG state */
let _seed: number = Date.now();
let _initialSeed: number = _seed;

/** Mulberry32 seeded PRNG - returns a float in [0, 1) */
function mulberry32(): number {
  let t = (_seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Set the RNG seed */
export function setSeed(seed: number): void {
  _seed = seed;
  _initialSeed = seed;
}

/** Get the initial seed that was set (for display/sharing) */
export function getSeed(): number {
  return _initialSeed;
}

/** Returns a random integer in [0, range) */
export function rnd(range: number): number {
  if (range <= 0) return 0;
  return Math.floor(mulberry32() * range);
}

/** Roll n dice of s sides and sum the results */
export function roll(n: number, s: number): number {
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += rnd(s) + 1;
  }
  return total;
}

/** Returns a random value between n*3/4 and n*5/4 */
export function spread(n: number): number {
  return Math.floor((n * 3) / 4) + rnd(Math.floor(n / 2));
}

// ---------------------------------------------------------------------------
// Map Index Helpers (matches C INDEX macro: (x << 5) + y)
// ---------------------------------------------------------------------------

/** Convert (y, x) to a flat array index. Uses C's INDEX macro: (x<<5)+y */
export function index(y: number, x: number): number {
  return (x << 5) + y;
}

/** Get the character at map position (y, x) */
export function chat(state: GameState, y: number, x: number): string {
  return state.places[index(y, x)].ch;
}

/** Get the flags at map position (y, x) */
export function flat(state: GameState, y: number, x: number): number {
  return state.places[index(y, x)].flags;
}

/** Get the monster at map position (y, x) */
export function moat(state: GameState, y: number, x: number): Creature | null {
  return state.places[index(y, x)].monst;
}

// ---------------------------------------------------------------------------
// Data Tables
// ---------------------------------------------------------------------------

// Monster definitions A-Z (index 0 = 'A' aquator, index 25 = 'Z' nothing)
// Matches the C source: monsters[] array
// Stats: { str, exp, lvl, arm, hpt, dmg, maxhp }
export const MONSTERS: MonsterDef[] = [
  // A - Aquator
  {
    name: "aquator",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: {
      str: 10,
      exp: 20,
      lvl: 5,
      arm: 2,
      hpt: 0,
      dmg: "0x0/0x0",
      maxhp: 0,
    },
  },
  // B - Bat
  {
    name: "bat",
    carry: 0,
    flags: CreatureFlag.ISFLY,
    stats: { str: 10, exp: 1, lvl: 1, arm: 3, hpt: 0, dmg: "1x2", maxhp: 0 },
  },
  // C - Centaur
  {
    name: "centaur",
    carry: 15,
    flags: 0,
    stats: {
      str: 10,
      exp: 17,
      lvl: 4,
      arm: 4,
      hpt: 0,
      dmg: "1x2/1x5/1x5",
      maxhp: 0,
    },
  },
  // D - Dragon
  {
    name: "dragon",
    carry: 100,
    flags: CreatureFlag.ISMEAN,
    stats: {
      str: 10,
      exp: 5000,
      lvl: 10,
      arm: -1,
      hpt: 0,
      dmg: "1x8/1x8/3x10",
      maxhp: 0,
    },
  },
  // E - Emu (floating eye)
  {
    name: "emu",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: { str: 10, exp: 2, lvl: 1, arm: 7, hpt: 0, dmg: "1x2", maxhp: 0 },
  },
  // F - Venus flytrap
  {
    name: "venus flytrap",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: { str: 10, exp: 80, lvl: 8, arm: 3, hpt: 0, dmg: "0x0", maxhp: 0 },
  },
  // G - Griffin
  {
    name: "griffin",
    carry: 20,
    flags: CreatureFlag.ISMEAN | CreatureFlag.ISFLY | CreatureFlag.ISREGEN,
    stats: {
      str: 10,
      exp: 2000,
      lvl: 13,
      arm: 2,
      hpt: 0,
      dmg: "4x3/3x5",
      maxhp: 0,
    },
  },
  // H - Hobgoblin
  {
    name: "hobgoblin",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: { str: 10, exp: 3, lvl: 1, arm: 5, hpt: 0, dmg: "1x8", maxhp: 0 },
  },
  // I - Ice monster
  {
    name: "ice monster",
    carry: 0,
    flags: 0,
    stats: { str: 10, exp: 5, lvl: 1, arm: 9, hpt: 0, dmg: "0x0", maxhp: 0 },
  },
  // J - Jabberwock
  {
    name: "jabberwock",
    carry: 70,
    flags: 0,
    stats: {
      str: 10,
      exp: 3000,
      lvl: 15,
      arm: 6,
      hpt: 0,
      dmg: "2x12/2x4",
      maxhp: 0,
    },
  },
  // K - Kestrel
  {
    name: "kestrel",
    carry: 0,
    flags: CreatureFlag.ISMEAN | CreatureFlag.ISFLY,
    stats: { str: 10, exp: 1, lvl: 1, arm: 7, hpt: 0, dmg: "1x4", maxhp: 0 },
  },
  // L - Leprechaun
  {
    name: "leprechaun",
    carry: 0,
    flags: 0,
    stats: { str: 10, exp: 10, lvl: 3, arm: 8, hpt: 0, dmg: "1x1", maxhp: 0 },
  },
  // M - Medusa
  {
    name: "medusa",
    carry: 40,
    flags: CreatureFlag.ISMEAN,
    stats: {
      str: 10,
      exp: 200,
      lvl: 8,
      arm: 2,
      hpt: 0,
      dmg: "3x4/3x4/2x5",
      maxhp: 0,
    },
  },
  // N - Nymph
  {
    name: "nymph",
    carry: 100,
    flags: 0,
    stats: { str: 10, exp: 37, lvl: 3, arm: 9, hpt: 0, dmg: "0x0", maxhp: 0 },
  },
  // O - Orc
  {
    name: "orc",
    carry: 15,
    flags: CreatureFlag.ISGREED,
    stats: { str: 10, exp: 5, lvl: 1, arm: 6, hpt: 0, dmg: "1x8", maxhp: 0 },
  },
  // P - Phantom
  {
    name: "phantom",
    carry: 0,
    flags: CreatureFlag.ISINVIS,
    stats: { str: 10, exp: 120, lvl: 8, arm: 3, hpt: 0, dmg: "4x4", maxhp: 0 },
  },
  // Q - Quagga
  {
    name: "quagga",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: {
      str: 10,
      exp: 15,
      lvl: 3,
      arm: 3,
      hpt: 0,
      dmg: "1x5/1x5",
      maxhp: 0,
    },
  },
  // R - Rattlesnake
  {
    name: "rattlesnake",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: { str: 10, exp: 9, lvl: 2, arm: 3, hpt: 0, dmg: "1x6", maxhp: 0 },
  },
  // S - Snake
  {
    name: "snake",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: { str: 10, exp: 2, lvl: 1, arm: 5, hpt: 0, dmg: "1x3", maxhp: 0 },
  },
  // T - Troll
  {
    name: "troll",
    carry: 50,
    flags: CreatureFlag.ISREGEN | CreatureFlag.ISMEAN,
    stats: {
      str: 10,
      exp: 120,
      lvl: 6,
      arm: 4,
      hpt: 0,
      dmg: "1x8/1x8/2x6",
      maxhp: 0,
    },
  },
  // U - Ur-vile (black unicorn)
  {
    name: "ur-vile",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: {
      str: 10,
      exp: 190,
      lvl: 7,
      arm: -2,
      hpt: 0,
      dmg: "1x9/1x9/2x9",
      maxhp: 0,
    },
  },
  // V - Vampire
  {
    name: "vampire",
    carry: 20,
    flags: CreatureFlag.ISREGEN | CreatureFlag.ISMEAN,
    stats: { str: 10, exp: 350, lvl: 8, arm: 1, hpt: 0, dmg: "1x10", maxhp: 0 },
  },
  // W - Wraith
  {
    name: "wraith",
    carry: 0,
    flags: 0,
    stats: { str: 10, exp: 55, lvl: 5, arm: 4, hpt: 0, dmg: "1x6", maxhp: 0 },
  },
  // X - Xeroc
  {
    name: "xeroc",
    carry: 30,
    flags: 0,
    stats: { str: 10, exp: 100, lvl: 7, arm: 7, hpt: 0, dmg: "4x4", maxhp: 0 },
  },
  // Y - Yeti
  {
    name: "yeti",
    carry: 30,
    flags: 0,
    stats: {
      str: 10,
      exp: 50,
      lvl: 4,
      arm: 6,
      hpt: 0,
      dmg: "1x6/1x6",
      maxhp: 0,
    },
  },
  // Z - Zombie
  {
    name: "zombie",
    carry: 0,
    flags: CreatureFlag.ISMEAN,
    stats: { str: 10, exp: 6, lvl: 2, arm: 8, hpt: 0, dmg: "1x8", maxhp: 0 },
  },
];

// Armor class values (index matches ArmorType)
export const ARMOR_CLASS: number[] = [8, 7, 7, 6, 5, 4, 4, 3];

// Armor info
export const ARMOR_INFO: ObjInfo[] = [
  { name: "leather armor", prob: 20, worth: 20, guess: "", know: false },
  { name: "ring mail", prob: 35, worth: 25, guess: "", know: false },
  {
    name: "studded leather armor",
    prob: 50,
    worth: 30,
    guess: "",
    know: false,
  },
  { name: "scale mail", prob: 63, worth: 40, guess: "", know: false },
  { name: "chain mail", prob: 75, worth: 75, guess: "", know: false },
  { name: "splint mail", prob: 85, worth: 80, guess: "", know: false },
  { name: "banded mail", prob: 95, worth: 90, guess: "", know: false },
  { name: "plate mail", prob: 100, worth: 150, guess: "", know: false },
];

// Potion info
export const POTION_INFO: ObjInfo[] = [
  { name: "confusion", prob: 7, worth: 5, guess: "", know: false },
  { name: "hallucination", prob: 15, worth: 5, guess: "", know: false },
  { name: "poison", prob: 20, worth: 5, guess: "", know: false },
  { name: "gain strength", prob: 35, worth: 150, guess: "", know: false },
  { name: "see invisible", prob: 42, worth: 100, guess: "", know: false },
  { name: "healing", prob: 52, worth: 130, guess: "", know: false },
  { name: "monster detection", prob: 57, worth: 130, guess: "", know: false },
  { name: "magic detection", prob: 67, worth: 105, guess: "", know: false },
  { name: "raise level", prob: 72, worth: 250, guess: "", know: false },
  { name: "extra healing", prob: 77, worth: 200, guess: "", know: false },
  { name: "haste self", prob: 85, worth: 5, guess: "", know: false },
  { name: "restore strength", prob: 92, worth: 130, guess: "", know: false },
  { name: "blindness", prob: 96, worth: 5, guess: "", know: false },
  { name: "levitation", prob: 100, worth: 150, guess: "", know: false },
];

// Scroll info
export const SCROLL_INFO: ObjInfo[] = [
  { name: "monster confusion", prob: 7, worth: 140, guess: "", know: false },
  { name: "magic mapping", prob: 14, worth: 150, guess: "", know: false },
  { name: "hold monster", prob: 21, worth: 180, guess: "", know: false },
  { name: "sleep", prob: 28, worth: 5, guess: "", know: false },
  { name: "enchant armor", prob: 35, worth: 160, guess: "", know: false },
  { name: "identify", prob: 46, worth: 100, guess: "", know: false },
  { name: "scare monster", prob: 51, worth: 200, guess: "", know: false },
  { name: "food detection", prob: 56, worth: 60, guess: "", know: false },
  { name: "teleportation", prob: 63, worth: 165, guess: "", know: false },
  { name: "enchant weapon", prob: 70, worth: 150, guess: "", know: false },
  { name: "create monster", prob: 75, worth: 75, guess: "", know: false },
  { name: "remove curse", prob: 80, worth: 105, guess: "", know: false },
  { name: "aggravate monsters", prob: 85, worth: 20, guess: "", know: false },
  { name: "blank paper", prob: 90, worth: 5, guess: "", know: false },
  { name: "genocide", prob: 93, worth: 300, guess: "", know: false },
  { name: "darkness", prob: 96, worth: 5, guess: "", know: false },
  { name: "curing", prob: 98, worth: 160, guess: "", know: false },
  { name: "protect armor", prob: 100, worth: 250, guess: "", know: false },
];

// Ring info
export const RING_INFO: ObjInfo[] = [
  { name: "protection", prob: 9, worth: 400, guess: "", know: false },
  { name: "add strength", prob: 18, worth: 400, guess: "", know: false },
  { name: "sustain strength", prob: 27, worth: 280, guess: "", know: false },
  { name: "searching", prob: 36, worth: 420, guess: "", know: false },
  { name: "see invisible", prob: 45, worth: 310, guess: "", know: false },
  { name: "nothing", prob: 50, worth: 10, guess: "", know: false },
  { name: "aggravate monster", prob: 60, worth: 10, guess: "", know: false },
  { name: "adornment", prob: 70, worth: 10, guess: "", know: false },
  { name: "add damage", prob: 80, worth: 400, guess: "", know: false },
  { name: "regeneration", prob: 85, worth: 460, guess: "", know: false },
  { name: "slow digestion", prob: 90, worth: 240, guess: "", know: false },
  { name: "teleportation", prob: 93, worth: 30, guess: "", know: false },
  { name: "stealth", prob: 97, worth: 470, guess: "", know: false },
  { name: "maintain armor", prob: 100, worth: 380, guess: "", know: false },
];

// Weapon info
export const WEAPON_INFO: ObjInfo[] = [
  { name: "mace", prob: 11, worth: 8, guess: "", know: false },
  { name: "long sword", prob: 23, worth: 15, guess: "", know: false },
  { name: "short bow", prob: 34, worth: 15, guess: "", know: false },
  { name: "arrow", prob: 45, worth: 1, guess: "", know: false },
  { name: "dagger", prob: 56, worth: 3, guess: "", know: false },
  { name: "two handed sword", prob: 67, worth: 75, guess: "", know: false },
  { name: "dart", prob: 78, worth: 2, guess: "", know: false },
  { name: "shuriken", prob: 89, worth: 5, guess: "", know: false },
  { name: "spear", prob: 95, worth: 5, guess: "", know: false },
  { name: "flame", prob: 100, worth: 0, guess: "", know: false },
];

// Stick (wand/staff) info
export const STICK_INFO: ObjInfo[] = [
  { name: "light", prob: 12, worth: 250, guess: "", know: false },
  { name: "invisibility", prob: 18, worth: 5, guess: "", know: false },
  { name: "lightning", prob: 24, worth: 330, guess: "", know: false },
  { name: "striking", prob: 33, worth: 75, guess: "", know: false },
  { name: "teleport away", prob: 43, worth: 340, guess: "", know: false },
  { name: "haste monster", prob: 53, worth: 5, guess: "", know: false },
  { name: "slow monster", prob: 63, worth: 350, guess: "", know: false },
  { name: "drain life", prob: 70, worth: 300, guess: "", know: false },
  { name: "nothing", prob: 75, worth: 5, guess: "", know: false },
  { name: "teleport to", prob: 80, worth: 50, guess: "", know: false },
  { name: "cancellation", prob: 86, worth: 280, guess: "", know: false },
  { name: "polymorph", prob: 92, worth: 310, guess: "", know: false },
  { name: "magic missile", prob: 97, worth: 170, guess: "", know: false },
  { name: "do nothing", prob: 100, worth: 5, guess: "", know: false },
];

// Weapon melee damage strings (index matches WeaponType)
export const WEAPON_DAMAGE: string[] = [
  "2x4", // mace
  "3x4", // long sword
  "1x1", // bow
  "1x1", // arrow
  "1x6", // dagger
  "4x4", // two handed sword
  "1x1", // dart
  "1x2", // shuriken
  "2x3", // spear
  "0x0", // flame (special)
];

// Weapon thrown/hurled damage strings
export const WEAPON_HURL: string[] = [
  "1x3", // mace
  "1x2", // long sword
  "1x1", // bow
  "2x3", // arrow
  "1x4", // dagger
  "1x2", // two handed sword
  "1x3", // dart
  "2x4", // shuriken
  "1x6", // spear
  "0x0", // flame (special)
];

// Probability table for what type of thing to generate
// Entries: potion, scroll, food, weapon, armor, ring, stick
// Cumulative probabilities
export const THINGS_PROB: number[] = [26, 36, 46, 53, 60, 64, 68];

// Experience level thresholds (index = level - 1)
export const E_LEVELS: number[] = [
  10, // level 2
  20, // level 3
  40, // level 4
  80, // level 5
  160, // level 6
  320, // level 7
  640, // level 8
  1300, // level 9
  2600, // level 10
  5200, // level 11
  13000, // level 12
  26000, // level 13
  50000, // level 14
  100000, // level 15
  200000, // level 16
  400000, // level 17
  800000, // level 18
  2000000, // level 19
  4000000, // level 20
  8000000, // level 21
];

// Trap name strings
export const TRAP_NAMES: string[] = [
  "a trapdoor",
  "an arrow trap",
  "a sleeping gas trap",
  "a bear trap",
  "a teleport trap",
  "a dart trap",
  "a rust trap",
  "a mysterious trap",
];

// ---------------------------------------------------------------------------
// Random name/color tables for identification scrambling
// ---------------------------------------------------------------------------

const RAINBOW: string[] = [
  "amber",
  "aquamarine",
  "black",
  "blue",
  "brown",
  "clear",
  "crimson",
  "cyan",
  "ecru",
  "gold",
  "green",
  "grey",
  "magenta",
  "orange",
  "pink",
  "plaid",
  "purple",
  "red",
  "silver",
  "tan",
  "tangerine",
  "topaz",
  "turquoise",
  "vermilion",
  "violet",
  "white",
  "yellow",
];

const STONES: string[] = [
  "agate",
  "alexandrite",
  "amethyst",
  "carnelian",
  "diamond",
  "emerald",
  "germanium",
  "granite",
  "garnet",
  "jade",
  "kryptonite",
  "lapis lazuli",
  "moonstone",
  "obsidian",
  "onyx",
  "opal",
  "pearl",
  "peridot",
  "ruby",
  "sapphire",
  "stibite",
  "tiger eye",
  "topaz",
  "turquoise",
  "taite",
  "zircon",
];

const WOOD: string[] = [
  "avocado wood",
  "balsa",
  "bamboo",
  "banyan",
  "birch",
  "cedar",
  "cherry",
  "cinnabar",
  "cypress",
  "dogwood",
  "driftwood",
  "ebony",
  "elm",
  "eucalyptus",
  "fall",
  "hemlock",
  "holly",
  "ironwood",
  "kukui wood",
  "mahogany",
  "manzanita",
  "maple",
  "oaken",
  "persimmon wood",
  "pecan",
  "pine",
  "poplar",
  "redwood",
  "rosewood",
  "spruce",
  "teak",
  "walnut",
  "zebrawood",
];

const METAL: string[] = [
  "aluminum",
  "beryllium",
  "bone",
  "brass",
  "bronze",
  "copper",
  "electrum",
  "gold",
  "iron",
  "lead",
  "magnesium",
  "mercury",
  "nickel",
  "pewter",
  "platinum",
  "steel",
  "silver",
  "silicon",
  "tin",
  "titanium",
  "tungsten",
  "zinc",
];

// Syllables for generating scroll names
const SYLLABLES: string[] = [
  "blech",
  "foo",
  "barf",
  "rech",
  "bar",
  "blech",
  "quo",
  "bloto",
  "oh",
  "caca",
  "blech",
  "strstrstr",
  "snarf",
  "barf",
  "narf",
  "zap",
  "bedop",
  "ba",
  "moo",
  "mung",
  "sna",
  "fubar",
  "blech",
  "gargle",
  "blah",
];

/** Shuffle an array in place using Fisher-Yates */
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Generate random potion colors (shuffled rainbow) */
function initPotionColors(): string[] {
  const colors = [...RAINBOW];
  shuffle(colors);
  return colors.slice(0, POTION_INFO.length);
}

/** Generate random scroll names from syllables */
function initScrollNames(): string[] {
  const names: string[] = [];
  for (let i = 0; i < SCROLL_INFO.length; i++) {
    const nsyl = rnd(3) + 2; // 2-4 syllables
    let name = "";
    for (let j = 0; j < nsyl; j++) {
      if (j > 0) name += " ";
      name += SYLLABLES[rnd(SYLLABLES.length)];
    }
    names.push(name);
  }
  return names;
}

/** Generate random ring stones (shuffled stones) */
function initRingStones(): string[] {
  const stones = [...STONES];
  shuffle(stones);
  return stones.slice(0, RING_INFO.length);
}

/** Generate random stick materials and types */
function initStickMaterials(): { materials: string[]; types: string[] } {
  const wood = [...WOOD];
  const metal = [...METAL];
  shuffle(wood);
  shuffle(metal);

  const materials: string[] = [];
  const types: string[] = [];

  for (let i = 0; i < STICK_INFO.length; i++) {
    if (rnd(2) === 0) {
      // wand (metal)
      materials.push(metal[i % metal.length]);
      types.push("wand");
    } else {
      // staff (wood)
      materials.push(wood[i % wood.length]);
      types.push("staff");
    }
  }
  return { materials, types };
}

// ---------------------------------------------------------------------------
// GameState
// ---------------------------------------------------------------------------

export interface GameState {
  player: Creature;
  level: number;
  maxLevel: number;
  purse: number;
  places: MapCell[];
  rooms: Room[];
  passages: Room[];
  mlist: Creature[];
  lvlObj: Item[];
  curWeapon: Item | null;
  curArmor: Item | null;
  curRing: (Item | null)[];
  ntraps: number;
  foodLeft: number;
  hungryState: HungerState;
  amulet: boolean;
  running: boolean;
  after: boolean;
  playing: boolean;
  stairs: Coord;
  oldpos: Coord;
  noCommand: number;
  noMove: number;
  quiet: number;
  count: number;
  hasHit: boolean;
  inpack: number;
  noFood: number;
  messages: string[];
  mpos: number;
  daemons: DelayedAction[];
  potionColors: string[];
  scrollNames: string[];
  ringStones: string[];
  stickMaterials: string[];
  stickTypes: string[];
  packUsed: boolean[];
  terse: boolean;
  doorStop: boolean;
  // item identification (mutable copies)
  potionInfo: ObjInfo[];
  scrollInfo: ObjInfo[];
  ringInfo: ObjInfo[];
  stickInfo: ObjInfo[];
  armorInfo: ObjInfo[];
  weaponInfo: ObjInfo[];
}

/** Deep-copy an ObjInfo array so each game has its own mutable state */
function copyObjInfoArray(arr: ObjInfo[]): ObjInfo[] {
  return arr.map((o) => ({ ...o }));
}

/** Create the initial game state */
export function createInitialState(): GameState {
  // Build the places array
  const places: MapCell[] = new Array(PLACES_SIZE);
  for (let i = 0; i < PLACES_SIZE; i++) {
    places[i] = { ch: TileChar.SPACE, flags: 0, monst: null };
  }

  // Initialize identification scrambling
  const potionColors = initPotionColors();
  const scrollNames = initScrollNames();
  const ringStones = initRingStones();
  const { materials: stickMaterials, types: stickTypes } = initStickMaterials();

  // Pack letter tracking (a-z = 26 slots)
  const packUsed: boolean[] = new Array(26).fill(false);

  // Create rooms array
  const rooms: Room[] = [];
  for (let i = 0; i < MAXROOMS; i++) {
    rooms.push({
      pos: { x: 0, y: 0 },
      max: { x: 0, y: 0 },
      gold: { x: 0, y: 0 },
      goldval: 0,
      flags: 0,
      nexits: 0,
      exits: [],
    });
  }

  // Create passages array (used for corridor "rooms")
  const passages: Room[] = [];
  for (let i = 0; i < MAXROOMS; i++) {
    passages.push({
      pos: { x: 0, y: 0 },
      max: { x: 0, y: 0 },
      gold: { x: 0, y: 0 },
      goldval: 0,
      flags: RoomFlag.ISGONE,
      nexits: 0,
      exits: [],
    });
  }

  // Create the player
  const player: Creature = {
    pos: { x: 0, y: 0 },
    turn: true,
    type: TileChar.PLAYER,
    disguise: TileChar.PLAYER,
    oldch: TileChar.SPACE,
    dest: null,
    flags: CreatureFlag.CANSEE,
    stats: {
      str: 16,
      exp: 0,
      lvl: 1,
      arm: 10,
      hpt: 12,
      dmg: "1x4",
      maxhp: 12,
    },
    room: null,
    pack: [],
  };

  // Give the player starting equipment: mace + ring mail + some food
  const startMace: Item = {
    type: TileChar.WEAPON,
    pos: { x: 0, y: 0 },
    text: "",
    launch: -1,
    packch: "a",
    damage: WEAPON_DAMAGE[WeaponType.MACE],
    hurldmg: WEAPON_HURL[WeaponType.MACE],
    count: 1,
    which: WeaponType.MACE,
    hplus: 1,
    dplus: 1,
    arm: 0,
    flags: ObjFlag.ISKNOW,
    group: 0,
    label: "",
  };

  const startArmor: Item = {
    type: TileChar.ARMOR,
    pos: { x: 0, y: 0 },
    text: "",
    launch: -1,
    packch: "b",
    damage: "",
    hurldmg: "",
    count: 1,
    which: ArmorType.RING_MAIL,
    hplus: 0,
    dplus: 0,
    arm: ARMOR_CLASS[ArmorType.RING_MAIL] - 1, // +1 ring mail
    flags: ObjFlag.ISKNOW,
    group: 0,
    label: "",
  };

  const startBow: Item = {
    type: TileChar.WEAPON,
    pos: { x: 0, y: 0 },
    text: "",
    launch: -1,
    packch: "c",
    damage: WEAPON_DAMAGE[WeaponType.BOW],
    hurldmg: WEAPON_HURL[WeaponType.BOW],
    count: 1,
    which: WeaponType.BOW,
    hplus: 1,
    dplus: 0,
    arm: 0,
    flags: ObjFlag.ISKNOW,
    group: 0,
    label: "",
  };

  const startArrows: Item = {
    type: TileChar.WEAPON,
    pos: { x: 0, y: 0 },
    text: "",
    launch: WeaponType.BOW,
    packch: "d",
    damage: WEAPON_DAMAGE[WeaponType.ARROW],
    hurldmg: WEAPON_HURL[WeaponType.ARROW],
    count: 25,
    which: WeaponType.ARROW,
    hplus: 0,
    dplus: 0,
    arm: 0,
    flags: ObjFlag.ISKNOW | ObjFlag.ISMANY,
    group: 1,
    label: "",
  };

  const startFood: Item = {
    type: TileChar.FOOD,
    pos: { x: 0, y: 0 },
    text: "",
    launch: -1,
    packch: "e",
    damage: "",
    hurldmg: "",
    count: 1,
    which: 0,
    hplus: 0,
    dplus: 0,
    arm: 0,
    flags: 0,
    group: 0,
    label: "",
  };

  packUsed[0] = true; // a
  packUsed[1] = true; // b
  packUsed[2] = true; // c
  packUsed[3] = true; // d
  packUsed[4] = true; // e

  player.pack = [startMace, startArmor, startBow, startArrows, startFood];

  const state: GameState = {
    player,
    level: 0,
    maxLevel: 0,
    purse: 0,
    places,
    rooms,
    passages,
    mlist: [],
    lvlObj: [],
    curWeapon: startMace,
    curArmor: startArmor,
    curRing: [null, null],
    ntraps: 0,
    foodLeft: HUNGERTIME,
    hungryState: HungerState.SATISFIED,
    amulet: false,
    running: false,
    after: false,
    playing: true,
    stairs: { x: 0, y: 0 },
    oldpos: { x: 0, y: 0 },
    noCommand: 0,
    noMove: 0,
    quiet: 0,
    count: 0,
    hasHit: false,
    inpack: 5,
    noFood: 0,
    messages: [],
    mpos: 0,
    daemons: [],
    potionColors,
    scrollNames,
    ringStones,
    stickMaterials,
    stickTypes,
    packUsed,
    terse: false,
    doorStop: false,
    potionInfo: copyObjInfoArray(POTION_INFO),
    scrollInfo: copyObjInfoArray(SCROLL_INFO),
    ringInfo: copyObjInfoArray(RING_INFO),
    stickInfo: copyObjInfoArray(STICK_INFO),
    armorInfo: copyObjInfoArray(ARMOR_INFO),
    weaponInfo: copyObjInfoArray(WEAPON_INFO),
  };

  return state;
}
