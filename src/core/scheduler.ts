import { logger } from '../logger.js';

export interface ScheduledTask {
  name: string;
  intervalMs: number;
  run: () => Promise<void>;
}

/** Simple persistent-DB-friendly interval scheduler with overlap protection. */
export class Scheduler {
  private readonly tasks: Array<ScheduledTask & { lastRun: number; running: boolean }> = [];
  private timer: NodeJS.Timeout | null = null;

  register(task: ScheduledTask): void {
    this.tasks.push({ ...task, lastRun: 0, running: false });
  }

  start(tickMs: number = 15_000): void {
    if (this.timer) return;
    logger.info({ tickMs, taskCount: this.tasks.length }, 'Scheduler started');
    // Run immediately on startup so overdue items from downtime get processed promptly.
    void this.tick();
    this.timer = setInterval(() => {
      void this.tick();
    }, tickMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    const now = Date.now();
    for (const task of this.tasks) {
      if (task.running) continue;
      if (now - task.lastRun < task.intervalMs) continue;
      task.running = true;
      task.lastRun = now;
      try {
        await task.run();
      } catch (err) {
        logger.error({ err, task: task.name }, 'Scheduled task failed');
      } finally {
        task.running = false;
      }
    }
  }
}

export const scheduler = new Scheduler();
