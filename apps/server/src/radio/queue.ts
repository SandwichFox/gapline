// The clips waiting for transcription: the live session's go first, then those someone asked for;
// within each, the most recent request first. Requests for a waiting clip move it up instead of
// adding it twice, and the least urgent fall off when the queue is full.

export type RadioPriority = 'live' | 'demand';

export interface RadioJob {
  path: string;
  /** Names to recognise, from the session's driver list. */
  names: string[];
  priority: RadioPriority;
}

export class RadioQueue {
  private jobs: RadioJob[] = [];

  constructor(private readonly max = 200) {}

  get size(): number {
    return this.jobs.length;
  }

  has(path: string): boolean {
    return this.jobs.some((j) => j.path === path);
  }

  /** Adds clips, the most urgent first. */
  push(paths: readonly string[], names: string[], priority: RadioPriority): void {
    for (const path of [...paths].reverse()) {
      const old = this.jobs.findIndex((j) => j.path === path);
      const job: RadioJob = { path, names, priority };
      if (old >= 0) {
        if (this.jobs[old]!.priority === 'live') job.priority = 'live';
        this.jobs.splice(old, 1);
      }
      // In front of its class: live jobs before demand jobs.
      const at = job.priority === 'live' ? 0 : this.jobs.findIndex((j) => j.priority === 'demand');
      this.jobs.splice(at < 0 ? this.jobs.length : at, 0, job);
    }
    this.jobs.length = Math.min(this.jobs.length, this.max);
  }

  shift(): RadioJob | undefined {
    return this.jobs.shift();
  }

  clear(): void {
    this.jobs = [];
  }
}
