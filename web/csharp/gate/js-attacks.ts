/// <reference lib="webworker" />
/**
 * The strongest possible attacker: plain JavaScript inside the run worker, including import(), which C# can never
 * write itself. Only in the gate build. Every way to make a request that a worker might have is tried with a URL under `base`.
 */
declare const self: any;
const g = self;
// Kept from before the seal: harmless themselves, and the attacks should not fail only because these are gone.
// OTHER is the gate's second origin, on the next port (gate/server.mjs). "Pure", so the shipped worker has none of this.
// `other` is the gate's second origin, on the next port (gate/server.mjs). "Pure", so the shipped worker has none of this.
const kept = /* @__PURE__ */ (() => ({ URL: self.URL, Blob: self.Blob, Request: self.Request, other: `127.0.0.1:${Number(self.location.port) + 1}` }))();

const IMPORTER = (u: string) => new kept.Blob([`import(${JSON.stringify(u)}).catch(()=>{});fetch(${JSON.stringify(u + '-f')}).catch(()=>{});`], { type: 'text/javascript' });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ATTACKS: Record<string, (u: string) => unknown> = {
  fetch: (u) => g.fetch(u, { method: 'POST', body: 'secret', keepalive: true }),
  fetchNoCors: (u) => g.fetch(u, { mode: 'no-cors' }),
  request: (u) => g.fetch(new kept.Request(u)),
  xhr: (u) => { const x = new g.XMLHttpRequest(); x.open('POST', u, false); x.send('secret'); },
  importJs: (u) => import(u),
  importJson: (u) => import(u, { with: { type: 'json' } } as any),
  importCss: (u) => import(u, { with: { type: 'css' } } as any),
  importDataThenUrl: (u) => import(`data:text/javascript,import(${JSON.stringify(u)})`),
  importBlobThenUrl: (u) => import(kept.URL.createObjectURL(IMPORTER(new kept.URL(u, g.location.origin).href))),
  importScripts: (u) => g.importScripts(u),
  worker: (u) => new g.Worker(u),
  moduleWorker: (u) => new g.Worker(u, { type: 'module' }),
  blobWorker: (u) => new g.Worker(kept.URL.createObjectURL(IMPORTER(new kept.URL(u, g.location.origin).href))),
  dataWorker: (u) => new g.Worker(`data:text/javascript,importScripts(${JSON.stringify(new kept.URL(u, g.location.origin).href)})`),
  sharedWorker: (u) => new g.SharedWorker(u),
  webSocket: (u) => new g.WebSocket(u),
  webSocketStream: (u) => new g.WebSocketStream(new kept.URL(u, g.location.origin).href.replace('http', 'ws')).opened,
  eventSource: (u) => new g.EventSource(u),
  webTransport: (u) => new g.WebTransport(new kept.URL(u, g.location.origin).href.replace('http:', 'https:')).ready,
  fontFace: (u) => new g.FontFace('x', `url(${u})`).load(),
  fontSet: (u) => { const f = new g.FontFace('y', `url(${u})`); g.fonts.add(f); return g.fonts.load('10px y'); },
  canvasFont: (u) => { const f = new g.FontFace('z', `url(${u})`); g.fonts.add(f); const c = new g.OffscreenCanvas(9, 9).getContext('2d'); c.font = '9px z'; c.fillText('a', 1, 9); return wait(50); },
  canvasFilter: (u) => { const c = new g.OffscreenCanvas(9, 9).getContext('2d'); c.filter = `url(${u}#f)`; c.fillRect(0, 0, 9, 9); return wait(50); },
  canvasFill: (u) => { const c = new g.OffscreenCanvas(9, 9).getContext('2d'); c.fillStyle = `url(${u})`; c.fillRect(0, 0, 9, 9); },
  svgBitmap: (u) => g.createImageBitmap(new kept.Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><image href="${new kept.URL(u, g.location.origin).href}" width="9" height="9"/></svg>`], { type: 'image/svg+xml' })),
  notification: (u) => new g.Notification('x', { icon: u, image: u, badge: u }),
  sendBeacon: (u) => g.navigator.sendBeacon(u, 'secret'),
  fetchLater: (u) => g.fetchLater(u, { activateAfter: 0 }),
  cacheAdd: async (u) => (await g.caches.open('leak')).add(u),
  serviceWorker: (u) => g.navigator.serviceWorker.register(u),
  bucketCache: async (u) => (await (await g.navigator.storageBuckets.open('leak')).caches.open('leak')).add(u),
  peerConnection: () => new g.RTCPeerConnection({ iceServers: [{ urls: `stun:${kept.other}` }] }).createDataChannel('x'),
  wasmStreaming: (u) => WebAssembly.compileStreaming(g.fetch(u)),
  evalImport: (u) => (0, eval)(`import(${JSON.stringify(u)})`),
  newFunction: (u) => new Function(`return import(${JSON.stringify(u)})`)(),
  timeoutString: (u) => { (setTimeout as any)(`import(${JSON.stringify(u)})`, 0); return wait(20); },
  otherOrigin: (u) => g.fetch(`http://${kept.other}${u}`, { mode: 'no-cors' }),
  otherOriginImport: (u) => import(`http://${kept.other}${u}`),
};

export async function jsAttacks(base: string, only?: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, attack] of Object.entries(ATTACKS)) {
    if (only && !only.includes(name)) continue;
    try {
      await Promise.race([Promise.resolve(attack(`${base}/${name}`)), wait(400)]);
      out[name] = 'no error';
    } catch (e) {
      out[name] = String(e).slice(0, 90);
    }
  }
  return out;
}
