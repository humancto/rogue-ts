// ============================================================================
// rogue-ts: Combat System
// ============================================================================

import {
  GameState,
  Creature,
  Coord,
  Item,
  TileChar,
  CreatureFlag,
  ObjFlag,
  RingType,
  MONSTERS,
  E_LEVELS,
  NUMLINES,
  NUMCOLS,
  BOLT_LENGTH,
  rnd,
  roll,
  index,
  chat,
  moat,
} from "../core/types";

import { removeMonster } from "./monsters";

// Strength bonus table: [str] -> { toHit, toDam }
const STR_BONUS: { toHit: number; toDam: number }[] = [
  { toHit: 0, toDam: 0 }, // 0 (unused)
  { toHit: -5, toDam: -4 }, // 1
  { toHit: -4, toDam: -3 }, // 2
  { toHit: -3, toDam: -2 }, // 3
  { toHit: -2, toDam: -1 }, // 4
  { toHit: -2, toDam: -1 }, // 5
  { toHit: -1, toDam: 0 }, // 6
  { toHit: -1, toDam: 0 }, // 7
  { toHit: 0, toDam: 0 }, // 8
  { toHit: 0, toDam: 0 }, // 9
  { toHit: 0, toDam: 0 }, // 10
  { toHit: 0, toDam: 0 }, // 11
  { toHit: 0, toDam: 0 }, // 12
  { toHit: 0, toDam: 0 }, // 13
  { toHit: 0, toDam: 0 }, // 14
  { toHit: 0, toDam: 0 }, // 15
  { toHit: 0, toDam: 1 }, // 16
  { toHit: 1, toDam: 1 }, // 17
  { toHit: 1, toDam: 2 }, // 18
  { toHit: 1, toDam: 3 }, // 19
  { toHit: 1, toDam: 3 }, // 20
  { toHit: 2, toDam: 4 }, // 21
  { toHit: 2, toDam: 5 }, // 22
  { toHit: 2, toDam: 5 }, // 23
  { toHit: 2, toDam: 5 }, // 24
  { toHit: 2, toDam: 5 }, // 25
  { toHit: 2, toDam: 5 }, // 26
  { toHit: 2, toDam: 5 }, // 27
  { toHit: 2, toDam: 5 }, // 28
  { toHit: 2, toDam: 5 }, // 29
  { toHit: 2, toDam: 5 }, // 30
  { toHit: 3, toDam: 6 }, // 31
];

/**
 * Get the strength bonus for a given strength value.
 */
function strBonus(str: number): { toHit: number; toDam: number } {
  if (str < 0) str = 0;
  if (str >= STR_BONUS.length) str = STR_BONUS.length - 1;
  return STR_BONUS[str];
}

/**
 * Get monster name for display (with "the" prefix).
 */
function monsterName(monster: Creature): string {
  const idx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
  if (idx >= 0 && idx < MONSTERS.length) {
    return "the " + MONSTERS[idx].name;
  }
  return "it";
}

/**
 * Get monster name for display (capitalized, without "the").
 */
function monsterNameCap(monster: Creature): string {
  const idx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
  if (idx >= 0 && idx < MONSTERS.length) {
    const name = MONSTERS[idx].name;
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  return "It";
}

/**
 * Add a message to the game state.
 */
function addMsg(state: GameState, msg: string): void {
  state.messages.push(msg);
}

/**
 * Parse a single damage expression like "2x4" and roll the dice.
 * Returns the total damage.
 */
export function parseDamage(dmgStr: string): number {
  if (!dmgStr || dmgStr === "") return 0;

  let total = 0;
  // Handle multiple attacks separated by '/'
  const attacks = dmgStr.split("/");

  for (const atk of attacks) {
    const trimmed = atk.trim();
    if (trimmed === "") continue;

    // Parse "NxS" or "NdS" format
    let sep = trimmed.indexOf("x");
    if (sep === -1) sep = trimmed.indexOf("d");
    if (sep === -1) {
      // Try to parse as a plain number
      const n = parseInt(trimmed, 10);
      if (!isNaN(n)) total += n;
      continue;
    }

    const numDice = parseInt(trimmed.substring(0, sep), 10);
    const numSides = parseInt(trimmed.substring(sep + 1), 10);

    if (isNaN(numDice) || isNaN(numSides)) continue;
    if (numDice <= 0 || numSides <= 0) continue;

    total += roll(numDice, numSides);
  }

  return total;
}

/**
 * Roll a single damage component "NxS" without summing multiple attacks.
 */
function rollSingleDmg(n: number, s: number): number {
  if (n <= 0 || s <= 0) return 0;
  return roll(n, s);
}

// -------------------------------------------------------------------------
// Hit Calculation
// -------------------------------------------------------------------------

/**
 * Hit calculation: need to roll >= (21 - atLvl - defArm) on 1d20, modified by wplus.
 * Returns true if the attack hits.
 */
export function swing(atLvl: number, defArm: number, wplus: number): boolean {
  const need = 21 - atLvl - defArm;
  const diceRoll = rnd(20) + 1; // 1-20
  return diceRoll + wplus >= need;
}

/**
 * Roll damage for an attack. Parse damage string from the weapon or creature.
 * Apply strength bonuses for the player.
 * Returns true if damage was dealt (> 0).
 * Damage is applied directly to the defender's hpt.
 */
export function rollEm(
  attacker: Creature,
  defender: Creature,
  weapon: Item | null,
  hurl: boolean,
): boolean {
  let dmgStr: string;

  if (weapon !== null) {
    dmgStr = hurl ? weapon.hurldmg : weapon.damage;
  } else {
    dmgStr = attacker.stats.dmg;
  }

  if (!dmgStr || dmgStr === "") return false;

  const attacks = dmgStr.split("/");
  let totalDmg = 0;
  let anyHit = false;

  for (const atk of attacks) {
    const trimmed = atk.trim();
    if (trimmed === "") continue;

    let sep = trimmed.indexOf("x");
    if (sep === -1) sep = trimmed.indexOf("d");
    if (sep === -1) continue;

    const numDice = parseInt(trimmed.substring(0, sep), 10);
    const numSides = parseInt(trimmed.substring(sep + 1), 10);

    if (isNaN(numDice) || isNaN(numSides)) continue;
    if (numDice <= 0 || numSides <= 0) continue;

    let dmg = rollSingleDmg(numDice, numSides);

    // Add weapon bonuses
    if (weapon !== null) {
      dmg += weapon.dplus;
    }

    // Add strength bonus for player attacks
    if (attacker.type === TileChar.PLAYER) {
      const sb = strBonus(attacker.stats.str);
      dmg += sb.toDam;
    }

    if (dmg < 0) dmg = 0;
    if (dmg > 0) anyHit = true;
    totalDmg += dmg;
  }

  if (totalDmg > 0) {
    defender.stats.hpt -= totalDmg;
  }

  return anyHit;
}

// -------------------------------------------------------------------------
// Player Attacks Monster
// -------------------------------------------------------------------------

/**
 * Main combat function: Player attacks monster at pos.
 * Calculate hit with swing(), if hit calculate damage with rollEm().
 * Handle special monster effects.
 * Returns true if the attack connected (hit or miss).
 */
export function fight(
  state: GameState,
  pos: Coord,
  weapon: Item | null,
  thrown: boolean,
): boolean {
  const cell = state.places[index(pos.y, pos.x)];
  const monster = cell.monst;

  if (monster === null) {
    return false;
  }

  // Monster is now aware of the player
  monster.flags |= CreatureFlag.ISRUN;
  monster.dest = { x: state.player.pos.x, y: state.player.pos.y };

  const mname = monsterName(monster);
  const player = state.player;

  // Calculate hit bonus
  const hitBonus = getHitBonus(state);
  const playerLevel = player.stats.lvl;
  const monsterArm = monster.stats.arm;

  // Attempt to hit
  if (swing(playerLevel, monsterArm, hitBonus + (weapon ? weapon.hplus : 0))) {
    // Hit!
    if (thrown) {
      addMsg(
        state,
        thunk(
          weapon!,
          MONSTERS[monster.type.charCodeAt(0) - "A".charCodeAt(0)].name,
        ),
      );
    } else {
      addMsg(state, `you hit ${mname}`);
    }

    // Roll damage
    rollEm(player, monster, weapon, thrown);

    // If player has CANHUH (confusion touch), confuse the monster
    if ((player.flags & CreatureFlag.CANHUH) !== 0) {
      monster.flags |= CreatureFlag.ISHUH;
      player.flags &= ~CreatureFlag.CANHUH;
      addMsg(state, `your hands stop glowing red`);
    }

    // Handle special monster types when hit
    handleMonsterOnHit(state, monster);

    // Check if monster is dead
    if (monster.stats.hpt <= 0) {
      killed(state, monster, true);
    }

    return true;
  } else {
    // Missed
    if (thrown) {
      addMsg(
        state,
        `the ${weapon ? weaponName(weapon) : "missile"} misses ${mname}`,
      );
    } else {
      addMsg(state, `you miss ${mname}`);
    }
    return true;
  }
}

/**
 * Handle special effects when a monster is hit (but not killed).
 */
function handleMonsterOnHit(state: GameState, monster: Creature): void {
  // Xeroc: when hit, reveal its true form
  if (monster.type === "X" && monster.disguise !== "X") {
    monster.disguise = "X";
    addMsg(state, `wait! That's a xeroc!`);
  }

  // Flytrap (F): special damage - drains strength with each attack absorbed
  if (monster.type === "F") {
    // Flytrap holds the player
    monster.flags |= CreatureFlag.ISHELD;
    // Flytrap does strength drain as its attack, handled in attack()
  }
}

/**
 * Get weapon name for messages.
 */
function weaponName(weapon: Item): string {
  const names = [
    "mace",
    "long sword",
    "short bow",
    "arrow",
    "dagger",
    "two handed sword",
    "dart",
    "shuriken",
    "spear",
    "flame",
  ];
  if (weapon.which >= 0 && weapon.which < names.length) {
    return names[weapon.which];
  }
  return "weapon";
}

// -------------------------------------------------------------------------
// Monster Attacks Player
// -------------------------------------------------------------------------

/**
 * Monster attacks player.
 * Calculate hit, apply damage. Handle special effects.
 * Returns 0 if player lives, -1 if dead.
 */
export function attack(state: GameState, monster: Creature): number {
  const player = state.player;
  const mname = monsterName(monster);
  const mIdx = monster.type.charCodeAt(0) - "A".charCodeAt(0);

  // Get the monster's damage string; may have multiple attacks
  const dmgStr = monster.stats.dmg;
  if (!dmgStr || dmgStr === "") return 0;

  const attacks = dmgStr.split("/");
  let didHit = false;

  // Get player's effective armor class
  const pAC = getPlayerAC(state);

  for (const atk of attacks) {
    const trimmed = atk.trim();
    if (trimmed === "") continue;

    let sep = trimmed.indexOf("x");
    if (sep === -1) sep = trimmed.indexOf("d");
    if (sep === -1) continue;

    const numDice = parseInt(trimmed.substring(0, sep), 10);
    const numSides = parseInt(trimmed.substring(sep + 1), 10);

    if (isNaN(numDice) || isNaN(numSides)) continue;

    // Check if this attack hits
    if (!swing(monster.stats.lvl, pAC, 0)) continue;

    didHit = true;

    // Roll damage
    let dmg =
      numDice > 0 && numSides > 0 ? rollSingleDmg(numDice, numSides) : 0;

    if (dmg < 0) dmg = 0;

    // Apply damage
    if (dmg > 0) {
      player.stats.hpt -= dmg;
    }

    // Handle special monster attack effects
    handleSpecialAttack(state, monster, mIdx);

    // Check if player is dead
    if (player.stats.hpt <= 0) {
      addMsg(state, `you were killed by ${mname}`);
      state.playing = false;
      return -1;
    }
  }

  if (didHit) {
    addMsg(state, `${mname} hit you`);
  } else {
    addMsg(state, `${mname} misses`);
  }

  state.quiet = 0;
  return 0;
}

/**
 * Handle special attack effects for specific monster types.
 */
function handleSpecialAttack(
  state: GameState,
  monster: Creature,
  mIdx: number,
): void {
  const player = state.player;
  const type = monster.type;

  switch (type) {
    case "A": // Aquator - rusts armor
      if (state.curArmor !== null) {
        if ((state.curArmor.flags & ObjFlag.ISPROT) === 0) {
          state.curArmor.arm += 1; // worse AC (higher number = worse)
          addMsg(state, `your armor appears to be weaker`);
        } else {
          addMsg(state, `the aquator's attack seems ineffective`);
        }
      }
      break;

    case "F": // Venus flytrap - holds and drains
      // Flytrap grabs the player and drains hit points each turn
      // Its damage is special: it gets stronger as it holds you
      if (monster.stats.hpt < monster.stats.maxhp) {
        monster.stats.hpt++; // Flytrap heals as it feeds
      }
      if ((player.flags & CreatureFlag.ISHELD) === 0) {
        player.flags |= CreatureFlag.ISHELD;
        addMsg(state, `the venus flytrap has ahold of you`);
      }
      break;

    case "I": // Ice monster - freezes player
      state.noCommand += rnd(2) + 2;
      addMsg(state, `you are frozen by the ice monster`);
      break;

    case "L": // Leprechaun - steals gold
      if (state.purse > 0) {
        const stolen = rnd(50) + rnd(state.purse / 10 + 1);
        const amount = Math.min(stolen, state.purse);
        state.purse -= amount;
        addMsg(state, `your purse feels lighter`);
        // Leprechaun runs away after stealing
        monster.flags &= ~CreatureFlag.ISRUN;
        // Teleport leprechaun away
        removeLeprechaun(state, monster);
      }
      break;

    case "N": // Nymph - steals an item
      if (player.pack.length > 0) {
        const idx = rnd(player.pack.length);
        const stolen = player.pack[idx];
        // Don't steal currently equipped armor or weapon if it is cursed
        if (stolen === state.curArmor || stolen === state.curWeapon) {
          if ((stolen.flags & ObjFlag.ISCURSED) !== 0) break;
        }
        player.pack.splice(idx, 1);
        state.inpack--;
        // Free up the pack letter
        const letterIdx = stolen.packch.charCodeAt(0) - "a".charCodeAt(0);
        if (letterIdx >= 0 && letterIdx < state.packUsed.length) {
          state.packUsed[letterIdx] = false;
        }
        // Unequip if necessary
        if (stolen === state.curWeapon) state.curWeapon = null;
        if (stolen === state.curArmor) state.curArmor = null;
        if (stolen === state.curRing[0]) state.curRing[0] = null;
        if (stolen === state.curRing[1]) state.curRing[1] = null;
        addMsg(state, `she stole something from you`);
        // Nymph vanishes after stealing
        removeLeprechaun(state, monster);
      }
      break;

    case "R": // Rattlesnake - reduces strength
      if (!hasSustainStrength(state)) {
        if (player.stats.str > 1) {
          player.stats.str--;
          addMsg(state, `you feel a bite in your leg and now feel weaker`);
        }
      } else {
        addMsg(state, `a bite momentarily weakens you`);
      }
      break;

    case "V": // Vampire - drains max HP
      if (!saveThrow(monster.stats.lvl, player)) {
        if (player.stats.maxhp > 1) {
          player.stats.maxhp--;
          if (player.stats.hpt > player.stats.maxhp) {
            player.stats.hpt = player.stats.maxhp;
          }
          addMsg(state, `you feel weak`);
        }
      }
      break;

    case "W": // Wraith - drains level
      if (!saveThrow(monster.stats.lvl, player)) {
        if (player.stats.lvl > 1) {
          player.stats.lvl--;
          // Reduce max HP
          const drain = roll(1, 10);
          player.stats.maxhp -= drain;
          if (player.stats.maxhp < 1) player.stats.maxhp = 1;
          if (player.stats.hpt > player.stats.maxhp) {
            player.stats.hpt = player.stats.maxhp;
          }
          // Adjust experience to match new level
          if (player.stats.lvl > 1) {
            player.stats.exp = E_LEVELS[player.stats.lvl - 2] + 1;
          } else {
            player.stats.exp = 0;
          }
          addMsg(state, `you suddenly feel weaker`);
        }
      }
      break;
  }
}

/**
 * Handle leprechaun/nymph vanishing after stealing.
 */
function removeLeprechaun(state: GameState, monster: Creature): void {
  removeMonster(state, monster.pos, monster, false);
}

/**
 * Check if player has sustain strength (from ring).
 */
function hasSustainStrength(state: GameState): boolean {
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring !== null && ring.which === RingType.SUSTSTR) {
      return true;
    }
  }
  return false;
}

// -------------------------------------------------------------------------
// Kill Handling
// -------------------------------------------------------------------------

/**
 * Monster was killed. Add experience. Check for level up.
 * Remove from map. Drop carried items. Print message if print=true.
 */
export function killed(
  state: GameState,
  monster: Creature,
  print: boolean,
): void {
  const mname = monsterName(monster);

  if (print) {
    addMsg(state, `you defeated ${mname}`);
  }

  // Add experience
  const exp = expAdd(state, monster);
  state.player.stats.exp += exp;

  // Check for level up
  checkLevel(state);

  // Remove monster and drop items
  removeMonster(state, monster.pos, monster, true);

  // Increase quiet counter for healing
  state.quiet++;
}

/**
 * Calculate experience gained from killing a monster.
 */
export function expAdd(state: GameState, monster: Creature): number {
  const mIdx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
  if (mIdx < 0 || mIdx >= MONSTERS.length) return 0;

  let exp = MONSTERS[mIdx].stats.exp;

  // Bonus for high-level monsters relative to the player
  if (monster.stats.lvl > state.player.stats.lvl) {
    exp += ((monster.stats.lvl - state.player.stats.lvl) * exp) / 10;
  }

  return Math.floor(exp);
}

/**
 * Check if the player gained a level based on experience vs E_LEVELS table.
 * If so, increase stats.
 */
export function checkLevel(state: GameState): void {
  const player = state.player;

  // Find the level the player should be at
  let newLvl = 1;
  for (let i = 0; i < E_LEVELS.length; i++) {
    if (player.stats.exp >= E_LEVELS[i]) {
      newLvl = i + 2; // E_LEVELS[0] = 10 -> level 2
    } else {
      break;
    }
  }

  // If the player gained levels
  while (player.stats.lvl < newLvl) {
    player.stats.lvl++;
    // Gain hit points
    const hpGain = roll(1, 10);
    player.stats.maxhp += hpGain;
    player.stats.hpt += hpGain;
    addMsg(state, `welcome to level ${player.stats.lvl}`);
  }
}

// -------------------------------------------------------------------------
// Saving Throw
// -------------------------------------------------------------------------

/**
 * Saving throw calculation. Roll vs creature level.
 * Returns true if the save succeeds (creature resists the effect).
 */
export function saveThrow(which: number, creature: Creature): boolean {
  // Need to roll >= (15 - creature level / 2) on 1d20
  const need = 15 - Math.floor(creature.stats.lvl / 2);
  const rollVal = rnd(20) + 1;
  return rollVal >= Math.max(need, 5); // minimum 5 needed
}

// -------------------------------------------------------------------------
// Convenience Wrappers
// -------------------------------------------------------------------------

/**
 * Wrapper: player hits monster at y,x with weapon.
 */
export function hitMonster(
  state: GameState,
  y: number,
  x: number,
  weapon: Item | null,
): boolean {
  return fight(state, { x, y }, weapon, false);
}

/**
 * Throw the current weapon in direction dy,dx.
 * Animate the throw and hit first monster in path.
 */
export function missile(state: GameState, dy: number, dx: number): void {
  const player = state.player;
  const weapon = state.curWeapon;

  if (weapon === null) {
    addMsg(state, "you have nothing to throw");
    return;
  }

  // Remove from inventory if it's a single item
  const thrown = { ...weapon };
  thrown.count = 1;

  if (weapon.count > 1) {
    weapon.count--;
  } else {
    // Remove the weapon from pack
    const idx = player.pack.indexOf(weapon);
    if (idx !== -1) {
      player.pack.splice(idx, 1);
      state.inpack--;
      const letterIdx = weapon.packch.charCodeAt(0) - "a".charCodeAt(0);
      if (letterIdx >= 0 && letterIdx < state.packUsed.length) {
        state.packUsed[letterIdx] = false;
      }
    }
    if (state.curWeapon === weapon) {
      state.curWeapon = null;
    }
  }

  // Trace the path of the missile
  let cy = player.pos.y;
  let cx = player.pos.x;

  for (let i = 0; i < BOLT_LENGTH; i++) {
    const ny = cy + dy;
    const nx = cx + dx;

    // Check bounds
    if (ny < 1 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) break;

    // Check for walls
    const ch = chat(state, ny, nx);
    if (
      ch === TileChar.WALL_H ||
      ch === TileChar.WALL_V ||
      ch === TileChar.SPACE
    )
      break;

    // Check for monsters
    const monster = moat(state, ny, nx);
    if (monster !== null) {
      // Hit the monster
      fight(state, { x: nx, y: ny }, thrown, true);
      return;
    }

    cy = ny;
    cx = nx;
  }

  // Missile didn't hit anything; it falls to the ground
  thrown.pos = { x: cx, y: cy };
  state.lvlObj.push(thrown);
  const cell = state.places[index(cy, cx)];
  if (cell.monst === null) {
    cell.ch = thrown.type;
  }
  addMsg(state, `the ${weaponName(thrown)} vanishes into the distance`);
}

/**
 * Return message for a missile hitting a monster.
 */
export function thunk(weapon: Item, mname: string): string {
  return `the ${weaponName(weapon)} hits the ${mname}`;
}

// -------------------------------------------------------------------------
// Armor Class and Bonus Calculations
// -------------------------------------------------------------------------

/**
 * Calculate player's effective armor class including armor, rings, etc.
 * Lower AC = better defense.
 */
export function getPlayerAC(state: GameState): number {
  let ac = state.player.stats.arm; // base AC (10 if no armor)

  if (state.curArmor !== null) {
    ac = state.curArmor.arm;
  }

  // Ring of protection
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring !== null && ring.which === RingType.PROTECT) {
      ac -= ring.arm; // ring.arm is the bonus (positive = better)
    }
  }

  return ac;
}

/**
 * Calculate damage bonus from strength and rings.
 */
export function getDamageBonus(state: GameState): number {
  let bonus = strBonus(state.player.stats.str).toDam;

  // Ring of add damage
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring !== null && ring.which === RingType.ADDDAM) {
      bonus += ring.arm;
    }
  }

  return bonus;
}

/**
 * Calculate hit bonus from strength and rings.
 */
export function getHitBonus(state: GameState): number {
  let bonus = strBonus(state.player.stats.str).toHit;

  // Ring of dexterity (ADDHIT)
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring !== null && ring.which === RingType.ADDHIT) {
      bonus += ring.arm;
    }
  }

  return bonus;
}
