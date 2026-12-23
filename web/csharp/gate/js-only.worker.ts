/// <reference lib="webworker" />
/** The plain JavaScript attacker without .NET: tests the policy and the seal, also in browsers where .NET does not start. */
import { sealScope } from '../worker/seal';
import { jsAttacks } from './js-attacks';

self.onmessage = async (e: MessageEvent<{ port: MessagePort; gate?: { scope: boolean } }>) => {
  const { port } = e.data;
  port.onmessage = async (m) => port.postMessage({ type: 'ran', js: await jsAttacks(m.data.js, m.data.only) });
  const left = e.data.gate?.scope ? sealScope(self) : [];
  port.postMessage(left.length ? { type: 'failed', error: left.join(',') } : { type: 'ready' });
};
