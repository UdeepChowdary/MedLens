/**
 * Shared medication & canonical salt helpers for multi-drug interaction checks
 * and duplicate-ingredient detection.
 */

export interface MedicationOption {
  label: string;
  salts: string[];
}

export const COMMON_MEDICATIONS: MedicationOption[] = [
  { label: "Dolo 650 (Paracetamol)", salts: ["paracetamol"] },
  { label: "Combiflam (Ibuprofen + Paracetamol)", salts: ["ibuprofen", "paracetamol"] },
  { label: "Ibuprofen 400", salts: ["ibuprofen"] },
  { label: "Ecosprin 75 (Aspirin)", salts: ["aspirin"] },
  { label: "Clopilet 75 (Clopidogrel)", salts: ["clopidogrel"] },
  { label: "Omez 20 (Omeprazole)", salts: ["omeprazole"] },
  { label: "Pan 40 (Pantoprazole)", salts: ["pantoprazole"] },
  { label: "Atorva 10 (Atorvastatin)", salts: ["atorvastatin"] },
  { label: "Forcan 150 (Fluconazole)", salts: ["fluconazole"] },
  { label: "Telma 40 (Telmisartan)", salts: ["telmisartan"] },
  { label: "Losar 50 (Losartan)", salts: ["losartan"] },
  { label: "Amlong 5 (Amlodipine)", salts: ["amlodipine"] },
  { label: "Glycomet 500 (Metformin)", salts: ["metformin"] },
  { label: "Glimepiride 1mg", salts: ["glimepiride"] },
  { label: "Ciplox 500 (Ciprofloxacin)", salts: ["ciprofloxacin"] },
  { label: "Voveran 50 (Diclofenac)", salts: ["diclofenac"] },
  { label: "Zerodol-SP", salts: ["aceclofenac", "paracetamol", "serratiopeptidase"] },
  { label: "Azithral 500 (Azithromycin)", salts: ["azithromycin"] },
];

const KEYWORD_SALT_MAP: Record<string, string[]> = {
  "dolo": ["paracetamol"],
  "calpol": ["paracetamol"],
  "crocin": ["paracetamol"],
  "paracetamol": ["paracetamol"],
  "acetaminophen": ["paracetamol"],
  "combiflam": ["ibuprofen", "paracetamol"],
  "brufen": ["ibuprofen"],
  "ibuprofen": ["ibuprofen"],
  "ecosprin": ["aspirin"],
  "disprin": ["aspirin"],
  "aspirin": ["aspirin"],
  "acetylsalicylic": ["aspirin"],
  "clopilet": ["clopidogrel"],
  "plavix": ["clopidogrel"],
  "clopidogrel": ["clopidogrel"],
  "omez": ["omeprazole"],
  "omeprazole": ["omeprazole"],
  "pan 40": ["pantoprazole"],
  "pan-d": ["pantoprazole", "domperidone"],
  "pantoprazole": ["pantoprazole"],
  "domperidone": ["domperidone"],
  "atorva": ["atorvastatin"],
  "atorvastatin": ["atorvastatin"],
  "forcan": ["fluconazole"],
  "fluconazole": ["fluconazole"],
  "telma": ["telmisartan"],
  "telmisartan": ["telmisartan"],
  "losar": ["losartan"],
  "losartan": ["losartan"],
  "amlong": ["amlodipine"],
  "amlodipine": ["amlodipine"],
  "glycomet": ["metformin"],
  "metformin": ["metformin"],
  "glimepiride": ["glimepiride"],
  "ciplox": ["ciprofloxacin"],
  "ciprofloxacin": ["ciprofloxacin"],
  "voveran": ["diclofenac"],
  "diclofenac": ["diclofenac"],
  "zerodol-sp": ["aceclofenac", "paracetamol", "serratiopeptidase"],
  "zerodol": ["aceclofenac"],
  "aceclofenac": ["aceclofenac"],
  "azithral": ["azithromycin"],
  "azithromycin": ["azithromycin"],
  "augmentin": ["amoxicillin", "clavulanic-acid"],
  "clavam": ["amoxicillin", "clavulanic-acid"],
  "amoxicillin": ["amoxicillin"],
  "clavulan": ["clavulanic-acid"],
  "montair": ["montelukast"],
  "montek": ["montelukast", "levocetirizine"],
  "montelukast": ["montelukast"],
  "levocetirizine": ["levocetirizine"],
  "cetirizine": ["cetirizine"],
  "benadryl": ["diphenhydramine", "ammonium-chloride", "sodium-citrate"],
  "diphenhydramine": ["diphenhydramine"],
  "sinarest": ["paracetamol", "phenylephrine", "chlorpheniramine"],
  "ascoril": ["dextromethorphan", "phenylephrine", "chlorpheniramine"],
  "betaloc": ["metoprolol"],
  "metoprolol": ["metoprolol"],
  "thyronorm": ["levothyroxine"],
  "levothyroxine": ["levothyroxine"],
  "allegra": ["fexofenadine"],
  "fexofenadine": ["fexofenadine"],
  "meftal": ["mefenamic-acid", "dicyclomine"],
  "mefenamic": ["mefenamic-acid"],
  "oflox": ["ofloxacin", "ornidazole"],
  "ofloxacin": ["ofloxacin"],
  "ornidazole": ["ornidazole"],
};

/** Resolves a user-entered medication label or salt into canonical salt slugs. */
export function resolveMedicationSalts(input: string): string[] {
  const lower = input.toLowerCase().trim();
  if (!lower) return [];

  const found = new Set<string>();
  for (const [keyword, salts] of Object.entries(KEYWORD_SALT_MAP)) {
    if (lower.includes(keyword)) {
      salts.forEach((s) => found.add(s));
    }
  }

  if (found.size > 0) {
    return Array.from(found);
  }

  // Fallback: strip dosage units/parentheses and slugify as raw salt name
  const cleaned = lower
    .replace(/\(.*?\)/g, " ")
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|g|ml|%)\b/g, " ")
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return cleaned ? [cleaned] : [];
}

/** Converts canonical salt slugs to backend `ing-*` ingredient IDs. */
export function toIngredientId(saltSlug: string): string {
  return saltSlug.startsWith("ing-") ? saltSlug : `ing-${saltSlug}`;
}

export function formatSaltName(idOrSlug: string): string {
  return idOrSlug
    .replace(/^ing-/, "")
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export interface DuplicateTherapyWarning {
  salt: string;
  medications: string[];
}

/** Detects duplicate active ingredients across a list of medication names/entries. */
export function findDuplicateActiveSalts(
  medications: { name: string; salts?: string[] }[]
): DuplicateTherapyWarning[] {
  const saltToMeds = new Map<string, Set<string>>();

  for (const med of medications) {
    const salts = med.salts && med.salts.length > 0 ? med.salts : resolveMedicationSalts(med.name);
    for (const salt of salts) {
      const normalized = salt.toLowerCase().replace(/^ing-/, "");
      if (!saltToMeds.has(normalized)) {
        saltToMeds.set(normalized, new Set());
      }
      saltToMeds.get(normalized)?.add(med.name);
    }
  }

  const duplicates: DuplicateTherapyWarning[] = [];
  for (const [salt, medSet] of saltToMeds.entries()) {
    if (medSet.size >= 2) {
      duplicates.push({
        salt: formatSaltName(salt),
        medications: Array.from(medSet),
      });
    }
  }
  return duplicates;
}

const ALLERGY_CLASS_SYNONYMS: { trigger: string[]; targets: string[]; label: string }[] = [
  {
    trigger: ["penicillin", "beta-lactam", "beta lactam"],
    targets: ["amoxicillin", "ampicillin", "penicillin", "clavulan", "piperacillin"],
    label: "Penicillin / Beta-Lactam class",
  },
  {
    trigger: ["nsaid", "anti-inflammatory", "painkiller"],
    targets: ["ibuprofen", "diclofenac", "aceclofenac", "aspirin", "acetylsalicylic", "naproxen", "mefenamic", "ketorolac"],
    label: "NSAID class",
  },
  {
    trigger: ["aspirin", "salicylate"],
    targets: ["aspirin", "acetylsalicylic", "salicyl"],
    label: "Salicylate / Aspirin class",
  },
  {
    trigger: ["paracetamol", "acetaminophen"],
    targets: ["paracetamol", "acetaminophen"],
    label: "Paracetamol / Acetaminophen",
  },
  {
    trigger: ["ppi", "proton pump"],
    targets: ["omeprazole", "pantoprazole", "rabeprazole", "esomeprazole", "lansoprazole"],
    label: "Proton Pump Inhibitor (PPI) class",
  },
  {
    trigger: ["macrolide"],
    targets: ["azithromycin", "erythromycin", "clarithromycin"],
    label: "Macrolide antibiotic class",
  },
  {
    trigger: ["fluoroquinolone", "quinolone"],
    targets: ["ciprofloxacin", "ofloxacin", "levofloxacin", "moxifloxacin"],
    label: "Fluoroquinolone antibiotic class",
  },
  {
    trigger: ["sulfa", "sulfonamide"],
    targets: ["sulfa", "sulfamethoxazole", "sulfasalazine", "glimepiride", "gliclazide", "furosemide", "hydrochlorothiazide", "celecoxib"],
    label: "Sulfonamide class",
  },
];

/** Checks direct substring and pharmacological drug-class cross-reactivity between an ingredient and a user allergy. */
export function findAllergyConflict(ingredientName: string, userAllergy: string): string | null {
  const ing = ingredientName.toLowerCase().trim();
  const al = userAllergy.toLowerCase().trim();
  if (!ing || !al) return null;

  if (ing.includes(al) || al.includes(ing)) {
    return `${ingredientName} (direct match)`;
  }

  for (const group of ALLERGY_CLASS_SYNONYMS) {
    const allergyMatchesGroup = group.trigger.some((t) => al.includes(t));
    const ingredientMatchesGroup = group.targets.some((t) => ing.includes(t));
    if (allergyMatchesGroup && ingredientMatchesGroup) {
      return `${ingredientName} (${group.label})`;
    }
  }

  return null;
}

/** Formats a standardized daily-medication label for a scanned product + its active salts. */
export function buildDailyMedicationLabel(productName: string, activeSalts: string[] = []): string {
  const cleanName = productName.trim();
  if (!cleanName) return "";
  const cleanedSalts = activeSalts.map((s) => s.trim()).filter(Boolean);
  if (cleanedSalts.length === 0) return cleanName;
  const lowerName = cleanName.toLowerCase();
  if (cleanedSalts.every((s) => lowerName.includes(s.toLowerCase()))) {
    return cleanName;
  }
  return `${cleanName} (${cleanedSalts.join(" + ")})`;
}

/** Excludes entries matching the currently viewed product so self-comparison never fires a false duplicate salt warning. */
export function filterOtherDailyMedications(medications: string[], currentProductName?: string): string[] {
  const current = (currentProductName || "").trim().toLowerCase();
  if (!current) return medications;
  return medications.filter((med) => {
    const m = med.trim().toLowerCase();
    const baseName = m.replace(/\s*\([^)]*\)\s*$/, "").trim();
    return m !== current && baseName !== current;
  });
}
