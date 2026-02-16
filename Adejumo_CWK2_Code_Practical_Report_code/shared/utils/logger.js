const fs = require('fs');
const path = require('path');

class Logger {
  constructor() {
    this.logDir = process.env.LOG_DIR || path.join(__dirname, '../../../logs');
    this.ensureLogDirectory();
  }

  ensureLogDirectory() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  getLogFilePath(level) {
    const date = new Date().toISOString().split('T')[0];
    return path.join(this.logDir, `${level}-${date}.log`);
  }

  formatLogMessage(level, message, metadata = {}) {
    const timestamp = new Date().toISOString();
    const metadataStr = Object.keys(metadata).length > 0 
      ? ` ${JSON.stringify(metadata)}` 
      : '';
    return `[${timestamp}] [${level.toUpperCase()}] ${message}${metadataStr}\n`;
  }

  writeToFile(level, message, metadata) {
    try {
      const logPath = this.getLogFilePath(level);
      const logMessage = this.formatLogMessage(level, message, metadata);
      fs.appendFileSync(logPath, logMessage, 'utf8');
    } catch (error) {
      console.error('Failed to write log to file:', error);
      console.log(this.formatLogMessage(level, message, metadata));
    }
  }

  error(error, context = {}) {
    // Normalize error to ensure it has required properties
    let normalizedError;
    if (error instanceof Error) {
      normalizedError = error;
    } else if (error && typeof error === 'object') {
      normalizedError = new Error(error.message || error.toString() || 'Unknown error');
      if (error.code) normalizedError.code = error.code;
      if (error.stack) normalizedError.stack = error.stack;
      if (error.statusCode) normalizedError.statusCode = error.statusCode;
      if (error.errorCode) normalizedError.errorCode = error.errorCode;
    } else if (typeof error === 'string') {
      // Handle string messages (should be Error objects, but handle gracefully)
      normalizedError = new Error(error);
      normalizedError.name = 'Error';
      Error.captureStackTrace(normalizedError);
    } else {
      normalizedError = new Error(String(error) || 'Unknown error');
    }

    // Ensure required properties exist
    if (!normalizedError.message) normalizedError.message = 'Unknown error';
    if (!normalizedError.name) normalizedError.name = normalizedError.constructor.name || 'Error';
    if (!normalizedError.stack) {
      Error.captureStackTrace(normalizedError);
    }

    const message = normalizedError.message;
    const metadata = {
      name: normalizedError.name,
      stack: normalizedError.stack,
      ...context,
      ...(normalizedError.statusCode && { statusCode: normalizedError.statusCode }),
      ...(normalizedError.errorCode && { errorCode: normalizedError.errorCode }),
      ...(normalizedError.code && { code: normalizedError.code }),
    };

    if (process.env.NODE_ENV !== 'test') {
      console.error(`[ERROR] ${message}`, metadata);
    }

    if (process.env.NODE_ENV !== 'test') {
      this.writeToFile('error', message, metadata);
    }
  }

  warn(message, metadata = {}) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn(`[WARN] ${message}`, metadata);
    }
    
    if (process.env.NODE_ENV !== 'test') {
      this.writeToFile('warn', message, metadata);
    }
  }

  info(message, metadata = {}) {
    console.log(`[INFO] ${message}`, metadata);
    
    if (process.env.NODE_ENV === 'development' && process.env.NODE_ENV !== 'test') {
      this.writeToFile('info', message, metadata);
    }
  }

  debug(message, metadata = {}) {
    if (process.env.NODE_ENV === 'development') {
      console.debug(`[DEBUG] ${message}`, metadata);
    }
  }
}

module.exports = new Logger();

