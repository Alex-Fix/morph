import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Entered, enterTool } from './enter-tool';
import { Intake } from './intake';
import { TOOLS } from '../tools/tool-registry';
import { MAX_HANDOFF } from './limits';

export { MAX_HANDOFF };

/** A place a result can be sent. `mode` is a tool-specific setting the receiving page applies. */
export interface Target { tool: string; label: string; mode?: string }

const MAX_AGE_MS = 10_000;

/** Which tools can take a text result from which. Only pairs where the text really is the other tool's input. */
const FLOWS: Record<string, readonly Target[]> = {
  json: [
    { tool: 'types', label: 'JSON to code types' },
    { tool: 'yaml', label: 'YAML to JSON and back (to YAML)', mode: 'json-to-yaml' },
    { tool: 'data', label: 'Data format converter' },
    { tool: 'query', label: 'JSON query' },
    { tool: 'format', label: 'JSON diff and SQL formatter (compare)' },
    { tool: 'hash', label: 'Hash, Base64 & JWT (hash)', mode: 'hash' },
    { tool: 'encode', label: 'Encode and decode text' },
    { tool: 'text', label: 'Compare or count text (count)', mode: 'count' },
  ],
  query: [
    { tool: 'json', label: 'JSON formatter' },
    { tool: 'types', label: 'JSON to code types' },
    { tool: 'data', label: 'Data format converter' },
    { tool: 'text', label: 'Compare or count text (count)', mode: 'count' },
  ],
  yaml: [
    { tool: 'json', label: 'JSON formatter' },
    { tool: 'types', label: 'JSON to code types' },
    { tool: 'text', label: 'Compare or count text (count)', mode: 'count' },
  ],
  encode: [
    { tool: 'json', label: 'JSON formatter' },
    { tool: 'hash', label: 'Hash, Base64 & JWT (hash)', mode: 'hash' },
    { tool: 'qr', label: 'Make a QR code' },
    { tool: 'text', label: 'Compare or count text (count)', mode: 'count' },
  ],
  hash: [
    { tool: 'json', label: 'JSON formatter' },
    { tool: 'encode', label: 'Encode and decode text' },
    { tool: 'qr', label: 'Make a QR code' },
    { tool: 'text', label: 'Compare or count text (count)', mode: 'count' },
  ],
  types: [
    { tool: 'text', label: 'Compare or count text (count)', mode: 'count' },
  ],
  text: [
    { tool: 'json', label: 'JSON formatter' },
    { tool: 'hash', label: 'Hash, Base64 & JWT (hash)', mode: 'hash' },
    { tool: 'qr', label: 'Make a QR code' },
    { tool: 'encode', label: 'Encode and decode text' },
  ],
};

/** Where a result from this tool can go. Never lists the tool itself. */
export function targetsFor(from: string): readonly Target[] {
  const ready = new Set(TOOLS.filter((t) => t.ready).map((t) => t.id));
  return (FLOWS[from] ?? []).filter((t) => t.tool !== from && ready.has(t.tool));
}

interface Pending { tool: string; text: string; mode?: string; at: number }

/**
 * Hands a piece of text from one tool to the next. The text stays in this tab's memory:
 * it is not stored, not sent anywhere, and is forgotten after a few seconds or once the target takes it.
 */
@Injectable({ providedIn: 'root' })
export class Handoff {
  private readonly router = inject(Router);
  private pending: Pending | null = null;
  private readonly intake = inject(Intake);

  /** `replace`: swap the current history entry instead of adding one. A tool that is already open starts again with the text. `max`: a larger limit for a sender that has checked the size itself. `by`: see `isReentry`. */
  send(text: string, target: Target, replace = false, max = MAX_HANDOFF, by?: object): boolean {
    if (!text || text.length > max) return false;
    void this.deliver(text, target, replace, max, by);
    return true;
  }

  /**
   * Like `send`, but says how it ended. When the tool did not open, or `signal` cancels it, this hand-over is forgotten.
   * With empty text (a file with nothing in it but a byte order mark) the tool only opens.
   */
  deliver(text: string, target: Pick<Target, 'tool' | 'mode'>, replace = false, max = MAX_HANDOFF, by?: object, signal?: AbortSignal): Promise<Entered> {
    if (text.length > max) return Promise.resolve('stayed');
    if (text) this.intake.used.set(true);
    // The clock starts once the tool's page has opened: its code may take a while to load the first time, and it may ask something first.
    const mine: Pending | null = (this.pending = !text ? null : { tool: target.tool, text, mode: target.mode, at: Infinity });
    // If the move is cancelled or fails, do not keep the text around for a later visit.
    const drop = () => { if (this.pending === mine) this.pending = null; };
    signal?.addEventListener('abort', drop, { once: true });
    return enterTool(this.router, target.tool, replace, by, signal).then((ok) => { if (!ok) drop(); else if (mine) mine.at = Date.now(); return ok ? 'opened' : 'stayed'; }, () => { drop(); return signal?.aborted ? 'stayed' : 'failed'; });
  }

  /** Forgets text that no tool has taken yet (text a tool already took stays in that tool until the person leaves it). */
  discard(): void { this.pending = null; }

  /** The text waiting for this tool, if any. Returns it once. */
  take(tool: string, now = Date.now()): { text: string; mode?: string } | null {
    const p = this.pending;
    if (!p || p.tool !== tool) return null;
    this.pending = null;
    return now - p.at > MAX_AGE_MS ? null : { text: p.text, mode: p.mode };
  }
}
