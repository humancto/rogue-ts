// ============================================================================
// rogue-ts: Daemon/Fuse System and Timed Game Effects
// Port of the classic C Rogue daemon system
// ============================================================================

import {
  GameState,
  Creature,
  Item,
  CreatureFlag,
  ObjFlag,
  HungerState,
  RingType,
  TileChar,
  RoomFlag,
  MORETIME,
  STARVETIME,
  HEALTIME,
  WANDERTIME,
  NUMLINES,
  NUMCOLS,
  MONSTERS,
  WEAPON_INFO,
  ARMOR_INFO,
  rnd,
  roll,
  index,
} from "../core/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DaemonFunc = (state: GameState, arg: number) => void;

export interface Daemon {
  id: string;
  func: DaemonFunc;
  arg: number;
  type: "daemon" | "fuse";
  time: number; // -1 for daemons, countdown for fuses
}

// We store daemons inside state.daemons (which is DelayedAction[]).
// To bridge the gap between DelayedAction and our richer Daemon type,
// we maintain a parallel registry keyed by id.

const daemonRegistry: Map<string, Daemon> = new Map();

// ---------------------------------------------------------------------------
// Core Daemon Management Functions
// ---------------------------------------------------------------------------

/**
 * Register a daemon that runs every turn.
 */
export function startDaemon(
  state: GameState,
  id: string,
  func: DaemonFunc,
  arg: number,
): void {
  // Remove existing daemon with same id first
  killDaemon(state, id);

  const daemon: Daemon = {
    id,
    func,
    arg,
    type: "daemon",
    time: -1,
  };
  daemonRegistry.set(id, daemon);

  // Also track in state.daemons for save/load compatibility
  state.daemons.push({
    type: 0, // 0 = daemon
    func: null,
    arg,
    time: -1,
  });
}

/**
 * Register a fuse that triggers after `time` turns, then removes itself.
 */
export function startFuse(
  state: GameState,
  id: string,
  func: DaemonFunc,
  arg: number,
  time: number,
): void {
  // Remove existing fuse with same id first
  killDaemon(state, id);

  const daemon: Daemon = {
    id,
    func,
    arg,
    type: "fuse",
    time,
  };
  daemonRegistry.set(id, daemon);

  state.daemons.push({
    type: 1, // 1 = fuse
    func: null,
    arg,
    time,
  });
}

/**
 * Remove daemon/fuse with given id.
 */
export function killDaemon(state: GameState, id: string): void {
  const daemon = daemonRegistry.get(id);
  if (!daemon) return;

  daemonRegistry.delete(id);

  // Remove the matching entry from state.daemons
  // Match by type and time
  for (let i = 0; i < state.daemons.length; i++) {
    const d = state.daemons[i];
    const dtype = daemon.type === "daemon" ? 0 : 1;
    if (d.type === dtype && d.arg === daemon.arg) {
      state.daemons.splice(i, 1);
      break;
    }
  }
}

/**
 * Add time to an existing fuse.
 */
export function lengthen(
  state: GameState,
  id: string,
  extraTime: number,
): void {
  const daemon = daemonRegistry.get(id);
  if (!daemon || daemon.type !== "fuse") return;

  daemon.time += extraTime;

  // Sync state.daemons
  for (const d of state.daemons) {
    if (d.type === 1 && d.arg === daemon.arg) {
      d.time = daemon.time;
      break;
    }
  }
}

/**
 * Check if a daemon/fuse with the given id exists.
 */
export function hasDaemon(id: string): boolean {
  return daemonRegistry.has(id);
}

/**
 * Get remaining time on a fuse, or -1 if not found or it's a daemon.
 */
export function fuseTime(id: string): number {
  const daemon = daemonRegistry.get(id);
  if (!daemon) return -1;
  return daemon.time;
}

/**
 * Execute all active daemons. For fuses, decrement time and
 * execute+remove when time reaches 0.
 */
export function doDaemons(state: GameState): void {
  const toRemove: string[] = [];
  const entries = Array.from(daemonRegistry.entries());

  for (const [id, daemon] of entries) {
    if (daemon.type === "daemon") {
      // Daemons run every turn
      daemon.func(state, daemon.arg);
    } else if (daemon.type === "fuse") {
      // Fuses count down
      daemon.time -= 1;

      // Sync state.daemons
      for (const d of state.daemons) {
        if (d.type === 1 && d.arg === daemon.arg) {
          d.time = daemon.time;
          break;
        }
      }

      if (daemon.time <= 0) {
        daemon.func(state, daemon.arg);
        toRemove.push(id);
      }
    }
  }

  // Clean up expired fuses
  for (const id of toRemove) {
    killDaemon(state, id);
  }
}

/**
 * Reset the daemon registry (call when starting a new game).
 */
export function resetDaemons(): void {
  daemonRegistry.clear();
}

// ---------------------------------------------------------------------------
// Built-in Daemon Functions
// ---------------------------------------------------------------------------

/**
 * Hunger daemon - runs every turn.
 * Decrease foodLeft by 1 (modified by ring of slow digestion or regeneration).
 * Update hungryState accordingly.
 */
export function stomach(state: GameState, _arg: number): void {
  let digestionRate = 1;

  // Check for ring of slow digestion (reduces food consumption)
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring && ring.which === RingType.DIGEST) {
      // Slow digestion ring: drastically reduces hunger
      // In the C version, each ring of slow digestion reduces rate
      digestionRate -= ring.arm;
      // If the ring has no arm bonus, it still slows digestion
      if (ring.arm === 0) {
        digestionRate = 0;
      }
    }
    // Ring of regeneration increases hunger
    if (ring && ring.which === RingType.REGEN) {
      digestionRate += 1;
    }
  }

  // Ensure we always consume at least 0
  if (digestionRate < 0) digestionRate = 0;

  state.foodLeft -= digestionRate;

  const oldState = state.hungryState;

  if (state.foodLeft <= 0) {
    // Starving - may faint
    if (state.foodLeft < -STARVETIME) {
      // Death by starvation
      state.messages.push("you starved to death");
      state.playing = false;
      return;
    }

    state.hungryState = HungerState.FAINT;

    // Randomly skip turns while fainting
    if (rnd(20) === 0) {
      if (rnd(2) === 0) {
        state.messages.push("you faint from lack of food");
      }
      state.noCommand += rnd(8) + 4;
    }

    if (oldState !== HungerState.FAINT) {
      state.messages.push("you feel too weak from lack of food");
    }
  } else if (state.foodLeft < MORETIME) {
    state.hungryState = HungerState.WEAK;
    if (oldState !== HungerState.WEAK && oldState !== HungerState.FAINT) {
      state.messages.push("you are starting to feel weak");
    }
  } else if (state.foodLeft < 2 * MORETIME) {
    state.hungryState = HungerState.HUNGRY;
    if (oldState === HungerState.SATISFIED) {
      state.messages.push("you are starting to get hungry");
    }
  } else {
    state.hungryState = HungerState.SATISFIED;
  }
}

/**
 * Healing daemon - runs every turn.
 * If player has been quiet for HEALTIME/level turns, heal 1 HP
 * (or more with ring of regeneration).
 */
export function doctor(state: GameState, _arg: number): void {
  const player = state.player;
  const lvl = player.stats.lvl;

  // Increment quiet counter
  state.quiet += 1;

  // Calculate how many turns of quiet needed to heal
  const healRate = Math.max(Math.floor(HEALTIME / lvl), 1);

  if (state.quiet >= healRate) {
    // Time to heal
    if (player.stats.hpt < player.stats.maxhp) {
      state.quiet = 0;

      let healAmount = 1;

      // Ring of regeneration heals faster
      for (let i = 0; i < 2; i++) {
        const ring = state.curRing[i];
        if (ring && ring.which === RingType.REGEN) {
          healAmount += 1;
        }
      }

      // Higher levels heal more
      if (lvl > 7) {
        healAmount += Math.floor(lvl - 7);
      }

      player.stats.hpt = Math.min(
        player.stats.hpt + healAmount,
        player.stats.maxhp,
      );
    }
  }
}

// Wandering monster tracking
let wanderCount = 0;

/**
 * Wandering monster daemon.
 * After WANDERTIME quiet turns, create a wandering monster somewhere
 * on the level not in the player's room.
 */
export function swander(state: GameState, _arg: number): void {
  wanderCount += 1;

  if (wanderCount >= WANDERTIME) {
    wanderCount = 0;
    // Create a wandering monster
    createWanderingMonster(state);
  }
}

/**
 * Create a wandering monster on the level.
 * The monster appears in a room the player is NOT in.
 */
function createWanderingMonster(state: GameState): void {
  const playerRoom = state.player.room;

  // Find valid rooms (not the player's room, not gone)
  const validRooms: number[] = [];
  for (let i = 0; i < state.rooms.length; i++) {
    const room = state.rooms[i];
    if (room !== playerRoom && !(room.flags & RoomFlag.ISGONE)) {
      validRooms.push(i);
    }
  }

  if (validRooms.length === 0) return;

  const roomIdx = validRooms[rnd(validRooms.length)];
  const room = state.rooms[roomIdx];

  // Find a random floor spot in the room
  const startX = room.pos.x + 1;
  const startY = room.pos.y + 1;
  const endX = room.pos.x + room.max.x - 1;
  const endY = room.pos.y + room.max.y - 1;

  let attempts = 0;
  while (attempts < 100) {
    const x = startX + rnd(endX - startX);
    const y = startY + rnd(endY - startY);

    if (y >= 1 && y < NUMLINES - 1 && x >= 0 && x < NUMCOLS) {
      const cell = state.places[index(y, x)];
      if (cell.ch === TileChar.FLOOR && cell.monst === null) {
        // Pick a monster appropriate for this level
        const monsterLevel = Math.min(
          state.level + rnd(3),
          MONSTERS.length - 1,
        );
        const monIdx = Math.max(0, Math.min(monsterLevel, MONSTERS.length - 1));
        const mdef = MONSTERS[monIdx];
        const type = String.fromCharCode("A".charCodeAt(0) + monIdx);

        const monster: Creature = {
          pos: { x, y },
          turn: true,
          type,
          disguise: type,
          oldch: cell.ch,
          dest: { ...state.player.pos },
          flags: mdef.flags | CreatureFlag.ISRUN | CreatureFlag.ISMEAN,
          stats: {
            ...mdef.stats,
            hpt: roll(mdef.stats.lvl, 8),
            maxhp: 0,
          },
          room,
          pack: [],
        };
        monster.stats.maxhp = monster.stats.hpt;

        // Place on map
        cell.monst = monster;
        state.mlist.push(monster);
        return;
      }
    }
    attempts++;
  }
}

/**
 * Monster movement daemon.
 * Iterate all monsters in mlist, for each one that has ISRUN flag,
 * try to move/attack.
 */
export function runners(state: GameState, _arg: number): void {
  // Iterate a copy since movement might modify mlist
  const monsters = [...state.mlist];

  for (const monster of monsters) {
    // Skip dead monsters (removed from mlist)
    if (!state.mlist.includes(monster)) continue;

    // Only move running monsters
    if (!(monster.flags & CreatureFlag.ISRUN)) continue;

    // Skip held monsters
    if (monster.flags & CreatureFlag.ISHELD) continue;

    // Slow monsters only move every other turn
    if (monster.flags & CreatureFlag.ISSLOW) {
      monster.turn = !monster.turn;
      if (!monster.turn) continue;
    }

    // Determine the destination
    let dest = monster.dest;
    if (!dest) {
      dest = { ...state.player.pos };
      monster.dest = dest;
    }

    // Calculate direction toward destination
    const dy = Math.sign(dest.y - monster.pos.y);
    const dx = Math.sign(dest.x - monster.pos.x);

    // Check if adjacent to player
    const adjY = Math.abs(monster.pos.y - state.player.pos.y);
    const adjX = Math.abs(monster.pos.x - state.player.pos.x);

    if (adjY <= 1 && adjX <= 1 && adjY + adjX > 0) {
      // Adjacent to player - attack
      monsterAttack(state, monster);
      continue;
    }

    // Try to move toward destination
    moveMonster(state, monster, dy, dx);

    // Hasted monsters get a second move
    if (monster.flags & CreatureFlag.ISHASTE) {
      if (state.mlist.includes(monster)) {
        const adjY2 = Math.abs(monster.pos.y - state.player.pos.y);
        const adjX2 = Math.abs(monster.pos.x - state.player.pos.x);
        if (adjY2 <= 1 && adjX2 <= 1 && adjY2 + adjX2 > 0) {
          monsterAttack(state, monster);
        } else {
          const dy2 = Math.sign(dest.y - monster.pos.y);
          const dx2 = Math.sign(dest.x - monster.pos.x);
          moveMonster(state, monster, dy2, dx2);
        }
      }
    }
  }
}

/**
 * Move a monster one step in the given direction.
 * Implements basic pathfinding: try direct path, then try diagonals.
 */
function moveMonster(
  state: GameState,
  monster: Creature,
  dy: number,
  dx: number,
): void {
  if (dy === 0 && dx === 0) return;

  // Build a list of candidate positions to try
  const candidates: Array<{ y: number; x: number }> = [];

  // Primary direction
  candidates.push({ y: monster.pos.y + dy, x: monster.pos.x + dx });

  // If diagonal, try the two component directions
  if (dy !== 0 && dx !== 0) {
    candidates.push({ y: monster.pos.y + dy, x: monster.pos.x });
    candidates.push({ y: monster.pos.y, x: monster.pos.x + dx });
  } else if (dy !== 0) {
    // Moving vertically, try diagonals
    candidates.push({ y: monster.pos.y + dy, x: monster.pos.x + 1 });
    candidates.push({ y: monster.pos.y + dy, x: monster.pos.x - 1 });
  } else {
    // Moving horizontally, try diagonals
    candidates.push({ y: monster.pos.y + 1, x: monster.pos.x + dx });
    candidates.push({ y: monster.pos.y - 1, x: monster.pos.x + dx });
  }

  for (const pos of candidates) {
    if (pos.y < 1 || pos.y >= NUMLINES - 1 || pos.x < 0 || pos.x >= NUMCOLS) {
      continue;
    }

    // Don't move onto player
    if (pos.y === state.player.pos.y && pos.x === state.player.pos.x) {
      // Attack instead
      monsterAttack(state, monster);
      return;
    }

    const cell = state.places[index(pos.y, pos.x)];
    const ch = cell.ch;

    // Can the monster walk here?
    if (
      ch === TileChar.FLOOR ||
      ch === TileChar.PASSAGE ||
      ch === TileChar.DOOR ||
      ch === TileChar.STAIRS ||
      ch === TileChar.TRAP
    ) {
      // Don't move onto another monster
      if (cell.monst !== null) continue;

      // Move the monster
      const oldCell = state.places[index(monster.pos.y, monster.pos.x)];
      oldCell.monst = null;

      monster.oldch = ch;
      monster.pos.y = pos.y;
      monster.pos.x = pos.x;
      cell.monst = monster;

      // Update monster's room reference
      for (const room of state.rooms) {
        if (
          !(room.flags & RoomFlag.ISGONE) &&
          pos.x >= room.pos.x &&
          pos.x < room.pos.x + room.max.x &&
          pos.y >= room.pos.y &&
          pos.y < room.pos.y + room.max.y
        ) {
          monster.room = room;
          break;
        }
      }

      return;
    }
  }
}

/**
 * Monster attacks the player.
 * Basic combat: roll to hit, deal damage.
 */
function monsterAttack(state: GameState, monster: Creature): void {
  const player = state.player;
  const mdef = MONSTERS[monster.type.charCodeAt(0) - "A".charCodeAt(0)];
  const mname = mdef ? mdef.name : "monster";

  // Parse the damage string(s)
  const dmgStrings = monster.stats.dmg.split("/");

  let totalDamage = 0;
  let anyHit = false;

  for (const dmgStr of dmgStrings) {
    if (dmgStr === "0x0") continue;

    // Roll to hit: monster level + d20 vs player AC
    const toHit = rnd(20) + 1;
    const playerAC = getPlayerAC(state);

    // Need to roll >= (20 - monster level - player AC)
    // In Rogue, lower AC is better
    const needed = 20 - monster.stats.lvl - playerAC;

    if (toHit >= needed || toHit === 20) {
      // Hit! Roll damage
      const parts = dmgStr.split("x");
      if (parts.length === 2) {
        const n = parseInt(parts[0]) || 0;
        const s = parseInt(parts[1]) || 0;
        const dmg = roll(n, s);
        totalDamage += dmg;
        anyHit = true;
      }
    }
  }

  if (anyHit) {
    player.stats.hpt -= totalDamage;
    state.quiet = 0; // Reset quiet counter (player was attacked)

    if (state.terse) {
      state.messages.push(`the ${mname} hit`);
    } else {
      state.messages.push(`the ${mname} hits you`);
    }

    if (player.stats.hpt <= 0) {
      state.messages.push(`you were killed by a ${mname}`);
      state.playing = false;
      return;
    }

    // Special monster effects
    handleSpecialAttack(state, monster, mname);
  } else {
    if (state.terse) {
      state.messages.push(`the ${mname} miss`);
    } else {
      state.messages.push(`the ${mname} misses`);
    }
  }
}

/**
 * Handle special monster attack effects.
 */
function handleSpecialAttack(
  state: GameState,
  monster: Creature,
  mname: string,
): void {
  const player = state.player;
  const mtype = monster.type;

  switch (mtype) {
    case "A": // Aquator - rust armor
      if (state.curArmor && !(state.curArmor.flags & ObjFlag.ISPROT)) {
        state.curArmor.arm += 1; // Higher arm = worse AC
        state.messages.push(`your armor appears to be weaker`);
      }
      break;

    case "D": // Dragon - fire breath (handled via damage string)
      break;

    case "F": // Venus flytrap - hold and drain
      monster.flags |= CreatureFlag.ISHELD;
      player.stats.hpt -= 1;
      if (player.stats.hpt <= 0) {
        state.messages.push("you were killed by a venus flytrap");
        state.playing = false;
      }
      break;

    case "I": // Ice monster - freeze
      state.noCommand += rnd(2) + 2;
      state.messages.push("you are frozen");
      break;

    case "L": // Leprechaun - steal gold
      if (state.purse > 0) {
        const stolen = rnd(Math.floor(state.purse / 2) + 1) + 1;
        state.purse = Math.max(0, state.purse - stolen);
        state.messages.push(`the ${mname} stole some gold`);
        // Leprechaun disappears after stealing
        removeMonster(state, monster);
      }
      break;

    case "N": // Nymph - steal item
      if (player.pack.length > 0) {
        const idx = rnd(player.pack.length);
        const stolen = player.pack[idx];
        player.pack.splice(idx, 1);
        state.inpack--;

        // Unequip if needed
        if (stolen === state.curWeapon) state.curWeapon = null;
        if (stolen === state.curArmor) state.curArmor = null;
        if (stolen === state.curRing[0]) state.curRing[0] = null;
        if (stolen === state.curRing[1]) state.curRing[1] = null;

        state.messages.push(`the ${mname} stole your ${getItemName(stolen)}`);
        // Nymph disappears after stealing
        removeMonster(state, monster);
      }
      break;

    case "R": // Rattlesnake - poison (reduce strength)
      if (!hasRing(state, RingType.SUSTSTR)) {
        if (player.stats.str > 1) {
          player.stats.str -= 1;
          state.messages.push("you feel a sting in your arm");
        }
      }
      break;

    case "V": // Vampire - drain max HP
      if (rnd(3) === 0) {
        player.stats.maxhp -= 1;
        if (player.stats.hpt > player.stats.maxhp) {
          player.stats.hpt = player.stats.maxhp;
        }
        if (player.stats.maxhp <= 0) {
          state.messages.push("you were killed by a vampire");
          state.playing = false;
        } else {
          state.messages.push("you feel weaker");
        }
      }
      break;

    case "W": // Wraith - drain experience
      if (rnd(10) === 0) {
        player.stats.exp = Math.max(0, player.stats.exp - 10);
        state.messages.push("you feel as if you have lost some experience");
      }
      break;

    default:
      break;
  }
}

/**
 * Remove a monster from the game.
 */
function removeMonster(state: GameState, monster: Creature): void {
  // Remove from map
  const cell = state.places[index(monster.pos.y, monster.pos.x)];
  if (cell.monst === monster) {
    cell.monst = null;
  }

  // Remove from mlist
  const idx = state.mlist.indexOf(monster);
  if (idx >= 0) {
    state.mlist.splice(idx, 1);
  }
}

/**
 * Get a simple name for an item.
 */
function getItemName(item: Item): string {
  switch (item.type) {
    case TileChar.WEAPON:
      return WEAPON_NAMES[item.which] || "weapon";
    case TileChar.ARMOR:
      return ARMOR_NAMES[item.which] || "armor";
    case TileChar.POTION:
      return "potion";
    case TileChar.SCROLL:
      return "scroll";
    case TileChar.FOOD:
      return "food";
    case TileChar.RING:
      return "ring";
    case TileChar.STICK:
      return "staff";
    default:
      return "item";
  }
}

const WEAPON_NAMES = WEAPON_INFO.map((w) => w.name);
const ARMOR_NAMES = ARMOR_INFO.map((a) => a.name);

/**
 * Get the player's effective armor class.
 */
function getPlayerAC(state: GameState): number {
  let ac = state.player.stats.arm;
  if (state.curArmor) {
    ac = state.curArmor.arm;
  }

  // Ring of protection
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring && ring.which === RingType.PROTECT) {
      ac -= ring.arm; // ring.arm is the protection bonus
    }
  }

  return ac;
}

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
// Fuse Functions - One-time triggered effects
// ---------------------------------------------------------------------------

/**
 * Fuse: remove ISHUH (confusion) flag from player.
 */
export function unconfuse(state: GameState, _arg: number): void {
  state.player.flags &= ~CreatureFlag.ISHUH;
  state.messages.push("you feel less confused now");
}

/**
 * Fuse: remove SEEMONST flag from player.
 */
export function unsee(state: GameState, _arg: number): void {
  // Remove visibility of all monsters that were revealed
  for (const monster of state.mlist) {
    // If the monster isn't naturally visible, hide it
    if (
      monster.flags & CreatureFlag.ISINVIS &&
      !(state.player.flags & CreatureFlag.CANSEE)
    ) {
      // Monster becomes hidden again
      const cell = state.places[index(monster.pos.y, monster.pos.x)];
      if (cell.monst === monster) {
        // It stays in the cell but player can't see it
      }
    }
  }
  state.player.flags &= ~CreatureFlag.SEEMONST;
  state.messages.push("the monsters seem to have disappeared");
}

/**
 * Fuse: remove ISBLIND flag from player.
 */
export function sight(state: GameState, _arg: number): void {
  state.player.flags &= ~CreatureFlag.ISBLIND;
  state.messages.push("the veil of darkness lifts");
}

/**
 * Fuse: remove ISHASTE flag from player.
 */
export function nohaste(state: GameState, _arg: number): void {
  state.player.flags &= ~CreatureFlag.ISHASTE;
  state.messages.push("you feel yourself slowing down");
}

/**
 * Fuse: remove ISHALU (hallucination) flag from player.
 */
export function comeDown(state: GameState, _arg: number): void {
  state.player.flags &= ~CreatureFlag.ISHALU;
  state.messages.push("everything looks SO boring now");
}

/**
 * Fuse: remove ISLEVIT (levitation) flag from player.
 */
export function land(state: GameState, _arg: number): void {
  state.player.flags &= ~CreatureFlag.ISLEVIT;
  state.messages.push("you float gently to the ground");

  // Check if we landed on a trap
  const py = state.player.pos.y;
  const px = state.player.pos.x;
  const cell = state.places[index(py, px)];
  if (cell.ch === TileChar.TRAP) {
    // Trap will be triggered by the command loop
    state.messages.push("you landed on a trap!");
  }
}

/**
 * Fuse: remove temporary wand effects.
 */
export function rollWand(state: GameState, _arg: number): void {
  // Cancel any temporary wand-induced states
  // This typically handles things like temporary monster cancellation
  state.messages.push("the wand effect wears off");
}

// ---------------------------------------------------------------------------
// Initialization - Set up standard daemons for a new game
// ---------------------------------------------------------------------------

/**
 * Initialize the standard daemons that run throughout the game.
 * Call this when starting a new game or entering a new level.
 */
export function initDaemons(state: GameState): void {
  // Clear existing daemons
  resetDaemons();
  state.daemons = [];

  // Standard daemons that always run
  startDaemon(state, "stomach", stomach, 0);
  startDaemon(state, "doctor", doctor, 0);
  startDaemon(state, "swander", swander, 0);
  startDaemon(state, "runners", runners, 0);

  // Reset the wander counter
  wanderCount = 0;
}
