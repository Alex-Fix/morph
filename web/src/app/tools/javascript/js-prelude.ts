import { LIMITS } from './js-model';

/** File name of the prelude in stacks; js-errors.ts drops these frames. */
export const PRELUDE_FILE = '<morph>';
/** File name of the visitor's code in stacks and syntax errors. */
export const MAIN_FILE = '<main>';

/** Codes files.write() gets back from the host when it refuses a file. */
export const WRITE_REFUSED = { tooMany: 1, tooBig: 2, total: 3, badData: 4 } as const;

/**
 * JavaScript that runs inside each new QuickJS context before the visitor's code. It is a function expression: the
 * engine calls it once with an object of host functions and keeps the object it returns. The host functions stay in
 * this closure and never become globals, so the code cannot call them by name.
 *
 * It defines `console`, the timers, `prompt` and `files`, and formats every value inside the realm (depth 2, cycles,
 * Map, Set, Date, errors, promises, getters shown as [Getter]). The host therefore only ever receives strings, numbers
 * and byte buffers: no host code walks the visitor's objects, so getters and Proxy traps never run in worker code.
 *
 * The built-ins it uses are taken at the start, so code that replaces `String.prototype.slice` and the like breaks its
 * own output at most. Host calls (all checked again on the host side):
 *   write(stream 0|1, text)       budget()                     prompt() -> string | null
 *   fileList() -> JSON            fileText(name) -> string | null
 *   fileBytes(name) -> ArrayBuffer | null                     fileWrite(name, string | ArrayBuffer, length) -> name | code
 *   timerSet(id, delay, repeat 0|1) -> 1 | 0                  timerClear(id)
 *   promiseState(value) -> -1 not a promise, 0 pending, 1 fulfilled, 2 rejected
 */
export function preludeSource(): string {
  const maxTimers = LIMITS.maxTimers;
  const maxFiles = LIMITS.maxOutputFiles;
  const maxFileMb = LIMITS.maxOutputFileBytes / (1024 * 1024);
  const maxTotalMb = LIMITS.maxOutputTotalBytes / (1024 * 1024);
  return `(function (h) {
'use strict';
var G = globalThis, O = Object, A = Array, S = String, R = Reflect;
var call = Function.prototype.call;
var u = function (f) { return call.bind(f); };
var getDesc = O.getOwnPropertyDescriptor, defProp = O.defineProperty, getProto = O.getPrototypeOf, ownKeys = R.ownKeys, apply = R.apply;
var isArray = A.isArray, is = O.is, hasOwn = O.hasOwn, freeze = O.freeze, isView = ArrayBuffer.isView;
var toStr = u(O.prototype.toString), fnStr = u(Function.prototype.toString), propEnum = u(O.prototype.propertyIsEnumerable);
var sSlice = u(S.prototype.slice), sReplace = u(S.prototype.replace), sSplit = u(S.prototype.split), sIncludes = u(S.prototype.includes), sStarts = u(S.prototype.startsWith), sRepeat = u(S.prototype.repeat), sIndexOf = u(S.prototype.indexOf), reTest = u(RegExp.prototype.test);
var aJoin = u(A.prototype.join), aPush = u(A.prototype.push), aSlice = u(A.prototype.slice), aFilter = u(A.prototype.filter);
var M = Map, mapGet = u(M.prototype.get), mapSet = u(M.prototype.set), mapHas = u(M.prototype.has), mapDel = u(M.prototype.delete), mapSize = u(getDesc(M.prototype, 'size').get), mapEach = u(M.prototype.forEach);
var Z = Set, setAdd = u(Z.prototype.add), setHas = u(Z.prototype.has), setDel = u(Z.prototype.delete), setSize = u(getDesc(Z.prototype, 'size').get), setEach = u(Z.prototype.forEach);
var dateTime = u(Date.prototype.getTime), dateIso = u(Date.prototype.toISOString), dateNow = Date.now;
var reSource = u(getDesc(RegExp.prototype, 'source').get), reStr = u(RegExp.prototype.toString);
var symStr = u(Symbol.prototype.toString);
var abLen = u(getDesc(ArrayBuffer.prototype, 'byteLength').get);
var TA = getProto(Uint8Array).prototype, taTag = u(getDesc(TA, Symbol.toStringTag).get), taLen = u(getDesc(TA, 'length').get);
var taBuf = u(getDesc(TA, 'buffer').get), taOff = u(getDesc(TA, 'byteOffset').get), taBytes = u(getDesc(TA, 'byteLength').get);
var dvBuf = u(getDesc(DataView.prototype, 'buffer').get), dvOff = u(getDesc(DataView.prototype, 'byteOffset').get), dvBytes = u(getDesc(DataView.prototype, 'byteLength').get);
var U8 = Uint8Array, u8Slice = u(U8.prototype.slice), u8Buf = taBuf;
var jsonParse = JSON.parse, isErr = typeof Error.isError === 'function' ? Error.isError : null;
var Err = Error, TypeErr = TypeError, RangeErr = RangeError;
var IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/, NL = /\\n/g, INTERNAL = /<morph>/;

function brand(f, v) { try { f(v); return true; } catch (e) { return false; } }
function isError(v) { if (isErr) return isErr(v); return toStr(v) === '[object Error]'; }
function quote(s) {
  return "'" + sReplace(sReplace(sReplace(sReplace(sReplace(s, /\\\\/g, '\\\\\\\\'), /'/g, "\\\\'"), /\\n/g, '\\\\n'), /\\r/g, '\\\\r'), /\\t/g, '\\\\t') + "'";
}
function keyStr(k) { return typeof k === 'symbol' ? '[' + symStr(k) + ']' : reTest(IDENT, k) ? k : quote(k); }
function fnName(f) {
  var n = ''; try { var d = getDesc(f, 'name'); n = d && typeof d.value === 'string' ? d.value : ''; } catch (e) {}
  var cls = false; try { cls = sStarts(fnStr(f), 'class'); } catch (e) {}
  return cls ? '[class ' + (n || '(anonymous)') + ']' : '[Function: ' + (n || '(anonymous)') + ']';
}
function cleanStack(st) {
  return aJoin(aFilter(sSplit(S(st), '\\n'), function (l) { return l !== '' && !reTest(INTERNAL, l); }), '\\n');
}
function errText(e) {
  var name = 'Error', msg = '', st = '';
  try { name = S(e.name); } catch (x) {}
  try { msg = S(e.message); } catch (x) {}
  try { st = typeof e.stack === 'string' ? cleanStack(e.stack) : ''; } catch (x) {}
  return (msg ? name + ': ' + msg : name) + (st ? '\\n' + st : '');
}
function ctorName(v) {
  var p = getProto(v);
  if (p === null) return null;
  var d = getDesc(p, 'constructor');
  return d && typeof d.value === 'function' && typeof d.value.name === 'string' ? d.value.name : '';
}

// room: characters left for the whole value; every piece takes from it, and an empty room ends the walk with '…'.
var room = 0;
function take(s) { room -= s.length; return s; }
function wrap(open, items, close, depth) {
  var one = open + (items.length ? ' ' + aJoin(items, ', ') + ' ' : '') + close;
  if (one.length <= 72 && !sIncludes(one, '\\n')) return one;
  var pad = sRepeat('  ', depth + 1), end = sRepeat('  ', depth);
  var lines = [];
  for (var i = 0; i < items.length; i++) aPush(lines, pad + items[i]);
  return open + '\\n' + aJoin(lines, ',\\n') + '\\n' + end + close;
}
function entries(v, depth, seen, skipIndex) {
  var out = [], keys = ownKeys(v);
  for (var i = 0; i < keys.length; i++) {
    if (room <= 0) { aPush(out, '…'); break; }
    var k = keys[i];
    if (skipIndex && typeof k === 'string' && reTest(/^(0|[1-9][0-9]*)$/, k)) continue;
    var d = getDesc(v, k);
    if (!d || !d.enumerable) continue;
    var shown = d.get || d.set ? (d.get && d.set ? '[Getter/Setter]' : d.get ? '[Getter]' : '[Setter]') : fmt(d.value, depth + 1, seen, false);
    aPush(out, take(keyStr(k) + ': ' + shown));
  }
  return out;
}
function list(v, len, depth, seen, at) {
  var out = [], n = len < 100 ? len : 100;
  for (var i = 0; i < n; i++) {
    if (room <= 0) { aPush(out, '…'); return out; }
    aPush(out, take(hasOwn(v, i) ? fmt(at(v, i), depth + 1, seen, false) : '<empty>'));
  }
  if (len > n) aPush(out, '... ' + (len - n) + ' more items');
  return out;
}
function fmt(v, depth, seen, top) {
  var t = typeof v;
  if (t === 'string') return top ? v : quote(v.length > room ? sSlice(v, 0, room > 0 ? room : 0) + '…' : v);
  if (t === 'number') return is(v, -0) ? '-0' : S(v);
  if (t === 'bigint') return S(v) + 'n';
  if (t === 'boolean' || t === 'undefined') return S(v);
  if (t === 'symbol') return symStr(v);
  if (v === null) return 'null';
  if (t === 'function') return fnName(v);
  if (room <= 0) return '…';
  if (setHas(seen, v)) return '[Circular]';
  setAdd(seen, v);
  try { return obj(v, depth, seen); } finally { setDel(seen, v); }
}
function obj(v, depth, seen) {
  if (isError(v)) return errText(v);
  if (brand(dateTime, v)) { var tm = dateTime(v); return tm === tm ? dateIso(v) : 'Invalid Date'; }
  if (brand(reSource, v) && v !== RegExp.prototype) return reStr(v);
  var state = h.promiseState(v);
  if (state >= 0) return 'Promise { ' + (state === 0 ? '<pending>' : state === 1 ? '<fulfilled>' : '<rejected>') + ' }';
  var name = ctorName(v);
  var deep = depth > 2;
  if (isArray(v)) return deep ? '[Array]' : wrap((name && name !== 'Array' ? name + '(' + v.length + ') ' : '') + '[', list(v, v.length, depth, seen, function (a, i) { return a[i]; }), ']', depth);
  var tag = brand(taTag, v) ? taTag(v) : undefined;
  if (tag) return deep ? '[' + tag + ']' : wrap(tag + '(' + taLen(v) + ') [', list(v, taLen(v), depth, seen, function (a, i) { return a[i]; }), ']', depth);
  if (brand(abLen, v)) return 'ArrayBuffer { byteLength: ' + abLen(v) + ' }';
  if (brand(mapSize, v)) {
    if (deep) return '[Map]';
    var mi = [], mn = 0;
    mapEach(v, function (val, key) { if (mn++ < 100 && room > 0) aPush(mi, take(fmt(key, depth + 1, seen, false) + ' => ' + fmt(val, depth + 1, seen, false))); });
    if (mn > mi.length) aPush(mi, '…');
    return wrap('Map(' + mapSize(v) + ') {', mi, '}', depth);
  }
  if (brand(setSize, v)) {
    if (deep) return '[Set]';
    var si = [], sn = 0;
    setEach(v, function (val) { if (sn++ < 100 && room > 0) aPush(si, take(fmt(val, depth + 1, seen, false))); });
    if (sn > si.length) aPush(si, '…');
    return wrap('Set(' + setSize(v) + ') {', si, '}', depth);
  }
  var prefix = name === null ? '[Object: null prototype] ' : name && name !== 'Object' ? name + ' ' : '';
  if (deep) return name && name !== 'Object' ? '[' + name + ']' : '[Object]';
  var items = entries(v, depth, seen, false);
  if (!items.length) return prefix + '{}';
  return prefix + wrap('{', items, '}', depth);
}
function inspect(v, max, top) {
  room = max;
  try { return fmt(v, 0, new Z(), top); } catch (e) { if (room <= 0) return '…'; return '[value that could not be shown]'; }
}
function describe(e) {
  room = ${LIMITS.maxErrorChars};
  try { return isError(e) ? errText(e) : 'Uncaught ' + fmt(e, 0, new Z(), false); } catch (x) { return 'Uncaught exception'; }
}

// ---- output
var indent = '';
function out(stream, text) {
  var left = h.budget();
  // One character more than the room, so the host sees the overflow and says the output was cut.
  var max = left + 1 > 0 ? left + 1 : 1;
  if (text.length > max) text = sSlice(text, 0, max);
  // The indent of a group makes the text longer, so it is cut again: the host drops anything longer than its limit.
  if (indent) { text = sReplace(text, /^(?=.)/gm, indent); if (text.length > max) text = sSlice(text, 0, max); }
  h.write(stream, text);
}
// The number for %d, %i and %f. A symbol, or an object that cannot be converted, is NaN: printing never throws.
function toNum(m, a) {
  if (typeof a === 'bigint' && m !== '%f') return S(a) + 'n';
  try { return S(m === '%d' ? +a : m === '%i' ? parseInt(a) : parseFloat(a)); } catch (e) { return 'NaN'; }
}
function format(args) {
  var left = h.budget() + 1;
  if (left <= 1) return '';
  var parts = [], i = 0, first = args[0];
  if (typeof first === 'string' && sIndexOf(first, '%') >= 0 && args.length > 1) {
    i = 1;
    var s = sReplace(first, /%[sdifoOjc%]/g, function (m) {
      if (m === '%%') return '%';
      if (i >= args.length) return m;
      var a = args[i++];
      if (m === '%c') return '';
      if (m === '%s') return typeof a === 'string' ? a : inspect(a, left, false);
      if (m === '%d' || m === '%i' || m === '%f') return toNum(m, a);
      return inspect(a, left, false);
    });
    aPush(parts, s);
  }
  for (; i < args.length; i++) aPush(parts, inspect(args[i], left, true));
  return aJoin(parts, ' ');
}
function logger(stream) { return function () { out(stream, format(arguments) + '\\n'); }; }
var counts = new M(), times = new M();
var con = {
  log: logger(0), info: logger(0), debug: logger(0), warn: logger(1), error: logger(1), trace: function () {
    var st = ''; try { st = cleanStack(new Err().stack); } catch (e) {}
    out(1, 'Trace' + (arguments.length ? ': ' + format(arguments) : '') + (st ? '\\n' + st : '') + '\\n');
  },
  dir: function (v) { out(0, inspect(v, h.budget() + 1, false) + '\\n'); },
  table: logger(0),
  assert: function (ok) { if (!ok) out(1, 'Assertion failed' + (arguments.length > 1 ? ': ' + format(aSlice(arguments, 1)) : '') + '\\n'); },
  count: function (label) { label = label === undefined ? 'default' : S(label); var n = (mapGet(counts, label) || 0) + 1; mapSet(counts, label, n); out(0, label + ': ' + n + '\\n'); },
  countReset: function (label) { mapDel(counts, label === undefined ? 'default' : S(label)); },
  time: function (label) { mapSet(times, label === undefined ? 'default' : S(label), dateNow()); },
  timeLog: function (label) { label = label === undefined ? 'default' : S(label); if (mapHas(times, label)) out(0, label + ': ' + (dateNow() - mapGet(times, label)) + 'ms\\n'); },
  timeEnd: function (label) { label = label === undefined ? 'default' : S(label); if (mapHas(times, label)) { out(0, label + ': ' + (dateNow() - mapGet(times, label)) + 'ms\\n'); mapDel(times, label); } },
  group: function () { if (arguments.length) out(0, format(arguments) + '\\n'); indent += '  '; },
  groupCollapsed: function () { if (arguments.length) out(0, format(arguments) + '\\n'); indent += '  '; },
  groupEnd: function () { indent = sSlice(indent, 2); },
};

// ---- timers
var timers = new M(), nextId = 1;
function addTimer(fn, delay, args, repeat) {
  if (typeof fn !== 'function') throw new TypeErr('The callback must be a function (this sandbox does not run strings).');
  var d = +delay;
  var id = nextId++;
  if (h.timerSet(id, d === d ? d : 0, repeat ? 1 : 0) !== 1) throw new RangeErr('Too many timers: at most ${maxTimers} can be active at once.');
  mapSet(timers, id, { fn: fn, args: args, repeat: repeat });
  return id;
}
function clearTimer(id) { var n = +id; if (mapHas(timers, n)) { mapDel(timers, n); h.timerClear(n); } }
function fire(id) {
  var t = mapGet(timers, id);
  if (!t) return;
  if (!t.repeat) mapDel(timers, id);
  apply(t.fn, undefined, t.args);
}

// ---- prompt and files
function prompt(message) {
  if (arguments.length && message !== undefined) out(0, S(message) + '\\n');
  return h.prompt();
}
function noFile(name) { return new Err('No file named "' + name + '". Add files under "Input and files" first.'); }
var files = freeze({
  list: function list() { return jsonParse(h.fileList()); },
  text: function text(name) { name = S(name); var r = h.fileText(name); if (r === null) throw noFile(name); return r; },
  bytes: function bytes(name) { name = S(name); var r = h.fileBytes(name); if (r === null) throw noFile(name); return new U8(r); },
  write: function write(name, data) {
    name = S(name);
    var payload, len;
    if (typeof data === 'string') { payload = data; len = data.length; }
    else if (brand(abLen, data)) { len = abLen(data); payload = data; }
    else if (isView(data)) {
      var buf, off, n;
      if (brand(taTag, data) && taTag(data)) { buf = taBuf(data); off = taOff(data); n = taBytes(data); }
      else { buf = dvBuf(data); off = dvOff(data); n = dvBytes(data); }
      payload = u8Buf(u8Slice(new U8(buf, off, n))); len = n;
    } else throw new TypeErr('files.write(name, data) takes a string, a Uint8Array (or another typed array) or an ArrayBuffer.');
    var r = h.fileWrite(name, payload, len);
    if (typeof r === 'string') return r;
    if (r === ${WRITE_REFUSED.tooMany}) throw new RangeErr('At most ${maxFiles} files can be saved in one run.');
    if (r === ${WRITE_REFUSED.tooBig}) throw new RangeErr('A saved file can be at most ${maxFileMb} MB.');
    if (r === ${WRITE_REFUSED.total}) throw new RangeErr('The saved files together can be at most ${maxTotalMb} MB.');
    throw new TypeErr('files.write(name, data) could not save this data.');
  },
});

function global(name, value) { defProp(G, name, { value: value, writable: true, configurable: true, enumerable: false }); }
global('console', con);
global('setTimeout', function setTimeout(fn, delay) { return addTimer(fn, delay, aSlice(arguments, 2), false); });
global('setInterval', function setInterval(fn, delay) { return addTimer(fn, delay, aSlice(arguments, 2), true); });
global('clearTimeout', function clearTimeout(id) { clearTimer(id); });
global('clearInterval', function clearInterval(id) { clearTimer(id); });
global('prompt', prompt);
global('files', files);
// No V8-style stack hook: it would run the code inside the prelude's own checks and hand it the prelude's functions.
defProp(Err, 'prepareStackTrace', { get: function () { return undefined; }, set: function () {}, configurable: false });
// Only Date.now's resolution: no finer clock for timing attacks.
var t0 = dateNow();
global('performance', freeze({ timeOrigin: t0, now: function now() { return dateNow() - t0; } }));

return freeze({ fire: fire, inspect: function (v, max) { return inspect(v, max, false); }, describe: describe });
})`;
}
