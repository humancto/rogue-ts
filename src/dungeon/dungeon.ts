// ============================================================================
// rogue-ts: Complete Dungeon Generation System
// Faithful port of the C Rogue dungeon generator
// ============================================================================

import {
  type GameState,
  type Room,
  type Coord,
  type Creature,
  type Item,
  type MapCell,
  TileChar,
  RoomFlag,
  MapFlag,
  ObjFlag,
  CreatureFlag,
  TrapType,
  WeaponType,
  MAXROOMS,
  MAXTHINGS,
  MAXTRAPS,
  AMULETLEVEL,
  NUMLINES,
  NUMCOLS,
  MONSTERS,
  ARMOR_CLASS,
  THINGS_PROB,
  WEAPON_DAMAGE,
  WEAPON_HURL,
  index,
  chat,
  flat,
  rnd,
  roll,
} from "../core/types";

// ---------------------------------------------------------------------------
// Grid layout constants for 3x3 room grid
// The playable area is rows 1-22 (22 rows), columns 0-79 (80 columns)
// Divided into a 3x3 grid of cells
// ---------------------------------------------------------------------------

const GRID_COLS = 3;
const GRID_ROWS = 3;

// Each grid cell dimensions
const CELL_WIDTH = Math.floor(NUMCOLS / GRID_COLS); // 26
const CELL_HEIGHT = 7; // rows 1-22 = 22 rows / 3 ~= 7

// Minimum room dimensions (interior + walls)
const MIN_ROOM_WIDTH = 4;
const MIN_ROOM_HEIGHT = 4;

// Maximum room dimensions
const MAX_ROOM_WIDTH = CELL_WIDTH - 2; // leave 1 char border on each side
const MAX_ROOM_HEIGHT = CELL_HEIGHT - 1;

// Starting row for the game area (row 0 is message line)
const TOP_ROW = 1;

// ---------------------------------------------------------------------------
// Room connection graph for passage generation
// Each room index maps to which neighbors it can connect to
// Layout:
//   0 1 2
//   3 4 5
//   6 7 8
// ---------------------------------------------------------------------------

interface RoomConnection {
  roomIdx: number;
  direction: number; // 0=right, 1=down, 2=left, 3=up
}

const ROOM_NEIGHBORS: RoomConnection[][] = [
  [
    { roomIdx: 1, direction: 0 },
    { roomIdx: 3, direction: 1 },
  ], // 0
  [
    { roomIdx: 0, direction: 2 },
    { roomIdx: 2, direction: 0 },
    { roomIdx: 4, direction: 1 },
  ], // 1
  [
    { roomIdx: 1, direction: 2 },
    { roomIdx: 5, direction: 1 },
  ], // 2
  [
    { roomIdx: 0, direction: 3 },
    { roomIdx: 4, direction: 0 },
    { roomIdx: 6, direction: 1 },
  ], // 3
  [
    { roomIdx: 1, direction: 3 },
    { roomIdx: 3, direction: 2 },
    { roomIdx: 5, direction: 0 },
    { roomIdx: 7, direction: 1 },
  ], // 4
  [
    { roomIdx: 2, direction: 3 },
    { roomIdx: 4, direction: 2 },
    { roomIdx: 8, direction: 1 },
  ], // 5
  [
    { roomIdx: 3, direction: 3 },
    { roomIdx: 7, direction: 0 },
  ], // 6
  [
    { roomIdx: 6, direction: 2 },
    { roomIdx: 4, direction: 3 },
    { roomIdx: 8, direction: 0 },
  ], // 7
  [
    { roomIdx: 7, direction: 2 },
    { roomIdx: 5, direction: 3 },
  ], // 8
];

// ---------------------------------------------------------------------------
// Helper: set a map cell
// ---------------------------------------------------------------------------

function setPlace(
  state: GameState,
  y: number,
  x: number,
  ch: string,
  flags?: number,
): void {
  const idx = index(y, x);
  if (idx >= 0 && idx < state.places.length) {
    state.places[idx].ch = ch;
    if (flags !== undefined) {
      state.places[idx].flags = flags;
    }
  }
}

function setFlags(state: GameState, y: number, x: number, flags: number): void {
  const idx = index(y, x);
  if (idx >= 0 && idx < state.places.length) {
    state.places[idx].flags = flags;
  }
}

function addFlags(state: GameState, y: number, x: number, flags: number): void {
  const idx = index(y, x);
  if (idx >= 0 && idx < state.places.length) {
    state.places[idx].flags |= flags;
  }
}

function setMonst(
  state: GameState,
  y: number,
  x: number,
  monst: Creature | null,
): void {
  const idx = index(y, x);
  if (idx >= 0 && idx < state.places.length) {
    state.places[idx].monst = monst;
  }
}

function getCell(state: GameState, y: number, x: number): MapCell {
  return state.places[index(y, x)];
}

// ---------------------------------------------------------------------------
// Grid cell boundaries
// ---------------------------------------------------------------------------

function gridCellLeft(col: number): number {
  return col * CELL_WIDTH;
}

function gridCellTop(row: number): number {
  return TOP_ROW + row * CELL_HEIGHT;
}

function gridCellRight(col: number): number {
  return (col + 1) * CELL_WIDTH - 1;
}

function gridCellBottom(row: number): number {
  if (row === GRID_ROWS - 1) {
    // Last row extends to row 22 (row 23 is status line)
    return NUMLINES - 2;
  }
  return TOP_ROW + (row + 1) * CELL_HEIGHT - 1;
}

// ---------------------------------------------------------------------------
// drawRoom: Draw a single room on the map
// ---------------------------------------------------------------------------

export function drawRoom(state: GameState, room: Room): void {
  if (room.flags & RoomFlag.ISGONE) {
    return; // corridor-only, no room to draw
  }

  const { pos, max } = room;
  const left = pos.x;
  const top = pos.y;
  const right = pos.x + max.x - 1;
  const bottom = pos.y + max.y - 1;

  // Determine which room number this is (for flags)
  let roomNum = 0;
  for (let i = 0; i < MAXROOMS; i++) {
    if (state.rooms[i] === room) {
      roomNum = i;
      break;
    }
  }

  // Draw top wall
  for (let x = left; x <= right; x++) {
    setPlace(state, top, x, TileChar.WALL_H);
    setFlags(state, top, x, roomNum);
  }

  // Draw bottom wall
  for (let x = left; x <= right; x++) {
    setPlace(state, bottom, x, TileChar.WALL_H);
    setFlags(state, bottom, x, roomNum);
  }

  // Draw left and right walls, and floor
  for (let y = top + 1; y < bottom; y++) {
    setPlace(state, y, left, TileChar.WALL_V);
    setFlags(state, y, left, roomNum);

    setPlace(state, y, right, TileChar.WALL_V);
    setFlags(state, y, right, roomNum);

    // Fill floor
    for (let x = left + 1; x < right; x++) {
      if (room.flags & RoomFlag.ISDARK) {
        setPlace(state, y, x, TileChar.SPACE);
      } else {
        setPlace(state, y, x, TileChar.FLOOR);
      }
      setFlags(state, y, x, roomNum);
    }
  }
}

// ---------------------------------------------------------------------------
// doRooms: Generate all 9 rooms in the 3x3 grid
// ---------------------------------------------------------------------------

export function doRooms(state: GameState): void {
  for (let i = 0; i < MAXROOMS; i++) {
    const gridRow = Math.floor(i / GRID_COLS);
    const gridCol = i % GRID_COLS;

    const room = state.rooms[i];
    room.nexits = 0;
    room.exits = [];
    room.goldval = 0;
    room.gold = { x: 0, y: 0 };

    const cellLeft = gridCellLeft(gridCol);
    const cellTop = gridCellTop(gridRow);
    const cellRight = gridCellRight(gridCol);
    const cellBottom = gridCellBottom(gridRow);
    const cellW = cellRight - cellLeft + 1;
    const cellH = cellBottom - cellTop + 1;

    // ~25% chance the room is gone (corridor-only)
    if (rnd(10) < 3) {
      room.flags = RoomFlag.ISGONE;
      room.pos = { x: cellLeft, y: cellTop };
      room.max = { x: 0, y: 0 };
      continue;
    }

    // Dark rooms: higher chance at deeper levels
    if (rnd(10) < Math.min(state.level - 1, 5)) {
      room.flags = RoomFlag.ISDARK;
    } else {
      room.flags = 0;
    }

    // Random room size within the cell
    const maxW = Math.min(cellW - 2, MAX_ROOM_WIDTH);
    const maxH = Math.min(cellH - 1, MAX_ROOM_HEIGHT);
    const roomW = rnd(Math.max(1, maxW - MIN_ROOM_WIDTH + 1)) + MIN_ROOM_WIDTH;
    const roomH =
      rnd(Math.max(1, maxH - MIN_ROOM_HEIGHT + 1)) + MIN_ROOM_HEIGHT;

    // Random position within the cell
    const maxOffX = Math.max(0, cellW - roomW - 1);
    const maxOffY = Math.max(0, cellH - roomH);
    const offX = maxOffX > 0 ? rnd(maxOffX) : 0;
    const offY = maxOffY > 0 ? rnd(maxOffY) : 0;

    room.pos = { x: cellLeft + offX, y: cellTop + offY };
    room.max = { x: roomW, y: roomH };

    // Clamp to valid area
    if (room.pos.x + room.max.x > NUMCOLS) {
      room.max.x = NUMCOLS - room.pos.x;
    }
    if (room.pos.y + room.max.y > NUMLINES - 1) {
      room.max.y = NUMLINES - 1 - room.pos.y;
    }

    // Ensure minimum size
    if (room.max.x < MIN_ROOM_WIDTH) room.max.x = MIN_ROOM_WIDTH;
    if (room.max.y < MIN_ROOM_HEIGHT) room.max.y = MIN_ROOM_HEIGHT;

    // Draw the room
    drawRoom(state, room);

    // Place gold in ~50% of rooms
    if (rnd(2) === 0 && !(room.flags & RoomFlag.ISGONE)) {
      const goldPos = findFloorInRoom(state, room);
      if (goldPos) {
        room.goldval = rnd(50 + 10 * state.level) + 2;
        room.gold = { x: goldPos.x, y: goldPos.y };
        setPlace(state, goldPos.y, goldPos.x, TileChar.GOLD);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Passage generation
// ---------------------------------------------------------------------------

/** Find a point on the wall of a room facing the given direction */
function doorPosition(
  state: GameState,
  roomIdx: number,
  direction: number,
): Coord {
  const room = state.rooms[roomIdx];

  if (room.flags & RoomFlag.ISGONE) {
    // For gone rooms, use center of grid cell
    const gridRow = Math.floor(roomIdx / GRID_COLS);
    const gridCol = roomIdx % GRID_COLS;
    const cellLeft = gridCellLeft(gridCol);
    const cellTop = gridCellTop(gridRow);
    const cellRight = gridCellRight(gridCol);
    const cellBottom = gridCellBottom(gridRow);
    const cx = Math.floor((cellLeft + cellRight) / 2);
    const cy = Math.floor((cellTop + cellBottom) / 2);

    switch (direction) {
      case 0:
        return { x: cx + 1, y: cy }; // right
      case 1:
        return { x: cx, y: cy + 1 }; // down
      case 2:
        return { x: cx - 1, y: cy }; // left
      case 3:
        return { x: cx, y: cy - 1 }; // up
      default:
        return { x: cx, y: cy };
    }
  }

  const left = room.pos.x;
  const top = room.pos.y;
  const right = room.pos.x + room.max.x - 1;
  const bottom = room.pos.y + room.max.y - 1;

  switch (direction) {
    case 0: {
      // Right wall
      const y = top + 1 + rnd(Math.max(1, bottom - top - 1));
      return { x: right, y };
    }
    case 1: {
      // Bottom wall
      const x = left + 1 + rnd(Math.max(1, right - left - 1));
      return { x, y: bottom };
    }
    case 2: {
      // Left wall
      const y = top + 1 + rnd(Math.max(1, bottom - top - 1));
      return { x: left, y };
    }
    case 3: {
      // Top wall
      const x = left + 1 + rnd(Math.max(1, right - left - 1));
      return { x, y: top };
    }
    default:
      return { x: left, y: top };
  }
}

/** Carve a passage between two points on the map */
function carveCorridor(
  state: GameState,
  from: Coord,
  to: Coord,
  startRoom: number,
  endRoom: number,
): void {
  let x = from.x;
  let y = from.y;

  // Place a door at the starting room wall
  const fromRoom = state.rooms[startRoom];
  if (!(fromRoom.flags & RoomFlag.ISGONE)) {
    setPlace(state, from.y, from.x, TileChar.DOOR);
    setFlags(state, from.y, from.x, startRoom);
    // Add exit to room
    fromRoom.exits.push({ x: from.x, y: from.y });
    fromRoom.nexits++;
  }

  // Place a door at the ending room wall
  const toRoom = state.rooms[endRoom];
  if (!(toRoom.flags & RoomFlag.ISGONE)) {
    setPlace(state, to.y, to.x, TileChar.DOOR);
    setFlags(state, to.y, to.x, endRoom);
    toRoom.exits.push({ x: to.x, y: to.y });
    toRoom.nexits++;
  }

  // Step away from starting door
  if (!(fromRoom.flags & RoomFlag.ISGONE)) {
    if (from.x === fromRoom.pos.x)
      x--; // left wall, go left
    else if (from.x === fromRoom.pos.x + fromRoom.max.x - 1)
      x++; // right wall, go right
    else if (from.y === fromRoom.pos.y)
      y--; // top wall, go up
    else if (from.y === fromRoom.pos.y + fromRoom.max.y - 1) y++; // bottom wall, go down
  }

  // Step away from ending door
  let ex = to.x;
  let ey = to.y;
  if (!(toRoom.flags & RoomFlag.ISGONE)) {
    if (to.x === toRoom.pos.x)
      ex--; // left wall, go left
    else if (to.x === toRoom.pos.x + toRoom.max.x - 1)
      ex++; // right wall, go right
    else if (to.y === toRoom.pos.y)
      ey--; // top wall, go up
    else if (to.y === toRoom.pos.y + toRoom.max.y - 1) ey++; // bottom wall, go down
  }

  // Carve the corridor: first go horizontally to target x, then vertically
  // Decide whether to go horizontal-first or vertical-first randomly
  const horizFirst = rnd(2) === 0;

  if (horizFirst) {
    // Horizontal first
    carveHorizontal(state, y, x, ex);
    x = ex;
    carveVertical(state, x, y, ey);
  } else {
    // Vertical first
    carveVertical(state, x, y, ey);
    y = ey;
    carveHorizontal(state, y, x, ex);
  }
}

function carveHorizontal(
  state: GameState,
  y: number,
  fromX: number,
  toX: number,
): void {
  const dx = fromX <= toX ? 1 : -1;
  let x = fromX;
  // Clamp y
  if (y < 1) y = 1;
  if (y >= NUMLINES - 1) y = NUMLINES - 2;

  while (true) {
    // Clamp x
    if (x < 0) x = 0;
    if (x >= NUMCOLS) x = NUMCOLS - 1;

    const cell = getCell(state, y, x);
    // Don't overwrite doors or room interiors
    if (cell.ch === TileChar.SPACE || cell.ch === TileChar.PASSAGE) {
      setPlace(state, y, x, TileChar.PASSAGE);
      addFlags(state, y, x, MapFlag.F_PASS);
    }

    if (x === toX) break;
    x += dx;
  }
}

function carveVertical(
  state: GameState,
  x: number,
  fromY: number,
  toY: number,
): void {
  const dy = fromY <= toY ? 1 : -1;
  let y = fromY;
  // Clamp x
  if (x < 0) x = 0;
  if (x >= NUMCOLS) x = NUMCOLS - 1;

  while (true) {
    // Clamp y
    if (y < 1) y = 1;
    if (y >= NUMLINES - 1) y = NUMLINES - 2;

    const cell = getCell(state, y, x);
    if (cell.ch === TileChar.SPACE || cell.ch === TileChar.PASSAGE) {
      setPlace(state, y, x, TileChar.PASSAGE);
      addFlags(state, y, x, MapFlag.F_PASS);
    }

    if (y === toY) break;
    y += dy;
  }
}

/** Opposite direction */
function oppositeDir(dir: number): number {
  return (dir + 2) % 4;
}

export function doPassages(state: GameState): void {
  // Track which room pairs are connected
  const connected: boolean[][] = [];
  for (let i = 0; i < MAXROOMS; i++) {
    connected.push(new Array(MAXROOMS).fill(false));
  }

  // Use a spanning-tree approach: connect rooms until all reachable
  // First, connect neighbors in a systematic way to ensure connectivity
  const visited = new Array(MAXROOMS).fill(false);
  const queue: number[] = [];

  // Start from a random non-gone room, or room 0
  let startRoom = 0;
  for (let i = 0; i < MAXROOMS; i++) {
    if (!(state.rooms[i].flags & RoomFlag.ISGONE)) {
      startRoom = i;
      break;
    }
  }
  visited[startRoom] = true;
  queue.push(startRoom);

  // BFS to create spanning tree connections
  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = ROOM_NEIGHBORS[current];

    // Shuffle neighbors for randomness
    const shuffled = [...neighbors];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    for (const neighbor of shuffled) {
      if (!visited[neighbor.roomIdx]) {
        visited[neighbor.roomIdx] = true;
        queue.push(neighbor.roomIdx);

        // Connect current to neighbor
        const fromPos = doorPosition(state, current, neighbor.direction);
        const toPos = doorPosition(
          state,
          neighbor.roomIdx,
          oppositeDir(neighbor.direction),
        );
        carveCorridor(state, fromPos, toPos, current, neighbor.roomIdx);
        connected[current][neighbor.roomIdx] = true;
        connected[neighbor.roomIdx][current] = true;
      }
    }
  }

  // Add some extra random connections for variety
  for (let i = 0; i < MAXROOMS; i++) {
    const neighbors = ROOM_NEIGHBORS[i];
    for (const neighbor of neighbors) {
      if (!connected[i][neighbor.roomIdx] && rnd(5) < 2) {
        const fromPos = doorPosition(state, i, neighbor.direction);
        const toPos = doorPosition(
          state,
          neighbor.roomIdx,
          oppositeDir(neighbor.direction),
        );
        carveCorridor(state, fromPos, toPos, i, neighbor.roomIdx);
        connected[i][neighbor.roomIdx] = true;
        connected[neighbor.roomIdx][i] = true;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Room query functions
// ---------------------------------------------------------------------------

/** Find which room contains the given position */
export function roomin(state: GameState, pos: Coord): Room | null {
  for (let i = 0; i < MAXROOMS; i++) {
    const room = state.rooms[i];
    if (room.flags & RoomFlag.ISGONE) continue;

    if (
      pos.x >= room.pos.x &&
      pos.x < room.pos.x + room.max.x &&
      pos.y >= room.pos.y &&
      pos.y < room.pos.y + room.max.y
    ) {
      return room;
    }
  }

  // Check if in passage
  if (pos.y >= 1 && pos.y < NUMLINES - 1 && pos.x >= 0 && pos.x < NUMCOLS) {
    const flags = flat(state, pos.y, pos.x);
    if (flags & MapFlag.F_PASS) {
      // Return a "passage room" - use passages array
      const pnum = flags & MapFlag.F_PNUM;
      if (pnum < state.passages.length) {
        return state.passages[pnum];
      }
    }
  }

  return null;
}

/** Pick a random room that is not ISGONE */
export function rndRoom(state: GameState): number {
  let rm: number;
  let attempts = 0;
  do {
    rm = rnd(MAXROOMS);
    attempts++;
    if (attempts > 100) {
      // Fallback: find any valid room
      for (let i = 0; i < MAXROOMS; i++) {
        if (!(state.rooms[i].flags & RoomFlag.ISGONE)) return i;
      }
      return 0;
    }
  } while (state.rooms[rm].flags & RoomFlag.ISGONE);
  return rm;
}

/** Find an empty floor spot in the given room, or any room if room is null */
export function findFloor(
  state: GameState,
  room: Room | null,
  monst: boolean,
): Coord | null {
  if (room === null) {
    // Pick a random non-gone room
    const ri = rndRoom(state);
    room = state.rooms[ri];
  }

  if (room.flags & RoomFlag.ISGONE) {
    return null;
  }

  // Try random positions in the room
  for (let attempts = 0; attempts < 500; attempts++) {
    const x = room.pos.x + 1 + rnd(Math.max(1, room.max.x - 2));
    const y = room.pos.y + 1 + rnd(Math.max(1, room.max.y - 2));

    if (y < 1 || y >= NUMLINES - 1 || x < 0 || x >= NUMCOLS) continue;

    const ch = chat(state, y, x);
    const cell = getCell(state, y, x);

    if (ch === TileChar.FLOOR || ch === TileChar.SPACE) {
      // If looking for monster placement, check no monster there
      if (monst && cell.monst !== null) continue;
      // Also check it's not the player position
      if (state.player.pos.x === x && state.player.pos.y === y) continue;
      return { x, y };
    }
  }
  return null;
}

/** Find empty floor in a specific room (used internally for gold placement etc.) */
function findFloorInRoom(state: GameState, room: Room): Coord | null {
  if (room.flags & RoomFlag.ISGONE) return null;

  for (let attempts = 0; attempts < 200; attempts++) {
    const x = room.pos.x + 1 + rnd(Math.max(1, room.max.x - 2));
    const y = room.pos.y + 1 + rnd(Math.max(1, room.max.y - 2));

    if (y < 1 || y >= NUMLINES - 1 || x < 0 || x >= NUMCOLS) continue;

    const ch = chat(state, y, x);
    if (ch === TileChar.FLOOR || ch === TileChar.SPACE) {
      return { x, y };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Item generation
// ---------------------------------------------------------------------------

/** Pick a random thing type based on probability table */
function pickThingType(): string {
  const r = rnd(100);
  if (r < THINGS_PROB[0]) return TileChar.POTION;
  if (r < THINGS_PROB[1]) return TileChar.SCROLL;
  if (r < THINGS_PROB[2]) return TileChar.FOOD;
  if (r < THINGS_PROB[3]) return TileChar.WEAPON;
  if (r < THINGS_PROB[4]) return TileChar.ARMOR;
  if (r < THINGS_PROB[5]) return TileChar.RING;
  if (r < THINGS_PROB[6]) return TileChar.STICK;
  return TileChar.POTION; // fallback
}

/** Pick a random sub-type from an ObjInfo array based on cumulative probabilities */
function pickFromInfo(infoArr: { prob: number }[]): number {
  const r = rnd(100);
  for (let i = 0; i < infoArr.length; i++) {
    if (r < infoArr[i].prob) return i;
  }
  return infoArr.length - 1;
}

let groupCounter = 10; // global group counter for stackable items

/** Create a random item of the given type */
function createRandomItem(state: GameState, type: string): Item {
  const item: Item = {
    type,
    pos: { x: 0, y: 0 },
    text: "",
    launch: -1,
    packch: "",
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

  switch (type) {
    case TileChar.POTION: {
      item.which = pickFromInfo(state.potionInfo);
      break;
    }
    case TileChar.SCROLL: {
      item.which = pickFromInfo(state.scrollInfo);
      break;
    }
    case TileChar.FOOD: {
      item.which = rnd(10) === 0 ? 1 : 0; // 10% chance of fruit
      break;
    }
    case TileChar.WEAPON: {
      item.which = pickFromInfo(state.weaponInfo);
      item.damage = WEAPON_DAMAGE[item.which];
      item.hurldmg = WEAPON_HURL[item.which];
      item.launch = item.which === WeaponType.ARROW ? WeaponType.BOW : -1;

      // Random bonus/cursed
      if (rnd(100) < 10) {
        item.flags |= ObjFlag.ISCURSED;
        item.hplus -= rnd(3) + 1;
      } else if (rnd(100) < 15) {
        item.hplus += rnd(3) + 1;
      }

      // Stackable weapons
      if (
        item.which === WeaponType.ARROW ||
        item.which === WeaponType.DART ||
        item.which === WeaponType.SHIRAKEN
      ) {
        item.count = rnd(8) + 8;
        item.flags |= ObjFlag.ISMANY;
        item.group = groupCounter++;
      }
      break;
    }
    case TileChar.ARMOR: {
      item.which = pickFromInfo(state.armorInfo);
      item.arm = ARMOR_CLASS[item.which];

      if (rnd(100) < 20) {
        item.flags |= ObjFlag.ISCURSED;
        item.arm += rnd(3) + 1;
      } else if (rnd(100) < 28) {
        item.arm -= rnd(3) + 1;
      }
      break;
    }
    case TileChar.RING: {
      item.which = pickFromInfo(state.ringInfo);
      // Rings of protection or add strength get random bonus
      if (
        item.which === 0 ||
        item.which === 1 ||
        item.which === 7 ||
        item.which === 8
      ) {
        if (rnd(3) === 0) {
          item.flags |= ObjFlag.ISCURSED;
          item.arm = -(rnd(3) + 1);
        } else {
          item.arm = rnd(3) + 1;
        }
      }
      break;
    }
    case TileChar.STICK: {
      item.which = pickFromInfo(state.stickInfo);
      item.damage = "1x1"; // sticks use charges, damage is 1x1 for zapping
      item.arm = rnd(5) + 3; // 3-7 charges
      break;
    }
  }

  return item;
}

/** Place random things (items) on the level */
export function putThings(state: GameState): void {
  // Number of things: usually MAXTHINGS/3 to MAXTHINGS
  let nthings = rnd(MAXTHINGS - MAXTHINGS / 3) + Math.floor(MAXTHINGS / 3);

  // On level 1, ensure at least a couple items
  if (state.level === 1) {
    nthings = Math.max(nthings, 3);
  }

  for (let i = 0; i < nthings; i++) {
    const type = pickThingType();
    const item = createRandomItem(state, type);

    // Find a floor spot for this item
    const ri = rndRoom(state);
    const room = state.rooms[ri];
    const pos = findFloor(state, room, false);
    if (pos) {
      item.pos = { x: pos.x, y: pos.y };
      setPlace(state, pos.y, pos.x, type);
      state.lvlObj.push(item);
    }
  }
}

// ---------------------------------------------------------------------------
// Monster placement
// ---------------------------------------------------------------------------

/** Pick a random monster type appropriate for the current level */
function pickMonster(level: number): number {
  // In C Rogue, monsters available depend on level
  // The range grows as level increases
  const range = Math.min(level + 5, 26);
  const base = Math.max(0, level - 6);
  const idx = base + rnd(range - base);
  return Math.min(idx, 25);
}

/** Create a new monster creature */
function createMonster(state: GameState, mtype: number, pos: Coord): Creature {
  const def = MONSTERS[mtype];
  const monsterChar = String.fromCharCode(65 + mtype); // 'A' + mtype

  const hp = roll(def.stats.lvl, 8);

  const creature: Creature = {
    pos: { x: pos.x, y: pos.y },
    turn: true,
    type: monsterChar,
    disguise: monsterChar,
    oldch: chat(state, pos.y, pos.x),
    dest: null,
    flags: def.flags,
    stats: {
      str: def.stats.str,
      exp: def.stats.exp,
      lvl: def.stats.lvl,
      arm: def.stats.arm,
      hpt: hp,
      dmg: def.stats.dmg,
      maxhp: hp,
    },
    room: roomin(state, pos),
    pack: [],
  };

  // Special: Xeroc disguises as a random item
  if (mtype === 23) {
    // X = Xeroc
    const items = [
      TileChar.POTION,
      TileChar.SCROLL,
      TileChar.FOOD,
      TileChar.WEAPON,
      TileChar.ARMOR,
      TileChar.RING,
      TileChar.STICK,
      TileChar.GOLD,
    ];
    creature.disguise = items[rnd(items.length)];
  }

  return creature;
}

/** Place monsters on the level */
function placeMonsters(state: GameState): void {
  // Number of monsters: typically level + 2, but random
  const nmonsters = rnd(3) + 2 + Math.min(state.level, 10);

  for (let i = 0; i < nmonsters; i++) {
    const ri = rndRoom(state);
    const room = state.rooms[ri];
    const pos = findFloor(state, room, true);
    if (!pos) continue;

    const mtype = pickMonster(state.level);
    const monster = createMonster(state, mtype, pos);

    // Place on map
    setMonst(state, pos.y, pos.x, monster);

    // If monster is mean, set it running toward player
    if (monster.flags & CreatureFlag.ISMEAN) {
      monster.flags |= CreatureFlag.ISRUN;
      monster.dest = { x: state.player.pos.x, y: state.player.pos.y };
    }

    // Add to monster list
    state.mlist.push(monster);
  }
}

// ---------------------------------------------------------------------------
// Trap placement
// ---------------------------------------------------------------------------

export function placeTrap(
  state: GameState,
  y: number,
  x: number,
  trap: TrapType,
): void {
  setPlace(state, y, x, TileChar.TRAP);
  // Store trap type in the lower bits of flags
  const existingFlags = flat(state, y, x);
  setFlags(
    state,
    y,
    x,
    (existingFlags & ~MapFlag.F_TMASK) | (trap & MapFlag.F_TMASK),
  );
}

function placeTraps(state: GameState): void {
  // Number of traps based on level
  if (state.level <= 1) {
    state.ntraps = 0;
    return;
  }

  state.ntraps = rnd(Math.min(state.level, MAXTRAPS)) + 1;

  for (let i = 0; i < state.ntraps; i++) {
    // Find a random floor spot anywhere
    let placed = false;
    for (let attempts = 0; attempts < 500 && !placed; attempts++) {
      const ri = rndRoom(state);
      const room = state.rooms[ri];
      const pos = findFloor(state, room, false);
      if (pos && chat(state, pos.y, pos.x) !== TileChar.STAIRS) {
        const trapType = rnd(TrapType.MYST + 1) as TrapType;
        placeTrap(state, pos.y, pos.x, trapType);
        // Mark trap as not real (hidden) until triggered
        const flags = flat(state, pos.y, pos.x);
        setFlags(state, pos.y, pos.x, flags & ~MapFlag.F_REAL);
        // Actually hide the trap visually (show floor)
        setPlace(state, pos.y, pos.x, TileChar.FLOOR);
        // But keep the trap type in flags
        setFlags(
          state,
          pos.y,
          pos.x,
          (flags & ~MapFlag.F_TMASK) | (trapType & MapFlag.F_TMASK),
        );
        placed = true;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Stairs placement
// ---------------------------------------------------------------------------

function placeStairs(state: GameState): void {
  const ri = rndRoom(state);
  const room = state.rooms[ri];
  const pos = findFloor(state, room, false);
  if (pos) {
    state.stairs = { x: pos.x, y: pos.y };
    setPlace(state, pos.y, pos.x, TileChar.STAIRS);
  }
}

// ---------------------------------------------------------------------------
// Treasure room (rare special room)
// ---------------------------------------------------------------------------

export function treasRoom(state: GameState): void {
  const ri = rndRoom(state);
  const room = state.rooms[ri];

  // Fill room with treasure
  const numItems = rnd(5) + 3;
  for (let i = 0; i < numItems; i++) {
    const pos = findFloor(state, room, false);
    if (!pos) continue;

    const type = pickThingType();
    const item = createRandomItem(state, type);
    item.pos = { x: pos.x, y: pos.y };
    setPlace(state, pos.y, pos.x, type);
    state.lvlObj.push(item);
  }

  // Place extra monsters guarding the treasure
  const numMonsters = rnd(3) + 3;
  for (let i = 0; i < numMonsters; i++) {
    const pos = findFloor(state, room, true);
    if (!pos) continue;

    // Treasure rooms get tougher monsters
    const mtype = pickMonster(state.level + 5);
    const monster = createMonster(state, mtype, pos);
    monster.flags |= CreatureFlag.ISMEAN | CreatureFlag.ISRUN;
    monster.dest = { x: state.player.pos.x, y: state.player.pos.y };

    setMonst(state, pos.y, pos.x, monster);
    state.mlist.push(monster);
  }
}

// ---------------------------------------------------------------------------
// Room enter/leave
// ---------------------------------------------------------------------------

/** Reveal a room when the player enters it */
export function enterRoom(state: GameState, pos: Coord): void {
  const room = roomin(state, pos);
  if (!room) return;

  state.player.room = room;

  // If room is dark, only light around player position
  if (room.flags & RoomFlag.ISDARK) {
    // Light the area around the player within LAMPDIST
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ny = pos.y + dy;
        const nx = pos.x + dx;
        if (ny >= 1 && ny < NUMLINES - 1 && nx >= 0 && nx < NUMCOLS) {
          addFlags(state, ny, nx, MapFlag.F_SEEN);
        }
      }
    }
  } else {
    // Light the entire room
    const left = room.pos.x;
    const top = room.pos.y;
    const right = room.pos.x + room.max.x - 1;
    const bottom = room.pos.y + room.max.y - 1;

    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        addFlags(state, y, x, MapFlag.F_SEEN);
      }
    }
  }
}

/** Handle leaving a room */
export function leaveRoom(state: GameState, pos: Coord): void {
  const room = roomin(state, pos);
  if (!room) return;

  // If dark room, un-light the interior (but keep walls seen)
  if (room.flags & RoomFlag.ISDARK) {
    const left = room.pos.x;
    const top = room.pos.y;
    const right = room.pos.x + room.max.x - 1;
    const bottom = room.pos.y + room.max.y - 1;

    for (let y = top + 1; y < bottom; y++) {
      for (let x = left + 1; x < right; x++) {
        const cell = getCell(state, y, x);
        // Only un-mark if it's floor and no item/monster
        if (cell.ch === TileChar.FLOOR && cell.monst === null) {
          // Keep the F_SEEN bit since player has been here,
          // but in dark rooms the renderer will check darkness
        }
      }
    }
  }

  state.player.room = null;
}

// ---------------------------------------------------------------------------
// Clear level
// ---------------------------------------------------------------------------

function clearLevel(state: GameState): void {
  // Reset all map cells
  for (let i = 0; i < state.places.length; i++) {
    state.places[i].ch = TileChar.SPACE;
    state.places[i].flags = 0;
    state.places[i].monst = null;
  }

  // Reset rooms
  for (let i = 0; i < MAXROOMS; i++) {
    state.rooms[i].pos = { x: 0, y: 0 };
    state.rooms[i].max = { x: 0, y: 0 };
    state.rooms[i].gold = { x: 0, y: 0 };
    state.rooms[i].goldval = 0;
    state.rooms[i].flags = 0;
    state.rooms[i].nexits = 0;
    state.rooms[i].exits = [];
  }

  // Clear monster list
  state.mlist = [];

  // Clear level objects
  state.lvlObj = [];

  // Reset trap count
  state.ntraps = 0;
}

// ---------------------------------------------------------------------------
// Place the player
// ---------------------------------------------------------------------------

function placePlayer(state: GameState): void {
  const ri = rndRoom(state);
  const room = state.rooms[ri];
  const pos = findFloor(state, room, true);
  if (pos) {
    state.player.pos = { x: pos.x, y: pos.y };
    state.player.room = room;
    // Mark the player's position
    state.player.oldch = chat(state, pos.y, pos.x);
  }
}

// ---------------------------------------------------------------------------
// newLevel: Main entry point for generating a new dungeon level
// ---------------------------------------------------------------------------

export function newLevel(state: GameState): void {
  // Increment level
  state.level++;
  if (state.level > state.maxLevel) {
    state.maxLevel = state.level;
  }

  // Clear the old level
  clearLevel(state);

  // Generate rooms
  doRooms(state);

  // Connect rooms with passages
  doPassages(state);

  // Place stairs
  placeStairs(state);

  // Place things (items)
  putThings(state);

  // Place traps
  placeTraps(state);

  // Place the amulet if we're deep enough
  if (state.level >= AMULETLEVEL && !state.amulet) {
    const ri = rndRoom(state);
    const room = state.rooms[ri];
    const pos = findFloor(state, room, false);
    if (pos) {
      const amulet: Item = {
        type: TileChar.AMULET,
        pos: { x: pos.x, y: pos.y },
        text: "",
        launch: -1,
        packch: "",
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
      setPlace(state, pos.y, pos.x, TileChar.AMULET);
      state.lvlObj.push(amulet);
    }
  }

  // Place monsters
  placeMonsters(state);

  // Small chance for a treasure room
  if (rnd(20) === 0 && state.level > 3) {
    treasRoom(state);
  }

  // Place the player
  placePlayer(state);

  // Enter the player's room
  enterRoom(state, state.player.pos);
}
