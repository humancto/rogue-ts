// ============================================================================
// rogue-ts: Canvas-based Game Renderer
// Draws an 80x24 ASCII roguelike display with authentic retro styling
// ============================================================================

import {
  type GameState,
  type MapCell,
  NUMCOLS,
  NUMLINES,
  STATLINE,
  MapFlag,
  TileChar,
  index,
  getSeed,
} from "../core/types";

// ---------------------------------------------------------------------------
// Color scheme for different tile/entity types
// ---------------------------------------------------------------------------
const TILE_COLORS: Record<string, string> = {
  // Player
  "@": "#FFFF00",
  // Monsters (A-Z) - bright red
  // Handled dynamically for A-Z range
  // Items
  "*": "#FFD700", // gold
  "!": "#4488FF", // potions
  "?": "#00DDDD", // scrolls
  ")": "#CCCCCC", // weapons
  "]": "#CCCCCC", // armor
  "=": "#44FF44", // rings
  "/": "#CC8844", // sticks
  ":": "#AA7744", // food
  ",": "#FF44FF", // amulet
  // Dungeon features
  "^": "#FF44FF", // traps
  "%": "#FFFFFF", // stairs
  "#": "#666666", // passages
  ".": "#555555", // floor
  "+": "#AA7744", // doors
  "|": "#888888", // vertical wall
  "-": "#888888", // horizontal wall
  " ": "#000000", // empty space
};

/** Return the color for a given map character */
function getCharColor(ch: string): string {
  // Monster letters A-Z
  if (ch >= "A" && ch <= "Z") {
    return "#FF4444";
  }
  return TILE_COLORS[ch] || "#AAAAAA";
}

// ---------------------------------------------------------------------------
// GameRenderer class
// ---------------------------------------------------------------------------

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private charWidth: number = 0;
  private charHeight: number = 0;
  private cols: number = NUMCOLS; // 80
  private rows: number = NUMLINES; // 24
  private fontFamily: string =
    '"Courier New", Consolas, "Liberation Mono", monospace';
  private fontSize: number = 16;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Failed to get 2D rendering context from canvas");
    }
    this.ctx = ctx;
    this.measureFont();
  }

  /** Measure the monospace font to determine cell dimensions */
  private measureFont(): void {
    this.ctx.font = `${this.fontSize}px ${this.fontFamily}`;
    this.ctx.textBaseline = "top";

    // Measure character width using the widest common character
    const metrics = this.ctx.measureText("M");
    this.charWidth = Math.ceil(metrics.width);
    // Line height: fontSize * 1.2 gives a comfortable spacing
    this.charHeight = Math.ceil(this.fontSize * 1.3);
  }

  /** Initialize the renderer - set canvas size and prepare for drawing */
  init(): void {
    // Set canvas dimensions to fit exactly 80x24 characters
    const width = this.charWidth * this.cols;
    const height = this.charHeight * this.rows;

    this.canvas.width = width;
    this.canvas.height = height;

    // Prevent blurry text on high-DPI displays
    const dpr = window.devicePixelRatio || 1;
    if (dpr > 1) {
      this.canvas.width = width * dpr;
      this.canvas.height = height * dpr;
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
      this.ctx.scale(dpr, dpr);
    } else {
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
    }

    // Set font after resize (resize resets context state)
    this.ctx.font = `${this.fontSize}px ${this.fontFamily}`;
    this.ctx.textBaseline = "top";

    this.clear();
  }

  /** Clear entire canvas to black */
  clear(): void {
    this.ctx.fillStyle = "#000000";
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * Draw a single character at the given grid position (row, col).
   * Row 0 is the top, col 0 is the left.
   */
  drawChar(row: number, col: number, ch: string, color?: string): void {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) return;

    const x = col * this.charWidth;
    const y = row * this.charHeight;

    // Clear the cell background
    this.ctx.fillStyle = "#000000";
    this.ctx.fillRect(x, y, this.charWidth, this.charHeight);

    // Draw the character
    if (ch && ch !== " ") {
      this.ctx.fillStyle = color || "#AAAAAA";
      this.ctx.font = `${this.fontSize}px ${this.fontFamily}`;
      this.ctx.textBaseline = "top";
      this.ctx.fillText(ch, x, y + 1);
    }
  }

  /**
   * Draw a string starting at (row, col), one character per cell.
   */
  drawString(row: number, col: number, str: string, color?: string): void {
    for (let i = 0; i < str.length; i++) {
      if (col + i >= this.cols) break;
      this.drawChar(row, col + i, str[i], color);
    }
  }

  /**
   * Main render function. Draws the complete game screen:
   *   Row 0:     Message line
   *   Rows 1-22: Game map
   *   Row 23:    Status line
   */
  render(state: GameState): void {
    this.clear();

    // --- Row 0: Message line ---
    this.renderMessage(state.messages);

    // --- Rows 1-22: Game map ---
    const playerY = state.player.pos.y;
    const playerX = state.player.pos.x;

    for (let row = 1; row < STATLINE; row++) {
      for (let col = 0; col < this.cols; col++) {
        const idx = index(row, col);
        const cell: MapCell | undefined = state.places[idx];
        if (!cell) continue;

        const flags = cell.flags;
        const ch = cell.ch;

        // Determine what to display
        let displayChar = " ";
        let displayColor = "#555555";

        // Check if cell is seen or currently visible
        const isSeen = (flags & MapFlag.F_SEEN) !== 0;

        if (isSeen || this.isNearPlayer(row, col, playerY, playerX, state)) {
          displayChar = ch;
          displayColor = getCharColor(ch);

          // Check for monster at this position
          if (
            cell.monst &&
            cell.monst.pos.x === col &&
            cell.monst.pos.y === row
          ) {
            const monsterChar = cell.monst.disguise || cell.monst.type;
            displayChar = monsterChar;
            displayColor = getCharColor(monsterChar);
          }
        }

        // Player always drawn at player position
        if (row === playerY && col === playerX) {
          displayChar = TileChar.PLAYER;
          displayColor = "#FFFF00";
        }

        if (displayChar !== " ") {
          this.drawChar(row, col, displayChar, displayColor);
        }
      }
    }

    // --- Row 23: Status line ---
    this.renderStatusFromState(state);
  }

  /**
   * Determine if a cell is near the player (within light radius) for visibility.
   * In a lit room, all cells in the room are visible. In corridors, only adjacent.
   */
  private isNearPlayer(
    row: number,
    col: number,
    playerY: number,
    playerX: number,
    _state: GameState,
  ): boolean {
    const dy = Math.abs(row - playerY);
    const dx = Math.abs(col - playerX);
    // Simple visibility: within 1 tile in corridors, or same room
    // For simplicity, use distance-based visibility
    return dy <= 1 && dx <= 1;
  }

  /** Draw the message line at row 0 */
  renderMessage(messages: string[]): void {
    // Clear message row
    for (let col = 0; col < this.cols; col++) {
      this.drawChar(0, col, " ");
    }

    if (messages.length > 0) {
      const msg = messages[messages.length - 1];
      this.drawString(0, 0, msg.substring(0, this.cols), "#FFFFFF");
    }
  }

  /** Draw the status bar at row 23 */
  renderStatus(statusLine: string): void {
    for (let col = 0; col < this.cols; col++) {
      this.drawChar(STATLINE, col, " ");
    }
    this.drawString(STATLINE, 0, statusLine.substring(0, this.cols), "#44FF44");
  }

  /** Build and render status from game state */
  private renderStatusFromState(state: GameState): void {
    const p = state.player;
    const str = p.stats.str;
    const hp = p.stats.hpt;
    const maxhp = p.stats.maxhp;
    const lvl = p.stats.lvl;
    const exp = p.stats.exp;
    const gold = state.purse;
    const dlvl = state.level;
    const arm = state.curArmor ? state.curArmor.arm : p.stats.arm;
    const ac = arm;

    const hungerStr =
      state.hungryState === 1
        ? "Hungry"
        : state.hungryState === 2
          ? "Weak"
          : state.hungryState === 3
            ? "Faint"
            : "";

    const leftStatus =
      `Level: ${dlvl}  Gold: ${gold}  Hp: ${hp}(${maxhp})` +
      `  Str: ${str}  Ac: ${ac}  Exp: ${lvl}/${exp}` +
      (hungerStr ? `  ${hungerStr}` : "");

    const seedStr = `Seed: ${getSeed()}`;

    // Pad the left status and place seed info at the right end
    const padding = Math.max(1, this.cols - leftStatus.length - seedStr.length);
    const status = leftStatus + " ".repeat(padding) + seedStr;

    this.renderStatus(status.substring(0, this.cols));
  }

  /**
   * Draw inventory overlay. Semi-transparent background over the game map.
   * Lists items with their pack letters.
   */
  renderInventory(items: string[], title: string): void {
    // Draw semi-transparent overlay
    this.ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
    const overlayHeight = this.charHeight * (STATLINE - 1);
    this.ctx.fillRect(
      0,
      this.charHeight,
      this.charWidth * this.cols,
      overlayHeight,
    );

    // Title
    this.drawString(1, 2, title, "#FFFF00");

    // Draw a separator
    this.drawString(
      2,
      2,
      "-".repeat(Math.min(title.length + 4, this.cols - 4)),
      "#666666",
    );

    // List items
    const maxVisible = STATLINE - 4; // rows 3 to STATLINE-2
    for (let i = 0; i < Math.min(items.length, maxVisible); i++) {
      this.drawString(
        3 + i,
        2,
        items[i].substring(0, this.cols - 4),
        "#CCCCCC",
      );
    }

    if (items.length === 0) {
      this.drawString(3, 2, "(empty)", "#888888");
    }

    // Footer
    const footRow = Math.min(3 + items.length + 1, STATLINE - 1);
    this.drawString(footRow, 2, "-- press any key to continue --", "#888888");
  }

  /**
   * Draw game over screen with tombstone ASCII art.
   */
  renderGameOver(state: GameState, won: boolean): void {
    this.clear();

    if (won) {
      // Victory screen
      const victoryLines = [
        "",
        "",
        "    *** CONGRATULATIONS ***",
        "",
        "    You have retrieved the Amulet of Yendor!",
        "",
        `    You escaped with ${state.purse} gold pieces.`,
        "",
        "",
        "    You are inducted into the Fighters Guild.",
        "",
        "",
        "    Press 'r' or SPACE to play again...",
      ];
      for (let i = 0; i < victoryLines.length; i++) {
        this.drawString(i + 3, 0, victoryLines[i], "#FFD700");
      }
    } else {
      // Death tombstone
      const tombLines = [
        "              __________",
        "             /          \\",
        "            /    REST    \\",
        "           /     IN      \\",
        "          /    PEACE      \\",
        "         /                 \\",
        "         |    Adventurer    |",
        "         |                  |",
        `         |   killed by      |`,
        `         |  ${this.centerIn("a monster", 18)} |`,
        `         |  with ${String(state.purse).padStart(6)} Au |`,
        `         |  on level ${String(state.level).padStart(3)}    |`,
        "         |                  |",
        "        *|*      *    *   *|*",
        "   _____|/\\____/|  _|/\\__|_\\___",
      ];

      for (let i = 0; i < tombLines.length; i++) {
        this.drawString(2 + i, 8, tombLines[i], "#AAAAAA");
      }

      this.drawString(19, 20, "Press 'r' or SPACE to play again...", "#888888");
    }
  }

  /** Center a string within a given width */
  private centerIn(str: string, width: number): string {
    if (str.length >= width) return str.substring(0, width);
    const pad = Math.floor((width - str.length) / 2);
    return " ".repeat(pad) + str + " ".repeat(width - str.length - pad);
  }

  /** Draw the title screen with ASCII art logo */
  renderTitleScreen(): void {
    this.clear();

    const logoLines = [
      " ____                         ",
      "|  _ \\ ___   __ _ _   _  ___ ",
      "| |_) / _ \\ / _` | | | |/ _ \\",
      "|  _ < (_) | (_| | |_| |  __/",
      "|_| \\_\\___/ \\__, |\\__,_|\\___|",
      "             |___/            ",
    ];

    const startRow = 5;
    const startCol = Math.floor((this.cols - 32) / 2);

    for (let i = 0; i < logoLines.length; i++) {
      this.drawString(startRow + i, startCol, logoLines[i], "#FFD700");
    }

    const subtitle = "Exploring the Dungeons of Doom";
    this.drawString(
      startRow + 8,
      Math.floor((this.cols - subtitle.length) / 2),
      subtitle,
      "#44FF44",
    );

    const prompt = "Press any key to start...";
    this.drawString(
      startRow + 12,
      Math.floor((this.cols - prompt.length) / 2),
      prompt,
      "#888888",
    );

    // Credits line
    const credits = "A TypeScript port of the classic 1980 Unix game";
    this.drawString(
      startRow + 14,
      Math.floor((this.cols - credits.length) / 2),
      credits,
      "#555555",
    );
  }

  /** Draw a help screen overlay listing all keybindings */
  renderHelp(): void {
    // Draw semi-transparent overlay
    this.ctx.fillStyle = "rgba(0, 0, 0, 0.92)";
    this.ctx.fillRect(
      0,
      0,
      this.charWidth * this.cols,
      this.charHeight * this.rows,
    );

    const helpLines = [
      "               --- COMMANDS ---",
      "",
      "  Movement:  h/a=left  j/s=down  k/w=up  l/d=right",
      "             y=up-left  u=up-right",
      "             b=down-left  n=down-right",
      "             Arrow keys also work",
      "",
      "  Actions:",
      "    >  go down stairs         <  go up stairs",
      "    .  rest one turn          s  search for traps/doors",
      "    i  show inventory         e  eat food",
      "    q  quaff potion           r  read scroll",
      "    w  wield weapon           W  wear armor",
      "    T  take off armor         z  zap wand/staff",
      "    t  throw item             d  drop item",
      "    ,  pick up item",
      "",
      "  Other:",
      "    ?  this help screen",
      "    Q  quit game",
      "",
      "           -- press any key to continue --",
    ];

    const startRow = 1;
    for (let i = 0; i < helpLines.length; i++) {
      const color =
        i === 0
          ? "#FFFF00"
          : helpLines[i].includes("--")
            ? "#888888"
            : "#CCCCCC";
      this.drawString(startRow + i, 2, helpLines[i], color);
    }
  }

  /** Draw a "--More--" prompt at the end of the message line */
  renderMorePrompt(): void {
    this.drawString(0, 0, " ".repeat(this.cols), "#000000");
  }

  /** Return the canvas pixel dimensions */
  getCanvasSize(): { width: number; height: number } {
    return {
      width: this.charWidth * this.cols,
      height: this.charHeight * this.rows,
    };
  }
}
