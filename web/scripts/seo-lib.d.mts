export interface SeoTool { id: string; name: string; group: string; description: string; ready: boolean }
export const SITE_NAME: string;
export const HOME_TITLE: string;
export const HOME_DESCRIPTION: string;
export const PRIVACY_TITLE: string;
export const PRIVACY_DESCRIPTION: string;
<<<<<<< HEAD
export const GUIDE_TITLE: string;
export const GUIDE_DESCRIPTION: string;
=======
>>>>>>> origin/main
export const FEEDBACK_TITLE: string;
export const FEEDBACK_DESCRIPTION: string;
export function parseTools(source: string): SeoTool[];
export function seoTitle(name: string): string;
export function seoDescription(description: string): string;
export function category(group: string): string;
export function esc(s: string): string;
export function absolute(site: string | undefined, path: string): string | null;
export function jsonLdHome(tools: SeoTool[], site?: string): Record<string, unknown>;
export function jsonLdTool(tool: SeoTool, site?: string): Record<string, unknown>;
<<<<<<< HEAD
export function renderPage(template: string, page: { kind: 'home' | 'tool' | 'privacy' | 'feedback' | 'guide'; tool?: SeoTool; tools: SeoTool[]; site?: string }): string;
=======
export function renderPage(template: string, page: { kind: 'home' | 'tool' | 'privacy' | 'feedback'; tool?: SeoTool; tools: SeoTool[]; site?: string }): string;
>>>>>>> origin/main
export function sitemapXml(tools: SeoTool[], site: string | undefined): string | null;
export function countToolLines(source: string): number;
export function robotsTxt(site?: string): string;
export function llmsTxt(tools: SeoTool[], site?: string): string;
export function llmsFullTxt(tools: SeoTool[], site?: string): string;
export function notFoundHtml(): string;
