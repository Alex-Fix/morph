export function inlineScriptHashes(html: string): string[];
export function inlineHandlers(html: string): string[];
export function buildCsp(scriptHashes: string[]): string;
export function buildSandboxCsp(): string;
export const OTHER_HEADERS: [string, string][];
export function nginxSnippet(csp: string): string;
export function headersFile(csp: string, sandboxWorkers?: string[]): string;
