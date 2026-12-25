import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as yaml from 'js-yaml';
import * as winston from 'winston';
import { detectLanguages, resolveLspKey } from '../language';
import { createConfig } from '../config';
import { HandlerRegistry } from '../mcp/handlers';
import { Client } from '../lsp/interfaces';
import { LSPClient } from '../lsp/client';

describe('Language detection', () => {
  const dir = path.join(__dirname, 'temp-language-workspace');
  const configFile = path.join(__dirname, 'temp-language-servers.yaml');
  const servers = {
    typescript: 'typescript-language-server --stdio',
    go: 'gopls',
    pylsp: 'pylsp'
  };

  beforeEach(async () => {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(configFile, yaml.dump(servers));
  });

  afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
    await fs.unlink(configFile).catch(() => {});
  });

  it('detects a language from workspace marker files', async () => {
    await fs.writeFile(path.join(dir, 'go.mod'), 'module example.com/x\n');
    expect(await detectLanguages(dir)).toEqual(['go']);
  });

  it('detects every language present in the workspace', async () => {
    await fs.writeFile(path.join(dir, 'go.mod'), '');
    await fs.writeFile(path.join(dir, 'Cargo.toml'), '');
    expect(await detectLanguages(dir)).toEqual(['go', 'rust']);
  });

  it('returns no languages for an empty workspace', async () => {
    expect(await detectLanguages(dir)).toEqual([]);
  });

  it('resolves a language name to its configured key', () => {
    expect(resolveLspKey('typescript', servers)).toBe('typescript');
    expect(resolveLspKey('python', servers)).toBe('pylsp');
    expect(resolveLspKey('ts', servers)).toBe('typescript');
  });

  it('accepts an explicit config key as-is', () => {
    expect(resolveLspKey('ts', { ts: 'typescript-language-server --stdio' })).toBe('ts');
  });

  it('throws for an unknown language', () => {
    expect(() => resolveLspKey('cobol', servers)).toThrow("LSP server key 'cobol' not found in config");
  });

  it('auto-detects the language when no LSP key is given', async () => {
    await fs.writeFile(path.join(dir, 'go.mod'), '');
    const config = await createConfig(configFile, '', dir, false);
    expect(config.lspKey).toBe('go');
    expect(config.lspCommand).toBe('gopls');
    expect(config.lspServers).toEqual(servers);
  });

  it('treats --lsp auto as auto-detection', async () => {
    await fs.writeFile(path.join(dir, 'pyproject.toml'), '');
    const config = await createConfig(configFile, 'auto', dir, false);
    expect(config.lspKey).toBe('pylsp');
  });

  it('fails auto-detection when the workspace has no recognizable language', async () => {
    await expect(createConfig(configFile, '', dir, false)).rejects.toThrow('Could not detect a language');
  });

  it('fails auto-detection when several configured languages are present', async () => {
    await fs.writeFile(path.join(dir, 'go.mod'), '');
    await fs.writeFile(path.join(dir, 'tsconfig.json'), '{}');
    await expect(createConfig(configFile, '', dir, false)).rejects.toThrow('Multiple languages detected');
  });

  it('ignores detected languages that have no server configured', async () => {
    await fs.writeFile(path.join(dir, 'go.mod'), '');
    await fs.writeFile(path.join(dir, 'Cargo.toml'), '');
    const config = await createConfig(configFile, '', dir, false);
    expect(config.lspKey).toBe('go');
  });
});

describe('lsp_switch_language handler', () => {
  const handlers = (switcher?: (language: string) => Promise<Record<string, unknown>>) =>
    new HandlerRegistry({} as Client, switcher);

  it('switches language and returns the new server info', async () => {
    const calls: string[] = [];
    const registry = handlers(async (language) => {
      calls.push(language);
      return { language, lspKey: 'pylsp', lspCommand: 'pylsp', workspace: '/w' };
    });

    const result = await registry.handleSwitchLanguage({ language: 'python' });

    expect(calls).toEqual(['python']);
    expect(JSON.parse(result).lspKey).toBe('pylsp');
  });

  it('requires a language', async () => {
    await expect(handlers().handleSwitchLanguage({})).rejects.toThrow('language is required');
  });
});

describe('LSPClient.restart', () => {
  const logger = winston.createLogger({ silent: true });

  it('swaps to a new language server and keeps serving requests', async () => {
    const client = new LSPClient({ timeout: 10000, verbose: false }, logger);
    const cwd = process.cwd();

    try {
      await client.start('node mock-lsp-server.js', cwd);
      await client.restart('node mock-lsp-server.js', cwd);
      expect(await client.getWorkspaceSymbols('anything')).toEqual([]);
    } finally {
      await client.stop();
    }
  });
});
