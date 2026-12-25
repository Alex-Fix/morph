import { melody } from './synth.js';
import { toMusicXml } from './export.js';

const violations = [];
document.addEventListener('securitypolicyviolation', (e) => violations.push(`${e.violatedDirective} ${String(e.blockedURI).slice(0, 30)}`));
window.run = () => new Promise((res, rej) => { const w = new Worker('/out/worker.js', { type: 'module' }); w.onmessage = (e) => res(e.data); w.onerror = (e) => rej(new Error(e.message || 'worker failed')); w.postMessage(0); });
window.violations = violations;
window.xml = toMusicXml(melody(1, { seconds: 12 }), 120);
