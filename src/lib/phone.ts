// Loose check: accepts UK and international formats ("07700 900123",
// "+44 7700 900123", "+91 98765 43210") as long as it is 7–15 digits and
// only uses digits, spaces, dashes, dots, brackets and a leading +.
export function isValidPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\+?[\d\s\-().]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15;
}
