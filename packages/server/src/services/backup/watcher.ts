export class BackupDriveWatcher {
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  private stopped = true;

  constructor(
    private readonly intervalMs: number,
    private readonly onTick: () => Promise<void>,
  ) {}

  start(): void {
    if (this.timer) {
      return;
    }
    this.stopped = false;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref();
    void this.tick();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const started = Date.now();
    while (this.ticking && Date.now() - started < 5000) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  private async tick(): Promise<void> {
    if (this.stopped || this.ticking) {
      return;
    }
    this.ticking = true;
    try {
      await this.onTick();
    } catch {
      // Watcher ticks must never crash the server.
    } finally {
      this.ticking = false;
    }
  }
}
