# Rogue-TS

A faithful TypeScript port of the classic **Rogue** (1980) dungeon crawler, playable directly in your browser.

This project is a line-by-line port of the [original C Rogue source code](https://github.com/humancto/rogue) — every monster stat, item property, dungeon generation algorithm, and game mechanic has been preserved from the 1980 Unix original. The only change is the platform: `curses` has been replaced with an HTML5 Canvas renderer.

![Title Screen](screenshots/title-screen.png)

![Gameplay](screenshots/gameplay.png)

![Help Screen](screenshots/help-screen.png)

## Features

Everything from the original Rogue, running natively in the browser:

- **26 monster types** (A-Z) with exact original stats, behaviors, and special attacks
- **14 potions**, **18 scrolls**, **9 weapons**, **8 armors**, **14 rings**, **14 wands** — all with original effects
- **Procedural dungeon generation** — 3x3 room grid with corridors, dark rooms, mazes, and treasure rooms
- **8 trap types** — teleport, arrow, sleep, bear, pit, dart, rust, mysterious
- **Full combat system** — attack rolls, damage dice, armor class, strength bonuses, experience levels
- **Hunger system** — find and eat food or starve
- **Item identification** — colored potions, titled scrolls, gems on rings, wood/metal wands
- **Fog of war** — rooms light up when entered, corridors reveal as you explore
- **Daemon/fuse system** — timed effects for confusion, haste, blindness, hallucination
- **Amulet of Yendor** — descend to level 26+, find it, and escape back to the surface to win
- **~12,000 lines** of TypeScript, ported from the original C

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or later)
- npm (comes with Node.js)

### Installation

```bash
git clone https://github.com/humancto/rogue-ts.git
cd rogue-ts
npm install
```

### Run in Browser

```bash
npm run dev
```

Opens automatically at [http://localhost:3000](http://localhost:3000).

### Build for Production

```bash
npm run build
```

Output goes to `dist/` — serve it with any static file server.

## Controls

### Movement

| Key                       | Direction  |
| ------------------------- | ---------- |
| `h` / `a` / `Arrow Left`  | Left       |
| `j` / `s` / `Arrow Down`  | Down       |
| `k` / `w` / `Arrow Up`    | Up         |
| `l` / `d` / `Arrow Right` | Right      |
| `y`                       | Up-Left    |
| `u`                       | Up-Right   |
| `b`                       | Down-Left  |
| `n`                       | Down-Right |

Hold `Shift` + movement key (e.g., `H`, `J`, `K`, `L`) to run in that direction until something interesting happens.

### Actions

| Key | Action                        |
| --- | ----------------------------- |
| `>` | Go down stairs                |
| `<` | Go up stairs                  |
| `.` | Rest one turn                 |
| `s` | Search for traps/secret doors |
| `i` | Show inventory                |
| `e` | Eat food                      |
| `q` | Quaff (drink) potion          |
| `r` | Read scroll                   |
| `w` | Wield weapon                  |
| `W` | Wear armor                    |
| `T` | Take off armor                |
| `z` | Zap wand/staff                |
| `t` | Throw item                    |
| `d` | Drop item                     |
| `,` | Pick up item                  |
| `?` | Help screen                   |
| `Q` | Quit game                     |

## Project Structure

```
rogue-ts/
├── index.html              # Entry point
├── src/
│   ├── main.ts             # Game class, state machine, keyboard handling
│   ├── core/
│   │   └── types.ts        # All types, enums, interfaces, constants, data tables
│   ├── dungeon/
│   │   └── dungeon.ts      # Procedural dungeon generation
│   ├── entities/
│   │   ├── monsters.ts     # Monster creation, AI, pathfinding
│   │   └── combat.ts       # Attack rolls, damage, special effects
│   ├── items/
│   │   └── items.ts        # All item logic (potions, scrolls, wands, etc.)
│   ├── systems/
│   │   ├── commands.ts     # Command processor, vision, traps, room management
│   │   └── daemons.ts      # Daemon/fuse system, hunger, healing, wandering
│   └── ui/
│       └── renderer.ts     # Canvas-based terminal renderer
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Architecture

The port follows the original C architecture as closely as possible:

| Original C                      | TypeScript Port                              |
| ------------------------------- | -------------------------------------------- |
| `curses` library                | HTML5 Canvas renderer (`renderer.ts`)        |
| Global variables                | `GameState` interface (`types.ts`)           |
| `rogue.h` structs               | TypeScript interfaces and enums (`types.ts`) |
| `INDEX(x,y)` macro `((x<<5)+y)` | `index(x,y)` function                        |
| Linked lists (`_t_thing`)       | Arrays of `Creature` / `Item`                |
| `daemon.c` fuse/daemon system   | `DelayedAction[]` in `daemons.ts`            |
| Damage strings `"2d4"`          | `"2x4"` format (parsed by `parseDamage()`)   |
| `ncurses` keyboard input        | Browser `keydown` events                     |

## Original Game

This is a port of the original Rogue by Michael Toy, Glenn Wichman, and Ken Arnold (1980).

Original C source: [https://github.com/humancto/rogue](https://github.com/humancto/rogue)

## Tech Stack

- **TypeScript** — strict mode, fully typed
- **Vite** — dev server and production bundler
- **HTML5 Canvas** — pixel-perfect terminal rendering at 80x24 characters

## License

ISC
