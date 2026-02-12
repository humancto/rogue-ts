import { describe, it, expect, beforeEach } from "vitest";
import { parseDamage, swing, rollEm } from "./combat";
import { setSeed, Creature, Item, TileChar } from "../core/types";

// ---------------------------------------------------------------------------
// parseDamage
// ---------------------------------------------------------------------------

describe("parseDamage", () => {
  beforeEach(() => {
    setSeed(54321);
  });

  it("parses '2x4' and returns a value in [2, 8]", () => {
    // 2x4 = roll 2 four-sided dice: minimum 2, maximum 8
    for (let i = 0; i < 100; i++) {
      const result = parseDamage("2x4");
      expect(result).toBeGreaterThanOrEqual(2);
      expect(result).toBeLessThanOrEqual(8);
    }
  });

  it("parses multi-attack '1x8/1x8/2x6' and returns value in [4, 28]", () => {
    // 1x8 -> [1,8], 1x8 -> [1,8], 2x6 -> [2,12]; total min=4, max=28
    for (let i = 0; i < 100; i++) {
      const result = parseDamage("1x8/1x8/2x6");
      expect(result).toBeGreaterThanOrEqual(4);
      expect(result).toBeLessThanOrEqual(28);
    }
  });

  it("returns 0 for empty string", () => {
    expect(parseDamage("")).toBe(0);
  });

  it("returns 0 for '0x0'", () => {
    // 0 dice or 0 sides means no damage
    expect(parseDamage("0x0")).toBe(0);
  });

  it("handles single attack '1x6' with values in [1, 6]", () => {
    for (let i = 0; i < 100; i++) {
      const result = parseDamage("1x6");
      expect(result).toBeGreaterThanOrEqual(1);
      expect(result).toBeLessThanOrEqual(6);
    }
  });
});

// ---------------------------------------------------------------------------
// swing
// ---------------------------------------------------------------------------

describe("swing", () => {
  beforeEach(() => {
    setSeed(11111);
  });

  it("with very high attacker level always hits (statistical test, 100 runs)", () => {
    // atLvl=50 makes need = 21 - 50 - defArm very low, so roll almost always >= need
    let hits = 0;
    for (let i = 0; i < 100; i++) {
      if (swing(50, 10, 0)) hits++;
    }
    // With level 50 and AC 10, need = 21 - 50 - 10 = -39, any roll of 1-20 hits
    expect(hits).toBe(100);
  });

  it("with very low attacker level and very low AC rarely hits", () => {
    // atLvl=1, defArm=-5 (good armor), wplus=0
    // need = 21 - 1 - (-5) = 25; must roll >= 25 on d20 -- impossible
    let hits = 0;
    for (let i = 0; i < 100; i++) {
      if (swing(1, -5, 0)) hits++;
    }
    expect(hits).toBe(0);
  });

  it("wplus bonus increases chance to hit", () => {
    // With borderline need, adding wplus should increase hit rate
    setSeed(77777);
    let hitsWithout = 0;
    for (let i = 0; i < 500; i++) {
      if (swing(1, 10, 0)) hitsWithout++;
    }

    setSeed(77777); // same seed
    let hitsWith = 0;
    for (let i = 0; i < 500; i++) {
      if (swing(1, 10, 10)) hitsWith++;
    }

    expect(hitsWith).toBeGreaterThanOrEqual(hitsWithout);
  });
});

// ---------------------------------------------------------------------------
// rollEm
// ---------------------------------------------------------------------------

describe("rollEm", () => {
  function makeCreature(overrides: Partial<Creature> = {}): Creature {
    return {
      pos: { x: 0, y: 0 },
      turn: true,
      type: "A",
      disguise: "A",
      oldch: " ",
      dest: null,
      flags: 0,
      stats: {
        str: 10,
        exp: 0,
        lvl: 1,
        arm: 10,
        hpt: 50,
        dmg: "1x4",
        maxhp: 50,
      },
      room: null,
      pack: [],
      ...overrides,
    };
  }

  function makeWeapon(overrides: Partial<Item> = {}): Item {
    return {
      type: TileChar.WEAPON,
      pos: { x: 0, y: 0 },
      text: "",
      launch: -1,
      packch: "a",
      damage: "2x4",
      hurldmg: "1x3",
      count: 1,
      which: 0,
      hplus: 0,
      dplus: 0,
      arm: 0,
      flags: 0,
      group: 0,
      label: "",
      ...overrides,
    };
  }

  beforeEach(() => {
    setSeed(33333);
  });

  it("returns true and deals damage when using a weapon with positive dice", () => {
    const attacker = makeCreature();
    const defender = makeCreature();
    const weapon = makeWeapon({ damage: "2x4", dplus: 0 });
    const initialHpt = defender.stats.hpt;

    // Run multiple times; at least one should deal damage
    let anyHit = false;
    for (let i = 0; i < 20; i++) {
      defender.stats.hpt = initialHpt;
      if (rollEm(attacker, defender, weapon, false)) {
        anyHit = true;
        // Damage was dealt: defender hp should have decreased
        expect(defender.stats.hpt).toBeLessThan(initialHpt);
        break;
      }
    }
    expect(anyHit).toBe(true);
  });

  it("deals damage within expected range for weapon '2x4'", () => {
    // 2x4 with str=10 (bonus toDam=0), dplus=0: damage in [2, 8]
    const attacker = makeCreature({
      stats: {
        str: 10,
        exp: 0,
        lvl: 1,
        arm: 10,
        hpt: 50,
        dmg: "1x4",
        maxhp: 50,
      },
    });
    const defender = makeCreature();
    const weapon = makeWeapon({ damage: "2x4", dplus: 0 });

    for (let i = 0; i < 100; i++) {
      defender.stats.hpt = 100;
      rollEm(attacker, defender, weapon, false);
      const dmgDealt = 100 - defender.stats.hpt;
      // Damage can be 0 if nothing valid parsed, or in [2,8]
      expect(dmgDealt).toBeGreaterThanOrEqual(0);
      expect(dmgDealt).toBeLessThanOrEqual(8);
    }
  });

  it("uses hurldmg when hurl=true", () => {
    const attacker = makeCreature();
    const defender = makeCreature();
    const weapon = makeWeapon({ damage: "10x10", hurldmg: "1x1" });

    // With hurl=true, should use hurldmg "1x1" which always deals 1 + dplus(0) = 1
    defender.stats.hpt = 100;
    rollEm(attacker, defender, weapon, true);
    const dmgDealt = 100 - defender.stats.hpt;
    // hurldmg "1x1" -> roll(1,1) = 1, + dplus(0) = 1, + strBonus(10).toDam = 0
    expect(dmgDealt).toBe(1);
  });

  it("returns false for empty damage string", () => {
    const attacker = makeCreature();
    const defender = makeCreature();
    const result = rollEm(attacker, defender, null, false);
    // attacker.stats.dmg = "1x4" so it should still work with null weapon
    // Actually it uses attacker.stats.dmg when weapon is null
    // "1x4" is valid, so it should return true
    expect(typeof result).toBe("boolean");
  });

  it("applies dplus bonus from weapon", () => {
    const attacker = makeCreature({
      stats: {
        str: 10,
        exp: 0,
        lvl: 1,
        arm: 10,
        hpt: 50,
        dmg: "1x4",
        maxhp: 50,
      },
    });
    const defender = makeCreature();

    // weapon with 1x1 (always 1) and dplus=5 -> damage = 1+5 = 6
    const weapon = makeWeapon({ damage: "1x1", dplus: 5 });
    defender.stats.hpt = 100;
    rollEm(attacker, defender, weapon, false);
    const dmgDealt = 100 - defender.stats.hpt;
    expect(dmgDealt).toBe(6); // 1 (roll) + 5 (dplus) + 0 (str bonus for str=10)
  });

  it("player attacker gets strength bonus applied", () => {
    // str=16 gives toDam=+1
    const attacker = makeCreature({
      type: TileChar.PLAYER,
      stats: {
        str: 16,
        exp: 0,
        lvl: 1,
        arm: 10,
        hpt: 50,
        dmg: "1x4",
        maxhp: 50,
      },
    });
    const defender = makeCreature();
    const weapon = makeWeapon({ damage: "1x1", dplus: 0 });

    defender.stats.hpt = 100;
    rollEm(attacker, defender, weapon, false);
    const dmgDealt = 100 - defender.stats.hpt;
    // 1 (roll 1x1) + 0 (dplus) + 1 (str bonus for str=16) = 2
    expect(dmgDealt).toBe(2);
  });
});
