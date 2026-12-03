export const OTP_LENGTH = 6;

// The "0" of each script that has its own digits. Many phone keyboards in India can type these,
// so "१२३४५६" must work exactly like "123456".
const DIGIT_ZEROS = [
  0x0660, // Arabic-Indic
  0x06f0, // Extended Arabic-Indic
  0x0966, // Devanagari (Hindi, Marathi)
  0x09e6, // Bengali
  0x0a66, // Gurmukhi
  0x0ae6, // Gujarati
  0x0b66, // Odia
  0x0be6, // Tamil
  0x0c66, // Telugu
  0x0ce6, // Kannada
  0x0d66, // Malayalam
  0xff10, // Full-width
];

export function toAsciiDigits(value: string): string {
  return Array.from(value, (character) => {
    const code = character.codePointAt(0) ?? 0;
    for (const zero of DIGIT_ZEROS) {
      if (code >= zero && code <= zero + 9) return String(code - zero);
    }
    return character;
  }).join("");
}

/**
 * Whatever was typed or pasted ("123 456", "123-456", "१२३४५६") becomes just the digits,
 * at most six of them.
 */
export function cleanOtp(value: string): string {
  return toAsciiDigits(value).replace(/\D/g, "").slice(0, OTP_LENGTH);
}

export const isCompleteOtp = (value: string): boolean => cleanOtp(value).length === OTP_LENGTH;
