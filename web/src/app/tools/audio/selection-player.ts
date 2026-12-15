/** Plays a range of a decoded sound and reports the position for a moving playhead. */
export class SelectionPlayer {
  private source: AudioBufferSourceNode | null = null;
  private frame = 0;
  private generation = 0;

  constructor(private readonly ctx: AudioContext, private readonly buffer: AudioBuffer, private readonly onPosition: (seconds: number | null) => void) {}

  async play(start: number, end: number): Promise<void> {
    this.stop();
    const generation = this.generation;
    const offset = Math.max(0, Math.min(start, this.buffer.duration));
    const length = Math.min(end, this.buffer.duration) - offset;
    if (length <= 0) return;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    // A stop() or another play() during the await cancels this one.
    if (generation !== this.generation) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.ctx.destination);
    source.onended = () => { if (this.source === source) this.stop(); };
    const begun = this.ctx.currentTime;
    source.start(0, offset, length);
    this.source = source;
    const tick = () => {
      if (this.source !== source) return;
      this.onPosition(Math.min(end, offset + this.ctx.currentTime - begun));
      this.frame = requestAnimationFrame(tick);
    };
    tick();
  }

  stop(): void {
    this.generation++;
    cancelAnimationFrame(this.frame);
    const s = this.source;
    this.source = null;
    if (s) {
      s.onended = null;
      try { s.stop(); } catch { /* already stopped */ }
      s.disconnect();
    }
    this.onPosition(null);
  }

  dispose(): void {
    this.stop();
    void this.ctx.close().catch(() => undefined);
  }
}
