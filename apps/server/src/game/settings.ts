// The F1 25 settings changed on the admin page: telemetry on or off, the UDP port (open or closed,
// and its number) and relays. Kept in DATA_DIR/game/settings.json and taking precedence over
// GAME_TELEMETRY, GAME_UDP and GAME_UDP_PORT until they are reset.

import fs from 'node:fs/promises';
import path from 'node:path';

export interface GameSettings {
  enabled: boolean;
  /** The UDP port is open; off for a server only relays send to (a VPS, say). */
  udp: boolean;
  port: number;
  relay: boolean;
}

/** A UDP port the game can send to (1–65535). */
export const isGamePort = (port: unknown): port is number =>
  typeof port === 'number' && Number.isInteger(port) && port >= 1 && port <= 65535;

export class GameSettingsStore {
  private constructor(
    private readonly file: string,
    /** From the environment (GAME_TELEMETRY, GAME_UDP_PORT). */
    readonly defaults: GameSettings,
    private stored: Partial<GameSettings> | undefined,
  ) {}

  static async load(dataDir: string, defaults: GameSettings): Promise<GameSettingsStore> {
    const file = path.join(dataDir, 'game', 'settings.json');
    let stored: Partial<GameSettings> | undefined;
    try {
      const raw = JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>;
      stored = {
        ...(typeof raw.enabled === 'boolean' ? { enabled: raw.enabled } : {}),
        ...(typeof raw.udp === 'boolean' ? { udp: raw.udp } : {}),
        ...(isGamePort(raw.port) ? { port: raw.port } : {}),
        ...(typeof raw.relay === 'boolean' ? { relay: raw.relay } : {}),
      };
    } catch {
      stored = undefined;
    }
    return new GameSettingsStore(file, defaults, stored);
  }

  /** The settings in force: the admin page's where it set them, else the environment's. */
  get current(): GameSettings {
    return { ...this.defaults, ...this.stored };
  }

  /** Set on the admin page (not only from the environment). */
  get custom(): boolean {
    return this.stored !== undefined;
  }

  async save(next: GameSettings): Promise<GameSettings> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, `${JSON.stringify(next, null, 2)}\n`);
    this.stored = { ...next };
    return this.current;
  }

  /** Back to the environment's settings. */
  async reset(): Promise<GameSettings> {
    await fs.rm(this.file, { force: true });
    this.stored = undefined;
    return this.current;
  }
}
