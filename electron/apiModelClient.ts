import type { ApiModelConfig, ApiModelProvider } from './types';
import {
  cleanGeneratedCommitOutput,
  COMMIT_SKILL,
  type CommitGenerationContext,
  type CommitStyleMode,
} from '../src/skills/commitSkill';
import {
  generateCommitWithApiModel as generateCommitRaw,
  maskApiKey,
  maskApiModelConfigForLog,
  redactSecretsFromText,
  testApiModelConnection,
} from '../src/apiModelClient.mjs';

export { maskApiKey, maskApiModelConfigForLog, redactSecretsFromText, testApiModelConnection };

export interface ApiModelGenerateResult {
  message: string;
  modelId: string;
  provider: ApiModelProvider;
  durationMs: number;
}

export async function generateCommitWithApiModel(
  config: ApiModelConfig,
  input: {
    context: CommitGenerationContext;
    styleMode: CommitStyleMode;
    extraSkillRules?: string;
  }
): Promise<ApiModelGenerateResult> {
  const result = await generateCommitRaw(config, {
    context: input.context,
    styleMode: input.styleMode,
    extraSkillRules: input.extraSkillRules,
    skillPrompt: COMMIT_SKILL.prompt,
  });

  const cleaned = cleanGeneratedCommitOutput(result.message);
  if (!cleaned) {
    throw new Error(`Model "${config.modelId}" returned an empty commit message`);
  }

  return {
    message: cleaned,
    modelId: result.modelId,
    provider: result.provider,
    durationMs: result.durationMs,
  };
}
