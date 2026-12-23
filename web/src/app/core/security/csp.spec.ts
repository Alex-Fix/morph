import { beforeAll, describe, expect, it } from 'vitest';
import * as csp from '../../../../scripts/csp-lib.mjs';

describe('csp-lib', () => {
  it('hashes inline scripts, skips external files and data blocks', () => {
    const html = `<script>var a=1</script><script src="x.js"></script><script type="module">import 'x'</script>
      <script type="application/ld+json">{"a":1}</script><script type="text/javascript">b()</script>`;
    const h = csp.inlineScriptHashes(html);
    expect(h).toHaveLength(3);
    expect(h.every((x: string) => /^'sha256-[A-Za-z0-9+/]+={0,2}'$/.test(x))).toBe(true);
  });
  it('uses the sha256 of the exact script text', () => {
    // sha256("alert(1)") in base64
    expect(csp.inlineScriptHashes('<script>alert(1)</script>')).toEqual(["'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='"]);
  });
  it('does not mistake data-src or data-type for src or type', () => {
    expect(csp.inlineScriptHashes('<script data-src="a">x()</script>')).toHaveLength(1);
    expect(csp.inlineScriptHashes('<script data-type="application/json">x()</script>')).toHaveLength(1);
    expect(csp.inlineScriptHashes('<script src="a.js"></script>')).toHaveLength(0);
  });
  it('puts nothing in the nginx snippet that needs escaping inside double quotes', () => {
    expect(csp.buildCsp(["'sha256-a+b/c='"])).not.toMatch(/["$\\]/);
  });
  it('finds inline event handlers, which a hash cannot allow', () => {
    expect(csp.inlineHandlers('<a href="x" onclick="go()">x</a><link onload="y()">')).toEqual(['onclick', 'onload']);
    expect(csp.inlineHandlers('<p data-online="1">ok</p>')).toEqual([]);
  });
  it('builds a policy that blocks everything not listed', () => {
    const p = csp.buildCsp(["'sha256-abc='"]);
    expect(p).toContain("default-src 'none'");
    expect(p).toContain("script-src 'self' 'wasm-unsafe-eval' 'sha256-abc='");
    expect(p).toContain("frame-ancestors 'none'");
    expect(p).toContain("object-src 'none'");
    expect(p).not.toContain("'unsafe-eval'");
    expect(p).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(p).not.toMatch(/https?:\/\//);
  });
  it('gives sandbox workers a policy without any address', () => {
    // web/csharp/worker/seal.ts compares the policy it runs under with exactly these directives.
    expect(csp.buildSandboxCsp()).toBe("default-src 'none'; script-src 'wasm-unsafe-eval'");
  });
  it('writes nginx and _headers output with every header', () => {
    const p = csp.buildCsp([]);
    const nginx = csp.nginxSnippet(p);
    const hdr = csp.headersFile(p);
    for (const [k] of csp.OTHER_HEADERS) {
      expect(nginx).toContain(`add_header ${k} `);
      expect(hdr).toContain(`  ${k}: `);
    }
    expect(nginx).toContain('add_header Content-Security-Policy "');
    expect(nginx.split('\n').filter((l: string) => l.startsWith('add_header')).every((l: string) => l.endsWith('always;'))).toBe(true);
  });
});

describe('the app source stays CSP-friendly', () => {
  type Fs = { readFileSync(p: string, enc: string): string };
  let fs: Fs;
  beforeAll(async () => {
    const name = 'node:fs';
    fs = (await import(/* @vite-ignore */ name)) as Fs;
  });
  it('index.html has no inline handlers and its only inline script is the theme bootstrap', () => {
    const html = fs.readFileSync('src/index.html', 'utf8');
    expect(csp.inlineHandlers(html)).toEqual([]);
    expect(csp.inlineScriptHashes(html)).toHaveLength(1);
  });
});
