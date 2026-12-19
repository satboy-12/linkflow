import { env } from '../config/env.js';

export function isAiConfigured(): boolean {
  return Boolean(env.openaiApiKey);
}

async function callLlmJson<T>(systemPrompt: string, userPrompt: string): Promise<T> {
  if (!env.openaiApiKey) {
    throw new Error(
      'AI provider is not configured. Set OPENAI_API_KEY in your .env file to enable AI generation.'
    );
  }

  const res = await fetch(`${env.openaiBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.openaiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: env.openaiModel,
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`AI provider error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content;
  if (!raw) {
    throw new Error('AI provider returned an empty response.');
  }
  return JSON.parse(raw) as T;
}

export async function researchTopics(params: {
  industry: string;
  audience: string;
  goals: string;
  existingTopics: string[];
}): Promise<{
  topics: Array<{ title: string; category: string; summary: string }>;
}> {
  return callLlmJson(
    'You are a LinkedIn Content Research Agent. Return JSON with key "topics" (array of {title, category, summary}). Avoid repeating existing topics.',
    `Industry: ${params.industry}\nAudience: ${params.audience}\nGoals: ${params.goals}\nAlready covered: ${params.existingTopics.slice(0, 20).join('; ')}\nGenerate 5 distinct, timely LinkedIn topic recommendations.`
  );
}

export async function generatePostVariations(params: {
  topic: string;
  postType: string;
  tone: string;
  instructions?: string;
}): Promise<{
  variations: Array<{
    hook: string;
    content: string;
    hashtags: string[];
    cta: string;
    suggestedTime: string;
  }>;
}> {
  return callLlmJson(
    'You are a LinkedIn Content Generation Agent. Write crisp, human, non-generic LinkedIn posts. Avoid buzzwords and AI clichés. Return JSON with key "variations" containing 2-3 objects: {hook, content, hashtags, cta, suggestedTime}.',
    `Topic: ${params.topic}\nPost Type: ${params.postType}\nTone: ${params.tone}\nInstructions: ${params.instructions || 'None'}`
  );
}

export async function optimizePost(params: {
  content: string;
  action: 'analyze' | 'shorten' | 'expand' | 'rewrite';
  tone?: string;
}): Promise<{
  optimizedContent: string;
  score: number;
  feedback: string[];
  hashtags: string[];
}> {
  return callLlmJson(
    'You are a LinkedIn Content Optimization Agent. Return JSON: {optimizedContent, score (0-100), feedback (string[]), hashtags (string[])}.',
    `Action: ${params.action}\nTarget Tone: ${params.tone || 'professional'}\nOriginal Post:\n${params.content}`
  );
}

export async function generateWeeklyCalendar(params: {
  industry: string;
  audience: string;
  goals: string;
  frequency: number;
  existingTopics: string[];
}): Promise<{
  days: Array<{
    dayOffset: number;
    category: string;
    topic: string;
    draftContent: string;
    hashtags: string[];
    recommendedTime: string;
  }>;
}> {
  return callLlmJson(
    'You are a LinkedIn Content Calendar Agent. Return JSON with key "days" (array of {dayOffset (0-6), category, topic, draftContent, hashtags, recommendedTime}).',
    `Industry: ${params.industry}\nAudience: ${params.audience}\nGoals: ${params.goals}\nPosts per week: ${params.frequency}\nAvoid repeating: ${params.existingTopics.slice(0, 15).join('; ')}`
  );
}
