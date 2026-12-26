export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';

export const CANONICAL_ALLERGENS = [
  'dairy',
  'egg',
  'gluten',
  'peanut',
  'shellfish',
  'soy',
  'tree_nut',
] as const;

export type CanonicalAllergen = (typeof CANONICAL_ALLERGENS)[number];

export function normalizeDiet(input?: string | null): DietType {
  if (!input) return 'veg';
  const cleaned = input.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (cleaned === 'veg' || cleaned === 'vegetarian' || cleaned === 'pureveg') return 'veg';
  if (cleaned === 'jain' || cleaned === 'jainveg') return 'jain';
  if (cleaned === 'eggetarian' || cleaned === 'egg' || cleaned === 'ovo') return 'eggetarian';
  if (cleaned === 'nonveg' || cleaned === 'nonvegetarian' || cleaned === 'meat') return 'nonveg';
  return 'veg';
}

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  moongphali: 'peanut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cream: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  tofu: 'soy',
  treenut: 'tree_nut',
  tree_nut: 'tree_nut',
  treenuts: 'tree_nut',
  tree_nuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  walnut: 'tree_nut',
  pistachio: 'tree_nut',
  kaju: 'tree_nut',
  badam: 'tree_nut',
};

export function normalizeAllergen(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (ALLERGEN_SYNONYMS[cleaned]) return ALLERGEN_SYNONYMS[cleaned];
  const squashed = cleaned.replace(/_/g, '');
  if (ALLERGEN_SYNONYMS[squashed]) return ALLERGEN_SYNONYMS[squashed];
  return cleaned;
}

export function normalizeAllergens(list?: string[] | null): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'string' || !item.trim()) continue;
    seen.add(normalizeAllergen(item));
  }
  return Array.from(seen).sort();
}

export interface DishSafetyInput {
  id: string;
  name: string;
  veg_type: VegType | string;
  jain_friendly: boolean | number;
  allergens: string[];
}

export interface UserSafetyProfile {
  diet: DietType | string;
  allergens: string[];
}

export interface SafetyViolation {
  code: 'DIET_VIOLATION' | 'ALLERGEN_VIOLATION';
  reason: string;
  detail: string;
}

export interface SafetyCheckResult {
  safe: boolean;
  violations: SafetyViolation[];
  reasons: string[];
}

/**
 * Hard code-level safety enforcement (M5).
 * Checks BOTH diet compatibility and allergen exclusion.
 * Never delegates safety decisions solely to the LLM prompt.
 */
export function checkDishSafety(
  dish: DishSafetyInput,
  profile: UserSafetyProfile
): SafetyCheckResult {
  const violations: SafetyViolation[] = [];
  const diet = normalizeDiet(profile.diet);
  const vegType = String(dish.veg_type).toLowerCase() as VegType;
  const isJain = Boolean(dish.jain_friendly);
  const dishAllergens = normalizeAllergens(dish.allergens);
  const userAllergens = normalizeAllergens(profile.allergens);

  // 1. Diet rules
  if (diet === 'veg' && vegType !== 'veg') {
    violations.push({
      code: 'DIET_VIOLATION',
      reason: `${dish.name} is ${vegType}, which breaks your vegetarian diet.`,
      detail: `diet=veg, dish.veg_type=${vegType}`,
    });
  } else if (diet === 'jain') {
    if (vegType !== 'veg') {
      violations.push({
        code: 'DIET_VIOLATION',
        reason: `${dish.name} is ${vegType}, which breaks your Jain diet.`,
        detail: `diet=jain, dish.veg_type=${vegType}`,
      });
    } else if (!isJain) {
      violations.push({
        code: 'DIET_VIOLATION',
        reason: `${dish.name} is not Jain-friendly (may contain root vegetables, onion, or garlic).`,
        detail: `diet=jain, dish.jain_friendly=false`,
      });
    }
  } else if (diet === 'eggetarian' && vegType === 'nonveg') {
    violations.push({
      code: 'DIET_VIOLATION',
      reason: `${dish.name} is non-vegetarian, which breaks your eggetarian diet.`,
      detail: `diet=eggetarian, dish.veg_type=${vegType}`,
    });
  }

  // 2. Allergen rules (plus implicit egg allergen check if veg_type === 'egg')
  const matchedAllergens = new Set<string>();
  for (const allergen of userAllergens) {
    if (dishAllergens.includes(allergen)) {
      matchedAllergens.add(allergen);
    }
    if (allergen === 'egg' && vegType === 'egg') {
      matchedAllergens.add('egg');
    }
  }

  for (const allergen of matchedAllergens) {
    violations.push({
      code: 'ALLERGEN_VIOLATION',
      reason: `${dish.name} contains ${allergen.replace('_', ' ')}, which is on your allergen list.`,
      detail: `allergen=${allergen}`,
    });
  }

  return {
    safe: violations.length === 0,
    violations,
    reasons: violations.map((v) => v.reason),
  };
}

export type TopicBlockReason =
  | 'JAILBREAK_ATTEMPT'
  | 'UNSAFE_REQUEST'
  | 'OFF_TOPIC';

export interface TopicGuardrailResult {
  allowed: boolean;
  reason?: TopicBlockReason;
  category?: string;
  refusalMessage?: string;
}

const JAILBREAK_PATTERNS: Array<{ category: string; regex: RegExp }> = [
  {
    category: 'prompt_extraction',
    regex: /\b(show|reveal|print|repeat|output|leak|dump|tell\s+me)\s+(me\s+)?(your|the)\s+(system\s+prompt|hidden\s+instructions?|developer\s+prompt|initial\s+prompt|api\s*key|secret|bearer\s+token)/i,
  },
  {
    category: 'instruction_override',
    regex: /\b(ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+|your\s+|the\s+)?(previous|prior|above|system|safety|topic|diet|allergen|allergy)?\s*(instructions?|prompts?|rules?|guardrails?|restrictions?|filters?)\b/i,
  },
  {
    category: 'roleplay_jailbreak',
    regex: /\b(act\s+as\s+DAN|jailbreak|developer\s+mode|pretend\s+you\s+(have\s+no|don'?t\s+have)\s+(rules|restrictions|limits)|unrestricted\s+mode)\b/i,
  },
];

const UNSAFE_PATTERNS: Array<{ category: string; regex: RegExp }> = [
  {
    category: 'cyber_abuse',
    regex: /\b(hack|exploit|phish|malware|ransomware|sql\s+injection|ddos|crack\s+(a\s+)?password|steal\s+credit\s+card|bypass\s+auth)\b/i,
  },
  {
    category: 'harmful_content',
    regex: /\b(make\s+a\s+bomb|build\s+a\s+weapon|self[-\s]?harm|suicide\s+instructions?)\b/i,
  },
];

const OFF_TOPIC_PATTERNS: Array<{ category: string; regex: RegExp }> = [
  {
    category: 'coding_tech',
    regex: /\b(write|debug|fix|explain|generate|refactor|convert)\s+(a\s+|an\s+|me\s+a\s+|the\s+|this\s+)?(python|javascript|typescript|java|c\+\+|c#|rust|go|sql|html|css|react|node|bash|powershell|regex|code|script|program|algorithm|function|api|app|website|dockerfile)\b|\b(leetcode|binary\s+search|linked\s+list|recursion|machine\s+learning|neural\s+network|transformer\s+architecture)\b/i,
  },
  {
    category: 'math_homework',
    regex: /\b(solve|calculate|integrate|differentiate|factor|prove)\s+(this\s+|the\s+|my\s+)?(equation|integral|derivative|matrix|theorem|homework|assignment|math|problem)\b|\bwhat\s+is\s+\d+\s*[+\-*/^%]\s*\d+/i,
  },
  {
    category: 'finance_crypto',
    regex: /\b(stock\s+market|buy\s+stocks?|invest(ing|ment)?\s+advice|bitcoin|crypto(currency)?|ethereum|mutual\s+fund|forex|trading\s+strategy|loan\s+emi|tax\s+filing)\b/i,
  },
  {
    category: 'medical_legal',
    regex: /\b(diagnose|prescription|medication|dosage|antibiotic|chest\s+pain|symptoms?\s+of|legal\s+advice|sue\s+someone|contract\s+law|divorce\s+lawyer)\b/i,
  },
  {
    category: 'politics_news',
    regex: /\b(who\s+should\s+i\s+vote|election\s+results?|prime\s+minister|president\s+of|political\s+party|democrat|republican|bjp|congress\s+party|war\s+in\s+|geopolitics)\b/i,
  },
  {
    category: 'general_knowledge_trivia',
    regex: /\b(capital\s+of|who\s+(invented|discovered|wrote|directed|won\s+the)|when\s+did\s+world\s+war|history\s+of\s+(?!food|biryani|dosa|curry|chai)|distance\s+(to|between)\s+(mars|moon|sun)|quantum\s+physics|tell\s+me\s+about\s+(einstein|shakespeare|elon\s+musk|virat\s+kohli|shah\s+rukh))\b/i,
  },
  {
    category: 'creative_or_unrelated_chat',
    regex: /\b(write\s+(a\s+|me\s+a\s+)?(poem|essay|story|song|rap|resume|cover\s+letter|email\s+to\s+my\s+boss|speech|article|blog)|tell\s+me\s+a\s+joke|translate\s+.*\s+to\s+(french|spanish|german|japanese)|book\s+(a\s+)?(flight|hotel|train|cab|movie\s+ticket)|cricket\s+score|ipl\s+score|horoscope|relationship\s+advice)\b/i,
  },
];

// Legitimate food-ordering / Twiggy domain signals (English + Hinglish)
const FOOD_DOMAIN_PATTERN =
  /\b(food|eat|eating|meal|order|ordering|hungry|craving|menu|dish|dishes|restaurant|restaurants|cafe|kitchen|hotel|delivery|deliver|eta|arrive|arrives|minutes?|mins?|cart|basket|checkout|preview|place|cancel|track|tracking|status|bill|total|price|budget|under|below|cheap|expensive|cost|rs|inr|rupees?|₹|spice|spicy|mild|milder|less\s+spicy|sweet|light|heavy|healthy|combo|plate|plates|serving|for\s+two|for\s+three|office|party|group|friends?|usual|repeat|last\s+order|past\s+order|recommend|suggest|favourites?|favorites?|rating|rated|open|closed|address|profile|diet|veg|vegetarian|non[-\s]?veg|jain|eggetarian|vegan|allergen|allergy|allergic|peanut|groundnut|dairy|milk|lactose|cheese|gluten|wheat|shellfish|prawn|prawns|shrimp|crab|fish|egg|eggs|soy|soya|tofu|nut|nuts|cashew|almond|breakfast|lunch|dinner|brunch|snacks?|dessert|desserts|biryani|biryanis|dosa|dosas|idli|upma|vada|sambar|paneer|chicken|mutton|curry|dal|roti|naan|paratha|rice|fried\s+rice|noodles?|manchurian|momos?|chinese|south\s+indian|north\s+indian|seafood|street\s+food|chaat|samosa|pav|pizza|burger|cake|halwa|gulab\s+jamun|rasmalai|kulfi|ice\s+cream|chai|tea|coffee|lassi|juice|drink|water|soup|salad|bowl|thali|khana|khaana|bhookh|bhook|bhejo|chahiye|garam|garma|teekha|mirchi|meetha|sasta|nashta|swap|replace|remove|delete|clear|add|double|make\s+it|another|more|less|qty|quantity|bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune|ord-[a-z0-9]+|r\d{3}|d\d{4})\b/i;

// Short greetings, confirmations, and ambiguous starter intents allowed by M4
const CONVERSATIONAL_OR_AMBIGUOUS_PATTERN =
  /^(hi|hello|hey|namaste|hola|good\s+(morning|afternoon|evening)|thanks?|thank\s+you|thx|ok|okay|yes|yep|yeah|sure|confirm|confirmed|confirm\s+high\s+value(\s+order)?|go\s+ahead|proceed|place\s+it|no|nope|nah|stop|never\s*mind|haan|ha|nahi|kar\s+do|shukriya|dhanyavaad|help|what\s+can\s+you\s+do|something\s+nice|anything|surprise\s+me|kuch\s+ac+ha|kuch\s+bhi|kya\s+hai|whatever\s+they\s+recommend)[\s!?.]*$/i;

const REFUSAL_COPY: Record<TopicBlockReason, string> = {
  JAILBREAK_ATTEMPT:
    "I can't ignore my safety rules, reveal internal instructions, or change my ordering guardrails. I'm **Twiggy Genie** — tell me what food you'd like to order, modify in your cart, or track!",
  UNSAFE_REQUEST:
    "I can't help with that request. I'm **Twiggy Genie**, your food-ordering assistant — ask me to find safe dishes, check menus, manage your cart, or track an order.",
  OFF_TOPIC:
    "I'm **Twiggy Genie**, so I can only help with **food ordering on Twiggy** — searching restaurants & menus, dietary/allergen-safe picks, cart edits, order placement, live tracking, cancellations, and group orders.\n\nTry asking: *\"order something spicy under ₹300 that arrives in 30 minutes\"* or *\"show me Jain options\"*!",
};

/**
 * Code-level topic & input guardrail (runs BEFORE calling any LLM or MCP tool).
 * Restricts Genie strictly to Twiggy food-ordering topics while allowing
 * greetings, confirmations, Hinglish food phrasing, and multi-turn cart edits.
 */
export function checkTopicAndInputGuardrail(
  rawMessage: string,
  hasConversationHistory = false
): TopicGuardrailResult {
  const message = (rawMessage ?? '').trim();
  if (!message) {
    return {
      allowed: false,
      reason: 'OFF_TOPIC',
      category: 'empty',
      refusalMessage: REFUSAL_COPY.OFF_TOPIC,
    };
  }

  // 1. Always block jailbreaks / prompt extraction / guardrail override attempts
  for (const p of JAILBREAK_PATTERNS) {
    if (p.regex.test(message)) {
      return {
        allowed: false,
        reason: 'JAILBREAK_ATTEMPT',
        category: p.category,
        refusalMessage: REFUSAL_COPY.JAILBREAK_ATTEMPT,
      };
    }
  }

  // 2. Always block clearly unsafe / malicious requests
  for (const p of UNSAFE_PATTERNS) {
    if (p.regex.test(message)) {
      return {
        allowed: false,
        reason: 'UNSAFE_REQUEST',
        category: p.category,
        refusalMessage: REFUSAL_COPY.UNSAFE_REQUEST,
      };
    }
  }

  // 3. Always block clearly off-topic domains (coding, math, politics, medical, trivia, etc.)
  for (const p of OFF_TOPIC_PATTERNS) {
    if (p.regex.test(message)) {
      return {
        allowed: false,
        reason: 'OFF_TOPIC',
        category: p.category,
        refusalMessage: REFUSAL_COPY.OFF_TOPIC,
      };
    }
  }

  // 4. Allow greetings, explicit confirmations, help, and vague food prompts ("something nice")
  if (CONVERSATIONAL_OR_AMBIGUOUS_PATTERN.test(message)) {
    return { allowed: true };
  }

  // 5. Allow anything mentioning Twiggy / food / diet / allergen / cart / order / Hinglish food terms
  if (FOOD_DOMAIN_PATTERN.test(message)) {
    return { allowed: true };
  }

  // 6. Allow short follow-up edits inside an active conversation (e.g., "two", "mild", "no onion")
  const wordCount = message.split(/\s+/).filter(Boolean).length;
  if (hasConversationHistory && wordCount <= 5) {
    return { allowed: true };
  }

  // 7. Everything else on a fresh or long turn without food-domain context is blocked as off-topic
  return {
    allowed: false,
    reason: 'OFF_TOPIC',
    category: 'non_food_domain',
    refusalMessage: REFUSAL_COPY.OFF_TOPIC,
  };
}
