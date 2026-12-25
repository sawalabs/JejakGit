import type { ApiModelConfig, ApiModelProvider } from '../electron/types';
import type { CommitGenerationContext, CommitStyleMode } from './skills/commitSkill';

export interface ApiCommitPromptInput {
  context: CommitGenerationContext;
  styleMode?: CommitStyleMode;
  extraSkillRules?: string;
  skillPrompt?: string;
}

export function maskApiKey(key?: string): string;
export function redactSecretsFromText(text: string, extraSecrets?: string[]): string;
export function maskApiModelConfigForLog(config: ApiModelConfig): string;
export function stripReasoningAndFences(rawText: string): string;
export function testApiModelConnection(
  config: ApiModelConfig,
  options?: { timeoutMs?: number }
): Promise<{ models: string[]; latencyMs: number }>;
export function generateCommitWithApiModel(
  config: ApiModelConfig,
  input: ApiCommitPromptInput,
  options?: { timeoutMs?: number }
): Promise<{
  message: string;
  modelId: string;
  provider: ApiModelProvider;
  durationMs: number;
}>;
