import type { StreamParser, StringStream } from '@codemirror/language';

/**
 * A small stream tokenizer for Python tracebacks, used only for highlighting the error in the Python sandbox's output.
 * It marks the "Traceback" header, each `File "…", line N, in name` frame (file, line number, function), the ^^^ and
 * ~~~ marker lines and the final exception line (type and message). Everything else (the echoed source lines) stays plain.
 * Pure: the CodeMirror import is for types only.
 */
type LineKind = 'header' | 'frame' | 'marker' | 'error' | 'other';

export interface TracebackState {
  kind: LineKind;
  /** In a frame line, after ", in ": the rest is the function name. */
  fn: boolean;
}

const HEADER = /^(?:Traceback \(most recent call last\):|During handling of the above exception, another exception occurred:|The above exception was the direct cause of the following exception:)\s*$/;
const FRAME = /^\s+File "/;
/** Linear: one marker character, then markers or spaces (a `+` before the class would backtrack quadratically). */
const MARKER = /^\s+[\^~][\^~ ]*$/;
/** An unindented exception name, alone or before ": message". Module paths (json.decoder.JSONDecodeError) count. */
const ERROR = /^[A-Za-z_][\w.]*(?=:(?:\s|$)|$)/;

export function classifyTracebackLine(line: string): LineKind {
  if (HEADER.test(line)) return 'header';
  if (FRAME.test(line)) return 'frame';
  if (MARKER.test(line)) return 'marker';
  if (ERROR.test(line)) return 'error';
  return 'other';
}

export const tracebackParser: StreamParser<TracebackState> = {
  name: 'python-traceback',
  startState: () => ({ kind: 'other', fn: false }),
  copyState: (s) => ({ ...s }),
  token(stream: StringStream, state: TracebackState): string | null {
    if (stream.sol()) {
      state.kind = classifyTracebackLine(stream.string);
      state.fn = false;
      if (state.kind === 'header') {
        stream.skipToEnd();
        return 'keyword';
      }
      if (state.kind === 'marker') {
        stream.skipToEnd();
        return 'meta';
      }
      if (state.kind === 'error') {
        // The whole final line (type and message) is the error: it stands out from the frames above it.
        stream.skipToEnd();
        return 'invalid';
      }
    }
    if (state.kind === 'frame') {
      if (state.fn) {
        stream.skipToEnd();
        return 'variableName.function';
      }
      if (stream.eatSpace()) return null;
      if (stream.match('File')) return 'keyword';
      if (stream.match(/^"[^"]*"/)) return 'string';
      if (stream.match(/^\d+/)) return 'number';
      if (stream.match(', in ')) {
        state.fn = true;
        return null;
      }
      if (stream.match(/^[^"\d,]+/) || stream.match(',')) return null;
      stream.next();
      return null;
    }
    stream.skipToEnd();
    return null;
  },
};
