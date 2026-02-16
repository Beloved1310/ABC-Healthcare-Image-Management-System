/**
 * Decimal Precision Utilities
 * Ensures accurate financial calculations without floating-point errors
 */

/**
 * Round to 2 decimal places (for currency)
 * @param {number} value - Value to round
 * @returns {number} Rounded value
 */
function roundToCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Add two numbers with precision
 * @param {number} a - First number
 * @param {number} b - Second number
 * @returns {number} Sum rounded to 2 decimals
 */
function add(a, b) {
  return roundToCurrency(a + b);
}

/**
 * Subtract two numbers with precision
 * @param {number} a - First number
 * @param {number} b - Second number
 * @returns {number} Difference rounded to 2 decimals
 */
function subtract(a, b) {
  return roundToCurrency(a - b);
}

/**
 * Multiply two numbers with precision
 * @param {number} a - First number
 * @param {number} b - Second number
 * @returns {number} Product rounded to 2 decimals
 */
function multiply(a, b) {
  return roundToCurrency(a * b);
}

/**
 * Divide two numbers with precision
 * @param {number} a - Numerator
 * @param {number} b - Denominator
 * @returns {number} Quotient rounded to 2 decimals
 */
function divide(a, b) {
  if (b === 0) {
    throw new Error('Division by zero');
  }
  return roundToCurrency(a / b);
}

/**
 * Calculate percentage
 * @param {number} amount - Base amount
 * @param {number} percentage - Percentage value (e.g., 8.5 for 8.5%)
 * @returns {number} Percentage amount rounded to 2 decimals
 */
function percentage(amount, percentage) {
  return roundToCurrency(amount * (percentage / 100));
}

/**
 * Sum array of numbers with precision
 * @param {Array<number>} numbers - Array of numbers to sum
 * @returns {number} Sum rounded to 2 decimals
 */
function sum(numbers) {
  if (!Array.isArray(numbers) || numbers.length === 0) {
    return 0;
  }
  const total = numbers.reduce((acc, num) => acc + num, 0);
  return roundToCurrency(total);
}

/**
 * Format number as currency string
 * @param {number} value - Value to format
 * @param {string} currency - Currency symbol (default: '$')
 * @returns {string} Formatted currency string
 */
function formatCurrency(value, currency = '$') {
  return `${currency}${value.toFixed(2)}`;
}

module.exports = {
  roundToCurrency,
  add,
  subtract,
  multiply,
  divide,
  percentage,
  sum,
  formatCurrency
};

