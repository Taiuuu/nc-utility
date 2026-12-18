import { LICENSE_KEY_ALPHABET, LICENSE_KEY_LENGTH, LICENSE_KEY_PREFIX } from './constants.ts';

export function normalizeLicenseKey(input: string): string {
  let normalized = input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');

  if (normalized.length === LICENSE_KEY_LENGTH + 2 && normalized.startsWith(LICENSE_KEY_PREFIX)) {
    normalized = normalized.slice(LICENSE_KEY_PREFIX.length);
  }

  return normalized;
}

export function computeLicenseKeyChecksum(payload15: string): string {
  if (payload15.length !== LICENSE_KEY_LENGTH - 1) {
    throw new Error('License key payload must contain 15 symbols');
  }

  let weightedSum = 0;
  for (let index = 0; index < payload15.length; index += 1) {
    const symbolIndex = LICENSE_KEY_ALPHABET.indexOf(payload15[index] ?? '');
    if (symbolIndex < 0) {
      throw new Error('Invalid license key symbol');
    }
    weightedSum += (symbolIndex + 1) * (index + 1);
  }

  return LICENSE_KEY_ALPHABET[weightedSum % LICENSE_KEY_ALPHABET.length] ?? '';
}

export function isValidLicenseKeyFormat(input: string): boolean {
  const normalized = normalizeLicenseKey(input);
  if (normalized.length !== LICENSE_KEY_LENGTH) {
    return false;
  }
  if (![...normalized].every((symbol) => LICENSE_KEY_ALPHABET.includes(symbol))) {
    return false;
  }

  return normalized[15] === computeLicenseKeyChecksum(normalized.slice(0, 15));
}

export function formatLicenseKey(normalized16: string): string {
  const normalized = normalizeLicenseKey(normalized16);
  if (normalized.length !== LICENSE_KEY_LENGTH) {
    throw new Error('License key must contain 16 symbols');
  }

  return `${LICENSE_KEY_PREFIX}-${normalized.slice(0, 4)}-${normalized.slice(4, 8)}-${normalized.slice(8, 12)}-${normalized.slice(12, 16)}`;
}

export function licenseKeyHint(input: string): string {
  const normalized = normalizeLicenseKey(input);
  return normalized.slice(-4);
}
