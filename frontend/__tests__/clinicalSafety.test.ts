import { describe, expect, it } from "vitest";
import {
  resolveMedicationSalts,
  findDuplicateActiveSalts,
  findAllergyConflict,
} from "@/lib/medications";
import { detectAutoPipeline } from "@/lib/consultantRouting";

describe("Medication salt & allergy cross-reactivity helpers", () => {
  it("resolves Indian brand names to canonical chemical salts", () => {
    expect(resolveMedicationSalts("Dolo 650")).toContain("paracetamol");
    const combiflamSalts = resolveMedicationSalts("Combiflam");
    expect(combiflamSalts).toContain("ibuprofen");
    expect(combiflamSalts).toContain("paracetamol");
  });

  it("detects duplicate active Paracetamol therapy across Dolo 650 and Combiflam", () => {
    const dupes = findDuplicateActiveSalts([
      { name: "Dolo 650" },
      { name: "Combiflam" },
    ]);
    expect(dupes.length).toBe(1);
    expect(dupes[0].salt).toBe("Paracetamol");
    expect(dupes[0].medications).toEqual(["Dolo 650", "Combiflam"]);
  });

  it("flags beta-lactam, sulfa, and NSAID class cross-reactivity without false-positiving Paracetamol as NSAID", () => {
    expect(findAllergyConflict("Amoxicillin", "Penicillin")).toContain("Penicillin / Beta-Lactam class");
    expect(findAllergyConflict("Glimepiride", "Sulfa")).toContain("Sulfonamide class");
    expect(findAllergyConflict("Ibuprofen", "NSAIDs")).toContain("NSAID class");
    expect(findAllergyConflict("Paracetamol", "NSAIDs")).toBeNull();
  });
});

describe("AI Consultant intent routing", () => {
  it("routes dietary timing questions to streaming chat rather than drug-interaction tool runner", () => {
    expect(detectAutoPipeline("Can I take this medicine with food or milk?")).toBe("stream");
    expect(detectAutoPipeline("Should I take Pan 40 with empty stomach?")).toBe("stream");
  });

  it("routes drug combination and allergy questions to tool calling", () => {
    expect(detectAutoPipeline("Can I take Dolo 650 with Combiflam?")).toBe("tools");
    expect(detectAutoPipeline("Does it have any allergy risk?")).toBe("tools");
  });

  it("routes mechanism, toxicity, and pregnancy monograph questions to RAG", () => {
    expect(detectAutoPipeline("What is the mechanism of Pantoprazole?")).toBe("rag");
    expect(detectAutoPipeline("What are the pregnancy risks for Telmisartan?")).toBe("rag");
  });
});
