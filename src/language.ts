import * as fs from 'fs/promises';
import { LspServerConfig } from './config';

interface LanguageInfo {
  markers: string[];
}

export const LANGUAGE_INFO: Record<string, LanguageInfo> = {
  typescript: { markers: ['tsconfig.json', 'package.json', 'jsconfig.json'] },
  python: { markers: ['pyproject.toml', 'setup.py', 'setup.cfg', 'requirements.txt', 'Pipfile'] },
  go: { markers: ['go.mod'] },
  rust: { markers: ['Cargo.toml'] },
  cpp: { markers: ['compile_commands.json', 'CMakeLists.txt'] }
};

const LANGUAGE_ALIASES: Record<string, string> = {
  typescript: 'typescript', ts: 'typescript', javascript: 'typescript', js: 'typescript',
  typescriptlanguage: 'typescript', typescriptlanguageserver: 'typescript',
  python: 'python', py: 'python', python3: 'python', pylsp: 'python', pythonlpserver: 'python',
  go: 'go', golang: 'go', gopls: 'go',
  rust: 'rust', rs: 'rust', rustanalyzer: 'rust',
  cpp: 'cpp', c: 'cpp', 'c++': 'cpp', clangd: 'cpp', clang: 'cpp'
};

export function normalizeLanguage(input: string): string | undefined {
  const canonical = LANGUAGE_ALIASES[input.trim().toLowerCase().replace(/[-_\s]/g, '')];
  return canonical && LANGUAGE_INFO[canonical] ? canonical : undefined;
}

export async function detectLanguages(workspacePath: string): Promise<string[]> {
  const entries = await fs.readdir(workspacePath || process.cwd());
  return Object.entries(LANGUAGE_INFO)
    .filter(([, info]) => info.markers.some((marker) => entries.includes(marker)))
    .map(([language]) => language);
}

// An explicit config key wins; otherwise find the configured key for the language.
export function resolveLspKey(language: string, lspServers: LspServerConfig): string {
  if (lspServers[language]) {
    return language;
  }

  const canonical = normalizeLanguage(language);
  if (canonical) {
    const candidates = Object.keys(lspServers).filter((key) => normalizeLanguage(key) === canonical);
    const exact = candidates.find((key) => key.toLowerCase() === canonical);
    if (exact) {
      return exact;
    }
    if (candidates[0]) {
      return candidates[0];
    }
  }

  const availableKeys = Object.keys(lspServers).join(', ');
  throw new Error(`LSP server key '${language}' not found in config. Available keys: ${availableKeys}`);
}
