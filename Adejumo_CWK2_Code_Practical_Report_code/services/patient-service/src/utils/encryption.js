const crypto = require('crypto');

/**
 * Encryption Utilities
 * Provides encryption and decryption for sensitive data
 */

// Get encryption key from environment or use default (for development only)
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'default_32_character_encryption_key_here_change_in_production';
const ALGORITHM = 'aes-256-cbc';

/**
 * Derive key from password using scrypt
 * @param {string} password - Password to derive key from
 * @param {Buffer} salt - Salt for key derivation
 * @returns {Promise<Buffer>} Derived key
 */
function deriveKey(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 32, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

/**
 * Encrypt text
 * @param {string} text - Text to encrypt
 * @returns {string} Encrypted text in format "iv:encryptedData"
 */
function encrypt(text) {
  if (!text) return text;
  
  try {
    // Generate random IV for each encryption
    const iv = crypto.randomBytes(16);
    
    // Use ENCRYPTION_KEY directly (should be 32 bytes for AES-256)
    // If key is shorter, pad it; if longer, truncate it
    let key = Buffer.from(ENCRYPTION_KEY, 'utf8');
    if (key.length < 32) {
      key = Buffer.concat([key, Buffer.alloc(32 - key.length)]);
    } else if (key.length > 32) {
      key = key.slice(0, 32);
    }
    
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    // Return IV and encrypted data separated by colon
    return `${iv.toString('hex')}:${encrypted}`;
  } catch (error) {
    console.error('Encryption error:', error);
    throw new Error('Failed to encrypt data');
  }
}

/**
 * Decrypt text
 * @param {string} encryptedText - Encrypted text in format "iv:encryptedData"
 * @returns {string} Decrypted text
 */
function decrypt(encryptedText) {
  if (!encryptedText) return encryptedText;
  
  try {
    // Split IV and encrypted data
    const parts = encryptedText.split(':');
    if (parts.length !== 2) {
      // If not in expected format, assume it's not encrypted (backward compatibility)
      return encryptedText;
    }
    
    const iv = Buffer.from(parts[0], 'hex');
    const encrypted = parts[1];
    
    // Use ENCRYPTION_KEY directly (should be 32 bytes for AES-256)
    let key = Buffer.from(ENCRYPTION_KEY, 'utf8');
    if (key.length < 32) {
      key = Buffer.concat([key, Buffer.alloc(32 - key.length)]);
    } else if (key.length > 32) {
      key = key.slice(0, 32);
    }
    
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  } catch (error) {
    console.error('Decryption error:', error);
    // Return original if decryption fails (might be unencrypted data)
    return encryptedText;
  }
}

module.exports = {
  encrypt,
  decrypt
};

