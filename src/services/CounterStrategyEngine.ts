/**
 * 🔒 PRIVACY NOTICE
 * All counter-strategy generation runs locally on device.
 * No data leaves this device. No cloud APIs.
 * Primary path: on-device LLM via RunAnywhere (contextual, streaming).
 * Fallback: pure rule-based mapping from detected tactics to counter-strategies.
 */

import { RunAnywhere } from '@runanywhere/core';
import { NegotiationPattern, NegotiationMode, CounterStrategy } from '../types/session';
import { getPatternDefinition } from '../ai/patternLibrary';

/**
 * Counter strategy definition for each tactic
 */
export interface CounterStrategyDefinition {
    tactic?: string;
    suggestions: string[];
    explanation: string;
    confidence?: number;
}

/**
 * Callback for streaming partial counter-strategy updates
 */
export type StreamingStrategyCallback = (partial: Partial<CounterStrategyDefinition>) => void;

/**
 * Complete rule-based mapping: tactic → counter-strategies (FALLBACK)
 */
const COUNTER_STRATEGY_MAP: Record<NegotiationPattern, CounterStrategyDefinition> = {
    [NegotiationPattern.ANCHORING]: {
        suggestions: [
            'Ask for a detailed cost breakdown',
            'Present your own alternative anchor point',
            'Request comparison data from multiple sources',
        ],
        explanation:
            'Anchoring attempts to set a psychological reference point. Counter by introducing your own data-backed reference or questioning their basis.',
    },

    [NegotiationPattern.BUDGET_OBJECTION]: {
        suggestions: [
            'Ask about budget flexibility and approval thresholds',
            'Break pricing into smaller phases or milestones',
            'Highlight ROI and value instead of focusing on cost',
        ],
        explanation:
            'Budget objection often masks value hesitation rather than a real constraint. Shift the conversation from cost to return on investment.',
    },

    [NegotiationPattern.AUTHORITY_PRESSURE]: {
        suggestions: [
            'Ask for the specific decision criteria being used',
            'Suggest a joint review with all stakeholders',
            'Delay final commitment until decision-maker is present',
        ],
        explanation:
            'Authority pressure reduces your negotiation space by introducing an unseen decision-maker. Get access to the real authority.',
    },

    [NegotiationPattern.TIME_PRESSURE]: {
        suggestions: [
            'Ask if the deadline is truly final or flexible',
            'Introduce a new variable to reset the timeline',
            'Propose a pause — revisit with fresh perspective',
        ],
        explanation:
            'Urgency framing creates artificial pressure to force quick decisions. Verify the deadline and resist rushing critical commitments.',
    },

    [NegotiationPattern.DEFLECTION]: {
        suggestions: [
            'Pin down specific concerns driving the hesitation',
            'Set a concrete follow-up date and time right now',
            'Ask what information would help them decide today',
        ],
        explanation:
            'Deflection delays decisions without surfacing real objections. Gently identify what\'s actually holding them back.',
    },

    [NegotiationPattern.POSITIVE_SIGNAL]: {
        suggestions: [
            'Capitalize on momentum — move toward commitment',
            'Summarize agreed points and lock them in writing',
            'Ask about next steps while enthusiasm is high',
        ],
        explanation:
            'Positive signals indicate openness. Strike while the iron is hot — clarify terms and advance toward agreement.',
    },

    [NegotiationPattern.NEGATIVE_SIGNAL]: {
        suggestions: [
            'Probe for the specific concern behind the negativity',
            'Acknowledge their worry and provide concrete evidence',
            'Offer an alternative approach that addresses the issue',
        ],
        explanation:
            'Negative signals reveal underlying objections. Address them directly with empathy and data rather than ignoring them.',
    },

    [NegotiationPattern.COMMITMENT_LANGUAGE]: {
        suggestions: [
            'Document the agreement immediately in writing',
            'Clarify all remaining terms before finalizing',
            'Confirm timeline and deliverables for next steps',
        ],
        explanation:
            'Commitment language signals readiness to close. Ensure all details are clear and get confirmation in writing.',
    },

    [NegotiationPattern.STRENGTH_SIGNAL]: {
        suggestions: [
            'Leverage this momentum to position yourself firmly',
            'Directly tie this achievement to their current needs',
            'Use this high-value moment to pivot to compensation framing',
        ],
        explanation:
            'Strength signals display your leverage points. Use them to establish value before discussing terms.',
    },
};

/**
 * Cooldown tracker — stores last trigger timestamp per tactic
 */
const cooldownTracker: Map<NegotiationPattern, number> = new Map();

/**
 * Default cooldown period in milliseconds (10 seconds)
 */
const COOLDOWN_MS = 10_000;

/**
 * Default confidence threshold (70%)
 */
const CONFIDENCE_THRESHOLD = 70;

/**
 * LLM inference timeout (3 seconds)
 */
const LLM_TIMEOUT_MS = 3000;

/**
 * Generate counter-strategies for a detected tactic (synchronous, rule-based).
 * Returns the static fallback immediately.
 *
 * Returns null if:
 * - Confidence is below threshold
 * - Same tactic was triggered within cooldown period
 *
 * @param tactic - The detected NegotiationPattern
 * @param confidence - Confidence score (0-100)
 * @param cooldownMs - Optional custom cooldown in ms (default: 10000)
 * @param threshold - Optional custom confidence threshold (default: 70)
 */
export const generateCounterStrategies = (
    tactic: NegotiationPattern,
    confidence: number,
    cooldownMs: number = COOLDOWN_MS,
    threshold: number = CONFIDENCE_THRESHOLD,
): CounterStrategy | null => {
    console.log('[CounterStrategyEngine] 🎯 generateCounterStrategies() called');
    console.log('[CounterStrategyEngine] 📋 Tactic:', tactic);
    console.log('[CounterStrategyEngine] 📊 Confidence:', confidence);

    // 1. Check confidence threshold
    if (confidence < threshold) {
        console.log(
            `[CounterStrategyEngine] ❌ Confidence ${confidence}% below threshold ${threshold}%`,
        );
        return null;
    }

    // 2. Check cooldown
    const now = Date.now();
    const lastTriggered = cooldownTracker.get(tactic);

    if (lastTriggered && now - lastTriggered < cooldownMs) {
        const remaining = Math.round((cooldownMs - (now - lastTriggered)) / 1000);
        console.log(
            `[CounterStrategyEngine] ⏳ Cooldown active for "${tactic}" — ${remaining}s remaining`,
        );
        return null;
    }

    // 3. Look up counter-strategy
    const definition = COUNTER_STRATEGY_MAP[tactic];

    if (!definition) {
        console.log(`[CounterStrategyEngine] ❌ No counter-strategy for tactic: ${tactic}`);
        return null;
    }

    // 4. Get display name from pattern library
    const patternDef = getPatternDefinition(tactic);

    // 5. Update cooldown tracker
    cooldownTracker.set(tactic, now);
    console.log(`[CounterStrategyEngine] ✅ Counter-strategy generated for "${tactic}"`);

    return {
        tactic,
        tacticDisplayName: patternDef.displayName,
        confidence,
        suggestions: definition.suggestions,
        explanation: definition.explanation,
        timestamp: now,
    };
};

/**
 * Generate LLM-powered counter-strategies with streaming output.
 * Falls back to static map if LLM is not loaded or times out (3s).
 *
 * @param detectedPattern - The detected negotiation pattern
 * @param transcriptChunk - The transcript text that triggered detection
 * @param conversationMode - Current negotiation mode
 * @param recentHistory - Last 3-4 transcript chunks for context
 * @param onPartialUpdate - Callback for streaming partial results to UI
 * @returns Full CounterStrategyDefinition once streaming is complete
 */
export const generateLLMCounterStrategy = async (
    detectedPattern: NegotiationPattern,
    transcriptChunk: string,
    conversationMode: NegotiationMode,
    recentHistory: string[],
    onPartialUpdate?: StreamingStrategyCallback,
): Promise<CounterStrategyDefinition> => {
    const fallback = COUNTER_STRATEGY_MAP[detectedPattern];

    try {
        // Check if LLM is loaded
        const isLLMLoaded = await RunAnywhere.isModelLoaded();
        if (!isLLMLoaded) {
            console.log('[CounterStrategyEngine] ⚠️ LLM not loaded, using static fallback');
            return fallback;
        }

        console.log('[CounterStrategyEngine] 🤖 Generating LLM counter-strategy...');

        const systemPrompt = `You are a real-time negotiation co-pilot. The user is in a live ${conversationMode} conversation.
The other party just said: "${transcriptChunk}"
This has been classified as a "${detectedPattern}" tactic.
Recent conversation context: ${recentHistory.join(' ')}

Respond with ONLY a JSON object in this exact format, no explanation:
{
  "tactic": "${detectedPattern}",
  "explanation": "one sentence explaining what they are doing",
  "suggestions": [
    "specific actionable counter-response 1 under 15 words",
    "specific actionable counter-response 2 under 15 words",
    "specific actionable counter-response 3 under 15 words"
  ],
  "confidence": 0.85
}`;

        // Create a timeout race
        const timeoutPromise = new Promise<null>((resolve) => {
            setTimeout(() => resolve(null), LLM_TIMEOUT_MS);
        });

        const streamPromise = streamLLMResponse(
            systemPrompt,
            detectedPattern,
            onPartialUpdate,
        );

        const result = await Promise.race([streamPromise, timeoutPromise]);

        if (result === null) {
            console.log('[CounterStrategyEngine] ⏰ LLM timeout (3s), using static fallback');
            return fallback;
        }

        return result;
    } catch (error) {
        console.error('[CounterStrategyEngine] ❌ LLM error, using static fallback:', error);
        return fallback;
    }
};

/**
 * Internal: Stream LLM response and parse incremental JSON
 */
async function streamLLMResponse(
    systemPrompt: string,
    detectedPattern: NegotiationPattern,
    onPartialUpdate?: StreamingStrategyCallback,
): Promise<CounterStrategyDefinition> {
    const stream = RunAnywhere.chatStream('Generate counter-strategy', {
        systemPrompt,
    });

    let fullResponse = '';

    for await (const token of stream) {
        fullResponse += token;

        // Try to parse partial JSON for streaming UI updates
        if (onPartialUpdate) {
            const partial = tryParsePartialJSON(fullResponse);
            if (partial) {
                onPartialUpdate(partial);
            }
        }
    }

    // Parse the complete response
    const parsed = tryParseCompleteJSON(fullResponse);
    if (parsed) {
        return parsed;
    }

    // If parsing fails, fall back to static
    console.log('[CounterStrategyEngine] ⚠️ LLM response not valid JSON, using fallback');
    const fallback = COUNTER_STRATEGY_MAP[detectedPattern];
    return fallback;
}

/**
 * Try to parse partial JSON to extract fields as they stream in.
 * Returns whatever fields are parseable so far.
 */
function tryParsePartialJSON(text: string): Partial<CounterStrategyDefinition> | null {
    try {
        // Try to extract explanation first (appears early in the JSON)
        const explanationMatch = text.match(/"explanation"\s*:\s*"([^"]+)"/);
        if (!explanationMatch) return null;

        const partial: Partial<CounterStrategyDefinition> = {
            explanation: explanationMatch[1],
        };

        // Try to extract suggestions array
        const suggestionsMatch = text.match(/"suggestions"\s*:\s*\[([^\]]*)/);
        if (suggestionsMatch) {
            const suggestionsText = suggestionsMatch[1];
            const suggestions: string[] = [];
            const suggestionRegex = /"([^"]+)"/g;
            let match;
            while ((match = suggestionRegex.exec(suggestionsText)) !== null) {
                suggestions.push(match[1]);
            }
            if (suggestions.length > 0) {
                partial.suggestions = suggestions;
            }
        }

        return partial;
    } catch {
        return null;
    }
}

/**
 * Try to parse the complete JSON response from LLM
 */
function tryParseCompleteJSON(text: string): CounterStrategyDefinition | null {
    try {
        // Find JSON object in the response
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) return null;

        const parsed = JSON.parse(jsonMatch[0]);

        if (
            parsed.explanation &&
            Array.isArray(parsed.suggestions) &&
            parsed.suggestions.length > 0
        ) {
            return {
                tactic: parsed.tactic,
                explanation: parsed.explanation,
                suggestions: parsed.suggestions.slice(0, 3),
                confidence: parsed.confidence,
            };
        }

        return null;
    } catch {
        return null;
    }
}

/**
 * Reset cooldown for a specific tactic (for testing)
 */
export const resetCooldown = (tactic: NegotiationPattern): void => {
    cooldownTracker.delete(tactic);
};

/**
 * Reset all cooldowns (for testing or session reset)
 */
export const resetAllCooldowns = (): void => {
    cooldownTracker.clear();
};

/**
 * Check if a tactic is currently on cooldown
 */
export const isOnCooldown = (
    tactic: NegotiationPattern,
    cooldownMs: number = COOLDOWN_MS,
): boolean => {
    const lastTriggered = cooldownTracker.get(tactic);
    if (!lastTriggered) return false;
    return Date.now() - lastTriggered < cooldownMs;
};
