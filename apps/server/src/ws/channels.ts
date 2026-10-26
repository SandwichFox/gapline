// What a dashboard is watching, passed on to the overlays that follow it (OBS browser sources).
// A channel is named by a key only the dashboard and its overlay URLs know. Several dashboard tabs
// may publish to one channel: the one last used (joined, played, paused, seeked …) is followed, so a
// forgotten tab ticking along in the background doesn't take over.

/** Where a dashboard is in a session. */
export type Watch =
  | { mode: 'live' | 'game'; delayMs: number }
  | { mode: 'replay'; sessionId: string; t: number; playing: boolean; speed: number };

type Follower = (w: Watch) => void;

interface Channel {
  state?: Watch;
  followers: Set<Follower>;
  publishers: Set<object>;
  /** The publisher whose updates are followed. */
  owner?: object;
}

export interface Publisher {
  /**
   * Passes on what this dashboard is watching. `active` updates come from the viewer (a join, play,
   * pause, seek …) and make this the followed dashboard; the others only count while it is.
   */
  publish(w: Watch, active: boolean): void;
  release(): void;
}

export class Channels {
  private readonly channels = new Map<string, Channel>();

  publisher(key: string): Publisher {
    const ch = this.channel(key);
    const self = {};
    ch.publishers.add(self);
    return {
      publish: (w, active) => {
        if (active || !ch.owner) ch.owner = self;
        if (ch.owner !== self) return;
        ch.state = w;
        for (const fn of ch.followers) fn(w);
      },
      release: () => {
        ch.publishers.delete(self);
        if (ch.owner === self) ch.owner = undefined;
        this.drop(key, ch);
      },
    };
  }

  /** Follows a channel; what it watches is passed on at once if known. Returns the unfollow. */
  follow(key: string, fn: Follower): () => void {
    const ch = this.channel(key);
    ch.followers.add(fn);
    if (ch.state) fn(ch.state);
    return () => {
      ch.followers.delete(fn);
      this.drop(key, ch);
    };
  }

  /** Channels in use, for tests. */
  get size(): number {
    return this.channels.size;
  }

  private channel(key: string): Channel {
    let ch = this.channels.get(key);
    if (!ch) {
      ch = { followers: new Set(), publishers: new Set() };
      this.channels.set(key, ch);
    }
    return ch;
  }

  // A channel stays while anyone uses it: an overlay keeps the last state when the dashboard closes.
  private drop(key: string, ch: Channel): void {
    if (!ch.followers.size && !ch.publishers.size && this.channels.get(key) === ch) this.channels.delete(key);
  }
}
