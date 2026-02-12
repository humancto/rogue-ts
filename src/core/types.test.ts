import { describe, it, expect, beforeEach } from "vitest";
import {
  MONSTERS,
  ARMOR_INFO,
  POTION_INFO,
  SCROLL_INFO,
  RING_INFO,
  WEAPON_INFO,
  STICK_INFO,
  E_LEVELS,
  rnd,
  roll,
  setSeed,
  createInitialState,
} from "./types";

// ---------------------------------------------------------------------------
// Monster Data Table
// ---------------------------------------------------------------------------

describe("MONSTERS", () => {
  it("has exactly 26 entries (A-Z)", () => {
    expect(MONSTERS).toHaveLength(26);
  });

  it("every monster has name, stats.str, stats.exp, stats.lvl, stats.arm, stats.hpt, and damage string", () => {
    for (const m of MONSTERS) {
      expect(m.name).toBeDefined();
      expect(typeof m.name).toBe("string");
      expect(m.name.length).toBeGreaterThan(0);

      expect(typeof m.stats.str).toBe("number");
      expect(typeof m.stats.exp).toBe("number");
      expect(typeof m.stats.lvl).toBe("number");
      expect(typeof m.stats.arm).toBe("number");
      expect(typeof m.stats.hpt).toBe("number");
      expect(typeof m.stats.dmg).toBe("string");
    }
  });

  it("first monster (index 0) corresponds to 'A' and last (index 25) to 'Z'", () => {
    // In Rogue, monsters are indexed A-Z. The first is aquator (A), last is zombie (Z).
    expect(MONSTERS[0].name).toBe("aquator");
    expect(MONSTERS[25].name).toBe("zombie");
  });

  it("snapshot of all monster names", () => {
    const names = MONSTERS.map((m) => m.name);
    expect(names).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------------------
// Item Info Tables
// ---------------------------------------------------------------------------

describe("Item info table lengths", () => {
  it("ARMOR_INFO has 8 entries", () => {
    expect(ARMOR_INFO).toHaveLength(8);
  });

  it("POTION_INFO has 14 entries", () => {
    expect(POTION_INFO).toHaveLength(14);
  });

  it("SCROLL_INFO has 18 entries", () => {
    expect(SCROLL_INFO).toHaveLength(18);
  });

  it("RING_INFO has 14 entries", () => {
    expect(RING_INFO).toHaveLength(14);
  });

  it("WEAPON_INFO has 10 entries", () => {
    expect(WEAPON_INFO).toHaveLength(10);
  });

  it("STICK_INFO has 14 entries", () => {
    expect(STICK_INFO).toHaveLength(14);
  });
});

// ---------------------------------------------------------------------------
// E_LEVELS
// ---------------------------------------------------------------------------

describe("E_LEVELS", () => {
  it("has 20 entries", () => {
    expect(E_LEVELS).toHaveLength(20);
  });

  it("is sorted in strictly ascending order", () => {
    for (let i = 1; i < E_LEVELS.length; i++) {
      expect(E_LEVELS[i]).toBeGreaterThan(E_LEVELS[i - 1]);
    }
  });

  it("snapshot of experience thresholds", () => {
    expect(E_LEVELS).toMatchSnapshot();
  });
});

// ---------------------------------------------------------------------------
// rnd()
// ---------------------------------------------------------------------------

describe("rnd()", () => {
  beforeEach(() => {
    setSeed(12345);
  });

  it("returns 0 when range is 0 or negative", () => {
    expect(rnd(0)).toBe(0);
    expect(rnd(-5)).toBe(0);
  });

  it("returns values in [0, range) over many calls", () => {
    const range = 10;
    for (let i = 0; i < 200; i++) {
      const val = rnd(range);
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThan(range);
    }
  });

  it("returns 0 when range is 1", () => {
    for (let i = 0; i < 50; i++) {
      expect(rnd(1)).toBe(0);
    }
  });

  it("eventually produces different values (not stuck on one)", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 100; i++) {
      seen.add(rnd(100));
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------------------
// roll()
// ---------------------------------------------------------------------------

describe("roll()", () => {
  beforeEach(() => {
    setSeed(99999);
  });

  it("returns values in [n, n*s] for roll(n, s)", () => {
    const n = 3;
    const s = 6;
    for (let i = 0; i < 200; i++) {
      const val = roll(n, s);
      expect(val).toBeGreaterThanOrEqual(n); // minimum: all dice roll 1
      expect(val).toBeLessThanOrEqual(n * s); // maximum: all dice roll s
    }
  });

  it("roll(1, 1) always returns 1", () => {
    for (let i = 0; i < 50; i++) {
      expect(roll(1, 1)).toBe(1);
    }
  });

  it("roll(2, 4) returns values in [2, 8]", () => {
    for (let i = 0; i < 200; i++) {
      const val = roll(2, 4);
      expect(val).toBeGreaterThanOrEqual(2);
      expect(val).toBeLessThanOrEqual(8);
    }
  });
});

// ---------------------------------------------------------------------------
// createInitialState()
// ---------------------------------------------------------------------------

describe("createInitialState()", () => {
  it("returns a valid state with player, rooms, and map", () => {
    setSeed(42);
    const state = createInitialState();

    // Player exists with correct initial stats
    expect(state.player).toBeDefined();
    expect(state.player.stats.str).toBe(16);
    expect(state.player.stats.lvl).toBe(1);
    expect(state.player.stats.hpt).toBe(12);
    expect(state.player.stats.maxhp).toBe(12);
    expect(state.player.type).toBe("@");

    // Rooms are initialized
    expect(state.rooms).toBeDefined();
    expect(state.rooms).toHaveLength(9);

    // Map (places) is initialized
    expect(state.places).toBeDefined();
    expect(state.places.length).toBe(80 * 32); // NUMCOLS * MAXLINES

    // Player starts with 5 items in pack
    expect(state.player.pack).toHaveLength(5);

    // Game starts in playing state
    expect(state.playing).toBe(true);
    expect(state.level).toBe(0);
  });

  it("snapshot of initial player stats", () => {
    setSeed(42);
    const state = createInitialState();
    expect(state.player.stats).toMatchSnapshot();
  });
});
