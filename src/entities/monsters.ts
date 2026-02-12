// ============================================================================
// rogue-ts: Monster Creation and AI
// ============================================================================

import {
  GameState,
  Creature,
  Coord,
  Item,
  TileChar,
  CreatureFlag,
  RoomFlag,
  MONSTERS,
  NUMLINES,
  NUMCOLS,
  LAMPDIST,
  rnd,
  roll,
  index,
  chat,
  moat,
} from "../core/types";

// Item disguise characters for xeroc
const ITEM_CHARS = [
  TileChar.POTION,
  TileChar.SCROLL,
  TileChar.FOOD,
  TileChar.WEAPON,
  TileChar.ARMOR,
  TileChar.RING,
  TileChar.STICK,
  TileChar.GOLD,
  TileChar.AMULET,
];

/**
 * Sign of a number: -1, 0, or 1
 */
function sign(n: number): number {
  if (n < 0) return -1;
  if (n > 0) return 1;
  return 0;
}

/**
 * Check if two coords are equal
 */
function samePos(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Distance squared between two coords (Euclidean^2)
 */
function distSq(a: Coord, b: Coord): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

/**
 * Is the given position a valid step (floor, passage, door, stairs, trap)?
 */
function stepOk(state: GameState, y: number, x: number): boolean {
  if (y < 1 || y >= NUMLINES - 1 || x < 0 || x >= NUMCOLS) return false;
  const ch = chat(state, y, x);
  return (
    ch === TileChar.FLOOR ||
    ch === TileChar.PASSAGE ||
    ch === TileChar.DOOR ||
    ch === TileChar.STAIRS ||
    ch === TileChar.TRAP ||
    ch === TileChar.GOLD ||
    ch === TileChar.POTION ||
    ch === TileChar.SCROLL ||
    ch === TileChar.FOOD ||
    ch === TileChar.WEAPON ||
    ch === TileChar.ARMOR ||
    ch === TileChar.RING ||
    ch === TileChar.STICK ||
    ch === TileChar.AMULET
  );
}

/**
 * Can a monster step onto the given tile?
 * Monsters cannot walk on other monsters (except the player's tile, which is handled separately).
 */
function canStep(state: GameState, y: number, x: number): boolean {
  if (!stepOk(state, y, x)) return false;
  const m = moat(state, y, x);
  // Cannot step onto a cell occupied by another monster
  if (m !== null) return false;
  return true;
}

/**
 * Is the cell a diagonal-safe step? Diagonal movement cannot cross two walls.
 */
function diagOk(
  state: GameState,
  fromY: number,
  fromX: number,
  toY: number,
  toX: number,
): boolean {
  // If not diagonal, always ok
  if (fromY === toY || fromX === toX) return true;
  // Check that both adjacent cells in the diagonal are passable
  const ch1 = chat(state, fromY, toX);
  const ch2 = chat(state, toY, fromX);
  const pass1 =
    ch1 !== TileChar.WALL_H &&
    ch1 !== TileChar.WALL_V &&
    ch1 !== TileChar.SPACE;
  const pass2 =
    ch2 !== TileChar.WALL_H &&
    ch2 !== TileChar.WALL_V &&
    ch2 !== TileChar.SPACE;
  return pass1 && pass2;
}

/**
 * Find which room a coordinate is in. Returns the Room object, or null if in a corridor.
 */
function roomIn(
  state: GameState,
  pos: Coord,
): import("../core/types").Room | null {
  for (const r of state.rooms) {
    if ((r.flags & RoomFlag.ISGONE) !== 0) continue;
    if (
      pos.x >= r.pos.x &&
      pos.x < r.pos.x + r.max.x &&
      pos.y >= r.pos.y &&
      pos.y < r.pos.y + r.max.y
    ) {
      return r;
    }
  }
  return null;
}

// -------------------------------------------------------------------------
// Monster creation
// -------------------------------------------------------------------------

/**
 * Create a new monster of the given type (A-Z letter) at position pos.
 * Copies stats from the MONSTERS table. Sets HP = roll(lvl, 8), minimum 1.
 * For xeroc (X), the disguise is a random item character.
 */
export function newMonster(
  state: GameState,
  type: string,
  pos: Coord,
): Creature {
  const idx = type.charCodeAt(0) - "A".charCodeAt(0);
  const def = MONSTERS[idx];

  // Roll hit points
  let hp = roll(def.stats.lvl, 8);
  if (hp <= 0) hp = 1;

  // Determine disguise
  let disguise = type;
  if (type === "X") {
    // Xeroc disguises as a random item
    disguise = ITEM_CHARS[rnd(ITEM_CHARS.length)];
  }

  const monster: Creature = {
    type,
    disguise,
    pos: { x: pos.x, y: pos.y },
    turn: true,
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
    room: roomIn(state, pos),
    pack: [],
  };

  // Place the monster on the map
  const cell = state.places[index(pos.y, pos.x)];
  cell.monst = monster;

  // Give the monster items to carry based on carry percentage
  givePack(state, monster);

  // Add to monster list
  state.mlist.push(monster);

  return monster;
}

/**
 * Pick a random monster type letter appropriate for the current dungeon level.
 * Deeper levels produce tougher (higher letter) monsters.
 * If wander is true, the monster is a wandering one and can be a bit tougher.
 */
export function randmonster(state: GameState, wander: boolean): string {
  // The base range is level + (wander ? 1 : 0)
  // Pick a monster from range centered on the level
  const d = state.level + (wander ? 1 : 0);

  // In classic Rogue, the monster is picked from a range around the level
  // The range is d +/- 4, clamped to 0..25
  let base = d - 4;
  if (base < 0) base = 0;
  let range = d + 4;
  if (range > 25) range = 25;

  let pick: number;
  // Try a few times to get a valid monster
  for (let tries = 0; tries < 20; tries++) {
    pick = base + rnd(range - base + 1);
    if (pick < 0) pick = 0;
    if (pick > 25) pick = 25;
    return String.fromCharCode("A".charCodeAt(0) + pick);
  }

  // Fallback
  let idx = d;
  if (idx < 0) idx = 0;
  if (idx > 25) idx = 25;
  return String.fromCharCode("A".charCodeAt(0) + idx);
}

/**
 * Create a wandering monster. Find a spot not in the player's room,
 * create the monster, and set it running toward the player.
 */
export function wanderer(state: GameState): void {
  const playerRoom = state.player.room;

  // Find a random room that is not the player's room
  let attempts = 0;
  let ry: number, rx: number;

  // Try to find a valid floor spot outside the player's room
  do {
    // Pick a random room
    const ri = rnd(state.rooms.length);
    const room = state.rooms[ri];
    if ((room.flags & RoomFlag.ISGONE) !== 0) continue;
    if (room === playerRoom) continue;

    // Pick a random spot in the room
    ry = room.pos.y + rnd(room.max.y - 2) + 1;
    rx = room.pos.x + rnd(room.max.x - 2) + 1;

    if (ry < 1) ry = 1;
    if (ry >= NUMLINES - 1) ry = NUMLINES - 2;
    if (rx < 0) rx = 0;
    if (rx >= NUMCOLS) rx = NUMCOLS - 1;

    const ch = chat(state, ry, rx);
    const m = moat(state, ry, rx);

    if (ch === TileChar.FLOOR && m === null) {
      const type = randmonster(state, true);
      const monster = newMonster(state, type, { x: rx, y: ry });
      monster.flags |= CreatureFlag.ISRUN;
      monster.dest = { x: state.player.pos.x, y: state.player.pos.y };
      return;
    }

    attempts++;
  } while (attempts < 500);

  // If we couldn't find a good spot in rooms, try corridors
  for (let tries = 0; tries < 200; tries++) {
    ry = rnd(NUMLINES - 2) + 1;
    rx = rnd(NUMCOLS);

    const ch = chat(state, ry, rx);
    const m = moat(state, ry, rx);

    if ((ch === TileChar.FLOOR || ch === TileChar.PASSAGE) && m === null) {
      const r = roomIn(state, { x: rx, y: ry });
      if (r === playerRoom) continue;

      const type = randmonster(state, true);
      const monster = newMonster(state, type, { x: rx, y: ry });
      monster.flags |= CreatureFlag.ISRUN;
      monster.dest = { x: state.player.pos.x, y: state.player.pos.y };
      return;
    }
  }
}

/**
 * Check if the monster can see the player.
 * Monster can see player if:
 * 1) They are in the same non-dark room, OR
 * 2) They are within LAMPDIST squares
 */
function canSeePlayer(state: GameState, monster: Creature): boolean {
  const pp = state.player.pos;
  const mp = monster.pos;

  // Check distance - always can see if within lamp distance
  const dx = Math.abs(pp.x - mp.x);
  const dy = Math.abs(pp.y - mp.y);
  if (dx <= LAMPDIST && dy <= LAMPDIST) {
    return true;
  }

  // Check same room and not dark
  if (monster.room !== null && monster.room === state.player.room) {
    if ((monster.room.flags & RoomFlag.ISDARK) === 0) {
      return true;
    }
  }

  return false;
}

/**
 * Main monster AI: Try to chase toward destination.
 * If monster can see player (same room and not dark, or adjacent), chase toward player.
 * If confused, move randomly.
 * Returns true if monster moved.
 */
export function doChase(state: GameState, monster: Creature): boolean {
  const pp = state.player.pos;
  const mp = monster.pos;

  // If monster is held, it cannot move
  if ((monster.flags & CreatureFlag.ISHELD) !== 0) {
    return false;
  }

  // Determine destination
  let dest: Coord;
  if (canSeePlayer(state, monster)) {
    dest = { x: pp.x, y: pp.y };
    monster.dest = dest;
  } else if (monster.dest !== null) {
    dest = monster.dest;
  } else {
    // Wander randomly if no destination
    dest = { x: pp.x, y: pp.y };
  }

  // If confused, move randomly
  if ((monster.flags & CreatureFlag.ISHUH) !== 0) {
    const newPos = rndmove(state, monster);
    if (!samePos(newPos, mp)) {
      return moveMonsterTo(state, monster, newPos);
    }
    return false;
  }

  // Try to chase toward destination
  return chase(state, monster, dest);
}

/**
 * Try to move monster one step toward the given destination.
 * Check all 8 directions, pick the one that minimizes distance to dest.
 * Handle diagonal movement restrictions.
 * Returns true if the monster moved.
 */
export function chase(
  state: GameState,
  monster: Creature,
  dest: Coord,
): boolean {
  const mp = monster.pos;

  // If already at destination, don't move
  if (samePos(mp, dest)) return false;

  // Try moving directly toward destination first
  const dy = sign(dest.y - mp.y);
  const dx = sign(dest.x - mp.x);

  // Build a list of candidate moves, sorted by desirability
  // First try direct move, then try alternatives
  const candidates: Coord[] = [];

  // Direct move toward destination
  if (dy !== 0 || dx !== 0) {
    candidates.push({ x: mp.x + dx, y: mp.y + dy });
  }

  // Try the two component directions if moving diagonally
  if (dy !== 0 && dx !== 0) {
    candidates.push({ x: mp.x + dx, y: mp.y });
    candidates.push({ x: mp.x, y: mp.y + dy });
  } else if (dy !== 0) {
    // Moving vertically; try diagonals
    candidates.push({ x: mp.x + 1, y: mp.y + dy });
    candidates.push({ x: mp.x - 1, y: mp.y + dy });
  } else if (dx !== 0) {
    // Moving horizontally; try diagonals
    candidates.push({ x: mp.x + dx, y: mp.y + 1 });
    candidates.push({ x: mp.x + dx, y: mp.y - 1 });
  }

  // Also try all 8 directions sorted by distance to dest
  const allDirs: Coord[] = [];
  for (let ddy = -1; ddy <= 1; ddy++) {
    for (let ddx = -1; ddx <= 1; ddx++) {
      if (ddy === 0 && ddx === 0) continue;
      allDirs.push({ x: mp.x + ddx, y: mp.y + ddy });
    }
  }
  // Sort by distance to destination
  allDirs.sort((a, b) => distSq(a, dest) - distSq(b, dest));

  for (const dir of allDirs) {
    // Check if already in candidates to avoid duplicates
    if (candidates.some((c) => c.x === dir.x && c.y === dir.y)) continue;
    candidates.push(dir);
  }

  // Try each candidate position
  for (const newPos of candidates) {
    const ny = newPos.y;
    const nx = newPos.x;

    // Bounds check
    if (ny < 1 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) continue;

    // Check if this is the player's position (attack instead of move)
    if (nx === state.player.pos.x && ny === state.player.pos.y) {
      // Return false; the caller (moveMonst) will handle attacking
      return false;
    }

    // Check if the cell is passable for the monster
    if (!canStep(state, ny, nx)) continue;

    // Check diagonal movement restrictions
    if (!diagOk(state, mp.y, mp.x, ny, nx)) continue;

    // If monster is in a room, check if it can go through the door
    // Monsters generally avoid going through passages unless they're running
    return moveMonsterTo(state, monster, newPos);
  }

  return false;
}

/**
 * Return a random valid adjacent position for confused monster movement.
 */
export function rndmove(state: GameState, monster: Creature): Coord {
  const mp = monster.pos;

  // Try random directions
  for (let attempts = 0; attempts < 20; attempts++) {
    const dy = rnd(3) - 1; // -1, 0, or 1
    const dx = rnd(3) - 1;
    if (dy === 0 && dx === 0) continue;

    const ny = mp.y + dy;
    const nx = mp.x + dx;

    if (ny < 1 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) continue;

    // Allow stepping onto player position (will trigger attack)
    if (nx === state.player.pos.x && ny === state.player.pos.y) {
      return { x: nx, y: ny };
    }

    if (!canStep(state, ny, nx)) continue;
    if (!diagOk(state, mp.y, mp.x, ny, nx)) continue;

    return { x: nx, y: ny };
  }

  // Couldn't find a valid move, stay in place
  return { x: mp.x, y: mp.y };
}

/**
 * Actually move a monster to a new position on the map.
 * Returns true if the move succeeded.
 */
function moveMonsterTo(
  state: GameState,
  monster: Creature,
  newPos: Coord,
): boolean {
  const oldIdx = index(monster.pos.y, monster.pos.x);
  const newIdx = index(newPos.y, newPos.x);

  // Restore old cell
  const oldCell = state.places[oldIdx];
  if (oldCell.monst === monster) {
    oldCell.monst = null;
    // Restore the old character if the monster was displayed
    if (oldCell.ch === monster.type || oldCell.ch === monster.disguise) {
      oldCell.ch = monster.oldch;
    }
  }

  // Save the character at the new position
  const newCell = state.places[newIdx];
  monster.oldch = newCell.ch;

  // Place monster in new cell
  newCell.monst = monster;
  monster.pos = { x: newPos.x, y: newPos.y };

  // Update room assignment
  monster.room = roomIn(state, newPos);

  return true;
}

/**
 * Execute one monster's turn.
 * If monster is held, skip.
 * If confused, move randomly.
 * If running, chase player.
 * If player is adjacent, attack.
 */
export function moveMonst(state: GameState, monster: Creature): void {
  // If the monster is held, skip
  if ((monster.flags & CreatureFlag.ISHELD) !== 0) {
    return;
  }

  // Check if the monster is slow (only moves every other turn)
  if ((monster.flags & CreatureFlag.ISSLOW) !== 0) {
    monster.turn = !monster.turn;
    if (!monster.turn) return;
  }

  // If the monster is hasted, it gets an extra move (we handle this by calling twice)
  const hasted = (monster.flags & CreatureFlag.ISHASTE) !== 0;
  const numMoves = hasted ? 2 : 1;

  for (let move = 0; move < numMoves; move++) {
    // Check if the player is adjacent -> attack
    const pp = state.player.pos;
    const mp = monster.pos;
    const dx = Math.abs(pp.x - mp.x);
    const dy = Math.abs(pp.y - mp.y);

    if (dx <= 1 && dy <= 1 && !(dx === 0 && dy === 0)) {
      // Player is adjacent - attack!
      // We don't import attack() here to avoid circular deps;
      // instead, we set a flag and let the game loop handle it.
      // For now, we'll do the attack inline by calling the combat module.
      // The attack function should be called from the game loop.
      // We return here and let the game loop handle the attack.
      return;
    }

    // If monster is running, chase
    if ((monster.flags & CreatureFlag.ISRUN) !== 0) {
      // If confused, random movement
      if ((monster.flags & CreatureFlag.ISHUH) !== 0) {
        const newPos = rndmove(state, monster);
        if (!samePos(newPos, mp)) {
          // Check if the random move would land on the player
          if (newPos.x === pp.x && newPos.y === pp.y) {
            return; // let game loop handle attack
          }
          moveMonsterTo(state, monster, newPos);
        }
      } else {
        // Normal chase
        doChase(state, monster);
      }
    }

    // Regeneration: if the monster has ISREGEN, heal 1 HP
    if ((monster.flags & CreatureFlag.ISREGEN) !== 0) {
      if (monster.stats.hpt < monster.stats.maxhp) {
        monster.stats.hpt++;
      }
    }
  }
}

/**
 * Process all monsters on the level.
 * Iterate mlist and call moveMonst for each.
 */
export function runners(state: GameState): void {
  // Copy the list since monsters may be removed during iteration
  const monsters = [...state.mlist];
  for (const monster of monsters) {
    // Check that the monster is still alive and on the level
    if (state.mlist.indexOf(monster) === -1) continue;
    if (monster.stats.hpt <= 0) continue;

    moveMonst(state, monster);
  }
}

/**
 * Wake up a monster at the given position.
 * Set ISRUN flag if appropriate: mean monsters always wake,
 * others wake based on proximity.
 */
export function wakeMonster(
  state: GameState,
  y: number,
  x: number,
): Creature | null {
  const cell = state.places[index(y, x)];
  const monster = cell.monst;
  if (monster === null) return null;

  // Already running
  if ((monster.flags & CreatureFlag.ISRUN) !== 0) return monster;

  const pp = state.player.pos;
  const dx = Math.abs(pp.x - x);
  const dy = Math.abs(pp.y - y);
  const dist = Math.max(dx, dy);

  // Mean monsters always wake up
  if ((monster.flags & CreatureFlag.ISMEAN) !== 0) {
    monster.flags |= CreatureFlag.ISRUN;
    monster.dest = { x: pp.x, y: pp.y };
    return monster;
  }

  // Others wake up based on proximity and a random check
  // Closer = more likely to wake
  if (dist <= LAMPDIST && rnd(dist + 1) === 0) {
    monster.flags |= CreatureFlag.ISRUN;
    monster.dest = { x: pp.x, y: pp.y };
  }

  return monster;
}

/**
 * Can the player see this monster?
 * Returns false if the monster is invisible and the player cannot see invisible.
 */
export function seeMonst(state: GameState, monster: Creature): boolean {
  // If the monster is invisible
  if ((monster.flags & CreatureFlag.ISINVIS) !== 0) {
    // Player needs CANSEE flag to see invisible monsters
    if ((state.player.flags & CreatureFlag.CANSEE) === 0) {
      return false;
    }
  }

  const pp = state.player.pos;
  const mp = monster.pos;
  const dx = Math.abs(pp.x - mp.x);
  const dy = Math.abs(pp.y - mp.y);

  // If player is blind, can only see adjacent
  if ((state.player.flags & CreatureFlag.ISBLIND) !== 0) {
    return dx <= 1 && dy <= 1;
  }

  // If in the same room and room is lit, can see
  if (monster.room !== null && monster.room === state.player.room) {
    if ((monster.room.flags & RoomFlag.ISDARK) === 0) {
      return true;
    }
  }

  // Can see if within lamp distance
  if (dx <= LAMPDIST && dy <= LAMPDIST) {
    return true;
  }

  return false;
}

/**
 * Remove a monster from the map and mlist.
 * If wasKill and the monster carries items, drop them at the monster's position.
 */
export function removeMonster(
  state: GameState,
  pos: Coord,
  monster: Creature,
  wasKill: boolean,
): void {
  // Remove from map
  const cell = state.places[index(pos.y, pos.x)];
  if (cell.monst === monster) {
    cell.monst = null;
    // Restore the character that was under the monster
    cell.ch = monster.oldch;
  }

  // Remove from mlist
  const idx = state.mlist.indexOf(monster);
  if (idx !== -1) {
    state.mlist.splice(idx, 1);
  }

  // If killed and has items, drop them
  if (wasKill && monster.pack.length > 0) {
    for (const item of monster.pack) {
      item.pos = { x: pos.x, y: pos.y };
      state.lvlObj.push(item);
      // Place the item on the map if the cell is clear
      const dropCell = state.places[index(pos.y, pos.x)];
      if (dropCell.monst === null) {
        dropCell.ch = item.type;
      }
    }
    monster.pack = [];
  }
}

/**
 * Give a monster random items to carry based on its carry percentage.
 * From the MONSTERS table carry field.
 */
export function givePack(state: GameState, monster: Creature): void {
  const idx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
  if (idx < 0 || idx >= MONSTERS.length) return;

  const def = MONSTERS[idx];
  const carry = def.carry;

  if (carry <= 0) return;

  // Roll to see if the monster carries something
  if (rnd(100) < carry) {
    // Create a random item using a simplified inline approach
    // (The full newThing is in items.ts; here we create a basic item)
    const item = createBasicItem(state);
    monster.pack.push(item);
  }
}

/**
 * Create a basic random item for a monster's pack.
 * This is a simplified version - the full newThing is in items.ts.
 */
function createBasicItem(state: GameState): Item {
  // Probability table for item types
  const r = rnd(100);
  let type: string;
  let which: number;
  let damage = "";
  let hurldmg = "";
  let launch = -1;
  let flags = 0;
  let count = 1;
  let group = 0;
  let arm = 0;

  if (r < 26) {
    // Potion
    type = TileChar.POTION;
    which = pickFromProb(state.potionInfo);
  } else if (r < 36) {
    // Scroll
    type = TileChar.SCROLL;
    which = pickFromProb(state.scrollInfo);
  } else if (r < 46) {
    // Food
    type = TileChar.FOOD;
    which = 0;
  } else if (r < 60) {
    // Weapon
    type = TileChar.WEAPON;
    which = pickFromProb(state.weaponInfo);
    damage = weaponDamage(which);
    hurldmg = weaponHurl(which);
    const bonus = rnd(5) === 0 ? rnd(3) + 1 : 0;
    const cursed = rnd(10) === 0;
    if (which === 3) {
      // ARROW
      count = rnd(8) + 8;
      group = newGroup();
      launch = 2; // BOW
      flags = 0x08; // ISMANY
    } else if (which === 6) {
      // DART
      count = rnd(8) + 8;
      group = newGroup();
      flags = 0x08; // ISMANY
    } else if (which === 7) {
      // SHIRAKEN
      count = rnd(8) + 8;
      group = newGroup();
      flags = 0x08; // ISMANY
    }
    return {
      type,
      pos: { x: 0, y: 0 },
      text: "",
      launch,
      packch: "",
      damage,
      hurldmg,
      count,
      which,
      hplus: cursed ? -(rnd(3) + 1) : bonus,
      dplus: cursed ? -(rnd(3) + 1) : bonus,
      arm: 0,
      flags: cursed ? flags | 0x01 : flags,
      group,
      label: "",
    };
  } else if (r < 75) {
    // Armor
    type = TileChar.ARMOR;
    which = pickFromProb(state.armorInfo);
    const armorClasses = [8, 7, 7, 6, 5, 4, 4, 3];
    arm = armorClasses[which] || 7;
    const bonus = rnd(5) === 0 ? rnd(3) + 1 : 0;
    const cursed = rnd(10) === 0;
    return {
      type,
      pos: { x: 0, y: 0 },
      text: "",
      launch: -1,
      packch: "",
      damage: "",
      hurldmg: "",
      count: 1,
      which,
      hplus: 0,
      dplus: 0,
      arm: cursed ? arm + (rnd(3) + 1) : arm - bonus,
      flags: cursed ? 0x01 : 0,
      group: 0,
      label: "",
    };
  } else if (r < 83) {
    // Ring
    type = TileChar.RING;
    which = pickFromProb(state.ringInfo);
  } else {
    // Stick
    type = TileChar.STICK;
    which = pickFromProb(state.stickInfo);
  }

  return {
    type,
    pos: { x: 0, y: 0 },
    text: "",
    launch,
    packch: "",
    damage,
    hurldmg,
    count,
    which,
    hplus: 0,
    dplus: 0,
    arm,
    flags,
    group,
    label: "",
  };
}

/** Pick an index from an ObjInfo probability table */
function pickFromProb(info: import("../core/types").ObjInfo[]): number {
  const r = rnd(100);
  for (let i = 0; i < info.length; i++) {
    if (r < info[i].prob) return i;
  }
  return info.length - 1;
}

/** Weapon melee damage lookup */
function weaponDamage(which: number): string {
  const dmgs = [
    "2x4",
    "3x4",
    "1x1",
    "1x1",
    "1x6",
    "4x4",
    "1x1",
    "1x2",
    "2x3",
    "0x0",
  ];
  return dmgs[which] || "1x2";
}

/** Weapon hurl damage lookup */
function weaponHurl(which: number): string {
  const dmgs = [
    "1x3",
    "1x2",
    "1x1",
    "2x3",
    "1x4",
    "1x2",
    "1x3",
    "2x4",
    "1x6",
    "0x0",
  ];
  return dmgs[which] || "1x2";
}

/** Generate a unique group number for stacking */
let _groupCounter = 100;
function newGroup(): number {
  return ++_groupCounter;
}
