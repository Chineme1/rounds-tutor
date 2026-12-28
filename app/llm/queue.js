// A model on this computer answers one request at a time, a server a few. This keeps a line of requests and
// moves what the student is waiting for ahead of work being prepared for later.

export class Queue {
  constructor(width = 1) { this.items = []; this.width = width; this.running = 0; this.n = 0; }

  add(run, priority = 1) {
    return new Promise((ok, no) => {
      this.items.push({ run, priority, n: this.n++, ok, no });
      this.items.sort((a, b) => b.priority - a.priority || a.n - b.n);
      this.next();
    });
  }

  async next() {
    if (this.running >= this.width) return;
    const job = this.items.shift();
    if (!job) return;
    this.running++;
    try { job.ok(await job.run()); } catch (e) { job.no(e); }
    this.running--;
    this.next();
  }

  clear(reason = 'cancelled') {
    for (const j of this.items.splice(0)) j.no(new Error(reason));
  }
}
