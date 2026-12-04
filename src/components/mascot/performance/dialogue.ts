/**
 * What the mascot shouts when a design category is picked on /design/request: "ACHHA! FLYER CHAHIYE!" — the same pattern for every
 * category, from the category's own name, so new categories need no change here.
 */

/** The category's name as he says it: brackets dropped ("Flyer (A4)" → "Flyer"), slashes read as "or". */
function spokenName(category: string): string {
  return category
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s*[/|]\s*/g, " or ")
    .replace(/\s*&\s*/g, " and ")
    .replace(/\s+/g, " ")
    .trim();
}

export type Line = {
  /** The line as written: "ACHHA! WHATSAPP CREATIVE CHAHIYE!" */
  text: string;
  /** For a Hindi voice: Devanagari for the Hindi words (read naturally), the category name as is (Hindi voices read English names). */
  hindi: string;
  /** For any other voice: the Hindi words in Roman letters, lower case (capitals can be spelt out letter by letter). */
  roman: string;
};

export function dialogueFor(category: string): Line {
  const name = spokenName(category) || category.trim();
  return {
    text: `ACHHA! ${name.toUpperCase()} CHAHIYE!`,
    hindi: `अच्छा! ${name} चाहिए!`,
    roman: `Achha! ${name} chahiye!`,
  };
}
