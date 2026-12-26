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
