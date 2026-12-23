// The page side: fetches the engine files once and hands them to the workers. The gate drives it through window.gate.
const engines = {};
const loadEngine = (name) =>
  (engines[name] ??= (async () => {
    const list = await (await fetch(`/csharp/${name}/files.json`)).json();
    return Object.fromEntries(await Promise.all(list.map(async (f) => [f.name, await (await fetch(`/csharp/${name}/${f.name}`, { integrity: f.integrity })).arrayBuffer()])));
  })());

async function start(script, engine, extra = {}) {
  const files = await loadEngine(engine);
  const worker = new Worker(script, { type: 'module' });
  const { port1: port, port2 } = new MessageChannel();
  const outside = []; // what arrives past the private port; a real page ignores it
  worker.onmessage = (e) => outside.push(`message: ${e.data}`);
  worker.onerror = (e) => { outside.push(`error: ${e.message}`); e.preventDefault(); };
  const next = (ms) => new Promise((resolve) => {
    const output = [];
    const timer = setTimeout(() => resolve({ type: 'timeout', output: output.join('') }), ms);
    port.onmessage = (e) => {
      if (e.data?.type === 'output') return void output.push(e.data.text);
      clearTimeout(timer);
      resolve({ ...e.data, output: output.join('') });
    };
  });
  const ready = next(240_000);
  worker.postMessage({ files, port: port2, ...extra }, [port2]);
  return { worker, outside, ready: await ready, ask: (msg, ms = 60_000) => { const answer = next(ms); port.postMessage(msg); return answer; } };
}

let compiler;
window.gate = {
  async startCompiler(attack) {
    compiler?.worker.terminate();
    compiler = await start(attack ? '/csharp/compile-attack.worker.js' : '/csharp/compile.worker.js', attack ? 'compiler-attack' : 'compiler', { interop: attack });
    return compiler.ready;
  },
  compile: (source) => compiler.ask({ source }, 240_000),
  preload: loadEngine,
  /** A fresh worker, one message, and the worker is ended after `settle` ms. */
  async run({ script, engine, gate, message, settle = 150, timeout = 60_000 }) {
    const t0 = performance.now();
    const w = await start(script, engine, { gate });
    const bootMs = performance.now() - t0;
    if (w.ready.type !== 'ready') { w.worker.terminate(); return { ready: w.ready, answer: null, outside: w.outside }; }
    const answer = message ? await w.ask(message, timeout) : null;
    await new Promise((r) => setTimeout(r, settle));
    w.worker.terminate();
    if (answer?.files) answer.texts = answer.files.map((f) => `${f.name}=${new TextDecoder().decode(f.data)}`);
    return { ready: w.ready, answer, outside: w.outside, bootMs, ms: performance.now() - t0 };
  },
  async stored() {
    const names = [...(await caches.keys()), ...(await indexedDB.databases()).map((d) => d.name)];
    const dir = await navigator.storage.getDirectory();
    for await (const n of dir.keys()) names.push(n);
    for (const b of (await navigator.storageBuckets?.keys()) ?? []) names.push(`bucket ${b}`);
    return names;
  },
};
