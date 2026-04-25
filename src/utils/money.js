/**
 * Integer-based money math (cents). Never use floats for money.
 */

function centsToDollars(cents) {
  return (cents / 100).toFixed(2);
}

function dollarsToCents(dollars) {
  return Math.round(dollars * 100);
}

/**
 * Compute percentage discount in cents, rounded down.
 */
function percentageDiscount(amountCents, percentage) {
  return Math.floor((amountCents * Number(percentage)) / 100);
}

module.exports = { centsToDollars, dollarsToCents, percentageDiscount };
