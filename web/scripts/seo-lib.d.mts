export interface SeoTool { id: string; name: string; group: string; description: string; ready: boolean }
export const SITE_NAME: string;
export const HOME_TITLE: string;
export const HOME_DESCRIPTION: string;
export const PRIVACY_TITLE: string;
export const PRIVACY_DESCRIPTION: string;
export const SHORTCUTS_TITLE: string;
export const SHORTCUTS_DESCRIPTION: string;
export const LICENCES_TITLE: string;
export const LICENCES_DESCRIPTION: string;
export const OFFLINE_TITLE: string;
export const OFFLINE_DESCRIPTION: string;
export const GUIDE_TITLE: string;
export const GUIDE_DESCRIPTION: string;
export const FEEDBACK_TITLE: string;
export const FEEDBACK_DESCRIPTION: string;
export function parseTools(source: string): SeoTool[];
export function seoTitle(name: string): string;
export function seoDescription(description: string): string;
export const CATEGORIES: Readonly<Record<string, string>>;
export function category(group: string): string;
export function esc(s: string): string;
export function absolute(site: string | undefined, path: string): string | null;
export function jsonLdHome(tools: SeoTool[], site?: string, lang?: string, description?: string): Record<string, unknown>;
export function jsonLdTool(tool: SeoTool, site?: string, lang?: string, description?: string): Record<string, unknown>;
export interface SeoLangData {
  htmlLang: string; ogLocale: string; titleSuffix: string; tail: string;
  pages: Record<string, { title: string; description: string }>;
  ui: { allTools: string; privacy: string; runs: string; tools: string };
  tools: Record<string, { name: string; description: string }>;
}
export function renderPage(template: string, page: { kind: 'home' | 'tool' | 'privacy' | 'feedback' | 'guide' | 'offline' | 'shortcuts' | 'licences'; tool?: SeoTool; tools: SeoTool[]; site?: string; lang?: { code: string; data: SeoLangData }; langs?: string[] }): string;
export function sitemapXml(tools: SeoTool[], site: string | undefined, langs?: string[]): string | null;
export function countToolLines(source: string): number;
export function robotsTxt(site?: string): string;
export function llmsTxt(tools: SeoTool[], site?: string): string;
export function llmsFullTxt(tools: SeoTool[], site?: string): string;
export function notFoundHtml(): string;
