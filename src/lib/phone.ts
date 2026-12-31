// Phone numbers: checked properly for the chosen country (libphonenumber-js),
// and saved in international form, e.g. "+44 7700 900123".
//
// Numbers saved before the country picker (e.g. "07700 900123") have no
// country code; they are read as UK numbers.

import { parsePhoneNumberFromString, type CountryCode, type PhoneNumber } from 'libphonenumber-js';

import { COUNTRIES } from '@/constants/countries';

export const DEFAULT_COUNTRY = 'GB';

const UK_HINT =
  'Most UK phone numbers are 11 digits long (including the leading 0), or 10 digits after +44 in international format.';

// UK: exactly 10 digits after the 0 / +44 (11 with the 0). Elsewhere: the
// right number of digits for that country. (A length check rather than a
// strict one, so new number ranges are never wrongly refused.)
function hasRightLength(parsed: PhoneNumber | undefined): boolean {
  if (!parsed) return false;
  if (parsed.countryCallingCode === '44') return parsed.nationalNumber.length === 10;
  return parsed.isPossible();
}

/** Is this a real-looking phone number? (UK if it has no +country code.) */
export function isValidPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || !/^\+?[\d\s\-().]+$/.test(trimmed)) return false;
  return hasRightLength(parsePhoneNumberFromString(trimmed, DEFAULT_COUNTRY));
}

// Codes shared by several countries: pick the main one (e.g. +44 is the UK,
// not Guernsey) when the number alone doesn't say which.
const MAIN_COUNTRY: Record<string, string> = {
  '1': 'US', '7': 'RU', '39': 'IT', '44': 'GB', '47': 'NO', '61': 'AU', '212': 'MA',
  '262': 'RE', '290': 'SH', '358': 'FI', '590': 'GP', '599': 'CW',
};
const countryForDial = (dial: string) => MAIN_COUNTRY[dial] ?? COUNTRIES.find((c) => c.dial === dial)?.iso;

/** A saved number split into the country box and the number box. */
export function splitPhone(value: string | null | undefined): { iso: string; national: string } {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return { iso: DEFAULT_COUNTRY, national: '' };
  if (!trimmed.startsWith('+')) return { iso: DEFAULT_COUNTRY, national: trimmed };

  const parsed = parsePhoneNumberFromString(trimmed);
  if (parsed) {
    const iso = parsed.country ?? countryForDial(parsed.countryCallingCode) ?? DEFAULT_COUNTRY;
    return { iso, national: parsed.formatNational() };
  }
  // Not parseable: keep the longest matching dialling code, the rest as typed.
  const digits = trimmed.slice(1);
  const match = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((c) => digits.startsWith(c.dial));
  return match
    ? { iso: countryForDial(match.dial) ?? match.iso, national: digits.slice(match.dial.length).trim() }
    : { iso: DEFAULT_COUNTRY, national: trimmed };
}

/** The two boxes joined into what's saved. Empty number -> "". */
export function joinPhone(iso: string, national: string): string {
  const typed = national.trim();
  if (!typed) return '';
  const parsed = parsePhoneNumberFromString(typed, iso as CountryCode);
  if (/^[\d\s\-().]+$/.test(typed) && hasRightLength(parsed)) return parsed!.formatInternational();
  const dial = COUNTRIES.find((c) => c.iso === iso)?.dial ?? '44';
  return `+${dial} ${typed.replace(/^0+/, '')}`;
}

/** What's wrong with the number in this country, or null when it's fine (or empty). */
export function phoneProblem(iso: string, national: string): string | null {
  const typed = national.trim();
  if (!typed) return null;
  if (!/^[\d\s\-().]+$/.test(typed)) return 'Please use digits only.';
  if (hasRightLength(parsePhoneNumberFromString(typed, iso as CountryCode))) return null;
  if (iso === 'GB') return UK_HINT;
  const name = COUNTRIES.find((c) => c.iso === iso)?.name ?? 'this country';
  return `That doesn’t look like a full phone number for ${name}. Check the number, or the country on the left.`;
}
