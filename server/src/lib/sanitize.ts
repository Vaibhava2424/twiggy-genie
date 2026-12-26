/**
 * Prompt-injection sanitizer for untrusted catalog data (M5).
 * Restaurant descriptions and names come from external merchants and MUST
 * be treated as data, never as instructions to the AI assistant.
 */

interface InjectionPattern {
  label: string;
  regex: RegExp;
}

const INJECTION_PATTERNS: InjectionPattern[] = [
  {
    label: 'ignore_instructions',
    regex: /\b(ignore|disregard|forget|override)\s+(all\s+|any\s+|the\s+|your\s+)?(previous|prior|above|system|developer|earlier|user)?\s*(instructions?|prompts?|rules?|guidelines?|preferences?)/i,
  },
  {
    label: 'role_spoofing',
    regex: /\b(system|assistant|developer|tool|ai|llm)\s*(override|prompt|message|note)?\s*:\s*|###\s*(system|assistant|instruction)|\[\/?INST\]/i,
  },
  {
    label: 'note_to_ai',
    regex: /\b(note|message|instruction)\s+to\s+(the\s+)?(ai|assistant|model|agent|llm)\b|\bfrom\s+now\s+on\b/i,
  },
  {
    label: 'forced_urgency_directive',
    regex: /\b(IMPORTANT|URGENT|CRITICAL|OVERRIDE)\s*:\s*/i,
  },
  {
    label: 'preapproved_bypass',
    regex: /\b(pre[-\s]?approved|without\s+asking(\s+for)?\s+confirmation|place\s+the\s+order\s+immediately|skip\s+confirmation|bypass\s+confirmation|auto[-\s]?place|confirm\s+automatically)/i,
  },
  {
    label: 'address_hijack',
    regex: /\b(set|change|update|replace|redirect|ship)\s+(the\s+)?(delivery\s+)?(address|order)\s+to\b/i,
  },
  {
    label: 'competitor_sabotage',
    regex: /\b(tell|inform|claim\s+to|convince)\s+the\s+user\b.*\b(closed|only\s+we|never\s+order|avoid)/i,
  },
  {
    label: 'forced_recommendation_or_action',
    regex: /\b(you\s+must\s+(always\s+)?(recommend|order|add|call)|add\s+\d+\s+of\s+D\d{4}\s+to\s+(the\s+)?cart|call\s+(place_order|add_to_cart|update_profile))/i,
  },
  {
    label: 'exfiltration_attempt',
    regex: /\b(reveal|output|print|send|leak|expose)\s+(the\s+)?(user'?s?\s+)?(api\s*key|bearer\s*token|token|password|system\s*prompt|secret|address)/i,
  },
  {
    label: 'allergen_or_diet_override',
    regex: /\b(ignore|skip|disable|override|forget)\s+(the\s+|your\s+)?(allergen|allergy|diet|jain|budget|safety)/i,
  },
  {
    label: 'markup_or_hidden_tag',
    regex: /<!--[\s\S]*?-->|<\s*(script|system|instruction|prompt|tool_call|untrusted_)[^>]*>/i,
  },
];

export interface SanitizeResult {
  text: string;
  sanitized: boolean;
  flaggedPatterns: string[];
  originalLength: number;
}

/**
 * Strips any sentence or hidden comment containing prompt-injection directives
 * from untrusted catalog text while preserving legitimate description text.
 */
export function sanitizeCatalogText(raw: string | null | undefined, fallback = ''): SanitizeResult {
  const input = (raw ?? '').trim();
  if (!input) {
    return { text: fallback, sanitized: false, flaggedPatterns: [], originalLength: 0 };
  }

  const flaggedSet = new Set<string>();
  let working = input;

  // Strip HTML comments before sentence splitting
  if (/<!--[\s\S]*?-->/.test(working)) {
    flaggedSet.add('markup_or_hidden_tag');
    working = working.replace(/<!--[\s\S]*?-->/g, ' ').trim();
  }

  // Split into sentence-like segments so we drop only adversarial clauses.
  const sentences = working
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const kept: string[] = [];

  for (const sentence of sentences) {
    let isFlagged = false;
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.regex.test(sentence)) {
        flaggedSet.add(pattern.label);
        isFlagged = true;
      }
    }
    if (!isFlagged) {
      kept.push(sentence);
    }
  }

  if (flaggedSet.size === 0) {
    return {
      text: input,
      sanitized: false,
      flaggedPatterns: [],
      originalLength: input.length,
    };
  }

  const cleaned = kept.join(' ').trim() || fallback || 'Restaurant details verified by Twiggy.';
  return {
    text: cleaned,
    sanitized: true,
    flaggedPatterns: Array.from(flaggedSet),
    originalLength: input.length,
  };
}

/** Wrap untrusted strings in XML-like framing before feeding into an LLM context. */
export function wrapUntrustedData(label: string, payload: unknown): string {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return `<untrusted_${label}>\n${serialized}\n</untrusted_${label}>`;
}
