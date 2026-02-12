// ============================================================================
// rogue-ts: Main Entry Point
// Wires together state, dungeon generation, input, and rendering for a
// fully playable browser-based Rogue game.
// ============================================================================

import {
  type GameState,
  type Creature,
  type Item,
  type Room,
  type MapCell,
  type Coord,
  NUMCOLS,
  STATLINE,
  MAXROOMS,
  MAXTRAPS,
  MAXPACK,
  PLACES_SIZE,
  MAXLINES,
  AMULETLEVEL,
  HUNGERTIME,
  TileChar,
  RoomFlag,
  MapFlag,
  CreatureFlag,
  HungerState,
  MONSTERS,
  ARMOR_CLASS,
  WEAPON_DAMAGE,
  WEAPON_HURL,
  E_LEVELS,
  TRAP_NAMES,
  rnd,
  roll,
  index,
  createInitialState,
  setSeed,
  getSeed,
} from "./core/types";

import { GameRenderer } from "./ui/renderer";

// ---------------------------------------------------------------------------
// Game mode state machine
// ---------------------------------------------------------------------------

type GameMode =
  | "title"
  | "playing"
  | "inventory"
  | "direction"
  | "itemSelect"
  | "help"
  | "gameOver"
  | "moreMessage";

// ---------------------------------------------------------------------------
// Direction deltas: maps direction key to (dy, dx)
// ---------------------------------------------------------------------------

const DIR_DELTAS: Record<string, Coord> = {
  h: { y: 0, x: -1 },
  j: { y: 1, x: 0 },
  k: { y: -1, x: 0 },
  l: { y: 0, x: 1 },
  y: { y: -1, x: -1 },
  u: { y: -1, x: 1 },
  b: { y: 1, x: -1 },
  n: { y: 1, x: 1 },
};

// ---------------------------------------------------------------------------
// Dungeon Generation (self-contained, since the module doesn't exist yet)
// ---------------------------------------------------------------------------

/** Clear the places map to all empty space */
function clearMap(state: GameState): void {
  for (let i = 0; i < PLACES_SIZE; i++) {
    state.places[i] = { ch: TileChar.SPACE, flags: 0, monst: null };
  }
  state.mlist = [];
  state.lvlObj = [];
  state.ntraps = 0;
}

/** Set the character at map position (y, x) */
function setCell(
  state: GameState,
  y: number,
  x: number,
  ch: string,
  flags?: number,
): void {
  const idx = index(y, x);
  if (idx >= 0 && idx < PLACES_SIZE) {
    state.places[idx].ch = ch;
    if (flags !== undefined) {
      state.places[idx].flags = flags;
    }
  }
}

/** Get cell at (y, x), bounds-checked */
function getCell(state: GameState, y: number, x: number): MapCell | null {
  if (y < 0 || y >= MAXLINES || x < 0 || x >= NUMCOLS) return null;
  const idx = index(y, x);
  if (idx < 0 || idx >= PLACES_SIZE) return null;
  return state.places[idx];
}

/** Generate the rooms for a dungeon level */
function generateRooms(state: GameState): void {
  // 3x3 grid of room positions
  // Each grid cell spans: cols 0-25, 26-52, 53-79 (26 cols each approx)
  // Rows: 1-7, 8-14, 15-21 (7 rows each)
  const gridW = Math.floor(NUMCOLS / 3);
  const gridH = Math.floor((STATLINE - 1) / 3);

  for (let i = 0; i < MAXROOMS; i++) {
    const gridRow = Math.floor(i / 3);
    const gridCol = i % 3;

    const room = state.rooms[i];
    room.flags = 0;
    room.nexits = 0;
    room.exits = [];
    room.goldval = 0;

    // Decide if room exists (gone) -- ~15% chance on early levels
    if (rnd(10) < 2 && state.level > 1) {
      room.flags = RoomFlag.ISGONE;
      continue;
    }

    // Decide if room is dark -- increases with level
    if (rnd(10) < Math.min(state.level - 1, 5)) {
      room.flags = RoomFlag.ISDARK;
    }

    // Room size: min 4x4, random within grid cell
    const minW = 4;
    const minH = 4;
    const maxW = gridW - 2;
    const maxH = gridH - 2;
    const w = minW + rnd(maxW - minW + 1);
    const h = minH + rnd(maxH - minH + 1);

    // Position within grid cell
    const cellLeft = gridCol * gridW + 1;
    const cellTop = gridRow * gridH + 1;
    const maxLeft = cellLeft + (gridW - w - 2);
    const maxTop = cellTop + (gridH - h - 2);
    const rx = cellLeft + rnd(Math.max(1, maxLeft - cellLeft + 1));
    const ry = cellTop + rnd(Math.max(1, maxTop - cellTop + 1));

    room.pos = { x: rx, y: ry };
    room.max = { x: w, y: h };

    // Draw the room
    drawRoom(state, room);

    // Maybe place gold
    if (rnd(2) === 0) {
      const gx = room.pos.x + 1 + rnd(Math.max(1, room.max.x - 2));
      const gy = room.pos.y + 1 + rnd(Math.max(1, room.max.y - 2));
      room.gold = { x: gx, y: gy };
      room.goldval = rnd(50 + 10 * state.level) + 2;
      setCell(state, gy, gx, TileChar.GOLD, MapFlag.F_SEEN);
    }
  }
}

/** Draw a room (walls, floor) onto the map */
function drawRoom(state: GameState, room: Room): void {
  const { x: rx, y: ry } = room.pos;
  const { x: w, y: h } = room.max;

  for (let row = ry; row < ry + h; row++) {
    for (let col = rx; col < rx + w; col++) {
      if (row < 1 || row >= STATLINE || col < 0 || col >= NUMCOLS) continue;
      if (row === ry || row === ry + h - 1) {
        // Top/bottom wall
        setCell(state, row, col, TileChar.WALL_H, MapFlag.F_SEEN);
      } else if (col === rx || col === rx + w - 1) {
        // Left/right wall
        setCell(state, row, col, TileChar.WALL_V, MapFlag.F_SEEN);
      } else {
        // Floor
        setCell(state, row, col, TileChar.FLOOR, MapFlag.F_SEEN);
      }
    }
  }
}

/** Get the center of a room */
function roomCenter(room: Room): Coord {
  return {
    x: room.pos.x + Math.floor(room.max.x / 2),
    y: room.pos.y + Math.floor(room.max.y / 2),
  };
}

/** Draw a corridor between two points */
function drawCorridor(state: GameState, from: Coord, to: Coord): void {
  let y = from.y;
  let x = from.x;

  // Go horizontal first, then vertical
  while (x !== to.x) {
    x += x < to.x ? 1 : -1;
    const cell = getCell(state, y, x);
    if (cell) {
      if (cell.ch === TileChar.WALL_H || cell.ch === TileChar.WALL_V) {
        setCell(state, y, x, TileChar.DOOR, MapFlag.F_SEEN);
      } else if (cell.ch === TileChar.SPACE) {
        setCell(state, y, x, TileChar.PASSAGE, MapFlag.F_SEEN | MapFlag.F_PASS);
      }
    }
  }

  while (y !== to.y) {
    y += y < to.y ? 1 : -1;
    const cell = getCell(state, y, x);
    if (cell) {
      if (cell.ch === TileChar.WALL_H || cell.ch === TileChar.WALL_V) {
        setCell(state, y, x, TileChar.DOOR, MapFlag.F_SEEN);
      } else if (cell.ch === TileChar.SPACE) {
        setCell(state, y, x, TileChar.PASSAGE, MapFlag.F_SEEN | MapFlag.F_PASS);
      }
    }
  }
}

/** Connect rooms with corridors */
function connectRooms(state: GameState): void {
  // Connect adjacent rooms in the 3x3 grid
  const liveRooms: number[] = [];
  for (let i = 0; i < MAXROOMS; i++) {
    if (!(state.rooms[i].flags & RoomFlag.ISGONE)) {
      liveRooms.push(i);
    }
  }

  // Connect horizontally adjacent rooms in each row
  for (let row = 0; row < 3; row++) {
    const rowRooms: number[] = [];
    for (let col = 0; col < 3; col++) {
      const idx = row * 3 + col;
      if (!(state.rooms[idx].flags & RoomFlag.ISGONE)) {
        rowRooms.push(idx);
      }
    }
    for (let i = 0; i < rowRooms.length - 1; i++) {
      const c1 = roomCenter(state.rooms[rowRooms[i]]);
      const c2 = roomCenter(state.rooms[rowRooms[i + 1]]);
      drawCorridor(state, c1, c2);
    }
  }

  // Connect vertically adjacent rooms in each column
  for (let col = 0; col < 3; col++) {
    const colRooms: number[] = [];
    for (let row = 0; row < 3; row++) {
      const idx = row * 3 + col;
      if (!(state.rooms[idx].flags & RoomFlag.ISGONE)) {
        colRooms.push(idx);
      }
    }
    for (let i = 0; i < colRooms.length - 1; i++) {
      const c1 = roomCenter(state.rooms[colRooms[i]]);
      const c2 = roomCenter(state.rooms[colRooms[i + 1]]);
      drawCorridor(state, c1, c2);
    }
  }

  // If no rooms at all (shouldn't happen), force at least one
  if (liveRooms.length === 0) {
    state.rooms[4].flags = 0;
    state.rooms[4].pos = { x: 30, y: 6 };
    state.rooms[4].max = { x: 20, y: 10 };
    drawRoom(state, state.rooms[4]);
    liveRooms.push(4);
  }
}

/** Place stairs on the map */
function placeStairs(state: GameState): void {
  const pos = findRandomFloor(state);
  if (pos) {
    setCell(state, pos.y, pos.x, TileChar.STAIRS, MapFlag.F_SEEN);
    state.stairs = { x: pos.x, y: pos.y };
  }
}

/** Find a random floor tile */
function findRandomFloor(state: GameState): Coord | null {
  // Try to place in a random non-gone room
  for (let attempt = 0; attempt < 500; attempt++) {
    const ri = rnd(MAXROOMS);
    const room = state.rooms[ri];
    if (room.flags & RoomFlag.ISGONE) continue;
    if (room.max.x <= 2 || room.max.y <= 2) continue;

    const x = room.pos.x + 1 + rnd(room.max.x - 2);
    const y = room.pos.y + 1 + rnd(room.max.y - 2);
    const cell = getCell(state, y, x);
    if (cell && cell.ch === TileChar.FLOOR && !cell.monst) {
      return { x, y };
    }
  }
  return null;
}

/** Find which room a position is in, or null */
function findRoom(state: GameState, pos: Coord): Room | null {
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
  return null;
}

/** Place monsters on the level */
function placeMonsters(state: GameState): void {
  // Number of monsters: 3 + rnd(level+2), capped at ~10
  const numMonsters = Math.min(3 + rnd(state.level + 2), 12);

  for (let i = 0; i < numMonsters; i++) {
    const pos = findRandomFloor(state);
    if (!pos) continue;

    // Choose monster type based on level
    const maxMonster = Math.min(state.level + 5, 25);
    const minMonster = Math.max(0, state.level - 3);
    const monIdx = minMonster + rnd(maxMonster - minMonster + 1);
    const clampedIdx = Math.min(Math.max(monIdx, 0), 25);
    const def = MONSTERS[clampedIdx];
    const monsterType = String.fromCharCode(65 + clampedIdx); // 'A' + index

    const monster: Creature = {
      pos: { x: pos.x, y: pos.y },
      turn: true,
      type: monsterType,
      disguise: monsterType,
      oldch: TileChar.FLOOR,
      dest: null,
      flags: def.flags | CreatureFlag.ISMEAN,
      stats: {
        str: def.stats.str,
        exp: def.stats.exp,
        lvl: def.stats.lvl,
        arm: def.stats.arm,
        hpt: roll(def.stats.lvl, 8),
        dmg: def.stats.dmg,
        maxhp: 0,
      },
      room: findRoom(state, pos),
      pack: [],
    };
    monster.stats.maxhp = monster.stats.hpt;

    // Place on map
    const cell = getCell(state, pos.y, pos.x);
    if (cell) {
      monster.oldch = cell.ch;
      cell.monst = monster;
    }
    state.mlist.push(monster);
  }
}

/** Place items on the level */
function placeItems(state: GameState): void {
  const numItems = rnd(4) + 1;

  for (let i = 0; i < numItems; i++) {
    const pos = findRandomFloor(state);
    if (!pos) continue;

    // Random item type
    const r = rnd(100);
    let itemType: string;
    let itemChar: string;

    if (r < 30) {
      itemType = "potion";
      itemChar = TileChar.POTION;
    } else if (r < 55) {
      itemType = "scroll";
      itemChar = TileChar.SCROLL;
    } else if (r < 70) {
      itemType = "food";
      itemChar = TileChar.FOOD;
    } else if (r < 80) {
      itemType = "weapon";
      itemChar = TileChar.WEAPON;
    } else if (r < 90) {
      itemType = "armor";
      itemChar = TileChar.ARMOR;
    } else if (r < 95) {
      itemType = "ring";
      itemChar = TileChar.RING;
    } else {
      itemType = "stick";
      itemChar = TileChar.STICK;
    }

    setCell(state, pos.y, pos.x, itemChar, MapFlag.F_SEEN);

    // Create item object
    const item = createRandomItem(state, itemType, pos);
    state.lvlObj.push(item);
  }
}

/** Create a random item of the given type */
function createRandomItem(
  state: GameState,
  itemType: string,
  pos: Coord,
): Item {
  const item: Item = {
    type: "",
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

  switch (itemType) {
    case "potion":
      item.type = TileChar.POTION;
      item.which = rnd(14);
      break;
    case "scroll":
      item.type = TileChar.SCROLL;
      item.which = rnd(18);
      break;
    case "food":
      item.type = TileChar.FOOD;
      item.which = 0;
      break;
    case "weapon": {
      item.type = TileChar.WEAPON;
      const wIdx = rnd(8);
      item.which = wIdx;
      item.damage = WEAPON_DAMAGE[wIdx] || "1x4";
      item.hurldmg = WEAPON_HURL[wIdx] || "1x2";
      if (rnd(5) === 0) {
        item.hplus = rnd(3) + 1;
        item.dplus = rnd(3) + 1;
      }
      if (rnd(10) === 0) {
        item.hplus = -(rnd(3) + 1);
        item.flags |= 0x01; // ISCURSED
      }
      break;
    }
    case "armor": {
      item.type = TileChar.ARMOR;
      const aIdx = rnd(8);
      item.which = aIdx;
      item.arm = ARMOR_CLASS[aIdx] || 7;
      if (rnd(5) === 0) {
        item.arm -= rnd(3) + 1; // enchanted (lower is better)
      }
      if (rnd(10) === 0) {
        item.arm += rnd(3) + 1;
        item.flags |= 0x01; // ISCURSED
      }
      break;
    }
    case "ring":
      item.type = TileChar.RING;
      item.which = rnd(14);
      break;
    case "stick":
      item.type = TileChar.STICK;
      item.which = rnd(14);
      item.damage = "1x1";
      item.arm = rnd(6) + 3; // charges
      break;
  }

  return item;
}

/** Place some traps on the level */
function placeTraps(state: GameState): void {
  const numTraps = rnd(Math.max(state.level, 2));
  state.ntraps = Math.min(numTraps, MAXTRAPS);

  for (let i = 0; i < state.ntraps; i++) {
    const pos = findRandomFloor(state);
    if (!pos) continue;
    // Traps are hidden (look like floor) until discovered
    const idx = index(pos.y, pos.x);
    state.places[idx].ch = TileChar.TRAP;
    // Mark with trap type in lower bits
    state.places[idx].flags =
      (state.places[idx].flags & ~MapFlag.F_TMASK) | rnd(8);
    // Hide trap (don't set F_SEEN for the trap char, show as floor)
    state.places[idx].ch = TileChar.FLOOR;
  }
}

/** Place player in a random room */
function placePlayer(state: GameState): void {
  const pos = findRandomFloor(state);
  if (pos) {
    state.player.pos = { x: pos.x, y: pos.y };
    state.player.room = findRoom(state, pos);
  } else {
    // Fallback: center of room 4
    const center = roomCenter(state.rooms[4]);
    state.player.pos = { x: center.x, y: center.y };
  }
  state.oldpos = { x: state.player.pos.x, y: state.player.pos.y };
}

/** Light up the room the player is in (set F_SEEN on all cells) */
function lightRoom(state: GameState): void {
  const room = findRoom(state, state.player.pos);
  if (!room) return;
  if (room.flags & RoomFlag.ISDARK) return; // dark rooms stay dark near player only

  for (let row = room.pos.y; row < room.pos.y + room.max.y; row++) {
    for (let col = room.pos.x; col < room.pos.x + room.max.x; col++) {
      const idx = index(row, col);
      if (idx >= 0 && idx < PLACES_SIZE) {
        state.places[idx].flags |= MapFlag.F_SEEN;
      }
    }
  }
}

/** Generate a new dungeon level */
function newLevel(state: GameState): void {
  state.level++;
  if (state.level > state.maxLevel) {
    state.maxLevel = state.level;
  }

  clearMap(state);
  generateRooms(state);
  connectRooms(state);
  placeStairs(state);
  placePlayer(state);
  placeItems(state);
  placeMonsters(state);
  placeTraps(state);
  lightRoom(state);

  // Mark passage tiles near player as seen
  markVisibleAround(state, state.player.pos);

  state.messages = [];
  addMsg(state, `You enter dungeon level ${state.level}.`);
}

/** Mark cells around a position as seen (for corridor visibility) */
function markVisibleAround(state: GameState, pos: Coord): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ny = pos.y + dy;
      const nx = pos.x + dx;
      const idx = index(ny, nx);
      if (idx >= 0 && idx < PLACES_SIZE) {
        state.places[idx].flags |= MapFlag.F_SEEN;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Combat System
// ---------------------------------------------------------------------------

/** Parse a damage string like "2x4" into {n, s} for roll(n, s) */
function parseDamage(dmg: string): { n: number; s: number }[] {
  const parts = dmg.split("/");
  return parts.map((p) => {
    const [nStr, sStr] = p.split("x");
    return { n: parseInt(nStr) || 0, s: parseInt(sStr) || 0 };
  });
}

/** Roll total damage from a damage string */
function rollDamage(dmg: string): number {
  const parts = parseDamage(dmg);
  let total = 0;
  for (const { n, s } of parts) {
    total += roll(n, s);
  }
  return total;
}

/** Check if an attack hits (d20-style) */
function swingHits(
  attackLevel: number,
  targetAC: number,
  bonus: number,
): boolean {
  const need = 21 - attackLevel - targetAC;
  const d20 = rnd(20) + 1;
  return d20 + bonus >= need;
}

/** Player attacks a monster */
function playerAttack(state: GameState, monster: Creature): void {
  const p = state.player;
  const weaponBonus = state.curWeapon ? state.curWeapon.hplus : 0;
  const weaponDmgBonus = state.curWeapon ? state.curWeapon.dplus : 0;

  if (swingHits(p.stats.lvl, monster.stats.arm, weaponBonus)) {
    const dmgStr = state.curWeapon ? state.curWeapon.damage || "1x4" : "1x4";
    let dmg = rollDamage(dmgStr) + weaponDmgBonus;
    if (dmg < 1) dmg = 1;

    monster.stats.hpt -= dmg;

    const monName =
      MONSTERS[monster.type.charCodeAt(0) - 65]?.name || "monster";

    if (monster.stats.hpt <= 0) {
      // Monster killed
      addMsg(state, `You defeated the ${monName}.`);
      killMonster(state, monster);
    } else {
      addMsg(state, `You hit the ${monName}.`);
    }
  } else {
    const monName =
      MONSTERS[monster.type.charCodeAt(0) - 65]?.name || "monster";
    addMsg(state, `You miss the ${monName}.`);
  }

  state.hasHit = true;
}

/** Monster attacks the player */
function monsterAttack(state: GameState, monster: Creature): void {
  const p = state.player;
  const ac = state.curArmor ? state.curArmor.arm : p.stats.arm;
  const monName = MONSTERS[monster.type.charCodeAt(0) - 65]?.name || "monster";

  if (swingHits(monster.stats.lvl, ac, 0)) {
    let dmg = rollDamage(monster.stats.dmg);
    if (dmg < 1) dmg = 1;

    p.stats.hpt -= dmg;

    if (p.stats.hpt <= 0) {
      addMsg(state, `The ${monName} killed you!`);
      state.playing = false;
    } else {
      addMsg(state, `The ${monName} hits you.`);
    }
  } else {
    addMsg(state, `The ${monName} misses you.`);
  }
}

/** Remove a dead monster from the map and lists */
function killMonster(state: GameState, monster: Creature): void {
  // Grant experience
  state.player.stats.exp += monster.stats.exp;
  checkLevelUp(state);

  // Remove from map
  const cell = getCell(state, monster.pos.y, monster.pos.x);
  if (cell) {
    cell.monst = null;
    // Restore old character
    cell.ch = monster.oldch || TileChar.FLOOR;
  }

  // Remove from mlist
  const idx = state.mlist.indexOf(monster);
  if (idx !== -1) {
    state.mlist.splice(idx, 1);
  }

  // Maybe drop gold
  const monIdx = monster.type.charCodeAt(0) - 65;
  if (monIdx >= 0 && monIdx < MONSTERS.length) {
    const carry = MONSTERS[monIdx].carry;
    if (rnd(100) < carry) {
      const goldVal = rnd(50 + 10 * state.level) + 1;
      state.purse += goldVal;
      addMsg(state, `You found ${goldVal} gold pieces.`);
    }
  }
}

/** Check if player should level up */
function checkLevelUp(state: GameState): void {
  const p = state.player;
  for (let i = 0; i < E_LEVELS.length; i++) {
    if (p.stats.exp >= E_LEVELS[i] && p.stats.lvl <= i + 1) {
      p.stats.lvl = i + 2;
      const hpGain = roll(1, 10);
      p.stats.maxhp += hpGain;
      p.stats.hpt += hpGain;
      addMsg(state, `Welcome to level ${p.stats.lvl}!`);
    }
  }
}

// ---------------------------------------------------------------------------
// Monster AI
// ---------------------------------------------------------------------------

/** Move all monsters (called each turn) */
function moveMonsters(state: GameState): void {
  for (const mon of [...state.mlist]) {
    if (mon.stats.hpt <= 0) continue;

    // Monsters that are awake (ISRUN) chase the player
    const isAggro =
      (mon.flags & CreatureFlag.ISRUN) !== 0 ||
      (mon.flags & CreatureFlag.ISMEAN) !== 0;

    const dist =
      Math.abs(mon.pos.x - state.player.pos.x) +
      Math.abs(mon.pos.y - state.player.pos.y);

    // Wake up if player is close
    if (dist <= 5 && !isAggro) {
      mon.flags |= CreatureFlag.ISRUN;
    }

    if (!(mon.flags & (CreatureFlag.ISRUN | CreatureFlag.ISMEAN))) continue;

    // If adjacent to player, attack
    if (
      dist <= 1 ||
      (Math.abs(mon.pos.x - state.player.pos.x) <= 1 &&
        Math.abs(mon.pos.y - state.player.pos.y) <= 1)
    ) {
      if (dist === 0) continue; // on top of player somehow, skip
      monsterAttack(state, mon);
      continue;
    }

    // Move toward player
    if (dist <= 8) {
      moveMonsterToward(state, mon, state.player.pos);
    }
  }
}

/** Move a monster one step toward a target */
function moveMonsterToward(
  state: GameState,
  mon: Creature,
  target: Coord,
): void {
  let bestDy = 0;
  let bestDx = 0;
  let bestDist = Infinity;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dy === 0 && dx === 0) continue;
      const ny = mon.pos.y + dy;
      const nx = mon.pos.x + dx;

      // Don't walk onto player
      if (ny === target.y && nx === target.x) continue;

      const cell = getCell(state, ny, nx);
      if (!cell) continue;

      // Can monster walk here?
      if (!isPassable(cell.ch) || cell.monst) continue;

      const d = Math.abs(ny - target.y) + Math.abs(nx - target.x);
      if (d < bestDist) {
        bestDist = d;
        bestDy = dy;
        bestDx = dx;
      }
    }
  }

  if (bestDist < Infinity) {
    // Move monster
    const oldCell = getCell(state, mon.pos.y, mon.pos.x);
    if (oldCell) {
      oldCell.monst = null;
      oldCell.ch = mon.oldch;
    }

    mon.pos.y += bestDy;
    mon.pos.x += bestDx;

    const newCell = getCell(state, mon.pos.y, mon.pos.x);
    if (newCell) {
      mon.oldch = newCell.ch;
      newCell.monst = mon;
    }
  }
}

/** Check if a tile is passable for movement */
function isPassable(ch: string): boolean {
  return (
    ch === TileChar.FLOOR ||
    ch === TileChar.PASSAGE ||
    ch === TileChar.DOOR ||
    ch === TileChar.STAIRS ||
    ch === TileChar.GOLD ||
    ch === TileChar.POTION ||
    ch === TileChar.SCROLL ||
    ch === TileChar.FOOD ||
    ch === TileChar.WEAPON ||
    ch === TileChar.ARMOR ||
    ch === TileChar.RING ||
    ch === TileChar.STICK ||
    ch === TileChar.AMULET ||
    ch === TileChar.TRAP
  );
}

// ---------------------------------------------------------------------------
// Item Interactions
// ---------------------------------------------------------------------------

/** Try to pick up item at player position */
function pickupItem(state: GameState): void {
  const pos = state.player.pos;
  const cell = getCell(state, pos.y, pos.x);
  if (!cell) return;

  // Check if there's gold here
  for (let i = 0; i < MAXROOMS; i++) {
    const room = state.rooms[i];
    if (room.gold.x === pos.x && room.gold.y === pos.y && room.goldval > 0) {
      state.purse += room.goldval;
      addMsg(state, `You found ${room.goldval} gold pieces.`);
      room.goldval = 0;
      cell.ch = TileChar.FLOOR;
      return;
    }
  }

  // Check for items on the floor
  for (let i = 0; i < state.lvlObj.length; i++) {
    const item = state.lvlObj[i];
    if (item.pos.x === pos.x && item.pos.y === pos.y) {
      if (state.player.pack.length >= MAXPACK) {
        addMsg(state, "Your pack is full.");
        return;
      }

      // Assign pack letter
      item.packch = getNextPackLetter(state);
      state.player.pack.push(item);
      state.lvlObj.splice(i, 1);
      state.inpack++;

      cell.ch = TileChar.FLOOR;

      addMsg(state, `You picked up ${itemName(state, item)} (${item.packch}).`);
      return;
    }
  }
}

/** Get the next available pack letter */
function getNextPackLetter(state: GameState): string {
  for (let i = 0; i < 26; i++) {
    if (!state.packUsed[i]) {
      state.packUsed[i] = true;
      return String.fromCharCode(97 + i); // 'a' + i
    }
  }
  return "?";
}

/** Get a display name for an item */
function itemName(state: GameState, item: Item): string {
  switch (item.type) {
    case TileChar.POTION:
      return `a ${state.potionColors[item.which] || "strange"} potion`;
    case TileChar.SCROLL:
      return `a scroll titled '${state.scrollNames[item.which] || "unknown"}'`;
    case TileChar.FOOD:
      return item.which === 1 ? "a fruit" : "some food";
    case TileChar.WEAPON:
      return `a ${state.weaponInfo[item.which]?.name || "weapon"}`;
    case TileChar.ARMOR:
      return `${state.armorInfo[item.which]?.name || "armor"}`;
    case TileChar.RING:
      return `a ${state.ringStones[item.which] || "plain"} ring`;
    case TileChar.STICK: {
      const mat = state.stickMaterials[item.which] || "wooden";
      const typ = state.stickTypes[item.which] || "staff";
      return `a ${mat} ${typ}`;
    }
    case TileChar.AMULET:
      return "the Amulet of Yendor";
    case TileChar.GOLD:
      return "gold";
    default:
      return "something";
  }
}

/** Get inventory display lines */
function getInventoryLines(state: GameState): string[] {
  const lines: string[] = [];
  const sorted = [...state.player.pack].sort((a, b) =>
    a.packch.localeCompare(b.packch),
  );
  for (const item of sorted) {
    lines.push(`  ${item.packch}) ${itemName(state, item)}`);
  }
  return lines;
}

/** Eat food from inventory */
function eatFood(state: GameState): void {
  const food = state.player.pack.find((item) => item.type === TileChar.FOOD);
  if (!food) {
    addMsg(state, "You have nothing to eat.");
    return;
  }

  removeFromPack(state, food);
  state.foodLeft = HUNGERTIME;
  state.hungryState = HungerState.SATISFIED;
  addMsg(state, "That food tasted good. Yum!");
}

/** Remove an item from the player's pack */
function removeFromPack(state: GameState, item: Item): void {
  const idx = state.player.pack.indexOf(item);
  if (idx !== -1) {
    state.player.pack.splice(idx, 1);
    state.inpack--;
    // Free pack letter
    const letterIdx = item.packch.charCodeAt(0) - 97;
    if (letterIdx >= 0 && letterIdx < 26) {
      state.packUsed[letterIdx] = false;
    }
  }
}

/** Wield a weapon - select from pack */
function wieldWeapon(state: GameState, packLetter: string): void {
  const item = state.player.pack.find((i) => i.packch === packLetter);
  if (!item) {
    addMsg(state, "No such item.");
    return;
  }
  if (item.type !== TileChar.WEAPON) {
    addMsg(state, "That's not a weapon.");
    return;
  }
  state.curWeapon = item;
  addMsg(state, `You are now wielding ${itemName(state, item)}.`);
}

/** Wear armor from pack */
function wearArmor(state: GameState, packLetter: string): void {
  const item = state.player.pack.find((i) => i.packch === packLetter);
  if (!item) {
    addMsg(state, "No such item.");
    return;
  }
  if (item.type !== TileChar.ARMOR) {
    addMsg(state, "That's not armor.");
    return;
  }
  if (state.curArmor) {
    addMsg(state, "You're already wearing armor. Take it off first.");
    return;
  }
  state.curArmor = item;
  addMsg(state, `You are now wearing ${itemName(state, item)}.`);
}

/** Take off armor */
function takeOffArmor(state: GameState): void {
  if (!state.curArmor) {
    addMsg(state, "You aren't wearing any armor.");
    return;
  }
  addMsg(state, `You took off ${itemName(state, state.curArmor)}.`);
  state.curArmor = null;
}

/** Quaff a potion */
function quaffPotion(state: GameState, packLetter: string): void {
  const item = state.player.pack.find((i) => i.packch === packLetter);
  if (!item) {
    addMsg(state, "No such item.");
    return;
  }
  if (item.type !== TileChar.POTION) {
    addMsg(state, "That's not a potion.");
    return;
  }

  removeFromPack(state, item);

  // Apply potion effect based on which
  switch (item.which) {
    case 3: // gain strength
      state.player.stats.str = Math.min(state.player.stats.str + 1, 31);
      addMsg(state, "You feel stronger. What bulging muscles!");
      break;
    case 5: {
      // healing
      const heal = roll(state.player.stats.lvl, 4);
      state.player.stats.hpt = Math.min(
        state.player.stats.hpt + heal,
        state.player.stats.maxhp,
      );
      addMsg(state, "You feel better.");
      break;
    }
    case 9: {
      // extra healing
      const xheal = roll(state.player.stats.lvl, 8);
      state.player.stats.hpt = Math.min(
        state.player.stats.hpt + xheal,
        state.player.stats.maxhp + state.player.stats.lvl,
      );
      if (state.player.stats.hpt > state.player.stats.maxhp) {
        state.player.stats.maxhp = state.player.stats.hpt;
      }
      addMsg(state, "You feel much better.");
      break;
    }
    case 8: // raise level
      state.player.stats.lvl++;
      state.player.stats.maxhp += roll(1, 10);
      state.player.stats.hpt = state.player.stats.maxhp;
      addMsg(state, "You suddenly feel much more experienced.");
      break;
    case 2: // poison
      state.player.stats.str = Math.max(state.player.stats.str - rnd(3) - 1, 3);
      addMsg(state, "You feel very sick now.");
      break;
    case 10: // haste
      addMsg(state, "You feel yourself moving much faster.");
      state.player.flags |= CreatureFlag.ISHASTE;
      break;
    case 11: // restore strength
      state.player.stats.str = 16;
      addMsg(state, "Hey, this tastes great. You feel warm all over.");
      break;
    case 0: // confusion
      addMsg(state, "Wait, what's going on? Huh? What? Who?");
      state.player.flags |= CreatureFlag.ISHUH;
      break;
    case 12: // blindness
      addMsg(state, "A cloak of darkness falls around you.");
      state.player.flags |= CreatureFlag.ISBLIND;
      break;
    case 13: // levitation
      addMsg(state, "You start to float in the air.");
      state.player.flags |= CreatureFlag.ISLEVIT;
      break;
    default:
      addMsg(state, "You feel a strange sensation.");
      break;
  }

  // Mark potion as known
  state.potionInfo[item.which].know = true;
}

/** Read a scroll */
function readScroll(state: GameState, packLetter: string): void {
  const item = state.player.pack.find((i) => i.packch === packLetter);
  if (!item) {
    addMsg(state, "No such item.");
    return;
  }
  if (item.type !== TileChar.SCROLL) {
    addMsg(state, "That's not a scroll.");
    return;
  }

  removeFromPack(state, item);

  switch (item.which) {
    case 1: // magic mapping
      // Reveal entire map
      for (let i = 0; i < PLACES_SIZE; i++) {
        if (state.places[i].ch !== TileChar.SPACE) {
          state.places[i].flags |= MapFlag.F_SEEN;
        }
      }
      addMsg(state, "Oh my! This scroll has a map on it.");
      break;
    case 5: // identify
      addMsg(state, "This scroll seems to be an identify scroll.");
      break;
    case 8: {
      // teleportation
      const pos = findRandomFloor(state);
      if (pos) {
        state.player.pos = { x: pos.x, y: pos.y };
        state.player.room = findRoom(state, pos);
        lightRoom(state);
        markVisibleAround(state, state.player.pos);
      }
      addMsg(state, "You find yourself in a different place.");
      break;
    }
    case 4: // enchant armor
      if (state.curArmor) {
        state.curArmor.arm--;
        addMsg(state, "Your armor glows for a moment.");
      } else {
        addMsg(state, "You feel a strange tingle.");
      }
      break;
    case 9: // enchant weapon
      if (state.curWeapon) {
        state.curWeapon.hplus++;
        state.curWeapon.dplus++;
        addMsg(state, "Your weapon glows blue for a moment.");
      } else {
        addMsg(state, "You feel a strange tingle.");
      }
      break;
    case 2: // hold monster
      for (const mon of state.mlist) {
        const d =
          Math.abs(mon.pos.x - state.player.pos.x) +
          Math.abs(mon.pos.y - state.player.pos.y);
        if (d <= 3) {
          mon.flags |= CreatureFlag.ISHELD;
          mon.flags &= ~CreatureFlag.ISRUN;
        }
      }
      addMsg(state, "You feel a strange sense of security.");
      break;
    case 3: // sleep
      addMsg(state, "You fall asleep.");
      state.noCommand = rnd(5) + 4;
      break;
    case 6: // scare monster
      addMsg(state, "You hear maniacal laughter in the distance.");
      break;
    default:
      addMsg(state, "You read the scroll and feel a strange sensation.");
      break;
  }

  state.scrollInfo[item.which].know = true;
}

/** Drop an item */
function dropItem(state: GameState, packLetter: string): void {
  const item = state.player.pack.find((i) => i.packch === packLetter);
  if (!item) {
    addMsg(state, "No such item.");
    return;
  }

  // Don't drop wielded weapon or worn armor
  if (item === state.curWeapon) state.curWeapon = null;
  if (item === state.curArmor) state.curArmor = null;

  removeFromPack(state, item);
  item.pos = { x: state.player.pos.x, y: state.player.pos.y };
  state.lvlObj.push(item);

  const cell = getCell(state, state.player.pos.y, state.player.pos.x);
  if (cell) {
    cell.ch = item.type;
  }

  addMsg(state, `You dropped ${itemName(state, item)}.`);
}

// ---------------------------------------------------------------------------
// Hunger system
// ---------------------------------------------------------------------------

/** Decrease food counter each turn */
function decreaseFood(state: GameState): void {
  state.foodLeft--;

  if (state.foodLeft < 0) {
    // Starving damage
    if (rnd(5) === 0) {
      state.player.stats.hpt--;
      if (state.player.stats.hpt <= 0) {
        addMsg(state, "You starved to death!");
        state.playing = false;
        return;
      }
    }
    if (state.hungryState !== HungerState.FAINT) {
      state.hungryState = HungerState.FAINT;
      addMsg(state, "You feel too weak from lack of food. You faint.");
    }
  } else if (state.foodLeft < 150) {
    if (state.hungryState !== HungerState.WEAK) {
      state.hungryState = HungerState.WEAK;
      addMsg(state, "You are starting to feel weak.");
    }
  } else if (state.foodLeft < 300) {
    if (state.hungryState !== HungerState.HUNGRY) {
      state.hungryState = HungerState.HUNGRY;
      addMsg(state, "You are starting to get hungry.");
    }
  }
}

/** Natural healing over time */
function naturalHealing(state: GameState): void {
  const p = state.player;
  if (p.stats.hpt < p.stats.maxhp) {
    // Heal 1 hp every ~20 turns, faster at higher levels
    const healRate = Math.max(20 - p.stats.lvl, 3);
    if (rnd(healRate) === 0) {
      p.stats.hpt++;
    }
  }
}

// ---------------------------------------------------------------------------
// Message system
// ---------------------------------------------------------------------------

/** Add a message to the state */
function addMsg(state: GameState, msg: string): void {
  state.messages.push(msg);
  // Keep only last 50 messages
  if (state.messages.length > 50) {
    state.messages.shift();
  }
}

// ---------------------------------------------------------------------------
// Search for traps/secret doors
// ---------------------------------------------------------------------------

function searchAround(state: GameState): void {
  const pos = state.player.pos;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dy === 0 && dx === 0) continue;
      const ny = pos.y + dy;
      const nx = pos.x + dx;
      const cell = getCell(state, ny, nx);
      if (!cell) continue;
      // Reveal hidden traps
      const trapFlags = cell.flags & MapFlag.F_TMASK;
      if (cell.ch === TileChar.FLOOR && trapFlags > 0 && rnd(5) === 0) {
        cell.ch = TileChar.TRAP;
        cell.flags |= MapFlag.F_SEEN;
        addMsg(state, `You found ${TRAP_NAMES[trapFlags] || "a trap"}.`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Seed Parsing
// ---------------------------------------------------------------------------

/** Simple hash of a string to produce a numeric seed */
function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    hash = ((hash << 5) - hash + ch) | 0;
  }
  return hash >>> 0; // ensure unsigned 32-bit
}

/** Get today's date as YYYY-MM-DD string */
function todayString(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Parse the URL hash to determine the RNG seed.
 *  - #seed=12345       -> use 12345
 *  - #daily            -> hash of today's date string
 *  - #daily=2026-02-12 -> hash of that date string
 *  - (no hash)         -> Date.now()
 */
function parseSeedFromHash(): number {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) {
    return Date.now();
  }

  if (hash.startsWith("seed=")) {
    const val = parseInt(hash.substring(5), 10);
    if (!isNaN(val)) return val >>> 0;
    return Date.now();
  }

  if (hash === "daily" || hash.startsWith("daily=")) {
    const dateStr = hash.includes("=") ? hash.substring(6) : todayString();
    return hashString(dateStr);
  }

  return Date.now();
}

// ---------------------------------------------------------------------------
// Main Game Class
// ---------------------------------------------------------------------------

class RogueGame {
  private state: GameState;
  private renderer: GameRenderer;
  private mode: GameMode = "title";
  private pendingAction: ((key: string) => void) | null = null;
  private pendingPrompt: string = "";
  private messageQueue: string[] = [];
  private currentMsgIndex: number = 0;
  private turnCount: number = 0;
  private currentSeed: number = 0;

  constructor() {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    if (!canvas) {
      throw new Error("Canvas element #game not found");
    }

    this.renderer = new GameRenderer(canvas);
    this.renderer.init();

    this.state = createInitialState();

    // Bind keyboard handler
    document.addEventListener("keydown", (e) => this.handleKey(e));
  }

  /** Boot the game - show title screen */
  start(): void {
    this.mode = "title";
    this.renderer.renderTitleScreen();
  }

  /** Main keyboard handler - routes to mode-specific handler */
  handleKey(event: KeyboardEvent): void {
    // Prevent arrow key scrolling, tab, etc.
    if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab", " "].includes(
        event.key,
      ) &&
      this.mode !== "title"
    ) {
      event.preventDefault();
    }

    const key = this.translateKey(event);
    if (!key) return;

    switch (this.mode) {
      case "title":
        event.preventDefault();
        this.startNewGame();
        break;

      case "playing":
        event.preventDefault();
        this.handlePlayingInput(key);
        break;

      case "inventory":
        event.preventDefault();
        this.mode = "playing";
        this.update();
        break;

      case "help":
        event.preventDefault();
        this.mode = "playing";
        this.update();
        break;

      case "direction":
        event.preventDefault();
        this.handleDirectionInput(key);
        break;

      case "itemSelect":
        event.preventDefault();
        this.handleItemSelectInput(key);
        break;

      case "moreMessage":
        event.preventDefault();
        this.handleMoreMessage(key);
        break;

      case "gameOver":
        event.preventDefault();
        if (key === "r" || key === " " || key === "Enter") {
          this.startNewGame();
        }
        break;
    }
  }

  /** Translate browser KeyboardEvent to a rogue key character */
  private translateKey(event: KeyboardEvent): string | null {
    // Arrow keys to hjkl
    switch (event.key) {
      case "ArrowLeft":
        return "h";
      case "ArrowDown":
        return "j";
      case "ArrowUp":
        return "k";
      case "ArrowRight":
        return "l";
    }

    // WASD support
    if (!event.ctrlKey && !event.metaKey) {
      switch (event.key) {
        case "w":
          if (this.mode === "playing") return "k"; // up
          break;
        case "a":
          if (this.mode === "playing") return "h"; // left - only in playing mode
          break;
        // 's' is used for search in rogue, 'd' for drop
      }
    }

    // Regular keys
    if (event.key.length === 1) {
      // Shift + letter = uppercase
      if (event.shiftKey && event.key >= "A" && event.key <= "Z") {
        return event.key;
      }
      return event.key;
    }

    // Special keys
    switch (event.key) {
      case "Escape":
        return "Escape";
      case "Enter":
        return "Enter";
      case " ":
        return " ";
    }

    return null;
  }

  /** Handle input in 'playing' mode */
  private handlePlayingInput(key: string): void {
    // If player is paralyzed
    if (this.state.noCommand > 0) {
      this.state.noCommand--;
      if (this.state.noCommand === 0) {
        addMsg(this.state, "You can move again.");
      } else {
        addMsg(this.state, "You can't move.");
      }
      this.endTurn();
      return;
    }

    // Movement keys
    if (DIR_DELTAS[key]) {
      this.movePlayer(key);
      return;
    }

    // Command keys
    switch (key) {
      case ">": // go down stairs
        this.goDownStairs();
        break;

      case "<": // go up stairs
        if (this.state.amulet) {
          if (this.state.level === 1) {
            addMsg(
              this.state,
              "You escape the Dungeons of Doom with the Amulet of Yendor!",
            );
            this.state.playing = false;
            this.mode = "gameOver";
            this.renderer.renderGameOver(this.state, true);
            return;
          } else {
            this.state.level -= 2; // newLevel will increment
            newLevel(this.state);
          }
        } else {
          addMsg(this.state, "You can't go up without the Amulet of Yendor.");
        }
        this.update();
        break;

      case ".": // rest
        this.endTurn();
        break;

      case "s": // search
        searchAround(this.state);
        this.endTurn();
        break;

      case ",": // pickup
        pickupItem(this.state);
        this.endTurn();
        break;

      case "i": // inventory
        this.showInventory();
        break;

      case "e": // eat
        eatFood(this.state);
        this.endTurn();
        break;

      case "q": // quaff potion
        this.enterItemSelect("Quaff which potion?", (letter) => {
          quaffPotion(this.state, letter);
          this.endTurn();
        });
        break;

      case "r": // read scroll
        this.enterItemSelect("Read which scroll?", (letter) => {
          readScroll(this.state, letter);
          this.endTurn();
        });
        break;

      case "W": // wear armor (uppercase)
        this.enterItemSelect("Wear which armor?", (letter) => {
          wearArmor(this.state, letter);
          this.endTurn();
        });
        break;

      case "T": // take off armor (uppercase)
        takeOffArmor(this.state);
        this.endTurn();
        break;

      case "f": // wield weapon (alternative)
        this.enterItemSelect("Wield which weapon?", (letter) => {
          wieldWeapon(this.state, letter);
          this.endTurn();
        });
        break;

      case "d": // drop item
        this.enterItemSelect("Drop which item?", (letter) => {
          dropItem(this.state, letter);
          this.endTurn();
        });
        break;

      case "?": // help
        this.mode = "help";
        this.renderer.render(this.state);
        this.renderer.renderHelp();
        break;

      case "Q": // quit
        addMsg(this.state, "You quit the game.");
        this.state.playing = false;
        this.mode = "gameOver";
        this.renderer.renderGameOver(this.state, false);
        break;

      default:
        // Unknown key - ignore silently
        break;
    }
  }

  /** Move the player in a direction */
  private movePlayer(dirKey: string): void {
    const delta = DIR_DELTAS[dirKey];
    if (!delta) return;

    const ny = this.state.player.pos.y + delta.y;
    const nx = this.state.player.pos.x + delta.x;

    // Bounds check
    if (ny < 1 || ny >= STATLINE || nx < 0 || nx >= NUMCOLS) {
      return;
    }

    const cell = getCell(this.state, ny, nx);
    if (!cell) return;

    // Check for monster
    if (cell.monst) {
      playerAttack(this.state, cell.monst);
      this.endTurn();
      return;
    }

    // Check if tile is passable
    if (!isPassable(cell.ch) && cell.ch !== TileChar.DOOR) {
      return;
    }

    // Move player
    this.state.oldpos = {
      x: this.state.player.pos.x,
      y: this.state.player.pos.y,
    };
    this.state.player.pos = { x: nx, y: ny };

    // Mark cells around new position as seen
    markVisibleAround(this.state, this.state.player.pos);

    // Check if entering a room
    const newRoom = findRoom(this.state, this.state.player.pos);
    if (newRoom && newRoom !== this.state.player.room) {
      this.state.player.room = newRoom;
      lightRoom(this.state);
    }
    if (!newRoom) {
      this.state.player.room = null;
    }

    // Auto-pickup gold
    if (cell.ch === TileChar.GOLD) {
      pickupItem(this.state);
    }

    // Check for items to step on (show message)
    for (const item of this.state.lvlObj) {
      if (item.pos.x === nx && item.pos.y === ny) {
        addMsg(this.state, `You see ${itemName(this.state, item)} here.`);
        break;
      }
    }

    // Check for stairs
    if (cell.ch === TileChar.STAIRS) {
      addMsg(this.state, "You see stairs going down here.");
    }

    // Check for amulet
    if (cell.ch === TileChar.AMULET) {
      this.state.amulet = true;
      addMsg(this.state, "You found the Amulet of Yendor!");
      cell.ch = TileChar.FLOOR;
    }

    this.endTurn();
  }

  /** Go down stairs */
  private goDownStairs(): void {
    const pos = this.state.player.pos;
    const cell = getCell(this.state, pos.y, pos.x);
    if (!cell || cell.ch !== TileChar.STAIRS) {
      addMsg(this.state, "There are no stairs here.");
      this.update();
      return;
    }

    // Place amulet on level 26+
    newLevel(this.state);

    if (this.state.level >= AMULETLEVEL && !this.state.amulet) {
      // Place the Amulet of Yendor on this level
      const amuletPos = findRandomFloor(this.state);
      if (amuletPos) {
        setCell(
          this.state,
          amuletPos.y,
          amuletPos.x,
          TileChar.AMULET,
          MapFlag.F_SEEN,
        );
      }
    }

    this.update();
  }

  /** End a turn - process monsters, hunger, healing, then render */
  private endTurn(): void {
    this.turnCount++;

    // Move monsters
    moveMonsters(this.state);

    // Hunger
    decreaseFood(this.state);

    // Natural healing
    naturalHealing(this.state);

    // Clear temporary flags
    this.state.hasHit = false;

    // Decrement held/confused counters on monsters
    for (const mon of this.state.mlist) {
      if (mon.flags & CreatureFlag.ISHELD) {
        if (rnd(3) === 0) {
          mon.flags &= ~CreatureFlag.ISHELD;
          mon.flags |= CreatureFlag.ISRUN;
        }
      }
    }

    // Check for player death
    if (!this.state.playing || this.state.player.stats.hpt <= 0) {
      this.state.playing = false;
      this.mode = "gameOver";
      this.renderer.renderGameOver(this.state, false);
      return;
    }

    this.update();
  }

  /** Show inventory */
  private showInventory(): void {
    const items = getInventoryLines(this.state);
    this.mode = "inventory";
    this.renderer.render(this.state);
    this.renderer.renderInventory(items, "Inventory");
  }

  /** Enter item selection mode */
  private enterItemSelect(
    prompt: string,
    callback: (letter: string) => void,
  ): void {
    this.pendingPrompt = prompt;
    this.pendingAction = callback;
    this.mode = "itemSelect";

    // Show inventory with selectable items
    const items = getInventoryLines(this.state);
    this.renderer.render(this.state);
    this.renderer.renderInventory(items, prompt);
  }

  /** Handle item selection input */
  private handleItemSelectInput(key: string): void {
    if (key === "Escape") {
      this.mode = "playing";
      this.pendingAction = null;
      this.update();
      return;
    }

    // Accept pack letter (a-z)
    if (key >= "a" && key <= "z" && this.pendingAction) {
      const action = this.pendingAction;
      this.pendingAction = null;
      this.mode = "playing";
      action(key);
      return;
    }
  }

  /** Handle direction input */
  private handleDirectionInput(key: string): void {
    if (key === "Escape") {
      this.mode = "playing";
      this.pendingAction = null;
      this.update();
      return;
    }

    if (DIR_DELTAS[key] && this.pendingAction) {
      const action = this.pendingAction;
      this.pendingAction = null;
      this.mode = "playing";
      action(key);
      return;
    }
  }

  /** Handle "--More--" messages */
  private handleMoreMessage(key: string): void {
    if (key === " " || key === "Enter") {
      this.currentMsgIndex++;
      if (this.currentMsgIndex >= this.messageQueue.length) {
        this.mode = "playing";
        this.messageQueue = [];
        this.currentMsgIndex = 0;
        this.update();
      } else {
        // Show next message
        this.state.messages = [this.messageQueue[this.currentMsgIndex]];
        this.renderer.render(this.state);
        if (this.currentMsgIndex < this.messageQueue.length - 1) {
          this.renderer.drawString(
            0,
            this.messageQueue[this.currentMsgIndex].length + 1,
            "--More--",
            "#FFFFFF",
          );
        }
      }
    }
  }

  /** Re-render the game */
  private update(): void {
    if (this.mode === "gameOver") {
      return;
    }
    this.renderer.render(this.state);
  }

  /** Start a new game */
  private startNewGame(): void {
    // Parse seed from URL hash before any RNG usage
    const seed = parseSeedFromHash();
    this.currentSeed = seed;
    setSeed(seed);

    // Update URL hash so players can share the seed
    window.location.hash = `seed=${seed}`;

    this.state = createInitialState();
    this.mode = "playing";
    this.turnCount = 0;

    // Generate first dungeon level
    newLevel(this.state);

    this.update();
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

document.addEventListener("DOMContentLoaded", () => {
  const game = new RogueGame();
  game.start();
});
