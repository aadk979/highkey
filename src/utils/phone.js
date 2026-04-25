/**
 * Normalize a phone number: strip spaces, dashes, parens. Keep leading +.
 */
function normalizePhone(phone) {
  if (!phone) return '';
  return phone.replace(/[\s\-()]/g, '');
}

/**
 * Normalize country code: ensure leading +.
 */
function normalizeCountryCode(code) {
  if (!code) return '';
  const cleaned = code.replace(/[\s\-()]/g, '');
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

module.exports = { normalizePhone, normalizeCountryCode };
