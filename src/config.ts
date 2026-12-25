import * as fs from 'fs/promises';
import * as yaml from 'js-yaml';
import { detectLanguages, resolveLspKey } from './language';

export interface LspServerConfig {
  [key: string]: string;
}

export interface AppConfig {
  lspKey: string;
  lspCommand: string;
  lspServers: LspServerConfig;
  workspacePath: string;
  verbose: boolean;
  timeout: number;
}

export async function createConfig(configFilePath: string, lspKey: string, workspacePath: string, verbose: boolean): Promise<AppConfig> {
  const lspServers = await loadLspConfig(configFilePath);
  const key = lspKey && lspKey !== 'auto'
    ? resolveLspKey(lspKey, lspServers)
    : await detectLspKey(lspServers, workspacePath);
  const lspCommand = lspServers[key];

  if (!lspCommand) {
    const availableKeys = Object.keys(lspServers).join(', ');
    throw new Error(`LSP server key '${key}' not found in config. Available keys: ${availableKeys}`);
  }

  const config: AppConfig = {
    lspKey: key,
    lspCommand,
    lspServers,
    workspacePath,
    verbose,
    timeout: 30000, // 30 seconds in milliseconds
  };

  await validateConfig(config);
  return config;
}

async function detectLspKey(lspServers: LspServerConfig, workspacePath: string): Promise<string> {
  const workspace = workspacePath || process.cwd();
  const availableKeys = Object.keys(lspServers).join(', ');
  const usable = (await detectLanguages(workspace)).filter((language) => {
    try {
      resolveLspKey(language, lspServers);
      return true;
    } catch {
      return false;
    }
  });

  if (usable.length === 0) {
    throw new Error(`Could not detect a language for workspace '${workspace}'. Pass --lsp <key>. Available keys: ${availableKeys}`);
  }
  if (usable.length > 1) {
    throw new Error(`Multiple languages detected in workspace '${workspace}': ${usable.join(', ')}. Pass --lsp <key>. Available keys: ${availableKeys}`);
  }

  return resolveLspKey(usable[0]!, lspServers);
}

export async function loadLspConfig(configFilePath: string): Promise<LspServerConfig> {
  try {
    const configData = await fs.readFile(configFilePath, 'utf8');
    const config = yaml.load(configData) as LspServerConfig;
    
    if (!config || typeof config !== 'object') {
      throw new Error('Config file must contain a YAML object');
    }
    
    return config;
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Failed to load config file '${configFilePath}': ${error.message}`);
    }
    throw error;
  }
}

async function validateConfig(config: AppConfig): Promise<void> {
  if (!config.lspCommand) {
    throw new Error('LSP command cannot be empty');
  }

  if (!config.workspacePath) {
    config.workspacePath = process.cwd();
  }

  try {
    await fs.access(config.workspacePath);
  } catch (error) {
    throw new Error(`Workspace path does not exist: ${config.workspacePath}`);
  }
}