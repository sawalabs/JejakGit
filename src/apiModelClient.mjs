const DEFAULT_TIMEOUT_MS = 20000;

const DEFAULT_FALLBACK_SKILL_PROMPT = `You are a senior software engineer writing a high-signal Git commit message for staged/working changes.
Return ONLY the plain commit message text (no markdown code fences, no surrounding quotes, no commentary).
Use Conventional Commits format when style is conventional: <type>(<optional-scope>): <imperative subject under 72 chars>.
When detailed, add a blank line followed by concise bullet points explaining the key changes.`;

export function maskApiKey(key) {
  const raw = String(key || '').trim();
  if (!raw) return '';
  if (raw.length <= 8) return '*'.repeat(raw.length);
  return `${raw.slice(0, 4)}...${raw.slice(-4)}`;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactSecretsFromText(text, extraSecrets = []) {
  let out = String(text || '');
  if (!out) return out;
  for (const secret of extraSecrets) {
    const clean = String(secret || '').trim();
    if (clean.length >= 4) {
      out = out.replace(new RegExp(escapeRegExp(clean), 'g'), '[REDACTED]');
    }
  }
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]');
  out = out.replace(/(x-api-key["':\s=]+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]');
  out = out.replace(/(x-goog-api-key["':\s=]+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]');
  out = out.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]');
  out = out.replace(/\bsk-[A-Za-z0-9_-]{10,}\b/g, 'sk-[REDACTED]');
  out = out.replace(/\bAIza[0-9A-Za-z_-]{16,}\b/g, 'AIza[REDACTED]');
  return out;
}

export function maskApiModelConfigForLog(config) {
  const provider = config?.provider || 'openai-compatible';
  const name = config?.name || 'API Model';
  const model = config?.modelId || '(auto)';
  const safeUrl = redactSecretsFromText(config?.baseUrl || '(default)');
  const headerKeys = Object.keys(config?.customHeaders || {});
  const hdrNote = headerKeys.length > 0 ? ` [headers: ${headerKeys.join(', ')}]` : '';
  return `api(${provider}) "${name}" model=${model} -> ${safeUrl}${hdrNote}`;
}

function collectSecrets(config) {
  const secrets = [];
  if (config?.apiKey) secrets.push(config.apiKey);
  if (config?.customHeaders && typeof config.customHeaders === 'object') {
    for (const val of Object.values(config.customHeaders)) {
      if (typeof val === 'string' && val.trim()) secrets.push(val);
    }
  }
  return secrets;
}

function resolveValidatedBaseUrl(provider, rawUrl) {
  const defaults = {
    'openai-compatible': 'https://api.openai.com/v1',
    gemini: 'https://generativelanguage.googleapis.com',
    anthropic: 'https://api.anthropic.com',
  };
  const candidate = String(rawUrl || '').trim() || defaults[provider] || defaults['openai-compatible'];
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Invalid Base URL: "${redactSecretsFromText(candidate)}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Base URL must use http:// or https://');
  }
  const clean = candidate.replace(/\/+$/, '');
  return { clean, parsed };
}

function getOpenAiUrls(rawUrl) {
  const { clean, parsed } = resolveValidatedBaseUrl('openai-compatible', rawUrl);
  if (/\/chat\/completions$/i.test(clean)) {
    const base = clean.replace(/\/chat\/completions$/i, '');
    return {
      modelsUrl: `${base}/models`,
      chatUrl: clean,
    };
  }
  const hasPath = parsed.pathname && parsed.pathname !== '/';
  const apiRoot = hasPath ? clean : `${clean}/v1`;
  return {
    modelsUrl: `${apiRoot}/models`,
    chatUrl: `${apiRoot}/chat/completions`,
  };
}

function getGeminiUrls(rawUrl, modelId) {
  const { clean } = resolveValidatedBaseUrl('gemini', rawUrl);
  const root = clean.replace(/\/v1beta(\/models)?$/i, '').replace(/\/v1(\/models)?$/i, '');
  const cleanModel = String(modelId || '').trim().replace(/^models\//, '');
  return {
    modelsUrl: `${root}/v1beta/models`,
    generateUrl: cleanModel
      ? `${root}/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`
      : '',
  };
}

function getAnthropicUrls(rawUrl) {
  const { clean } = resolveValidatedBaseUrl('anthropic', rawUrl);
  const root = clean.replace(/\/v1\/messages$/i, '').replace(/\/v1$/i, '');
  return {
    modelsUrl: `${root}/v1/models`,
    messagesUrl: `${root}/v1/messages`,
  };
}

function buildCustomHeaders(config) {
  const out = {};
  if (config?.customHeaders && typeof config.customHeaders === 'object') {
    for (const [k, v] of Object.entries(config.customHeaders)) {
      const key = String(k || '').trim();
      if (!key || typeof v !== 'string') continue;
      out[key] = v;
    }
  }
  return out;
}

async function fetchJsonWithTimeout(url, init, secrets, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    const rawText = await res.text();
    let parsed = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const apiMsg =
        parsed?.error?.message ||
        (typeof parsed?.error === 'string' ? parsed.error : '') ||
        parsed?.message ||
        rawText.slice(0, 320) ||
        res.statusText;
      const safeErr = redactSecretsFromText(String(apiMsg).trim(), secrets);
      throw new Error(`HTTP ${res.status}: ${safeErr || 'Request failed'}`);
    }
    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`API request timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(redactSecretsFromText(msg, secrets));
  } finally {
    clearTimeout(timer);
  }
}

export function stripReasoningAndFences(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return '';
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenceMatch = text.match(/^```(?:[a-zA-Z0-9_-]+)?\s*\n([\s\S]*?)\n```$/);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  } else {
    text = text.replace(/^```(?:[a-zA-Z0-9_-]+)?\s*/i, '').replace(/```$/i, '').trim();
  }
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith("'") && text.endsWith("'"))
  ) {
    text = text.slice(1, -1).trim();
  }
  return text.replace(/\r\n/g, '\n').trim();
}

export function buildCommitPromptMessages(input) {
  const {
    context,
    styleMode = 'conventional',
    extraSkillRules = '',
    skillPrompt = DEFAULT_FALLBACK_SKILL_PROMPT,
  } = input || {};

  const extra = String(extraSkillRules || '').trim()
    ? `\n\nADDITIONAL USER RULES:\n${String(extraSkillRules).trim()}`
    : '';
  const systemPrompt = `${String(skillPrompt || DEFAULT_FALLBACK_SKILL_PROMPT).trim()}${extra}`;

  const files = Array.isArray(context?.files) ? context.files : [];
  const fileLines =
    files.length > 0
      ? files
          .slice(0, 80)
          .map((f) => `- [${f.status || 'M'}] ${f.path}`)
          .join('\n')
      : '(no file list)';

  const recentCommits = Array.isArray(context?.recentCommits) ? context.recentCommits : [];
  const recentLines =
    recentCommits.length > 0
      ? recentCommits
          .slice(0, 6)
          .map((c) => `- ${c}`)
          .join('\n')
      : '(none)';

  const rawDiff = String(context?.diffText || '').trim();
  const maxDiffChars = 24000;
  const diffText =
    rawDiff.length > maxDiffChars
      ? `${rawDiff.slice(0, maxDiffChars)}\n... [diff truncated]`
      : rawDiff || '(no text diff available)';

  const styleHint =
    styleMode === 'concise'
      ? 'Return a single-line Conventional Commit subject (<= 72 characters, no body).'
      : styleMode === 'detailed'
      ? 'Return a Conventional Commit subject line followed by a blank line and 2-5 concise bullet points summarizing the changes.'
      : 'Return a Conventional Commit subject line, plus a brief body only if multiple distinct changes need clarification.';

  const userPrompt = [
    `Style Requirement: ${styleMode} — ${styleHint}`,
    `Branch: ${context?.branchName || '(detached)'}`,
    `Change Scope: ${context?.source === 'staged' ? 'Staged changes' : 'Working directory changes'}`,
    '',
    'Recent Commits (for style/scope context):',
    recentLines,
    '',
    `Changed Files (${files.length}):`,
    fileLines,
    '',
    'Git Diff:',
    diffText,
  ].join('\n');

  return { systemPrompt, userPrompt };
}

export async function testApiModelConnection(config, options = {}) {
  const started = Date.now();
  const provider = config?.provider || 'openai-compatible';
  const secrets = collectSecrets(config);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const extraHeaders = buildCustomHeaders(config);

  if (provider === 'gemini') {
    const apiKey = String(config?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('Gemini API key is required');
    }
    const { modelsUrl } = getGeminiUrls(config?.baseUrl, config?.modelId);
    const data = await fetchJsonWithTimeout(
      modelsUrl,
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
          ...extraHeaders,
        },
      },
      secrets,
      timeoutMs
    );
    const rawList = Array.isArray(data?.models) ? data.models : [];
    const models = rawList
      .filter((m) => {
        if (!Array.isArray(m?.supportedGenerationMethods)) return true;
        return m.supportedGenerationMethods.includes('generateContent');
      })
      .map((m) => String(m?.name || '').replace(/^models\//, ''))
      .filter(Boolean);
    return {
      models: Array.from(new Set(models)),
      latencyMs: Date.now() - started,
    };
  }

  if (provider === 'anthropic') {
    const apiKey = String(config?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('Anthropic API key is required');
    }
    const { modelsUrl, messagesUrl } = getAnthropicUrls(config?.baseUrl);
    const headers = {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      ...extraHeaders,
    };
    try {
      const data = await fetchJsonWithTimeout(
        modelsUrl,
        { method: 'GET', headers },
        secrets,
        timeoutMs
      );
      const rawList = Array.isArray(data?.data) ? data.data : [];
      const models = rawList.map((m) => String(m?.id || '')).filter(Boolean);
      return {
        models: Array.from(new Set(models)),
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.startsWith('HTTP 404')) throw err;
      const probeModel = String(config?.modelId || '').trim() || 'claude-3-5-haiku-latest';
      await fetchJsonWithTimeout(
        messagesUrl,
        {
          method: 'POST',
          headers: {
            ...headers,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: probeModel,
            max_tokens: 8,
            messages: [{ role: 'user', content: 'Reply with OK' }],
          }),
        },
        secrets,
        timeoutMs
      );
      return {
        models: [probeModel],
        latencyMs: Date.now() - started,
      };
    }
  }

  // OpenAI-compatible (OpenAI, Ollama, LM Studio, OpenRouter, Groq, DeepSeek, etc.)
  const { modelsUrl } = getOpenAiUrls(config?.baseUrl);
  const headers = { ...extraHeaders };
  const apiKey = String(config?.apiKey || '').trim();
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  const data = await fetchJsonWithTimeout(
    modelsUrl,
    { method: 'GET', headers },
    secrets,
    timeoutMs
  );
  const openAiList = Array.isArray(data?.data)
    ? data.data.map((m) => String(m?.id || ''))
    : Array.isArray(data?.models)
    ? data.models.map((m) => String(m?.id || m?.name || ''))
    : [];
  const models = Array.from(new Set(openAiList.filter(Boolean)));
  return {
    models,
    latencyMs: Date.now() - started,
  };
}

export async function generateCommitWithApiModel(config, input, options = {}) {
  const started = Date.now();
  const provider = config?.provider || 'openai-compatible';
  const modelId = String(config?.modelId || '').trim();
  if (!modelId) {
    throw new Error(`Model ID is required for "${config?.name || 'API Model'}"`);
  }

  const secrets = collectSecrets(config);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const extraHeaders = buildCustomHeaders(config);
  const temperature =
    typeof config?.temperature === 'number' && Number.isFinite(config.temperature)
      ? config.temperature
      : 0.2;
  const maxTokens =
    typeof config?.maxTokens === 'number' && Number.isFinite(config.maxTokens)
      ? config.maxTokens
      : 512;

  const { systemPrompt, userPrompt } = buildCommitPromptMessages(input);
  let rawOutput = '';

  if (provider === 'gemini') {
    const apiKey = String(config?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('Gemini API key is required');
    }
    const { generateUrl } = getGeminiUrls(config?.baseUrl, modelId);
    const data = await fetchJsonWithTimeout(
      generateUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          ...extraHeaders,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens,
          },
        }),
      },
      secrets,
      timeoutMs
    );
    const parts = Array.isArray(data?.candidates?.[0]?.content?.parts)
      ? data.candidates[0].content.parts
      : [];
    rawOutput = parts
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n');
  } else if (provider === 'anthropic') {
    const apiKey = String(config?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('Anthropic API key is required');
    }
    const { messagesUrl } = getAnthropicUrls(config?.baseUrl);
    const data = await fetchJsonWithTimeout(
      messagesUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          ...extraHeaders,
        },
        body: JSON.stringify({
          model: modelId,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
          temperature,
          max_tokens: maxTokens,
        }),
      },
      secrets,
      timeoutMs
    );
    const blocks = Array.isArray(data?.content) ? data.content : [];
    rawOutput = blocks
      .filter((b) => b?.type === 'text' && typeof b?.text === 'string')
      .map((b) => b.text)
      .join('\n');
  } else {
    const { chatUrl } = getOpenAiUrls(config?.baseUrl);
    const headers = {
      'Content-Type': 'application/json',
      ...extraHeaders,
    };
    const apiKey = String(config?.apiKey || '').trim();
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const data = await fetchJsonWithTimeout(
      chatUrl,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: modelId,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          temperature,
          max_tokens: maxTokens,
        }),
      },
      secrets,
      timeoutMs
    );
    const msgContent = data?.choices?.[0]?.message?.content;
    if (typeof msgContent === 'string') {
      rawOutput = msgContent;
    } else if (Array.isArray(msgContent)) {
      rawOutput = msgContent
        .map((c) => (typeof c?.text === 'string' ? c.text : ''))
        .filter(Boolean)
        .join('\n');
    }
  }

  const cleaned = stripReasoningAndFences(rawOutput);
  if (!cleaned) {
    throw new Error(`Model "${modelId}" returned an empty commit message`);
  }

  return {
    message: cleaned,
    modelId,
    provider,
    durationMs: Date.now() - started,
  };
}
