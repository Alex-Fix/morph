import { SANDBOX_LIMITS as LIMITS, Stream } from './sandbox-model';

export interface Chunk { stream: Stream; text: string }

/**
 * Worker side: decides when output goes to the page. A short write is posted at once, so the last line is not lost
 * when the code then hangs and is stopped. A busy loop (more than `burst` writes within `windowMs`) is collected and
 * posted in batches, so the page is not flooded with messages. The total is capped: everything beyond the limit is
 * dropped and `truncated` becomes true.
 */
export class OutputBatcher {
  truncated = false;
  private total = 0;
  private windowStart = 0;
  private inWindow = 0;
  private pending: Chunk[] = [];
  private pendingChars = 0;

  constructor(
    private readonly now: () => number,
    private readonly limit: number = LIMITS.maxOutputChars,
    private readonly burst: number = 40,
    private readonly windowMs: number = 50,
    private readonly maxPending: number = 16_384,
  ) {}

  /** Characters of output taken so far (posted or waiting). */
  get used(): number {
    return this.total;
  }

  /** Returns the chunks to post now (maybe none). */
  write(stream: Stream, text: string): Chunk[] {
    if (text === '') return [];
    const room = this.limit - this.total;
    if (room <= 0) {
      this.truncated = true;
      return [];
    }
    if (text.length > room) {
      text = text.slice(0, room);
      this.truncated = true;
    }
    this.total += text.length;
    this.add(stream, text);
    const t = this.now();
    if (t - this.windowStart >= this.windowMs) {
      this.windowStart = t;
      this.inWindow = 0;
    }
    this.inWindow++;
    if (this.inWindow <= this.burst || this.pendingChars >= this.maxPending) return this.flush();
    return [];
  }

  /** Whatever is still waiting. Call when the code ends. */
  flush(): Chunk[] {
    const out = this.pending;
    this.pending = [];
    this.pendingChars = 0;
    return out;
  }

  private add(stream: Stream, text: string) {
    const last = this.pending[this.pending.length - 1];
    if (last && last.stream === stream) last.text += text;
    else this.pending.push({ stream, text });
    this.pendingChars += text.length;
  }
}

/** Longest unfinished last line that is dropped when the output was cut. */
const MAX_PARTIAL_LINE = 10_000;

export interface Segment { stream: Stream; text: string }

/** Page side: the output shown. Adjacent chunks of one stream are joined; the size and the number of segments are capped. */
export class OutputLog {
  private readonly segments: Segment[] = [];
  private chars = 0;
  truncated = false;
  /** Cut because of the number of segments, not the size (the page says so in its own words). */
  tooManySegments = false;

  constructor(private readonly limit: number = LIMITS.maxOutputChars, private readonly maxSegments: number = LIMITS.maxOutputSegments) {}

  get length(): number {
    return this.chars;
  }

  /** What the page draws. */
  get list(): readonly Segment[] {
    return this.segments;
  }

  /** The plain text, as copied or downloaded. */
  get text(): string {
    return this.segments.map((s) => s.text).join('');
  }

  append(stream: Stream, text: string): void {
    if (text === '') return;
    if (this.truncated) return;
    const room = this.limit - this.chars;
    if (text.length > room) {
      text = text.slice(0, Math.max(0, room));
      this.truncated = true;
    }
    const last = this.segments[this.segments.length - 1];
    if (last && last.stream === stream) {
      last.text += text;
    } else if (this.segments.length >= this.maxSegments) {
      this.truncated = true;
      this.tooManySegments = true;
      return;
    } else if (text !== '') {
      this.segments.push({ stream, text });
    }
    this.chars += text.length;
  }

  /** Marks the output as cut by the worker (it dropped text beyond the limit) and removes the line the cut went through. */
  markTruncated(): void {
    this.truncated = true;
    if (!this.tooManySegments) this.dropPartialLine();
  }

  /** Ends the output at a line break, unless that would throw away a very long last line. */
  private dropPartialLine(): void {
    let drop = 0;
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const { text } = this.segments[i];
      const keep = text.lastIndexOf('\n') + 1;
      drop += text.length - keep;
      if (drop > MAX_PARTIAL_LINE) return;
      if (keep === 0) continue;
      this.segments.length = i + 1;
      this.segments[i].text = text.slice(0, keep);
      this.chars -= drop;
      return;
    }
  }

  clear(): void {
    this.segments.length = 0;
    this.chars = 0;
    this.truncated = false;
    this.tooManySegments = false;
  }
}

/**
 * What the page accepts from the worker. The code in the sandbox cannot post messages itself, but everything that
 * arrives is checked anyway: a wrong shape is dropped, and a chunk is cut to the output limit.
 */
export function parseWorkerEvent(data: unknown): { type: 'output'; stream: Stream; text: string } | { type: 'phase'; phase: 'loading' | 'running' } | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d['type'] === 'output' && (d['stream'] === 'out' || d['stream'] === 'err') && typeof d['text'] === 'string') {
    return { type: 'output', stream: d['stream'], text: d['text'].length > LIMITS.maxOutputChars ? d['text'].slice(0, LIMITS.maxOutputChars) : d['text'] };
  }
  if (d['type'] === 'phase' && (d['phase'] === 'loading' || d['phase'] === 'running')) return { type: 'phase', phase: d['phase'] };
  return null;
}
