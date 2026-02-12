// ============================================================================
// rogue-ts: Game Loop, Command Processing, Movement, and Player Actions
// Port of the classic C Rogue command system
// ============================================================================

import {
  GameState,
  Coord,
  Creature,
  Item,
  Room,
  CreatureFlag,
  ObjFlag,
  TileChar,
  TrapType,
  RingType,
  HungerState,
  MapFlag,
  RoomFlag,
  PotionType,
  ScrollType,
  MAXPACK,
  NUMLINES,
  NUMCOLS,
  LAMPDIST,
  BEARTIME,
  SLEEPTIME,
  HUNGERTIME,
  STOMACHSIZE,
  MONSTERS,
  E_LEVELS,
  ARMOR_CLASS,
  WEAPON_INFO,
  ARMOR_INFO,
  POTION_INFO,
  SCROLL_INFO,
  RING_INFO,
  STICK_INFO,
  WEAPON_DAMAGE,
  WEAPON_HURL,
  rnd,
  roll,
  index,
} from "../core/types";

import { doDaemons } from "./daemons";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Callback type for when we need player input */
export type InputCallback = (key: string) => void;

/** Pending input request */
export interface InputRequest {
  prompt: string;
  callback: InputCallback;
  type: "direction" | "inventory" | "key" | "yesno";
  itemType?: string; // for inventory selection
}

/** Result of processing a command */
export interface CommandResult {
  messages: string[];
  needsInput?: InputRequest;
  gameOver?: boolean;
}

// ---------------------------------------------------------------------------
// Direction Maps
// ---------------------------------------------------------------------------

/** Map arrow keys and vi keys to delta y,x */
const MOVE_KEYS: Record<string, [number, number]> = {
  h: [0, -1],
  ArrowLeft: [0, -1],
  j: [1, 0],
  ArrowDown: [1, 0],
  k: [-1, 0],
  ArrowUp: [-1, 0],
  l: [0, 1],
  ArrowRight: [0, 1],
  y: [-1, -1],
  u: [-1, 1],
  b: [1, -1],
  n: [1, 1],
};

const RUN_KEYS: Record<string, [number, number]> = {
  H: [0, -1],
  J: [1, 0],
  K: [-1, 0],
  L: [0, 1],
  Y: [-1, -1],
  U: [-1, 1],
  B: [1, -1],
  N: [1, 1],
};

// Track run direction for running mode
let runDir: [number, number] = [0, 0];

// ---------------------------------------------------------------------------
// Main Game Loop
// ---------------------------------------------------------------------------

/**
 * The main command dispatcher. Takes a keypress, executes the command,
 * processes daemons, returns messages to display.
 */
export function processCommand(state: GameState, key: string): CommandResult {
  // Clear messages for this turn
  state.messages = [];
  state.after = true;

  // If player is asleep/held (noCommand), decrement and skip
  if (state.noCommand > 0) {
    state.noCommand -= 1;
    if (state.noCommand === 0) {
      state.messages.push("you can move again");
    } else {
      state.messages.push("you are unable to move");
    }
    doDaemons(state);
    return buildResult(state);
  }

  // If player is bear-trapped (noMove), decrement and skip
  if (state.noMove > 0) {
    state.noMove -= 1;
    if (state.noMove === 0) {
      state.messages.push("you pull free from the bear trap");
    } else {
      state.messages.push("you are stuck in a bear trap");
    }
    doDaemons(state);
    return buildResult(state);
  }

  // If we are running, continue the run
  if (state.running) {
    const msgs = doRunStep(state, runDir[0], runDir[1]);
    state.messages.push(...msgs);
    if (state.after) {
      doDaemons(state);
    }
    return buildResult(state);
  }

  // Process the key through the command map
  let result: CommandResult | null = null;

  // Movement keys
  if (key in MOVE_KEYS) {
    const [dy, dx] = MOVE_KEYS[key];
    const msgs = doMove(state, dy, dx);
    state.messages.push(...msgs);
  } else if (key in RUN_KEYS) {
    const [dy, dx] = RUN_KEYS[key];
    const msgs = doRun(state, dy, dx);
    state.messages.push(...msgs);
  } else {
    // Action keys
    switch (key) {
      case ">":
        state.messages.push(...goDown(state));
        break;

      case "<":
        state.messages.push(...goUp(state));
        break;

      case "s":
        state.messages.push(...search(state));
        break;

      case ".":
        state.messages.push(...rest(state));
        break;

      case "i":
        result = showInventory(state);
        state.after = false;
        break;

      case "q": // quaff potion
        result = handleInventoryAction(
          state,
          TileChar.POTION,
          "quaff which potion?",
          quaffPotion,
        );
        break;

      case "r": // read scroll
        result = handleInventoryAction(
          state,
          TileChar.SCROLL,
          "read which scroll?",
          readScroll,
        );
        break;

      case "e": // eat food
        result = handleInventoryAction(
          state,
          TileChar.FOOD,
          "eat what?",
          eatFood,
        );
        break;

      case "w": // wield weapon
        result = handleInventoryAction(
          state,
          TileChar.WEAPON,
          "wield which weapon?",
          wieldWeapon,
        );
        break;

      case "W": // wear armor
        result = handleInventoryAction(
          state,
          TileChar.ARMOR,
          "wear which armor?",
          wearArmor,
        );
        break;

      case "T":
        state.messages.push(...takeOff(state));
        break;

      case "d": // drop item
        result = handleInventoryAction(state, "", "drop what?", dropItem);
        break;

      case "t": // throw
        result = handleDirectionAction(
          state,
          "throw in which direction?",
          throwItem,
        );
        break;

      case "z": // zap wand
        result = handleDirectionAction(
          state,
          "zap in which direction?",
          zapWand,
        );
        break;

      case ",":
        state.messages.push(...pickUp(state));
        break;

      case "?":
        result = {
          messages: showHelp(),
          needsInput: undefined,
          gameOver: false,
        };
        state.after = false;
        break;

      case "/":
        result = {
          messages: ["what character do you want to identify?"],
          needsInput: {
            prompt: "identify what?",
            callback: (ch: string) => {
              state.messages.push(identifyChar(ch));
            },
            type: "key",
          },
        };
        state.after = false;
        break;

      case "P": // put on ring
        result = handleInventoryAction(
          state,
          TileChar.RING,
          "put on which ring?",
          putOnRing,
        );
        break;

      case "R": // remove ring
        result = handleRemoveRing(state);
        break;

      case "c": // call/name item
        result = handleInventoryAction(state, "", "name what?", callItem);
        state.after = false;
        break;

      case "D":
        state.messages.push(...discovered(state));
        state.after = false;
        break;

      case ")":
        state.messages.push(...showWeapon(state));
        state.after = false;
        break;

      case "]":
        state.messages.push(...showArmor(state));
        state.after = false;
        break;

      case "=":
        state.messages.push(...showRings(state));
        state.after = false;
        break;

      case "@":
        state.messages.push(getStatusLine(state));
        state.after = false;
        break;

      case "v":
        state.messages.push(version());
        state.after = false;
        break;

      default:
        state.messages.push("unknown command '" + key + "'");
        state.after = false;
        break;
    }
  }

  // After command, if state.after is true, run daemons
  if (state.after && !state.running) {
    doDaemons(state);
  }

  if (result) {
    // Merge result messages
    result.messages = [...state.messages, ...result.messages];
    result.gameOver = !state.playing;
    return result;
  }

  return buildResult(state);
}

/**
 * Build the standard command result from current state.
 */
function buildResult(state: GameState): CommandResult {
  return {
    messages: [...state.messages],
    gameOver: !state.playing ? true : undefined,
  };
}

// ---------------------------------------------------------------------------
// Movement Functions
// ---------------------------------------------------------------------------

/**
 * Move player by dy,dx. Check target cell for walls, monsters, traps, etc.
 */
export function doMove(state: GameState, dy: number, dx: number): string[] {
  const messages: string[] = [];
  const player = state.player;
  const ny = player.pos.y + dy;
  const nx = player.pos.x + dx;

  // Bounds check
  if (ny < 0 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) {
    state.after = false;
    return ["you can't move there"];
  }

  const cell = state.places[index(ny, nx)];
  const ch = cell.ch;

  // If confused, randomize direction
  if (state.player.flags & CreatureFlag.ISHUH) {
    if (rnd(5) !== 0) {
      // Random direction
      const newDy = rnd(3) - 1;
      const newDx = rnd(3) - 1;
      if (newDy === 0 && newDx === 0) {
        state.after = false;
        return ["you are too confused to move"];
      }
      const confNy = player.pos.y + newDy;
      const confNx = player.pos.x + newDx;
      if (
        confNy >= 0 &&
        confNy < NUMLINES - 1 &&
        confNx >= 0 &&
        confNx < NUMCOLS
      ) {
        const confCell = state.places[index(confNy, confNx)];
        if (stepOk(confCell.ch)) {
          return doMoveToPos(state, confNy, confNx);
        }
      }
      state.after = false;
      return ["you stumble around in confusion"];
    }
  }

  // Check what's at the target position
  if (
    ch === TileChar.WALL_H ||
    ch === TileChar.WALL_V ||
    ch === TileChar.SPACE
  ) {
    state.after = false;
    if (state.running) {
      state.running = false;
    }
    return [];
  }

  // Monster at target - attack it
  if (cell.monst !== null) {
    return playerAttack(state, cell.monst);
  }

  return doMoveToPos(state, ny, nx);
}

/**
 * Actually move the player to a specific position.
 * Handles doors, traps, items on ground, room transitions.
 */
function doMoveToPos(state: GameState, ny: number, nx: number): string[] {
  const messages: string[] = [];
  const player = state.player;
  const cell = state.places[index(ny, nx)];
  const ch = cell.ch;

  if (!stepOk(ch) && cell.monst === null) {
    state.after = false;
    if (state.running) {
      state.running = false;
    }
    return [];
  }

  // If there's a monster, attack instead of moving
  if (cell.monst !== null) {
    return playerAttack(state, cell.monst);
  }

  // Save old position
  state.oldpos = { ...player.pos };
  const oldCell = state.places[index(player.pos.y, player.pos.x)];

  // Restore the old cell's display character
  // (remove the '@' and put back whatever was there)
  // The oldch field on the player tracks what was under them

  // Move player
  player.pos.y = ny;
  player.pos.x = nx;

  // Handle room transitions
  const oldRoom = player.room;
  const newRoom = getRoomAt(state, nx, ny);

  if (ch === TileChar.DOOR) {
    if (newRoom && newRoom !== oldRoom) {
      enterRoom(state, newRoom);
    }
    if (state.running && state.doorStop) {
      state.running = false;
    }
  }

  if (oldRoom && newRoom !== oldRoom) {
    leaveRoom(state, oldRoom);
  }

  if (newRoom) {
    player.room = newRoom;
  }

  // Handle traps
  if (ch === TileChar.TRAP) {
    // Only spring trap if not levitating
    if (!(player.flags & CreatureFlag.ISLEVIT)) {
      const trapMsg = beTrapped(state, { x: nx, y: ny });
      if (trapMsg) messages.push(trapMsg);
    }
  }

  // Check for items on the ground
  const itemOnGround = findItemAt(state, nx, ny);
  if (itemOnGround) {
    messages.push("you see " + describeItem(state, itemOnGround));
    if (state.running) {
      state.running = false;
    }
  }

  // Handle stairs
  if (ch === TileChar.STAIRS) {
    if (state.running) {
      state.running = false;
    }
  }

  // Update vision
  look(state);

  return messages;
}

/**
 * Start running in a direction. Keep calling doMove until hitting
 * wall, door, monster, or fork in corridor.
 */
export function doRun(state: GameState, dy: number, dx: number): string[] {
  state.running = true;
  runDir = [dy, dx];
  return doRunStep(state, dy, dx);
}

/**
 * Execute one step of a run.
 */
function doRunStep(state: GameState, dy: number, dx: number): string[] {
  const player = state.player;
  const ny = player.pos.y + dy;
  const nx = player.pos.x + dx;

  // Check bounds
  if (ny < 0 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) {
    state.running = false;
    return [];
  }

  const cell = state.places[index(ny, nx)];

  // Stop running on wall, space
  if (
    cell.ch === TileChar.WALL_H ||
    cell.ch === TileChar.WALL_V ||
    cell.ch === TileChar.SPACE
  ) {
    state.running = false;
    return [];
  }

  // Stop running on monster
  if (cell.monst !== null) {
    state.running = false;
    return doMove(state, dy, dx);
  }

  // Stop running on door (if doorStop is set)
  if (cell.ch === TileChar.DOOR && state.doorStop) {
    state.running = false;
    return doMove(state, dy, dx);
  }

  // In a passage, check if there's a fork (more than one exit besides where we came from)
  if (cell.ch === TileChar.PASSAGE) {
    let exits = 0;
    for (let ddy = -1; ddy <= 1; ddy++) {
      for (let ddx = -1; ddx <= 1; ddx++) {
        if (ddy === 0 && ddx === 0) continue;
        if (ddy === -dy && ddx === -dx) continue; // Don't count where we came from
        const cy = ny + ddy;
        const cx = nx + ddx;
        if (cy >= 0 && cy < NUMLINES - 1 && cx >= 0 && cx < NUMCOLS) {
          const adjacent = state.places[index(cy, cx)];
          if (stepOk(adjacent.ch) || adjacent.monst !== null) {
            exits++;
          }
        }
      }
    }
    // If there's more than one way to go (fork), stop
    if (exits > 1) {
      state.running = false;
      return doMove(state, dy, dx);
    }
  }

  return doMove(state, dy, dx);
}

/**
 * Can the player step on this tile?
 */
export function stepOk(ch: string): boolean {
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
    ch === TileChar.AMULET ||
    ch === TileChar.RING ||
    ch === TileChar.STICK ||
    ch === TileChar.TRAP
  );
}

// ---------------------------------------------------------------------------
// Trap Handling
// ---------------------------------------------------------------------------

/**
 * Handle stepping on a trap. Based on trap type:
 * DOOR, ARROW, SLEEP, BEAR, TELEP, DART, RUST, MYST
 */
export function beTrapped(state: GameState, pos: Coord): string {
  const cell = state.places[index(pos.y, pos.x)];
  const flags = cell.flags;
  const trapType = flags & MapFlag.F_TMASK;

  // Make the trap visible
  cell.ch = TileChar.TRAP;
  cell.flags |= MapFlag.F_SEEN;

  switch (trapType) {
    case TrapType.DOOR: {
      // Trapdoor - fall to next level
      state.level += 1;
      if (state.level > state.maxLevel) {
        state.maxLevel = state.level;
      }
      return "you fell through a trap door!";
    }

    case TrapType.ARROW: {
      // Arrow trap - take 1d6 damage
      const damage = roll(1, 6);
      state.player.stats.hpt -= damage;
      if (state.player.stats.hpt <= 0) {
        state.playing = false;
        return "an arrow killed you";
      }
      return "an arrow shot out and hit you";
    }

    case TrapType.SLEEP: {
      // Sleeping gas - fall asleep for SLEEPTIME turns
      state.noCommand += SLEEPTIME;
      state.player.flags &= ~CreatureFlag.ISRUN;
      return "a strange white mist envelops you and you fall asleep";
    }

    case TrapType.BEAR: {
      // Bear trap - held in place for BEARTIME turns
      state.noMove += BEARTIME;
      return "you are caught in a bear trap";
    }

    case TrapType.TELEP: {
      // Teleport trap
      const msgs = teleport(state);
      return "you teleport to a new location";
    }

    case TrapType.DART: {
      // Dart trap - take 1d4 damage, maybe lose strength
      const damage = roll(1, 4);
      state.player.stats.hpt -= damage;
      if (state.player.stats.hpt <= 0) {
        state.playing = false;
        return "a poisoned dart killed you";
      }
      // 50% chance to lose strength
      if (rnd(2) === 0 && !hasRing(state, RingType.SUSTSTR)) {
        if (state.player.stats.str > 1) {
          state.player.stats.str -= 1;
        }
        return "a small dart hit you and you feel weaker";
      }
      return "a small dart just hit you in the shoulder";
    }

    case TrapType.RUST: {
      // Rust trap - degrade armor
      if (state.curArmor) {
        if (state.curArmor.flags & ObjFlag.ISPROT) {
          return "a gush of water hits you on the head";
        }
        state.curArmor.arm += 1; // Higher = worse
        return "a gush of water hits you and your armor weakens";
      }
      return "a gush of water hits you on the head";
    }

    case TrapType.MYST: {
      // Mysterious trap - random funny message
      const funnyMessages = [
        "you hear a strange noise",
        "you feel a cold wind blowing",
        "you hear a hollow voice say 'fool!'",
        "you feel a tingle run down your spine",
        "you hear a faint cackling in the distance",
        "you notice a cobweb on the ceiling",
        "a puff of blue smoke appears out of thin air",
        "you feel as though someone is watching you",
      ];
      return funnyMessages[rnd(funnyMessages.length)];
    }

    default:
      return "you triggered an unknown trap";
  }
}

// ---------------------------------------------------------------------------
// Combat - Player attacks monster
// ---------------------------------------------------------------------------

/**
 * Player attacks a monster.
 * Roll to hit based on player level and weapon, deal damage, check kill.
 */
function playerAttack(state: GameState, monster: Creature): string[] {
  const messages: string[] = [];
  const player = state.player;
  state.quiet = 0; // Reset quiet counter

  const monIdx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
  const mdef = MONSTERS[monIdx];
  const mname = mdef ? mdef.name : "monster";

  // Get weapon damage string
  let dmgStr = player.stats.dmg; // default unarmed damage
  let hitBonus = 0;
  let dmgBonus = 0;

  if (state.curWeapon) {
    dmgStr = state.curWeapon.damage || "1x4";
    hitBonus += state.curWeapon.hplus;
    dmgBonus += state.curWeapon.dplus;
  }

  // Ring of add hit
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring && ring.which === RingType.ADDHIT) {
      hitBonus += ring.arm;
    }
    if (ring && ring.which === RingType.ADDDAM) {
      dmgBonus += ring.arm;
    }
  }

  // Roll to hit: d20 + player level + hitBonus vs monster AC
  const toHit = rnd(20) + 1;
  const monsterAC = monster.stats.arm;
  const needed = 20 - player.stats.lvl - monsterAC - hitBonus;

  if (toHit >= needed || toHit === 20) {
    // Hit! Roll damage
    const damage = rollDamageString(dmgStr) + dmgBonus;
    const actualDmg = Math.max(0, damage);
    monster.stats.hpt -= actualDmg;

    if (state.terse) {
      messages.push(`you hit`);
    } else {
      messages.push(`you hit the ${mname}`);
    }

    state.hasHit = true;

    // Check if monster is dead
    if (monster.stats.hpt <= 0) {
      messages.push(...killMonster(state, monster, mname));
    }
  } else {
    if (state.terse) {
      messages.push(`you miss`);
    } else {
      messages.push(`you miss the ${mname}`);
    }
  }

  return messages;
}

/**
 * Handle killing a monster. Award exp, possibly drop items.
 */
function killMonster(
  state: GameState,
  monster: Creature,
  mname: string,
): string[] {
  const messages: string[] = [];

  if (state.terse) {
    messages.push(`defeated ${mname}`);
  } else {
    messages.push(`you defeated the ${mname}`);
  }

  // Award experience
  const monIdx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
  const mdef = MONSTERS[monIdx];
  if (mdef) {
    state.player.stats.exp += mdef.stats.exp;
    checkLevel(state, messages);
  }

  // Remove monster from map and mlist
  const cell = state.places[index(monster.pos.y, monster.pos.x)];
  if (cell.monst === monster) {
    cell.monst = null;
  }

  const idx = state.mlist.indexOf(monster);
  if (idx >= 0) {
    state.mlist.splice(idx, 1);
  }

  // Chance to drop item based on monster's carry chance
  if (mdef && rnd(100) < mdef.carry) {
    // Create a random item drop
    const drop = createRandomDrop(state, monster.pos);
    if (drop) {
      state.lvlObj.push(drop);
      // Show item character on map
      cell.ch = drop.type;
    }
  }

  return messages;
}

/**
 * Check if the player should level up.
 */
function checkLevel(state: GameState, messages: string[]): void {
  const player = state.player;
  let newLevel = 1;

  for (let i = 0; i < E_LEVELS.length; i++) {
    if (player.stats.exp >= E_LEVELS[i]) {
      newLevel = i + 2;
    } else {
      break;
    }
  }

  if (newLevel > player.stats.lvl) {
    const oldLevel = player.stats.lvl;
    player.stats.lvl = newLevel;

    // Gain HP
    const hpGain = roll(newLevel - oldLevel, 10);
    player.stats.maxhp += hpGain;
    player.stats.hpt += hpGain;

    messages.push(`welcome to level ${newLevel}`);
  }
}

/**
 * Create a random item for a monster drop.
 */
function createRandomDrop(state: GameState, pos: Coord): Item | null {
  const types = [
    TileChar.POTION,
    TileChar.SCROLL,
    TileChar.FOOD,
    TileChar.WEAPON,
    TileChar.ARMOR,
    TileChar.RING,
    TileChar.STICK,
  ];
  const itemType = types[rnd(types.length)];

  const item: Item = {
    type: itemType,
    pos: { ...pos },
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
    case TileChar.POTION:
      item.which = rnd(POTION_INFO.length);
      break;
    case TileChar.SCROLL:
      item.which = rnd(SCROLL_INFO.length);
      break;
    case TileChar.FOOD:
      item.which = 0;
      break;
    case TileChar.WEAPON: {
      const wtype = rnd(WEAPON_INFO.length - 1); // Skip flame
      item.which = wtype;
      item.damage = WEAPON_DAMAGE[wtype];
      item.hurldmg = WEAPON_HURL[wtype];
      // Random bonus/penalty
      if (rnd(100) < 10) {
        item.hplus = 1 + rnd(3);
        item.dplus = 1 + rnd(3);
      } else if (rnd(100) < 10) {
        item.hplus = -(1 + rnd(3));
        item.dplus = 0;
        item.flags |= ObjFlag.ISCURSED;
      }
      break;
    }
    case TileChar.ARMOR: {
      const atype = rnd(ARMOR_INFO.length);
      item.which = atype;
      item.arm = ARMOR_CLASS[atype];
      // Random bonus/penalty
      if (rnd(100) < 20) {
        item.arm -= 1 + rnd(3);
      } else if (rnd(100) < 10) {
        item.arm += 1 + rnd(3);
        item.flags |= ObjFlag.ISCURSED;
      }
      break;
    }
    case TileChar.RING:
      item.which = rnd(RING_INFO.length);
      item.arm = rnd(2) === 0 ? 1 : rnd(2) === 0 ? -1 : 0;
      if (item.arm < 0) item.flags |= ObjFlag.ISCURSED;
      break;
    case TileChar.STICK:
      item.which = rnd(STICK_INFO.length);
      item.damage = "1x1";
      item.arm = rnd(8) + 3; // charges
      break;
  }

  return item;
}

// ---------------------------------------------------------------------------
// Staircase Functions
// ---------------------------------------------------------------------------

/**
 * Go down stairs. Must be standing on stairs. Increment level.
 */
export function goDown(state: GameState): string[] {
  const py = state.player.pos.y;
  const px = state.player.pos.x;
  const cell = state.places[index(py, px)];

  if (cell.ch !== TileChar.STAIRS) {
    return ["you can't go down here"];
  }

  state.level += 1;
  if (state.level > state.maxLevel) {
    state.maxLevel = state.level;
  }

  // The level generation will be triggered by the UI/game loop
  // For now, signal that we need a new level
  state.messages.push(`you descend to level ${state.level}`);

  // Generate new level (placeholder - actual level gen is in dungeon module)
  clearLevel(state);

  return [];
}

/**
 * Go up stairs. Must be standing on stairs. Must have amulet to ascend.
 * If level becomes 0, player wins!
 */
export function goUp(state: GameState): string[] {
  const py = state.player.pos.y;
  const px = state.player.pos.x;
  const cell = state.places[index(py, px)];

  if (cell.ch !== TileChar.STAIRS) {
    return ["you can't go up here"];
  }

  if (!state.amulet) {
    return ["your way is magically blocked"];
  }

  state.level -= 1;

  if (state.level <= 0) {
    // Player wins!
    state.messages.push("you escaped the dungeon with the Amulet of Yendor!");
    state.messages.push("congratulations, you win!");
    state.playing = false;
    return [];
  }

  state.messages.push(`you ascend to level ${state.level}`);
  clearLevel(state);

  return [];
}

/**
 * Clear the level for regeneration.
 */
function clearLevel(state: GameState): void {
  // Clear the map
  for (let i = 0; i < state.places.length; i++) {
    state.places[i] = { ch: TileChar.SPACE, flags: 0, monst: null };
  }

  // Clear monsters and items
  state.mlist = [];
  state.lvlObj = [];
  state.ntraps = 0;

  // Reset rooms
  for (const room of state.rooms) {
    room.pos = { x: 0, y: 0 };
    room.max = { x: 0, y: 0 };
    room.gold = { x: 0, y: 0 };
    room.goldval = 0;
    room.flags = 0;
    room.nexits = 0;
    room.exits = [];
  }
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/**
 * Search adjacent 8 cells for hidden traps and secret doors.
 * Each cell has a chance of revealing based on player level.
 */
export function search(state: GameState): string[] {
  const messages: string[] = [];
  const player = state.player;
  const py = player.pos.y;
  const px = player.pos.x;

  // Ring of searching adds bonus
  let searchBonus = 0;
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring && ring.which === RingType.SEARCH) {
      searchBonus += 1;
    }
  }

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dy === 0 && dx === 0) continue;
      const ny = py + dy;
      const nx = px + dx;

      if (ny < 0 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) continue;

      const cell = state.places[index(ny, nx)];

      // Check for hidden traps
      if (cell.ch === TileChar.FLOOR || cell.ch === TileChar.PASSAGE) {
        const flags = cell.flags;
        // Check if there's a trap here that hasn't been found
        if ((flags & MapFlag.F_REAL) === 0 && (flags & MapFlag.F_TMASK) !== 0) {
          // Chance to find trap: based on player level
          if (rnd(5) < player.stats.lvl + searchBonus) {
            cell.ch = TileChar.TRAP;
            cell.flags |= MapFlag.F_SEEN;
            messages.push("you found a trap");
          }
        }
      }

      // Check for secret doors (walls that are actually doors)
      if (cell.ch === TileChar.WALL_H || cell.ch === TileChar.WALL_V) {
        if ((cell.flags & MapFlag.F_REAL) === 0) {
          // This wall is actually a secret door
          if (rnd(5) < player.stats.lvl + searchBonus) {
            cell.ch = TileChar.DOOR;
            cell.flags |= MapFlag.F_SEEN;
            messages.push("you found a secret door");
          }
        }
      }
    }
  }

  return messages;
}

// ---------------------------------------------------------------------------
// Rest (wait a turn)
// ---------------------------------------------------------------------------

/**
 * Rest: wait one turn, doing nothing.
 */
export function rest(state: GameState): string[] {
  state.after = true;
  return [];
}

// ---------------------------------------------------------------------------
// Item Interaction
// ---------------------------------------------------------------------------

/**
 * Pick up item at player's position. Remove from lvlObj, add to pack.
 */
export function pickUp(state: GameState): string[] {
  const py = state.player.pos.y;
  const px = state.player.pos.x;

  const itemIdx = state.lvlObj.findIndex(
    (item) => item.pos.y === py && item.pos.x === px,
  );

  if (itemIdx < 0) {
    // Check if there's gold on the floor
    const cell = state.places[index(py, px)];
    if (cell.ch === TileChar.GOLD) {
      // Find gold amount from room
      const room = getRoomAt(state, px, py);
      if (room && room.gold.x === px && room.gold.y === py) {
        const goldAmount = room.goldval;
        state.purse += goldAmount;
        room.goldval = 0;
        cell.ch = TileChar.FLOOR;
        return [`you found ${goldAmount} gold pieces`];
      }
    }
    return ["there is nothing here to pick up"];
  }

  if (state.inpack >= MAXPACK) {
    return ["your pack is full"];
  }

  const item = state.lvlObj[itemIdx];
  state.lvlObj.splice(itemIdx, 1);

  // Check for amulet
  if (item.type === TileChar.AMULET) {
    state.amulet = true;
    state.messages.push("you feel a warm glow as you pick up the amulet");
  }

  // Assign a pack letter
  const packCh = getNextPackLetter(state);
  item.packch = packCh;

  // Add to pack (handle stacking for arrows, darts, etc.)
  if (item.flags & ObjFlag.ISMANY) {
    const existing = state.player.pack.find(
      (p) =>
        p.type === item.type &&
        p.which === item.which &&
        p.group === item.group &&
        item.group > 0,
    );
    if (existing) {
      existing.count += item.count;
      // Restore pack letter since we didn't use a new one
      const idx = packCh.charCodeAt(0) - "a".charCodeAt(0);
      state.packUsed[idx] = false;
      return [
        `you now have ${existing.count} ${describeItem(state, existing)}`,
      ];
    }
  }

  state.player.pack.push(item);
  state.inpack++;

  // Clear the item from the map
  const cell = state.places[index(py, px)];
  cell.ch = TileChar.FLOOR;

  return [`you now have ${describeItem(state, item)} (${item.packch})`];
}

/**
 * Drop an item from pack at player's position.
 */
export function drop(state: GameState, item: Item): string[] {
  const py = state.player.pos.y;
  const px = state.player.pos.x;

  // Check if there's already something at this position
  const existingItem = state.lvlObj.find(
    (it) => it.pos.y === py && it.pos.x === px,
  );
  if (existingItem) {
    return ["there is something there already"];
  }

  const cell = state.places[index(py, px)];
  if (cell.ch !== TileChar.FLOOR && cell.ch !== TileChar.PASSAGE) {
    return ["you can't drop that here"];
  }

  // Remove from pack
  const idx = state.player.pack.indexOf(item);
  if (idx < 0) return ["you don't have that item"];

  // Unequip if needed
  if (item === state.curWeapon) state.curWeapon = null;
  if (item === state.curArmor) {
    return ["you can't drop your armor while wearing it"];
  }
  if (item === state.curRing[0] || item === state.curRing[1]) {
    return ["you can't drop a ring while wearing it"];
  }

  state.player.pack.splice(idx, 1);
  state.inpack--;

  // Free the pack letter
  const letterIdx = item.packch.charCodeAt(0) - "a".charCodeAt(0);
  if (letterIdx >= 0 && letterIdx < 26) {
    state.packUsed[letterIdx] = false;
  }

  // Place on ground
  item.pos = { x: px, y: py };
  state.lvlObj.push(item);
  cell.ch = item.type;

  return [`you dropped ${describeItem(state, item)}`];
}

// ---------------------------------------------------------------------------
// Inventory Display
// ---------------------------------------------------------------------------

/**
 * Show player's inventory.
 */
export function showInventory(state: GameState): CommandResult {
  const messages: string[] = [];

  if (state.player.pack.length === 0) {
    messages.push("you are empty handed");
    return { messages, gameOver: false };
  }

  messages.push("--- Inventory ---");
  for (const item of state.player.pack) {
    const equipped = getEquipTag(state, item);
    messages.push(`${item.packch}) ${describeItem(state, item)}${equipped}`);
  }

  return { messages, gameOver: false };
}

/**
 * Get equipment tag for display.
 */
function getEquipTag(state: GameState, item: Item): string {
  if (item === state.curWeapon) return " (weapon in hand)";
  if (item === state.curArmor) return " (being worn)";
  if (item === state.curRing[0]) return " (on left hand)";
  if (item === state.curRing[1]) return " (on right hand)";
  return "";
}

// ---------------------------------------------------------------------------
// Item Use Actions
// ---------------------------------------------------------------------------

/**
 * Handle an action that requires selecting an inventory item.
 */
function handleInventoryAction(
  state: GameState,
  itemType: string,
  prompt: string,
  action: (state: GameState, item: Item) => string[],
): CommandResult {
  // Find matching items in pack
  const matching = itemType
    ? state.player.pack.filter((item) => item.type === itemType)
    : state.player.pack;

  if (matching.length === 0) {
    const typeNames: Record<string, string> = {
      [TileChar.POTION]: "potions",
      [TileChar.SCROLL]: "scrolls",
      [TileChar.FOOD]: "food",
      [TileChar.WEAPON]: "weapons",
      [TileChar.ARMOR]: "armor",
      [TileChar.RING]: "rings",
      [TileChar.STICK]: "wands/staffs",
    };
    const name = typeNames[itemType] || "that";
    return {
      messages: [`you don't have any ${name}`],
      gameOver: false,
    };
  }

  return {
    messages: [prompt],
    needsInput: {
      prompt,
      callback: (key: string) => {
        const item = state.player.pack.find((i) => i.packch === key);
        if (!item) {
          state.messages.push("you don't have that item");
          return;
        }
        if (itemType && item.type !== itemType) {
          state.messages.push("that's not the right type of item");
          return;
        }
        const msgs = action(state, item);
        state.messages.push(...msgs);
        doDaemons(state);
      },
      type: "inventory",
      itemType,
    },
  };
}

/**
 * Handle an action that requires choosing a direction.
 */
function handleDirectionAction(
  state: GameState,
  prompt: string,
  action: (state: GameState, dy: number, dx: number) => string[],
): CommandResult {
  return {
    messages: [prompt],
    needsInput: {
      prompt,
      callback: (key: string) => {
        const dir = MOVE_KEYS[key];
        if (!dir) {
          state.messages.push("that's not a valid direction");
          return;
        }
        const msgs = action(state, dir[0], dir[1]);
        state.messages.push(...msgs);
        doDaemons(state);
      },
      type: "direction",
    },
  };
}

/**
 * Handle removing a ring.
 */
function handleRemoveRing(state: GameState): CommandResult {
  if (!state.curRing[0] && !state.curRing[1]) {
    return { messages: ["you aren't wearing any rings"], gameOver: false };
  }

  if (state.curRing[0] && !state.curRing[1]) {
    return {
      messages: removeRing(state, 0),
      gameOver: false,
    };
  }

  if (!state.curRing[0] && state.curRing[1]) {
    return {
      messages: removeRing(state, 1),
      gameOver: false,
    };
  }

  // Both hands have rings - ask which
  return {
    messages: ["which hand (l or r)?"],
    needsInput: {
      prompt: "which hand?",
      callback: (key: string) => {
        if (key === "l" || key === "L") {
          state.messages.push(...removeRing(state, 0));
        } else if (key === "r" || key === "R") {
          state.messages.push(...removeRing(state, 1));
        } else {
          state.messages.push("please specify l or r");
        }
      },
      type: "key",
    },
  };
}

// ---------------------------------------------------------------------------
// Quaff Potion
// ---------------------------------------------------------------------------

/**
 * Drink a potion.
 */
function quaffPotion(state: GameState, item: Item): string[] {
  const messages: string[] = [];
  const player = state.player;

  // Remove from pack
  removeFromPack(state, item);

  // Identify the potion type
  state.potionInfo[item.which].know = true;

  messages.push(`you drink the potion of ${state.potionInfo[item.which].name}`);

  switch (item.which) {
    case PotionType.CONFUSE:
      player.flags |= CreatureFlag.ISHUH;
      messages.push("you feel confused");
      // Set a fuse to unconfuse
      // (fuse would be started here via daemons module)
      break;

    case PotionType.LSD:
      player.flags |= CreatureFlag.ISHALU;
      messages.push("oh wow, everything seems so cosmic!");
      break;

    case PotionType.POISON:
      if (!hasRing(state, RingType.SUSTSTR)) {
        player.stats.str = Math.max(1, player.stats.str - rnd(3) - 1);
        messages.push("you feel very sick now");
      } else {
        messages.push("you feel momentarily sick");
      }
      break;

    case PotionType.STRENGTH:
      player.stats.str = Math.min(31, player.stats.str + 1);
      messages.push("you feel stronger. what bulging muscles!");
      break;

    case PotionType.SEEINVIS:
      player.flags |= CreatureFlag.CANSEE;
      messages.push("this potion tastes like slime mold juice");
      // Reveal invisible monsters
      for (const m of state.mlist) {
        if (m.flags & CreatureFlag.ISINVIS) {
          messages.push("you can now see invisible creatures");
          break;
        }
      }
      break;

    case PotionType.HEALING: {
      const heal = roll(player.stats.lvl, 4);
      player.stats.hpt = Math.min(player.stats.maxhp, player.stats.hpt + heal);
      if (player.flags & CreatureFlag.ISBLIND) {
        player.flags &= ~CreatureFlag.ISBLIND;
      }
      messages.push("you begin to feel better");
      break;
    }

    case PotionType.MFIND:
      player.flags |= CreatureFlag.SEEMONST;
      messages.push("you sense the presence of monsters");
      break;

    case PotionType.TFIND:
      // Reveal items on level
      if (state.lvlObj.length === 0) {
        messages.push(
          "you have a strange feeling for a moment, then it passes",
        );
      } else {
        messages.push("you sense the presence of magic");
        for (const obj of state.lvlObj) {
          const c = state.places[index(obj.pos.y, obj.pos.x)];
          c.flags |= MapFlag.F_SEEN;
        }
      }
      break;

    case PotionType.RAISE:
      player.stats.exp = E_LEVELS[player.stats.lvl - 1] || player.stats.exp + 1;
      checkLevel(state, messages);
      break;

    case PotionType.XHEAL: {
      const xheal = roll(player.stats.lvl, 8);
      player.stats.hpt = Math.min(
        player.stats.maxhp + 1,
        player.stats.hpt + xheal,
      );
      if (player.stats.hpt > player.stats.maxhp) {
        player.stats.maxhp = player.stats.hpt;
      }
      if (player.flags & CreatureFlag.ISBLIND) {
        player.flags &= ~CreatureFlag.ISBLIND;
      }
      messages.push("you begin to feel much better");
      break;
    }

    case PotionType.HASTE:
      player.flags |= CreatureFlag.ISHASTE;
      messages.push("you feel yourself moving much faster");
      break;

    case PotionType.RESTORE:
      player.stats.str = 16; // restore to base (simplified)
      messages.push("hey, this tastes great. it makes you feel warm all over");
      break;

    case PotionType.BLIND:
      player.flags |= CreatureFlag.ISBLIND;
      messages.push("a cloak of darkness falls around you");
      break;

    case PotionType.LEVIT:
      player.flags |= CreatureFlag.ISLEVIT;
      messages.push("you start to float in the air");
      break;
  }

  return messages;
}

// ---------------------------------------------------------------------------
// Read Scroll
// ---------------------------------------------------------------------------

/**
 * Read a scroll.
 */
function readScroll(state: GameState, item: Item): string[] {
  const messages: string[] = [];
  const player = state.player;

  // Remove from pack
  removeFromPack(state, item);

  // Identify the scroll type
  state.scrollInfo[item.which].know = true;

  messages.push(`you read the scroll of ${state.scrollInfo[item.which].name}`);

  switch (item.which) {
    case ScrollType.CONFUSE:
      // Next hit will confuse the monster
      player.flags |= CreatureFlag.CANHUH;
      messages.push("your hands begin to glow red");
      break;

    case ScrollType.MAP:
      // Reveal entire level map
      for (let y = 0; y < NUMLINES - 1; y++) {
        for (let x = 0; x < NUMCOLS; x++) {
          const cell = state.places[index(y, x)];
          if (cell.ch !== TileChar.SPACE) {
            cell.flags |= MapFlag.F_SEEN;
          }
        }
      }
      messages.push("oh, now this scroll has a map on it");
      break;

    case ScrollType.HOLD:
      // Hold all adjacent monsters
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = player.pos.y + dy;
          const nx = player.pos.x + dx;
          if (ny >= 0 && ny < NUMLINES - 1 && nx >= 0 && nx < NUMCOLS) {
            const cell = state.places[index(ny, nx)];
            if (cell.monst) {
              cell.monst.flags &= ~CreatureFlag.ISRUN;
              cell.monst.flags |= CreatureFlag.ISHELD;
            }
          }
        }
      }
      messages.push("the monsters around you freeze");
      break;

    case ScrollType.SLEEP:
      state.noCommand += SLEEPTIME;
      messages.push("you fall asleep");
      break;

    case ScrollType.ENCHARM:
      // Enchant armor
      if (state.curArmor) {
        state.curArmor.arm -= 1; // Lower AC = better
        state.curArmor.flags &= ~ObjFlag.ISCURSED;
        messages.push("your armor glows for a moment");
      } else {
        messages.push("you feel a strange sense of loss");
      }
      break;

    case ScrollType.IDENT:
      // In real game this would prompt to identify an item
      // For now, identify all items in pack
      messages.push("this is an identify scroll");
      break;

    case ScrollType.SCARE:
      // Scare all monsters in room
      for (const m of state.mlist) {
        if (m.room === player.room) {
          m.flags &= ~CreatureFlag.ISRUN;
        }
      }
      messages.push("you hear maniacal laughter in the distance");
      break;

    case ScrollType.FDET:
      // Food detection
      if (state.lvlObj.some((i) => i.type === TileChar.FOOD)) {
        messages.push("you sense the presence of food");
      } else {
        messages.push(
          "you have a strange feeling for a moment, then it passes",
        );
      }
      break;

    case ScrollType.TELEP:
      teleport(state);
      messages.push("you are teleported to a new location");
      break;

    case ScrollType.ENCH:
      // Enchant weapon
      if (state.curWeapon) {
        if (rnd(2) === 0) {
          state.curWeapon.hplus += 1;
        } else {
          state.curWeapon.dplus += 1;
        }
        state.curWeapon.flags &= ~ObjFlag.ISCURSED;
        messages.push("your weapon glows blue for a moment");
      } else {
        messages.push("you feel a strange sense of loss");
      }
      break;

    case ScrollType.CREATE:
      // Create a monster adjacent to the player
      createAdjacentMonster(state);
      messages.push("a monster appears out of thin air");
      break;

    case ScrollType.REMOVE:
      // Remove curse from equipped items
      if (state.curWeapon) state.curWeapon.flags &= ~ObjFlag.ISCURSED;
      if (state.curArmor) state.curArmor.flags &= ~ObjFlag.ISCURSED;
      for (let i = 0; i < 2; i++) {
        if (state.curRing[i]) state.curRing[i]!.flags &= ~ObjFlag.ISCURSED;
      }
      messages.push("you feel as if somebody is watching over you");
      break;

    case ScrollType.AGGR:
      // Aggravate all monsters on level
      for (const m of state.mlist) {
        m.flags |= CreatureFlag.ISRUN;
        m.dest = { ...player.pos };
      }
      messages.push("you hear a high pitched humming noise");
      break;

    case ScrollType.NOP:
      messages.push("this scroll seems to be blank");
      break;

    case ScrollType.GENOCIDE:
      // In real game, would prompt for monster type
      messages.push("you have been granted the power of genocide");
      break;

    case ScrollType.DCURSE:
      // Darkness - make current room dark
      if (player.room) {
        player.room.flags |= RoomFlag.ISDARK;
      }
      messages.push("the room is filled with darkness");
      break;

    case ScrollType.CURING:
      // Remove confusion, blindness, hallucination
      player.flags &= ~CreatureFlag.ISHUH;
      player.flags &= ~CreatureFlag.ISBLIND;
      player.flags &= ~CreatureFlag.ISHALU;
      messages.push("you feel better now");
      break;

    case ScrollType.PROTECT:
      // Protect armor
      if (state.curArmor) {
        state.curArmor.flags |= ObjFlag.ISPROT;
        messages.push("your armor is bathed in a warm glow");
      } else {
        messages.push("you feel a strange sense of loss");
      }
      break;
  }

  return messages;
}

// ---------------------------------------------------------------------------
// Eat Food
// ---------------------------------------------------------------------------

/**
 * Eat food.
 */
function eatFood(state: GameState, item: Item): string[] {
  const messages: string[] = [];

  removeFromPack(state, item);

  // Restore hunger
  if (state.foodLeft < 0) {
    state.foodLeft = 0;
  }

  // Add food value
  const foodValue = HUNGERTIME - rnd(400);
  state.foodLeft += foodValue;

  if (state.foodLeft > STOMACHSIZE) {
    state.foodLeft = STOMACHSIZE;
  }

  state.hungryState = HungerState.SATISFIED;

  if (rnd(3) === 0) {
    messages.push("yuk, this food tastes awful");
  } else if (rnd(2) === 0) {
    messages.push("that tasted good");
  } else {
    messages.push("yum, that food tasted great");
  }

  state.noFood = 0;

  return messages;
}

// ---------------------------------------------------------------------------
// Wield/Wear/Take Off
// ---------------------------------------------------------------------------

/**
 * Wield a weapon.
 */
function wieldWeapon(state: GameState, item: Item): string[] {
  if (state.curWeapon && state.curWeapon.flags & ObjFlag.ISCURSED) {
    return ["you can't let go of your current weapon; it appears to be cursed"];
  }

  state.curWeapon = item;
  return [`you are now wielding ${describeItem(state, item)}`];
}

/**
 * Wear armor.
 */
function wearArmor(state: GameState, item: Item): string[] {
  if (state.curArmor) {
    return ["you are already wearing armor"];
  }

  state.curArmor = item;
  return [`you are now wearing ${describeItem(state, item)}`];
}

/**
 * Take off armor.
 */
export function takeOff(state: GameState): string[] {
  if (!state.curArmor) {
    return ["you aren't wearing any armor"];
  }

  if (state.curArmor.flags & ObjFlag.ISCURSED) {
    return ["you can't remove cursed armor"];
  }

  const name = describeItem(state, state.curArmor);
  state.curArmor = null;
  return [`you used to be wearing ${name}`];
}

/**
 * Put on a ring.
 */
function putOnRing(state: GameState, item: Item): string[] {
  // Find an empty ring slot
  let slot = -1;
  if (!state.curRing[0]) {
    slot = 0;
  } else if (!state.curRing[1]) {
    slot = 1;
  }

  if (slot < 0) {
    return ["you already have two rings on"];
  }

  state.curRing[slot] = item;
  const hand = slot === 0 ? "left" : "right";

  return [
    `you are now wearing ${describeItem(state, item)} on your ${hand} hand`,
  ];
}

/**
 * Remove a ring from a specific hand.
 */
function removeRing(state: GameState, hand: number): string[] {
  const ring = state.curRing[hand];
  if (!ring) {
    return ["you aren't wearing a ring on that hand"];
  }

  if (ring.flags & ObjFlag.ISCURSED) {
    return ["the ring is cursed and won't come off"];
  }

  const handName = hand === 0 ? "left" : "right";
  state.curRing[hand] = null;
  return [`you removed the ring from your ${handName} hand`];
}

// ---------------------------------------------------------------------------
// Drop Item
// ---------------------------------------------------------------------------

/**
 * Drop item callback for inventory selection.
 */
function dropItem(state: GameState, item: Item): string[] {
  return drop(state, item);
}

// ---------------------------------------------------------------------------
// Throw Item
// ---------------------------------------------------------------------------

/**
 * Throw an item in a direction.
 */
function throwItem(state: GameState, dy: number, dx: number): string[] {
  const messages: string[] = [];

  if (!state.curWeapon) {
    return ["you have nothing to throw"];
  }

  const item = state.curWeapon;
  const player = state.player;

  // If throwing arrows/darts/shuriken, decrement count
  if (item.flags & ObjFlag.ISMANY) {
    item.count -= 1;
    if (item.count <= 0) {
      removeFromPack(state, item);
      state.curWeapon = null;
    }
  } else {
    removeFromPack(state, item);
    state.curWeapon = null;
  }

  // Trace the projectile path
  let cy = player.pos.y;
  let cx = player.pos.x;

  for (let i = 0; i < 10; i++) {
    cy += dy;
    cx += dx;

    if (cy < 0 || cy >= NUMLINES - 1 || cx < 0 || cx >= NUMCOLS) break;

    const cell = state.places[index(cy, cx)];

    // Hit a wall
    if (
      cell.ch === TileChar.WALL_H ||
      cell.ch === TileChar.WALL_V ||
      cell.ch === TileChar.SPACE
    ) {
      break;
    }

    // Hit a monster
    if (cell.monst) {
      const monster = cell.monst;
      const monIdx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
      const mdef = MONSTERS[monIdx];
      const mname = mdef ? mdef.name : "monster";

      // Roll to hit with thrown weapon
      const toHit = rnd(20) + 1;
      const needed = 20 - player.stats.lvl - monster.stats.arm - item.hplus;

      if (toHit >= needed || toHit === 20) {
        const dmg = rollDamageString(item.hurldmg || "1x2") + item.dplus;
        monster.stats.hpt -= Math.max(1, dmg);
        messages.push(
          `the ${WEAPON_INFO[item.which]?.name || "weapon"} hits the ${mname}`,
        );

        if (monster.stats.hpt <= 0) {
          messages.push(...killMonster(state, monster, mname));
        } else {
          // Wake up the monster
          monster.flags |= CreatureFlag.ISRUN;
          monster.dest = { ...player.pos };
        }
      } else {
        messages.push(
          `the ${WEAPON_INFO[item.which]?.name || "weapon"} misses the ${mname}`,
        );
      }

      // Drop the item at monster's feet (if not stackable that was consumed)
      if (!(item.flags & ObjFlag.ISMANY) || item.count <= 0) {
        const dropItem: Item = { ...item, pos: { x: cx, y: cy }, count: 1 };
        state.lvlObj.push(dropItem);
      }

      return messages;
    }
  }

  // Missed everything - item lands on the ground
  // Place at last valid position
  const landY = cy - dy;
  const landX = cx - dx;
  if (landY >= 0 && landY < NUMLINES - 1 && landX >= 0 && landX < NUMCOLS) {
    const dropItem: Item = { ...item, pos: { x: landX, y: landY }, count: 1 };
    state.lvlObj.push(dropItem);
  }

  messages.push("the thrown item disappears into the distance");
  return messages;
}

// ---------------------------------------------------------------------------
// Zap Wand
// ---------------------------------------------------------------------------

/**
 * Zap a wand/staff in a direction.
 */
function zapWand(state: GameState, dy: number, dx: number): string[] {
  const messages: string[] = [];
  const player = state.player;

  // Find a wand/staff in inventory
  const sticks = player.pack.filter((i) => i.type === TileChar.STICK);
  if (sticks.length === 0) {
    return ["you don't have a wand or staff to zap"];
  }

  // Use the first stick found (in real game, would prompt)
  const stick = sticks[0];

  if (stick.arm <= 0) {
    return ["the wand has no charges left"];
  }

  stick.arm -= 1; // Use a charge

  messages.push("you zap the wand");

  // Trace bolt path
  let cy = player.pos.y;
  let cx = player.pos.x;

  for (let i = 0; i < 6; i++) {
    cy += dy;
    cx += dx;

    if (cy < 0 || cy >= NUMLINES - 1 || cx < 0 || cx >= NUMCOLS) break;

    const cell = state.places[index(cy, cx)];

    if (
      cell.ch === TileChar.WALL_H ||
      cell.ch === TileChar.WALL_V ||
      cell.ch === TileChar.SPACE
    ) {
      break;
    }

    if (cell.monst) {
      const monster = cell.monst;
      const monIdx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
      const mdef = MONSTERS[monIdx];
      const mname = mdef ? mdef.name : "monster";

      // Apply wand effect based on type
      messages.push(...applyStickEffect(state, stick, monster, mname));
      break;
    }
  }

  return messages;
}

/**
 * Apply a stick/wand effect to a monster.
 */
function applyStickEffect(
  state: GameState,
  stick: Item,
  monster: Creature,
  mname: string,
): string[] {
  const messages: string[] = [];

  switch (stick.which) {
    case 0: // Light
      if (state.player.room) {
        state.player.room.flags &= ~RoomFlag.ISDARK;
        messages.push("the room is lit up");
      }
      break;

    case 1: // Invisibility
      monster.flags |= CreatureFlag.ISINVIS;
      messages.push(`the ${mname} vanishes`);
      break;

    case 2: {
      // Lightning bolt
      const dmg = roll(6, 6);
      monster.stats.hpt -= dmg;
      messages.push(`a bolt of lightning hits the ${mname}`);
      if (monster.stats.hpt <= 0) {
        messages.push(...killMonster(state, monster, mname));
      }
      break;
    }

    case 3: {
      // Striking
      const dmg = roll(2, 8);
      monster.stats.hpt -= dmg;
      messages.push(`the wand strikes the ${mname}`);
      if (monster.stats.hpt <= 0) {
        messages.push(...killMonster(state, monster, mname));
      }
      break;
    }

    case 4: // Teleport away
      // Teleport monster to random location
      teleportMonster(state, monster);
      messages.push(`the ${mname} disappears`);
      break;

    case 5: // Haste monster
      monster.flags |= CreatureFlag.ISHASTE;
      messages.push(`the ${mname} starts moving faster`);
      break;

    case 6: // Slow monster
      monster.flags |= CreatureFlag.ISSLOW;
      monster.flags &= ~CreatureFlag.ISHASTE;
      messages.push(`the ${mname} starts moving slower`);
      break;

    case 7: {
      // Drain life
      const drain = Math.floor(state.player.stats.hpt / 2);
      state.player.stats.hpt -= drain;
      monster.stats.hpt -= drain;
      messages.push(`you feel weaker; the ${mname} seems affected too`);
      if (monster.stats.hpt <= 0) {
        messages.push(...killMonster(state, monster, mname));
      }
      break;
    }

    case 8: // Nothing
      messages.push("nothing seems to happen");
      break;

    case 9: // Teleport to
      // Teleport monster next to player
      teleportMonsterNear(state, monster);
      messages.push(`the ${mname} appears next to you`);
      break;

    case 10: // Cancellation
      monster.flags &= ~(
        CreatureFlag.ISHASTE |
        CreatureFlag.ISSLOW |
        CreatureFlag.ISINVIS |
        CreatureFlag.ISREGEN |
        CreatureFlag.ISFLY
      );
      monster.flags |= CreatureFlag.ISCANC;
      messages.push(`the ${mname} seems disoriented`);
      break;

    case 11: {
      // Polymorph
      const newIdx = rnd(MONSTERS.length);
      const newDef = MONSTERS[newIdx];
      monster.type = String.fromCharCode("A".charCodeAt(0) + newIdx);
      monster.stats = {
        ...newDef.stats,
        hpt: roll(newDef.stats.lvl, 8),
        maxhp: 0,
      };
      monster.stats.maxhp = monster.stats.hpt;
      monster.flags = newDef.flags | CreatureFlag.ISRUN;
      monster.disguise = monster.type;
      messages.push(`the ${mname} turns into a ${newDef.name}`);
      break;
    }

    case 12: {
      // Magic missile
      const dmg = roll(4, 4);
      monster.stats.hpt -= dmg;
      messages.push(`a magic missile hits the ${mname}`);
      if (monster.stats.hpt <= 0) {
        messages.push(...killMonster(state, monster, mname));
      }
      break;
    }

    case 13: // Do nothing
      messages.push("nothing seems to happen");
      break;
  }

  return messages;
}

/**
 * Teleport a monster to a random location.
 */
function teleportMonster(state: GameState, monster: Creature): void {
  const oldCell = state.places[index(monster.pos.y, monster.pos.x)];
  if (oldCell.monst === monster) {
    oldCell.monst = null;
  }

  // Find random floor position
  for (let attempt = 0; attempt < 500; attempt++) {
    const y = rnd(NUMLINES - 2) + 1;
    const x = rnd(NUMCOLS);
    const cell = state.places[index(y, x)];
    if (
      (cell.ch === TileChar.FLOOR || cell.ch === TileChar.PASSAGE) &&
      cell.monst === null
    ) {
      monster.pos = { x, y };
      monster.oldch = cell.ch;
      cell.monst = monster;
      return;
    }
  }
}

/**
 * Teleport a monster near the player.
 */
function teleportMonsterNear(state: GameState, monster: Creature): void {
  const oldCell = state.places[index(monster.pos.y, monster.pos.x)];
  if (oldCell.monst === monster) {
    oldCell.monst = null;
  }

  const py = state.player.pos.y;
  const px = state.player.pos.x;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dy === 0 && dx === 0) continue;
      const ny = py + dy;
      const nx = px + dx;
      if (ny >= 0 && ny < NUMLINES - 1 && nx >= 0 && nx < NUMCOLS) {
        const cell = state.places[index(ny, nx)];
        if (stepOk(cell.ch) && cell.monst === null) {
          monster.pos = { x: nx, y: ny };
          monster.oldch = cell.ch;
          cell.monst = monster;
          return;
        }
      }
    }
  }

  // Couldn't place near player, teleport randomly
  teleportMonster(state, monster);
}

// ---------------------------------------------------------------------------
// Call/Name Item
// ---------------------------------------------------------------------------

/**
 * Name an item for future identification.
 */
function callItem(state: GameState, item: Item): string[] {
  // In a real game, this would prompt for a name
  // For now, just mark it as known
  item.flags |= ObjFlag.ISKNOW;
  return [`you call it ${describeItem(state, item)}`];
}

// ---------------------------------------------------------------------------
// Vision
// ---------------------------------------------------------------------------

/**
 * Update what the player can see. In lit rooms, reveal entire room contents.
 * In dark rooms/passages, only show adjacent cells.
 */
export function look(state: GameState): void {
  const player = state.player;
  const py = player.pos.y;
  const px = player.pos.x;

  // If blind, can only see own cell
  if (player.flags & CreatureFlag.ISBLIND) {
    const cell = state.places[index(py, px)];
    cell.flags |= MapFlag.F_SEEN;
    return;
  }

  const room = player.room;

  if (room && !(room.flags & RoomFlag.ISGONE)) {
    if (room.flags & RoomFlag.ISDARK) {
      // Dark room - only see adjacent cells
      revealAdjacent(state, py, px);
    } else {
      // Lit room - reveal entire room
      for (let y = room.pos.y; y < room.pos.y + room.max.y; y++) {
        for (let x = room.pos.x; x < room.pos.x + room.max.x; x++) {
          if (y >= 0 && y < NUMLINES && x >= 0 && x < NUMCOLS) {
            state.places[index(y, x)].flags |= MapFlag.F_SEEN;
          }
        }
      }
    }
  } else {
    // In a passage or gone room - reveal adjacent
    revealAdjacent(state, py, px);
  }

  // Always see own cell
  state.places[index(py, px)].flags |= MapFlag.F_SEEN;
}

/**
 * Reveal cells adjacent to the given position.
 */
function revealAdjacent(state: GameState, py: number, px: number): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const ny = py + dy;
      const nx = px + dx;
      if (ny >= 0 && ny < NUMLINES && nx >= 0 && nx < NUMCOLS) {
        state.places[index(ny, nx)].flags |= MapFlag.F_SEEN;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Can See
// ---------------------------------------------------------------------------

/**
 * Can the player see position y,x?
 * True if in same lit room, or within LAMPDIST in dark room/passage.
 */
export function canSee(state: GameState, y: number, x: number): boolean {
  const player = state.player;

  if (player.flags & CreatureFlag.ISBLIND) {
    return y === player.pos.y && x === player.pos.x;
  }

  // Check distance for dark rooms / passages
  const dy = Math.abs(y - player.pos.y);
  const dx = Math.abs(x - player.pos.x);

  if (dy <= 1 && dx <= 1) {
    return true; // Always see adjacent
  }

  // Check if in same lit room
  const room = player.room;
  if (
    room &&
    !(room.flags & RoomFlag.ISDARK) &&
    !(room.flags & RoomFlag.ISGONE)
  ) {
    // Check if target is in the same room
    if (
      x >= room.pos.x &&
      x < room.pos.x + room.max.x &&
      y >= room.pos.y &&
      y < room.pos.y + room.max.y
    ) {
      return true;
    }
  }

  // Check LAMPDIST for passages/dark rooms
  if (dy <= LAMPDIST && dx <= LAMPDIST) {
    return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Status Line
// ---------------------------------------------------------------------------

/**
 * Return the status bar string.
 */
export function getStatusLine(state: GameState): string {
  const player = state.player;
  let ac = player.stats.arm;
  if (state.curArmor) {
    ac = state.curArmor.arm;
  }

  // Ring of protection
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring && ring.which === RingType.PROTECT) {
      ac -= ring.arm;
    }
  }

  const hungerTag =
    state.hungryState === HungerState.HUNGRY
      ? "  Hungry"
      : state.hungryState === HungerState.WEAK
        ? "  Weak"
        : state.hungryState === HungerState.FAINT
          ? "  Faint"
          : "";

  return (
    `Level: ${state.level}  ` +
    `Gold: ${state.purse}  ` +
    `Hp: ${player.stats.hpt}(${player.stats.maxhp})  ` +
    `Str: ${player.stats.str}  ` +
    `Arm: ${ac}  ` +
    `Exp: ${player.stats.lvl}/${player.stats.exp}` +
    hungerTag
  );
}

// ---------------------------------------------------------------------------
// Identify Character
// ---------------------------------------------------------------------------

/**
 * Return description of what a map character represents.
 */
export function identifyChar(ch: string): string {
  const charMap: Record<string, string> = {
    "@": "you (the player)",
    "#": "passage",
    "+": "door",
    ".": "floor",
    "^": "trap",
    "%": "staircase",
    "*": "gold",
    "!": "potion",
    "?": "scroll",
    ":": "food",
    ")": "weapon",
    "]": "armor",
    ",": "the Amulet of Yendor",
    "=": "ring",
    "/": "wand or staff",
    "|": "wall",
    "-": "wall",
    " ": "solid rock",
  };

  // Check if it's a monster letter (A-Z)
  if (ch >= "A" && ch <= "Z") {
    const idx = ch.charCodeAt(0) - "A".charCodeAt(0);
    if (idx < MONSTERS.length) {
      return `${MONSTERS[idx].name}`;
    }
  }

  return charMap[ch] || "unknown character";
}

// ---------------------------------------------------------------------------
// Teleport
// ---------------------------------------------------------------------------

/**
 * Teleport player to random location on level.
 */
export function teleport(state: GameState): string[] {
  const player = state.player;

  // Find a random floor spot
  for (let attempt = 0; attempt < 500; attempt++) {
    const y = rnd(NUMLINES - 2) + 1;
    const x = rnd(NUMCOLS);
    const cell = state.places[index(y, x)];

    if (
      (cell.ch === TileChar.FLOOR || cell.ch === TileChar.PASSAGE) &&
      cell.monst === null
    ) {
      // Move player
      state.oldpos = { ...player.pos };
      player.pos = { x, y };

      // Update room reference
      const newRoom = getRoomAt(state, x, y);
      if (newRoom) {
        if (player.room && player.room !== newRoom) {
          leaveRoom(state, player.room);
        }
        player.room = newRoom;
        enterRoom(state, newRoom);
      }

      look(state);
      return ["you find yourself in a new location"];
    }
  }

  return ["the teleport fizzles"];
}

// ---------------------------------------------------------------------------
// Show Current Equipment
// ---------------------------------------------------------------------------

/**
 * Print current weapon.
 */
export function showWeapon(state: GameState): string[] {
  if (!state.curWeapon) {
    return ["you are not wielding anything"];
  }
  return [`you are wielding ${describeItem(state, state.curWeapon)}`];
}

/**
 * Print current armor.
 */
export function showArmor(state: GameState): string[] {
  if (!state.curArmor) {
    return ["you are not wearing any armor"];
  }
  return [`you are wearing ${describeItem(state, state.curArmor)}`];
}

/**
 * Print current rings.
 */
export function showRings(state: GameState): string[] {
  const msgs: string[] = [];
  if (state.curRing[0]) {
    msgs.push(`left hand: ${describeItem(state, state.curRing[0])}`);
  }
  if (state.curRing[1]) {
    msgs.push(`right hand: ${describeItem(state, state.curRing[1])}`);
  }
  if (msgs.length === 0) {
    msgs.push("you aren't wearing any rings");
  }
  return msgs;
}

// ---------------------------------------------------------------------------
// Discovered Items
// ---------------------------------------------------------------------------

/**
 * Show all discovered item types.
 */
export function discovered(state: GameState): string[] {
  const messages: string[] = [];
  messages.push("--- Discovered Items ---");

  // Potions
  for (let i = 0; i < state.potionInfo.length; i++) {
    if (state.potionInfo[i].know) {
      messages.push(`potion of ${state.potionInfo[i].name}`);
    }
  }

  // Scrolls
  for (let i = 0; i < state.scrollInfo.length; i++) {
    if (state.scrollInfo[i].know) {
      messages.push(`scroll of ${state.scrollInfo[i].name}`);
    }
  }

  // Rings
  for (let i = 0; i < state.ringInfo.length; i++) {
    if (state.ringInfo[i].know) {
      messages.push(`ring of ${state.ringInfo[i].name}`);
    }
  }

  // Sticks
  for (let i = 0; i < state.stickInfo.length; i++) {
    if (state.stickInfo[i].know) {
      messages.push(`wand/staff of ${state.stickInfo[i].name}`);
    }
  }

  if (messages.length === 1) {
    messages.push("you haven't discovered anything yet");
  }

  return messages;
}

// ---------------------------------------------------------------------------
// Help
// ---------------------------------------------------------------------------

/**
 * Show help text.
 */
export function showHelp(): string[] {
  return [
    "--- Rogue Commands ---",
    "Movement: h/j/k/l or arrow keys, y/u/b/n for diagonals",
    "Running: Shift + movement key (H/J/K/L/Y/U/B/N)",
    "",
    ">  go down stairs         <  go up stairs (with amulet)",
    "s  search for traps       .  rest a turn",
    "i  inventory              q  quaff potion",
    "r  read scroll            e  eat food",
    "w  wield weapon           W  wear armor",
    "T  take off armor         d  drop item",
    "t  throw item             z  zap wand",
    ",  pick up item           ?  help",
    "/  identify character     P  put on ring",
    "R  remove ring            c  name/call item",
    "D  discovered items       )  show weapon",
    "]  show armor             =  show rings",
    "@  print status           v  version",
  ];
}

/**
 * Show version.
 */
export function version(): string {
  return "rogue-ts v1.0.0 - a TypeScript port of the classic Rogue";
}

// ---------------------------------------------------------------------------
// Room Helper Functions
// ---------------------------------------------------------------------------

/**
 * Get the room at a given position, or null if not in a room.
 */
function getRoomAt(state: GameState, x: number, y: number): Room | null {
  for (const room of state.rooms) {
    if (room.flags & RoomFlag.ISGONE) continue;
    if (
      x >= room.pos.x &&
      x < room.pos.x + room.max.x &&
      y >= room.pos.y &&
      y < room.pos.y + room.max.y
    ) {
      return room;
    }
  }

  // Check passages
  for (const room of state.passages) {
    if (room.flags & RoomFlag.ISGONE) continue;
    if (
      x >= room.pos.x &&
      x < room.pos.x + room.max.x &&
      y >= room.pos.y &&
      y < room.pos.y + room.max.y
    ) {
      return room;
    }
  }

  return null;
}

/**
 * Enter a room - reveal its contents.
 */
function enterRoom(state: GameState, room: Room): void {
  if (!(room.flags & RoomFlag.ISDARK)) {
    // Light room - reveal everything
    for (let y = room.pos.y; y < room.pos.y + room.max.y; y++) {
      for (let x = room.pos.x; x < room.pos.x + room.max.x; x++) {
        if (y >= 0 && y < NUMLINES && x >= 0 && x < NUMCOLS) {
          state.places[index(y, x)].flags |= MapFlag.F_SEEN;
        }
      }
    }
  }
}

/**
 * Leave a room - in dark rooms, hide contents.
 */
function leaveRoom(state: GameState, room: Room): void {
  if (room.flags & RoomFlag.ISDARK) {
    // Dark room - hide interior (but keep walls visible)
    for (let y = room.pos.y + 1; y < room.pos.y + room.max.y - 1; y++) {
      for (let x = room.pos.x + 1; x < room.pos.x + room.max.x - 1; x++) {
        if (y >= 0 && y < NUMLINES && x >= 0 && x < NUMCOLS) {
          const cell = state.places[index(y, x)];
          if (cell.ch === TileChar.FLOOR) {
            // Only hide floor tiles, keep items/stairs visible
            cell.flags &= ~MapFlag.F_SEEN;
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Item Description
// ---------------------------------------------------------------------------

/**
 * Generate a human-readable description of an item.
 */
export function describeItem(state: GameState, item: Item): string {
  switch (item.type) {
    case TileChar.WEAPON: {
      const name = WEAPON_INFO[item.which]?.name || "weapon";
      const bonus =
        item.flags & ObjFlag.ISKNOW
          ? ` (${item.hplus >= 0 ? "+" : ""}${item.hplus},${item.dplus >= 0 ? "+" : ""}${item.dplus})`
          : "";
      if (item.count > 1) {
        return `${item.count} ${name}s${bonus}`;
      }
      return `a ${name}${bonus}`;
    }

    case TileChar.ARMOR: {
      const name = ARMOR_INFO[item.which]?.name || "armor";
      const bonus = item.flags & ObjFlag.ISKNOW ? ` [${item.arm}]` : "";
      return `${name}${bonus}`;
    }

    case TileChar.POTION: {
      const info = state.potionInfo[item.which];
      if (info?.know) {
        return `a potion of ${info.name}`;
      }
      const color = state.potionColors[item.which] || "strange";
      return `a ${color} potion`;
    }

    case TileChar.SCROLL: {
      const info = state.scrollInfo[item.which];
      if (info?.know) {
        return `a scroll of ${info.name}`;
      }
      const scrollName = state.scrollNames[item.which] || "strange";
      return `a scroll titled '${scrollName}'`;
    }

    case TileChar.FOOD:
      return item.which === 1 ? "a slime mold" : "some food";

    case TileChar.RING: {
      const info = state.ringInfo[item.which];
      if (info?.know) {
        const bonus =
          item.flags & ObjFlag.ISKNOW && item.arm !== 0
            ? ` [${item.arm >= 0 ? "+" : ""}${item.arm}]`
            : "";
        return `a ring of ${info.name}${bonus}`;
      }
      const stone = state.ringStones[item.which] || "strange";
      return `a ${stone} ring`;
    }

    case TileChar.STICK: {
      const info = state.stickInfo[item.which];
      const stickType = state.stickTypes[item.which] || "wand";
      if (info?.know) {
        const charges = item.flags & ObjFlag.ISKNOW ? ` [${item.arm}]` : "";
        return `a ${stickType} of ${info.name}${charges}`;
      }
      const material = state.stickMaterials[item.which] || "plain";
      return `a ${material} ${stickType}`;
    }

    case TileChar.AMULET:
      return "the Amulet of Yendor";

    case TileChar.GOLD:
      return `${item.count} gold pieces`;

    default:
      return "something";
  }
}

// ---------------------------------------------------------------------------
// Pack Management Helpers
// ---------------------------------------------------------------------------

/**
 * Get the next available pack letter.
 */
function getNextPackLetter(state: GameState): string {
  for (let i = 0; i < 26; i++) {
    if (!state.packUsed[i]) {
      state.packUsed[i] = true;
      return String.fromCharCode("a".charCodeAt(0) + i);
    }
  }
  return "z"; // fallback
}

/**
 * Remove an item from the player's pack.
 */
function removeFromPack(state: GameState, item: Item): void {
  const idx = state.player.pack.indexOf(item);
  if (idx >= 0) {
    state.player.pack.splice(idx, 1);
    state.inpack--;

    // Free the pack letter
    const letterIdx = item.packch.charCodeAt(0) - "a".charCodeAt(0);
    if (letterIdx >= 0 && letterIdx < 26) {
      state.packUsed[letterIdx] = false;
    }
  }
}

/**
 * Find an item at a specific map position.
 */
function findItemAt(state: GameState, x: number, y: number): Item | null {
  return (
    state.lvlObj.find((item) => item.pos.x === x && item.pos.y === y) || null
  );
}

// ---------------------------------------------------------------------------
// Damage Rolling
// ---------------------------------------------------------------------------

/**
 * Roll damage from a damage string like "2x4" or "1x6/1x6".
 */
function rollDamageString(dmgStr: string): number {
  let total = 0;
  const parts = dmgStr.split("/");
  for (const part of parts) {
    const components = part.split("x");
    if (components.length === 2) {
      const n = parseInt(components[0]) || 0;
      const s = parseInt(components[1]) || 0;
      total += roll(n, s);
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// Ring Helper
// ---------------------------------------------------------------------------

/**
 * Check if the player is wearing a specific ring type.
 */
function hasRing(state: GameState, ringType: RingType): boolean {
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring && ring.which === ringType) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Monster Creation Helper
// ---------------------------------------------------------------------------

/**
 * Create a monster adjacent to the player (for scroll of create monster).
 */
function createAdjacentMonster(state: GameState): void {
  const py = state.player.pos.y;
  const px = state.player.pos.x;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dy === 0 && dx === 0) continue;
      const ny = py + dy;
      const nx = px + dx;

      if (ny < 0 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) continue;

      const cell = state.places[index(ny, nx)];
      if (stepOk(cell.ch) && cell.monst === null) {
        const monIdx = Math.min(state.level + rnd(3), MONSTERS.length - 1);
        const mdef = MONSTERS[Math.max(0, monIdx)];
        const type = String.fromCharCode(
          "A".charCodeAt(0) + Math.max(0, monIdx),
        );

        const monster: Creature = {
          pos: { x: nx, y: ny },
          turn: true,
          type,
          disguise: type,
          oldch: cell.ch,
          dest: { ...state.player.pos },
          flags: mdef.flags | CreatureFlag.ISRUN,
          stats: {
            ...mdef.stats,
            hpt: roll(mdef.stats.lvl, 8),
            maxhp: 0,
          },
          room: state.player.room,
          pack: [],
        };
        monster.stats.maxhp = monster.stats.hpt;

        cell.monst = monster;
        state.mlist.push(monster);
        return;
      }
    }
  }
}
