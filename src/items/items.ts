// ============================================================================
// rogue-ts: All Item Systems
// Inventory, Potions, Scrolls, Weapons, Armor, Rings, Sticks, Food
// ============================================================================

import {
  GameState,
  Creature,
  Coord,
  Item,
  TileChar,
  ObjFlag,
  CreatureFlag,
  RoomFlag,
  PotionType,
  ScrollType,
  WeaponType,
  RingType,
  StickType,
  HungerState,
  MONSTERS,
  ARMOR_CLASS,
  E_LEVELS,
  WEAPON_DAMAGE,
  WEAPON_HURL,
  MAXPACK,
  NUMLINES,
  NUMCOLS,
  BOLT_LENGTH,
  HUNGERTIME,
  STOMACHSIZE,
  SLEEPTIME,
  rnd,
  roll,
  index,
  chat,
  moat,
  MapFlag,
} from "../core/types";

import { newMonster, randmonster } from "../entities/monsters";

// -------------------------------------------------------------------------
// Helper Functions
// -------------------------------------------------------------------------

/** Add a message to game state */
function addMsg(state: GameState, msg: string): void {
  state.messages.push(msg);
}

/** Vowel check for a/an */
function aOrAn(word: string): string {
  if (!word || word.length === 0) return "a";
  const first = word.charAt(0).toLowerCase();
  return "aeiou".includes(first) ? "an" : "a";
}

/** Group counter for stackable items */
let _groupCounter = 200;
function newGroup(): number {
  return ++_groupCounter;
}

/** Pick an index from a cumulative probability table (ObjInfo[]) */
function pickFromProb(info: import("../core/types").ObjInfo[]): number {
  const r = rnd(100);
  for (let i = 0; i < info.length; i++) {
    if (r < info[i].prob) return i;
  }
  return info.length - 1;
}

/** Find which room a coordinate is in */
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

// =========================================================================
// INVENTORY MANAGEMENT
// =========================================================================

/**
 * Pick up an item and add to the player's pack. Stack if possible.
 * Check MAXPACK limit. Assign a pack letter.
 * Returns true if item was successfully added.
 */
export function addPack(
  state: GameState,
  item: Item,
  silent: boolean,
): boolean {
  const player = state.player;

  // Check if item can be stacked with an existing item
  if (item.group > 0) {
    for (const packItem of player.pack) {
      if (packItem.group === item.group) {
        packItem.count += item.count;
        if (!silent) {
          addMsg(
            state,
            `${packItem.packch}) ${invName(state, packItem, false)}`,
          );
        }
        return true;
      }
    }
  }

  // Check pack limit
  if (state.inpack >= MAXPACK) {
    if (!silent) {
      addMsg(state, "you can't carry anything else");
    }
    return false;
  }

  // Assign a pack letter
  const ch = packChar(state);
  if (ch === "") {
    if (!silent) {
      addMsg(state, "you can't carry anything else");
    }
    return false;
  }

  item.packch = ch;
  player.pack.push(item);
  state.inpack++;

  // Mark the pack letter as used
  const letterIdx = ch.charCodeAt(0) - "a".charCodeAt(0);
  if (letterIdx >= 0 && letterIdx < state.packUsed.length) {
    state.packUsed[letterIdx] = true;
  }

  if (!silent) {
    addMsg(state, `${ch}) ${invName(state, item, false)}`);
  }

  return true;
}

/**
 * Remove an item from the player's pack.
 * Returns the removed item.
 */
export function leavePack(state: GameState, item: Item): Item {
  const player = state.player;
  const idx = player.pack.indexOf(item);
  if (idx !== -1) {
    player.pack.splice(idx, 1);
    state.inpack--;

    // Free the pack letter
    const letterIdx = item.packch.charCodeAt(0) - "a".charCodeAt(0);
    if (letterIdx >= 0 && letterIdx < state.packUsed.length) {
      state.packUsed[letterIdx] = false;
    }

    // Unequip if necessary
    if (state.curWeapon === item) state.curWeapon = null;
    if (state.curArmor === item) state.curArmor = null;
    if (state.curRing[0] === item) state.curRing[0] = null;
    if (state.curRing[1] === item) state.curRing[1] = null;
  }

  return item;
}

/**
 * Return the next available inventory letter (a-z).
 */
export function packChar(state: GameState): string {
  for (let i = 0; i < 26; i++) {
    if (!state.packUsed[i]) {
      return String.fromCharCode("a".charCodeAt(0) + i);
    }
  }
  return "";
}

/**
 * Get an item from the pack matching the purpose and type.
 * For now, returns the first matching item, or null if none found.
 */
export function getItem(
  state: GameState,
  purpose: string,
  type: string,
): Item | null {
  for (const item of state.player.pack) {
    if (item.type === type) {
      return item;
    }
  }
  return null;
}

/**
 * Return a list of inventory strings for items of the given type.
 * If type is null, list all items.
 */
export function inventory(state: GameState, type: string | null): string[] {
  const lines: string[] = [];
  for (const item of state.player.pack) {
    if (type === null || item.type === type) {
      lines.push(`${item.packch}) ${invName(state, item, false)}`);
    }
  }
  if (lines.length === 0) {
    if (type !== null) {
      lines.push(`you don't have any ${typeName(type)}`);
    } else {
      lines.push("you are empty handed");
    }
  }
  return lines;
}

// =========================================================================
// ITEM CREATION
// =========================================================================

/**
 * Create a new random item based on the probability table.
 */
export function newThing(state: GameState): Item {
  const r = rnd(100);
  let type: string;

  // Probability: potion 26%, scroll 10%, food 10%, weapon 14%, armor 15%, ring 8%, stick 14%, amulet 3%
  // Using cumulative probabilities from THINGS_PROB: [26, 36, 46, 53, 60, 64, 68]
  // But we extend to include amulet only on deep levels
  if (r < 26) {
    type = TileChar.POTION;
  } else if (r < 36) {
    type = TileChar.SCROLL;
  } else if (r < 46) {
    type = TileChar.FOOD;
  } else if (r < 60) {
    type = TileChar.WEAPON;
  } else if (r < 75) {
    type = TileChar.ARMOR;
  } else if (r < 83) {
    type = TileChar.RING;
  } else {
    type = TileChar.STICK;
  }

  const item = newItem();

  switch (type) {
    case TileChar.POTION: {
      item.type = TileChar.POTION;
      item.which = pickFromProb(state.potionInfo);
      break;
    }
    case TileChar.SCROLL: {
      item.type = TileChar.SCROLL;
      item.which = pickFromProb(state.scrollInfo);
      break;
    }
    case TileChar.FOOD: {
      item.type = TileChar.FOOD;
      item.which = rnd(10) === 0 ? 1 : 0; // 10% fruit, 90% rations
      break;
    }
    case TileChar.WEAPON: {
      item.type = TileChar.WEAPON;
      item.which = pickFromProb(state.weaponInfo);
      initWeapon(item, item.which);
      // Random enchantment or curse
      if (rnd(100) < 10) {
        // Cursed
        item.flags |= ObjFlag.ISCURSED;
        item.hplus -= rnd(3) + 1;
        item.dplus -= rnd(3) + 1;
      } else if (rnd(100) < 15) {
        // Enchanted
        item.hplus += rnd(3) + 1;
        item.dplus += rnd(3) + 1;
      }
      break;
    }
    case TileChar.ARMOR: {
      item.type = TileChar.ARMOR;
      item.which = pickFromProb(state.armorInfo);
      item.arm = ARMOR_CLASS[item.which];
      if (rnd(100) < 20) {
        // Cursed
        item.flags |= ObjFlag.ISCURSED;
        item.arm += rnd(3) + 1;
      } else if (rnd(100) < 28) {
        // Enchanted
        item.arm -= rnd(3) + 1;
      }
      break;
    }
    case TileChar.RING: {
      item.type = TileChar.RING;
      item.which = pickFromProb(state.ringInfo);
      // Some rings have numeric bonuses
      switch (item.which) {
        case RingType.PROTECT:
        case RingType.ADDSTR:
        case RingType.ADDHIT:
        case RingType.ADDDAM:
          item.arm = rnd(3) + 1;
          if (rnd(3) === 0) {
            item.arm = -item.arm;
            item.flags |= ObjFlag.ISCURSED;
          }
          break;
        case RingType.AGGR:
        case RingType.TELEPORT:
          item.flags |= ObjFlag.ISCURSED;
          break;
      }
      break;
    }
    case TileChar.STICK: {
      item.type = TileChar.STICK;
      item.which = pickFromProb(state.stickInfo);
      item.arm = rnd(5) + 3; // 3-7 charges
      item.damage = "1x1"; // sticks do 1d1 if used as melee
      item.hurldmg = "1x1";
      break;
    }
  }

  return item;
}

/**
 * Create a blank item with default values.
 */
export function newItem(): Item {
  return {
    type: "",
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
}

/**
 * Initialize a weapon item with the proper damage strings from the table.
 */
export function initWeapon(item: Item, which: number): void {
  item.type = TileChar.WEAPON;
  item.which = which;
  item.damage = WEAPON_DAMAGE[which] || "1x2";
  item.hurldmg = WEAPON_HURL[which] || "1x2";
  item.hplus = 0;
  item.dplus = 0;
  item.launch = -1;
  item.count = 1;
  item.group = 0;
  item.flags = 0;

  switch (which) {
    case WeaponType.ARROW:
      item.count = rnd(8) + 8;
      item.group = newGroup();
      item.launch = WeaponType.BOW;
      item.flags |= ObjFlag.ISMANY;
      break;
    case WeaponType.DART:
      item.count = rnd(8) + 8;
      item.group = newGroup();
      item.flags |= ObjFlag.ISMANY;
      break;
    case WeaponType.SHIRAKEN:
      item.count = rnd(8) + 8;
      item.group = newGroup();
      item.flags |= ObjFlag.ISMANY;
      break;
    case WeaponType.SPEAR:
      item.flags |= ObjFlag.ISMISL;
      break;
  }
}

// =========================================================================
// WEAPON / ARMOR / RING EQUIPPING
// =========================================================================

/**
 * Set item as current weapon.
 */
export function wield(state: GameState, item: Item): void {
  if (state.curWeapon !== null && state.curWeapon === item) {
    addMsg(state, "you are already wielding that");
    return;
  }

  if (
    state.curWeapon !== null &&
    (state.curWeapon.flags & ObjFlag.ISCURSED) !== 0
  ) {
    addMsg(state, "you can't release the cursed weapon");
    return;
  }

  state.curWeapon = item;
  addMsg(state, `you are now wielding ${invName(state, item, false)}`);
}

/**
 * Set item as current armor.
 */
export function wear(state: GameState, item: Item): void {
  if (state.curArmor !== null) {
    addMsg(state, "you are already wearing armor");
    return;
  }

  if (item.type !== TileChar.ARMOR) {
    addMsg(state, "that's not armor");
    return;
  }

  state.curArmor = item;
  item.flags |= ObjFlag.ISKNOW;
  addMsg(state, `you are now wearing ${invName(state, item, false)}`);
}

/**
 * Remove current armor.
 */
export function takeOff(state: GameState): void {
  if (state.curArmor === null) {
    addMsg(state, "you aren't wearing any armor");
    return;
  }

  if ((state.curArmor.flags & ObjFlag.ISCURSED) !== 0) {
    addMsg(state, "you can't remove the cursed armor");
    return;
  }

  addMsg(
    state,
    `you used to be wearing ${invName(state, state.curArmor, true)}`,
  );
  state.curArmor = null;
}

/**
 * Put on a ring on the specified hand (0 = left, 1 = right).
 */
export function ringOn(state: GameState, item: Item, hand: number): void {
  if (hand < 0 || hand > 1) {
    addMsg(state, "invalid hand");
    return;
  }

  if (state.curRing[hand] !== null) {
    addMsg(state, `you already have a ring on that hand`);
    return;
  }

  if (item.type !== TileChar.RING) {
    addMsg(state, "that's not a ring");
    return;
  }

  state.curRing[hand] = item;
  addMsg(state, `you are now wearing ${invName(state, item, false)}`);

  // Ring of aggravate monsters
  if (item.which === RingType.AGGR) {
    // Aggravate all monsters on the level
    for (const m of state.mlist) {
      m.flags |= CreatureFlag.ISRUN;
      m.dest = { x: state.player.pos.x, y: state.player.pos.y };
    }
  }

  // Ring of see invisible
  if (item.which === RingType.SEEINVIS) {
    state.player.flags |= CreatureFlag.CANSEE;
  }
}

/**
 * Remove a ring from the specified hand (0 = left, 1 = right).
 */
export function ringOff(state: GameState, hand: number): void {
  if (hand < 0 || hand > 1) {
    addMsg(state, "invalid hand");
    return;
  }

  const ring = state.curRing[hand];
  if (ring === null) {
    addMsg(state, "you aren't wearing a ring on that hand");
    return;
  }

  if ((ring.flags & ObjFlag.ISCURSED) !== 0) {
    addMsg(state, "you can't remove the cursed ring");
    return;
  }

  addMsg(state, `you used to be wearing ${invName(state, ring, true)}`);
  state.curRing[hand] = null;

  // If it was see invisible ring, remove the flag (unless other ring also provides it)
  if (ring.which === RingType.SEEINVIS) {
    const other = state.curRing[1 - hand];
    if (other === null || other.which !== RingType.SEEINVIS) {
      state.player.flags &= ~CreatureFlag.CANSEE;
    }
  }
}

// =========================================================================
// POTION EFFECTS
// =========================================================================

/**
 * Apply a potion effect and return a message describing the result.
 */
export function quaff(state: GameState, item: Item): string {
  const player = state.player;
  let msg = "";

  state.potionInfo[item.which].know = true;

  switch (item.which) {
    case PotionType.CONFUSE:
      // Player gains CANHUH flag - next melee hit confuses the monster
      player.flags |= CreatureFlag.CANHUH;
      msg = "your hands begin to glow red";
      break;

    case PotionType.LSD:
      // Hallucination
      player.flags |= CreatureFlag.ISHALU;
      msg = "oh wow, everything seems so cosmic";
      break;

    case PotionType.POISON:
      // Lose 1-3 strength (unless sustain strength)
      if (!hasSustainStr(state)) {
        const loss = rnd(3) + 1;
        player.stats.str = Math.max(1, player.stats.str - loss);
        msg = "you feel very sick now";
      } else {
        msg = "you feel momentarily sick";
      }
      break;

    case PotionType.STRENGTH:
      // Gain 1 strength
      player.stats.str++;
      if (player.stats.str > 31) player.stats.str = 31;
      msg = "you feel stronger, now. What bulging muscles!";
      break;

    case PotionType.SEEINVIS:
      // See invisible monsters
      player.flags |= CreatureFlag.CANSEE;
      // Reveal any invisible monsters in the room
      for (const m of state.mlist) {
        if ((m.flags & CreatureFlag.ISINVIS) !== 0) {
          // The monster becomes visible to the player
          const cell = state.places[index(m.pos.y, m.pos.x)];
          cell.ch = m.type;
        }
      }
      msg = "this potion tastes like slime mold juice";
      break;

    case PotionType.HEALING: {
      // Heal 1d4 per level, cure blindness
      const heal = roll(player.stats.lvl, 4);
      player.stats.hpt = Math.min(player.stats.hpt + heal, player.stats.maxhp);
      // Cure blindness
      if ((player.flags & CreatureFlag.ISBLIND) !== 0) {
        player.flags &= ~CreatureFlag.ISBLIND;
      }
      msg = "you begin to feel better";
      break;
    }

    case PotionType.MFIND:
      // Show all monsters on map
      for (const m of state.mlist) {
        const cell = state.places[index(m.pos.y, m.pos.x)];
        cell.ch = m.type;
      }
      msg = "you sense the presence of monsters";
      if (state.mlist.length === 0) {
        msg = "you have a strange feeling for a moment, then it passes";
      }
      break;

    case PotionType.TFIND: {
      // Show all items on map
      let found = false;
      for (const obj of state.lvlObj) {
        const cell = state.places[index(obj.pos.y, obj.pos.x)];
        cell.ch = obj.type;
        found = true;
      }
      msg = found
        ? "you sense the presence of something"
        : "you have a strange feeling for a moment, then it passes";
      break;
    }

    case PotionType.RAISE:
      // Gain a level
      player.stats.exp = E_LEVELS[player.stats.lvl - 1] || player.stats.exp * 2;
      {
        // Import checkLevel from combat would cause circular dep, so inline
        let newLvl = 1;
        for (let i = 0; i < E_LEVELS.length; i++) {
          if (player.stats.exp >= E_LEVELS[i]) {
            newLvl = i + 2;
          } else {
            break;
          }
        }
        while (player.stats.lvl < newLvl) {
          player.stats.lvl++;
          const hpGain = roll(1, 10);
          player.stats.maxhp += hpGain;
          player.stats.hpt += hpGain;
        }
      }
      msg = "you suddenly feel much more skillful";
      break;

    case PotionType.XHEAL: {
      // Extra healing: heal 1d8 per level
      const heal = roll(player.stats.lvl, 8);
      player.stats.hpt = Math.min(
        player.stats.hpt + heal,
        player.stats.maxhp + player.stats.lvl,
      );
      if (player.stats.hpt > player.stats.maxhp) {
        player.stats.maxhp = player.stats.hpt;
      }
      // Cure blindness
      if ((player.flags & CreatureFlag.ISBLIND) !== 0) {
        player.flags &= ~CreatureFlag.ISBLIND;
      }
      msg = "you begin to feel much better";
      break;
    }

    case PotionType.HASTE:
      // Double speed
      player.flags |= CreatureFlag.ISHASTE;
      msg = "you feel yourself moving much faster";
      break;

    case PotionType.RESTORE:
      // Restore strength to max (16 or the highest it has been)
      {
        // In classic Rogue, strength has a max based on current level
        // We restore to 16 (starting value) or current if higher
        const maxStr = Math.max(16, player.stats.str);
        player.stats.str = maxStr;
      }
      msg = "hey, this tastes great. It makes you feel warm all over";
      break;

    case PotionType.BLIND:
      // Set ISBLIND
      player.flags |= CreatureFlag.ISBLIND;
      msg = "a cloak of darkness falls around you";
      break;

    case PotionType.LEVIT:
      // Set levitation
      player.flags |= CreatureFlag.ISLEVIT;
      msg = "you start to float in the air";
      break;

    default:
      msg = "what an odd tasting potion!";
      break;
  }

  // Remove the potion from inventory
  removeFromPack(state, item);

  return msg;
}

/**
 * Check if player has sustain strength ring.
 */
function hasSustainStr(state: GameState): boolean {
  for (let i = 0; i < 2; i++) {
    const ring = state.curRing[i];
    if (ring !== null && ring.which === RingType.SUSTSTR) return true;
  }
  return false;
}

// =========================================================================
// SCROLL EFFECTS
// =========================================================================

/**
 * Apply a scroll effect and return a message describing the result.
 */
export function readScroll(state: GameState, item: Item): string {
  const player = state.player;
  let msg = "";

  state.scrollInfo[item.which].know = true;

  switch (item.which) {
    case ScrollType.CONFUSE:
      // Hands glow red - next melee hit confuses the monster
      player.flags |= CreatureFlag.CANHUH;
      msg = "your hands begin to glow red";
      break;

    case ScrollType.MAP:
      // Reveal entire level
      for (let y = 0; y < NUMLINES; y++) {
        for (let x = 0; x < NUMCOLS; x++) {
          const cell = state.places[index(y, x)];
          if (cell.ch !== TileChar.SPACE) {
            cell.flags |= MapFlag.F_SEEN;
          }
          // Reveal traps
          if (cell.ch === TileChar.TRAP) {
            cell.flags |= MapFlag.F_SEEN;
          }
        }
      }
      msg = "oh, now this scroll has a map on it";
      break;

    case ScrollType.HOLD:
      // Freeze nearby monsters
      {
        let frozen = 0;
        for (const m of state.mlist) {
          const dx = Math.abs(m.pos.x - player.pos.x);
          const dy = Math.abs(m.pos.y - player.pos.y);
          if (dx <= 2 && dy <= 2) {
            m.flags |= CreatureFlag.ISHELD;
            frozen++;
          }
        }
        msg =
          frozen > 0
            ? "the monsters around you freeze"
            : "you feel a strange sense of loss";
      }
      break;

    case ScrollType.SLEEP:
      // Fall asleep for SLEEPTIME turns
      state.noCommand += SLEEPTIME;
      player.flags &= ~CreatureFlag.ISRUN;
      msg = "you fall asleep";
      break;

    case ScrollType.ENCHARM:
      // Enchant armor +1
      if (state.curArmor !== null) {
        state.curArmor.arm--; // Lower AC is better
        state.curArmor.flags &= ~ObjFlag.ISCURSED;
        msg = "your armor glows faintly for a moment";
      } else {
        msg = "you feel a strange sense of loss";
      }
      break;

    case ScrollType.IDENT:
      // Identify an item - identify first unidentified item in pack
      {
        let identified = false;
        for (const packItem of player.pack) {
          if ((packItem.flags & ObjFlag.ISKNOW) === 0) {
            packItem.flags |= ObjFlag.ISKNOW;
            // Mark the type as known
            markKnown(state, packItem);
            msg = `the item is ${invName(state, packItem, false)}`;
            identified = true;
            break;
          }
        }
        if (!identified) {
          msg = "you feel vaguely bored";
        }
      }
      break;

    case ScrollType.SCARE:
      // Create scare monster scroll on the ground
      {
        const scareItem = newItem();
        scareItem.type = TileChar.SCROLL;
        scareItem.which = ScrollType.SCARE;
        scareItem.pos = { x: player.pos.x, y: player.pos.y };
        state.lvlObj.push(scareItem);
        // Place on map
        const cell = state.places[index(player.pos.y, player.pos.x)];
        if (cell.monst === null || cell.monst === player) {
          cell.ch = TileChar.SCROLL;
        }
        msg = "you hear maniacal laughter in the distance";
      }
      break;

    case ScrollType.FDET:
      // Detect food on level
      {
        let found = false;
        for (const obj of state.lvlObj) {
          if (obj.type === TileChar.FOOD) {
            const cell = state.places[index(obj.pos.y, obj.pos.x)];
            cell.ch = obj.type;
            found = true;
          }
        }
        msg = found
          ? "you smell food"
          : "you have a strange feeling for a moment, then it passes";
      }
      break;

    case ScrollType.TELEP:
      // Teleport to random location
      teleportPlayer(state);
      msg = "you find yourself transported to a different part of the dungeon";
      break;

    case ScrollType.ENCH:
      // Enchant weapon +1 hit and +1 damage
      if (state.curWeapon !== null) {
        state.curWeapon.hplus++;
        state.curWeapon.dplus++;
        state.curWeapon.flags &= ~ObjFlag.ISCURSED;
        msg = "your weapon glows blue for a moment";
      } else {
        msg = "you feel a strange sense of loss";
      }
      break;

    case ScrollType.CREATE:
      // Create a random monster next to the player
      {
        let created = false;
        for (let dy = -1; dy <= 1 && !created; dy++) {
          for (let dx = -1; dx <= 1 && !created; dx++) {
            if (dy === 0 && dx === 0) continue;
            const ny = player.pos.y + dy;
            const nx = player.pos.x + dx;
            if (ny < 1 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS)
              continue;
            const cell = state.places[index(ny, nx)];
            const ch = cell.ch;
            if (
              (ch === TileChar.FLOOR || ch === TileChar.PASSAGE) &&
              cell.monst === null
            ) {
              const type = randmonster(state, false);
              const m = newMonster(state, type, { x: nx, y: ny });
              m.flags |= CreatureFlag.ISRUN;
              m.dest = { x: player.pos.x, y: player.pos.y };
              created = true;
            }
          }
        }
        msg = "you hear a faint cry of anguish in the distance";
      }
      break;

    case ScrollType.REMOVE:
      // Remove curse from equipped items
      if (state.curWeapon !== null) {
        state.curWeapon.flags &= ~ObjFlag.ISCURSED;
      }
      if (state.curArmor !== null) {
        state.curArmor.flags &= ~ObjFlag.ISCURSED;
      }
      for (let i = 0; i < 2; i++) {
        if (state.curRing[i] !== null) {
          state.curRing[i]!.flags &= ~ObjFlag.ISCURSED;
        }
      }
      msg = "you feel as if somebody is watching over you";
      break;

    case ScrollType.AGGR:
      // Aggravate all monsters
      for (const m of state.mlist) {
        m.flags |= CreatureFlag.ISRUN;
        m.dest = { x: player.pos.x, y: player.pos.y };
      }
      msg = "you hear a high pitched humming noise";
      break;

    case ScrollType.PROTECT:
      // Protect armor from rust
      if (state.curArmor !== null) {
        state.curArmor.flags |= ObjFlag.ISPROT;
        msg = "your armor is covered by a shimmering gold shield";
      } else {
        msg = "you feel a strange sense of loss";
      }
      break;

    // Handle other scroll types that may exist in the types
    case ScrollType.NOP:
      msg = "this scroll seems to be blank";
      break;

    case ScrollType.GENOCIDE:
      // In classic Rogue, genocide removes all of one monster type
      // For simplicity, remove a random monster type from the level
      {
        if (state.mlist.length > 0) {
          const target = state.mlist[0].type;
          const toRemove = state.mlist.filter((m) => m.type === target);
          for (const m of toRemove) {
            const cell = state.places[index(m.pos.y, m.pos.x)];
            if (cell.monst === m) {
              cell.monst = null;
              cell.ch = m.oldch;
            }
            const idx = state.mlist.indexOf(m);
            if (idx !== -1) state.mlist.splice(idx, 1);
          }
          msg = "you feel a strange sense of power";
        } else {
          msg = "you have a strange feeling for a moment";
        }
      }
      break;

    case ScrollType.DCURSE:
      // Remove curse from all items in pack
      for (const packItem of player.pack) {
        packItem.flags &= ~ObjFlag.ISCURSED;
      }
      msg = "you feel as if somebody is watching over you";
      break;

    case ScrollType.CURING:
      // Cure various ailments
      player.flags &= ~CreatureFlag.ISHUH;
      player.flags &= ~CreatureFlag.ISBLIND;
      player.flags &= ~CreatureFlag.ISHALU;
      msg = "you begin to feel better";
      break;

    default:
      msg = "the scroll crumbles to dust as you read it";
      break;
  }

  // Remove the scroll from inventory
  removeFromPack(state, item);

  return msg;
}

/**
 * Mark an item type as known in the info tables.
 */
function markKnown(state: GameState, item: Item): void {
  switch (item.type) {
    case TileChar.POTION:
      if (item.which < state.potionInfo.length)
        state.potionInfo[item.which].know = true;
      break;
    case TileChar.SCROLL:
      if (item.which < state.scrollInfo.length)
        state.scrollInfo[item.which].know = true;
      break;
    case TileChar.RING:
      if (item.which < state.ringInfo.length)
        state.ringInfo[item.which].know = true;
      break;
    case TileChar.STICK:
      if (item.which < state.stickInfo.length)
        state.stickInfo[item.which].know = true;
      break;
  }
}

/**
 * Teleport the player to a random valid position on the level.
 */
function teleportPlayer(state: GameState): void {
  const player = state.player;

  // Remove player from current position
  const oldCell = state.places[index(player.pos.y, player.pos.x)];
  if (oldCell.monst === player) {
    oldCell.monst = null;
    oldCell.ch = player.oldch;
  }

  // Find a random floor spot
  for (let tries = 0; tries < 500; tries++) {
    const y = rnd(NUMLINES - 2) + 1;
    const x = rnd(NUMCOLS);
    const cell = state.places[index(y, x)];
    if (cell.ch === TileChar.FLOOR && cell.monst === null) {
      player.oldch = cell.ch;
      player.pos = { x, y };
      cell.monst = player;
      player.room = roomIn(state, player.pos);
      return;
    }
  }
}

// =========================================================================
// STICK (WAND/STAFF) EFFECTS
// =========================================================================

/**
 * Zap a wand/staff in the given direction. Returns a message.
 */
export function doZap(state: GameState, item: Item, dir: Coord): string {
  const player = state.player;

  // Decrease charges
  if (item.arm <= 0) {
    return "the wand seems inert";
  }
  item.arm--;

  // Find the first monster in the path (for targeted effects)
  const target = findTargetInDir(state, player.pos, dir);

  switch (item.which) {
    case StickType.LIGHT: {
      // Illuminate the current room
      const room = player.room;
      if (room !== null) {
        room.flags &= ~RoomFlag.ISDARK;
        // Light up all cells in the room
        for (let y = room.pos.y; y < room.pos.y + room.max.y; y++) {
          for (let x = room.pos.x; x < room.pos.x + room.max.x; x++) {
            const cell = state.places[index(y, x)];
            cell.flags |= MapFlag.F_SEEN;
          }
        }
        return "the room is lit by a shimmering blue light";
      }
      return "you feel a warm glow around you";
    }

    case StickType.INVIS:
      // Make target monster invisible
      if (target !== null) {
        target.flags |= CreatureFlag.ISINVIS;
        const cell = state.places[index(target.pos.y, target.pos.x)];
        cell.ch = target.oldch;
        return "the monster seems to disappear";
      }
      return "nothing happens";

    case StickType.BOLT: // Lightning
      return doBolt(state, player.pos, dir, "bolt of lightning", "6x6");

    case StickType.HIT: // Striking - hit adjacent monster
      if (target !== null) {
        const dmg = roll(2, 8);
        target.stats.hpt -= dmg;
        if (target.stats.hpt <= 0) {
          const mIdx = target.type.charCodeAt(0) - "A".charCodeAt(0);
          const mname =
            mIdx >= 0 && mIdx < MONSTERS.length
              ? MONSTERS[mIdx].name
              : "monster";
          // Kill the monster
          target.stats.hpt = 0;
          state.player.stats.exp += MONSTERS[mIdx].stats.exp;
          const ci = state.mlist.indexOf(target);
          if (ci !== -1) state.mlist.splice(ci, 1);
          const cell = state.places[index(target.pos.y, target.pos.x)];
          if (cell.monst === target) {
            cell.monst = null;
            cell.ch = target.oldch;
          }
          return `you killed the ${mname}`;
        }
        return "the wand hits the monster";
      }
      return "nothing happens";

    case StickType.MISS: // Teleport away
      if (target !== null) {
        teleportMonster(state, target);
        return "the monster vanishes";
      }
      return "nothing happens";

    case StickType.HASTE_MONSTER:
      // Haste target monster
      if (target !== null) {
        target.flags |= CreatureFlag.ISHASTE;
        return "the monster seems to move faster";
      }
      return "nothing happens";

    case StickType.SLOW_MONSTER:
      // Slow target monster
      if (target !== null) {
        target.flags |= CreatureFlag.ISSLOW;
        target.flags &= ~CreatureFlag.ISHASTE;
        target.turn = false;
        return "the monster seems to slow down";
      }
      return "nothing happens";

    case StickType.DRAIN:
      // Drain player's life to damage a target monster
      if (target !== null && player.stats.hpt > 1) {
        const drain = Math.floor(player.stats.hpt / 2);
        player.stats.hpt -= drain;
        target.stats.hpt -= drain;
        if (target.stats.hpt <= 0) {
          target.stats.hpt = 0;
          const mIdx = target.type.charCodeAt(0) - "A".charCodeAt(0);
          const mname =
            mIdx >= 0 && mIdx < MONSTERS.length
              ? MONSTERS[mIdx].name
              : "monster";
          state.player.stats.exp += MONSTERS[mIdx].stats.exp;
          const ci = state.mlist.indexOf(target);
          if (ci !== -1) state.mlist.splice(ci, 1);
          const cell = state.places[index(target.pos.y, target.pos.x)];
          if (cell.monst === target) {
            cell.monst = null;
            cell.ch = target.oldch;
          }
          return `you feel weaker but the ${mname} dies`;
        }
        return "you feel weaker as the monster shudders";
      }
      return "you feel a strange drain on your system";

    case StickType.NOP:
      return "nothing happens";

    case StickType.TELAWAY:
      // Teleport monster away
      if (target !== null) {
        teleportMonster(state, target);
        return "the monster vanishes";
      }
      return "nothing happens";

    case StickType.TELTO:
      // Teleport monster to player
      if (target !== null) {
        // Find an adjacent spot
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dy === 0 && dx === 0) continue;
            const ny = player.pos.y + dy;
            const nx = player.pos.x + dx;
            if (ny < 1 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS)
              continue;
            const cell = state.places[index(ny, nx)];
            if (
              (cell.ch === TileChar.FLOOR || cell.ch === TileChar.PASSAGE) &&
              cell.monst === null
            ) {
              // Remove from old position
              const oldCell = state.places[index(target.pos.y, target.pos.x)];
              if (oldCell.monst === target) {
                oldCell.monst = null;
                oldCell.ch = target.oldch;
              }
              // Place at new position
              target.oldch = cell.ch;
              target.pos = { x: nx, y: ny };
              cell.monst = target;
              cell.ch = target.type;
              return "the monster appears next to you";
            }
          }
        }
        return "nothing happens";
      }
      return "nothing happens";

    case StickType.CANCEL:
      // Cancel monster special abilities
      if (target !== null) {
        target.flags |= CreatureFlag.ISCANC;
        target.flags &= ~(
          CreatureFlag.ISINVIS |
          CreatureFlag.ISREGEN |
          CreatureFlag.ISHASTE |
          CreatureFlag.ISFLY
        );
        return "the monster looks confused";
      }
      return "nothing happens";

    case StickType.POLYMORPH:
      // Change monster type
      if (target !== null) {
        const oldPos = { ...target.pos };
        const oldOldch = target.oldch;
        // Remove old monster
        const ci = state.mlist.indexOf(target);
        if (ci !== -1) state.mlist.splice(ci, 1);
        const oldCell = state.places[index(target.pos.y, target.pos.x)];
        if (oldCell.monst === target) {
          oldCell.monst = null;
          oldCell.ch = oldOldch;
        }
        // Create new random monster
        const newType = randmonster(state, false);
        const m = newMonster(state, newType, oldPos);
        m.flags |= CreatureFlag.ISRUN;
        m.dest = { x: player.pos.x, y: player.pos.y };
        return "the monster transforms before your eyes";
      }
      return "nothing happens";

    case StickType.NOTHING:
      return "nothing happens";

    default:
      return "the wand fizzles";
  }
}

/**
 * Fire a bolt (lightning, fire, cold) in a direction. Returns a message.
 */
function doBolt(
  state: GameState,
  from: Coord,
  dir: Coord,
  name: string,
  dmgStr: string,
): string {
  let cy = from.y;
  let cx = from.x;
  let hitMonster = false;
  let killedName = "";

  for (let i = 0; i < BOLT_LENGTH; i++) {
    const ny = cy + dir.y;
    const nx = cx + dir.x;

    if (ny < 1 || ny >= NUMLINES - 1 || nx < 0 || nx >= NUMCOLS) break;

    const ch = chat(state, ny, nx);
    if (
      ch === TileChar.WALL_H ||
      ch === TileChar.WALL_V ||
      ch === TileChar.SPACE
    )
      break;

    const monster = moat(state, ny, nx);
    if (monster !== null) {
      // Hit the monster with bolt damage
      const dmg = parseBoltDamage(dmgStr);
      monster.stats.hpt -= dmg;

      if (monster.stats.hpt <= 0) {
        monster.stats.hpt = 0;
        const mIdx = monster.type.charCodeAt(0) - "A".charCodeAt(0);
        killedName =
          mIdx >= 0 && mIdx < MONSTERS.length ? MONSTERS[mIdx].name : "monster";
        state.player.stats.exp += MONSTERS[mIdx].stats.exp;
        const ci = state.mlist.indexOf(monster);
        if (ci !== -1) state.mlist.splice(ci, 1);
        const cell = state.places[index(ny, nx)];
        if (cell.monst === monster) {
          cell.monst = null;
          cell.ch = monster.oldch;
        }
      }

      hitMonster = true;
      break;
    }

    cy = ny;
    cx = nx;
  }

  if (killedName) {
    return `the ${name} kills the ${killedName}`;
  } else if (hitMonster) {
    return `the ${name} hits the monster`;
  }
  return `the ${name} whizzes past`;
}

/**
 * Parse a bolt damage string and return the damage roll.
 */
function parseBoltDamage(dmgStr: string): number {
  const sep = dmgStr.indexOf("x");
  if (sep === -1) return 0;
  const n = parseInt(dmgStr.substring(0, sep), 10);
  const s = parseInt(dmgStr.substring(sep + 1), 10);
  if (isNaN(n) || isNaN(s)) return 0;
  return roll(n, s);
}

/**
 * Find the first monster in a direction from the given position.
 */
function findTargetInDir(
  state: GameState,
  from: Coord,
  dir: Coord,
): Creature | null {
  let cy = from.y;
  let cx = from.x;

  for (let i = 0; i < BOLT_LENGTH; i++) {
    cy += dir.y;
    cx += dir.x;

    if (cy < 1 || cy >= NUMLINES - 1 || cx < 0 || cx >= NUMCOLS) break;

    const ch = chat(state, cy, cx);
    if (
      ch === TileChar.WALL_H ||
      ch === TileChar.WALL_V ||
      ch === TileChar.SPACE
    )
      break;

    const monster = moat(state, cy, cx);
    if (monster !== null) return monster;
  }

  return null;
}

/**
 * Teleport a monster to a random position on the level.
 */
function teleportMonster(state: GameState, monster: Creature): void {
  // Remove from current position
  const oldCell = state.places[index(monster.pos.y, monster.pos.x)];
  if (oldCell.monst === monster) {
    oldCell.monst = null;
    oldCell.ch = monster.oldch;
  }

  // Find a random floor spot
  for (let tries = 0; tries < 500; tries++) {
    const y = rnd(NUMLINES - 2) + 1;
    const x = rnd(NUMCOLS);
    const cell = state.places[index(y, x)];
    if (
      (cell.ch === TileChar.FLOOR || cell.ch === TileChar.PASSAGE) &&
      cell.monst === null
    ) {
      monster.oldch = cell.ch;
      monster.pos = { x, y };
      cell.monst = monster;
      monster.room = roomIn(state, monster.pos);
      return;
    }
  }
}

// =========================================================================
// RING EFFECTS
// =========================================================================

/**
 * Food drain from wearing a ring on the given hand (0 or 1).
 * Some rings cause faster hunger.
 */
export function ringEat(hand: number): number {
  // Rings that cause hunger drain: most rings drain 1 food unit per turn
  // Slow digestion ring actually reduces drain
  // Return the food drain for this ring
  return 1;
}

/**
 * Apply passive ring effects each turn (regeneration, search, teleport, etc).
 */
export function ringEffect(state: GameState): void {
  const player = state.player;

  for (let hand = 0; hand < 2; hand++) {
    const ring = state.curRing[hand];
    if (ring === null) continue;

    switch (ring.which) {
      case RingType.REGEN:
        // Regenerate 1 HP
        if (player.stats.hpt < player.stats.maxhp) {
          player.stats.hpt++;
        }
        break;

      case RingType.SEARCH:
        // Auto-search (reveal traps/secret doors nearby)
        // Check all adjacent cells for traps
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dy === 0 && dx === 0) continue;
            const ny = player.pos.y + dy;
            const nx = player.pos.x + dx;
            if (ny < 0 || ny >= NUMLINES || nx < 0 || nx >= NUMCOLS) continue;
            const cell = state.places[index(ny, nx)];
            if (cell.ch === TileChar.TRAP) {
              cell.flags |= MapFlag.F_SEEN;
            }
          }
        }
        break;

      case RingType.TELEPORT:
        // Random teleportation (small chance per turn)
        if (rnd(50) === 0) {
          teleportPlayer(state);
          state.messages.push("you are suddenly somewhere else");
        }
        break;

      case RingType.DIGEST:
        // Slow digestion - handled in hunger system
        // We signal this by modifying foodLeft slightly
        state.foodLeft += 1; // counteracts normal drain
        break;

      case RingType.AGGR:
        // Aggravate monsters (passive effect already handled on equip)
        break;

      case RingType.ADDSTR:
        // Passive strength bonus is handled in stat display
        break;

      case RingType.PROTECT:
        // Passive AC bonus is handled in AC calculation
        break;

      case RingType.ADDHIT:
        // Passive hit bonus is handled in hit calculation
        break;

      case RingType.ADDDAM:
        // Passive damage bonus is handled in damage calculation
        break;

      case RingType.SUSTSTR:
        // Passive: prevents strength loss
        break;

      case RingType.SEEINVIS:
        // Already handled on equip
        break;

      case RingType.STEALTH:
        // Reduces chance of monsters waking up - handled in wakeMonster
        break;

      case RingType.SUSTARM:
        // Prevents armor rust - handled in aquator attack
        break;
    }
  }
}

// =========================================================================
// ITEM NAMING
// =========================================================================

/**
 * Full display name for an item in the inventory.
 * Examples: "a +1,+2 mace", "a potion of healing", "some food", etc.
 * If drop is true, uses past tense (used for dropping/removing messages).
 */
export function invName(state: GameState, item: Item, drop: boolean): string {
  switch (item.type) {
    case TileChar.POTION: {
      const info = state.potionInfo[item.which];
      if (info && info.know) {
        return `a potion of ${info.name}`;
      }
      const color = state.potionColors[item.which] || "strange";
      if (info && info.guess) {
        return `a ${color} potion called ${info.guess}`;
      }
      return `a ${color} potion`;
    }

    case TileChar.SCROLL: {
      const info = state.scrollInfo[item.which];
      if (info && info.know) {
        if (item.count > 1) {
          return `${item.count} scrolls of ${info.name}`;
        }
        return `a scroll of ${info.name}`;
      }
      const scrollName = state.scrollNames[item.which] || "strange";
      if (info && info.guess) {
        return `a scroll titled '${scrollName}' called ${info.guess}`;
      }
      return `a scroll titled '${scrollName}'`;
    }

    case TileChar.FOOD: {
      if (item.which === 1) {
        return "some fruit";
      }
      return "some food";
    }

    case TileChar.WEAPON: {
      const info = state.weaponInfo[item.which];
      const name = info ? info.name : "weapon";
      if ((item.flags & ObjFlag.ISKNOW) !== 0) {
        const hSign = item.hplus >= 0 ? "+" : "";
        const dSign = item.dplus >= 0 ? "+" : "";
        if (item.count > 1) {
          return `${item.count} ${hSign}${item.hplus},${dSign}${item.dplus} ${name}s`;
        }
        return `${aOrAn(name)} ${hSign}${item.hplus},${dSign}${item.dplus} ${name}`;
      }
      if (item.count > 1) {
        return `${item.count} ${name}s`;
      }
      return `${aOrAn(name)} ${name}`;
    }

    case TileChar.ARMOR: {
      const info = state.armorInfo[item.which];
      const name = info ? info.name : "armor";
      if ((item.flags & ObjFlag.ISKNOW) !== 0) {
        const baseAC = ARMOR_CLASS[item.which] || 10;
        const bonus = baseAC - item.arm;
        const sign = bonus >= 0 ? "+" : "";
        return `${sign}${bonus} ${name}`;
      }
      return name;
    }

    case TileChar.RING: {
      const info = state.ringInfo[item.which];
      const stone = state.ringStones[item.which] || "strange";
      if (info && info.know) {
        // For rings with numeric bonuses
        if (
          item.which === RingType.PROTECT ||
          item.which === RingType.ADDSTR ||
          item.which === RingType.ADDHIT ||
          item.which === RingType.ADDDAM
        ) {
          const sign = item.arm >= 0 ? "+" : "";
          return `a ${sign}${item.arm} ring of ${info.name}`;
        }
        return `a ring of ${info.name}`;
      }
      if (info && info.guess) {
        return `a ${stone} ring called ${info.guess}`;
      }
      return `a ${stone} ring`;
    }

    case TileChar.STICK: {
      const info = state.stickInfo[item.which];
      const material = state.stickMaterials[item.which] || "strange";
      const stickType = state.stickTypes[item.which] || "wand";
      if (info && info.know) {
        return `a ${stickType} of ${info.name} [${item.arm} charges]`;
      }
      if (info && info.guess) {
        return `a ${material} ${stickType} called ${info.guess}`;
      }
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

/**
 * Return the type name for an item type character.
 */
export function typeName(type: string): string {
  switch (type) {
    case TileChar.POTION:
      return "potion";
    case TileChar.SCROLL:
      return "scroll";
    case TileChar.FOOD:
      return "food";
    case TileChar.WEAPON:
      return "weapon";
    case TileChar.ARMOR:
      return "armor";
    case TileChar.RING:
      return "ring";
    case TileChar.STICK:
      return "wand or staff";
    case TileChar.AMULET:
      return "the Amulet of Yendor";
    case TileChar.GOLD:
      return "gold";
    default:
      return "something";
  }
}

// =========================================================================
// FOOD
// =========================================================================

/**
 * Eat food. Restore hunger counter. Return a message.
 */
export function eat(state: GameState, item: Item): string {
  let msg: string;

  if (item.which === 1) {
    // Fruit
    msg = "my, that was a yummy fruit";
  } else {
    // Normal food (ration)
    if (rnd(3) === 0) {
      msg = "yuk, this food tastes awful";
    } else {
      msg = "that food tasted good";
    }
  }

  // Restore hunger
  state.foodLeft += HUNGERTIME - 200 + rnd(400);
  if (state.foodLeft > STOMACHSIZE) {
    state.foodLeft = STOMACHSIZE;
  }

  state.hungryState = HungerState.SATISFIED;

  // Remove from pack
  removeFromPack(state, item);

  return msg;
}

// =========================================================================
// HELPER: Remove item from pack
// =========================================================================

/**
 * Remove an item from the player's pack (decrements count or removes entirely).
 */
function removeFromPack(state: GameState, item: Item): void {
  if (item.count > 1) {
    item.count--;
  } else {
    const player = state.player;
    const idx = player.pack.indexOf(item);
    if (idx !== -1) {
      player.pack.splice(idx, 1);
      state.inpack--;
      const letterIdx = item.packch.charCodeAt(0) - "a".charCodeAt(0);
      if (letterIdx >= 0 && letterIdx < state.packUsed.length) {
        state.packUsed[letterIdx] = false;
      }
      // Unequip if necessary
      if (state.curWeapon === item) state.curWeapon = null;
      if (state.curArmor === item) state.curArmor = null;
      if (state.curRing[0] === item) state.curRing[0] = null;
      if (state.curRing[1] === item) state.curRing[1] = null;
    }
  }
}
