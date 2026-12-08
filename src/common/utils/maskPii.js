const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const FILENAME_EXTENSION_REGEX = /\.(pdf|docx?|xlsx?|csv|odt|ods|txt|rtf|jpe?g|png|gif)\b/i;
const FILENAME_REDACTED_MESSAGE = '[message omitted: may contain filename]';

// Masks emails in free-text error messages. Filenames can embed names but have no reliable
// boundaries in free text, so the whole message is omitted when one appears to be present
const maskPii = (text) => {
  if (text === undefined || text === null) {
    return text;
  }
  const masked = String(text).replace(EMAIL_REGEX, '[email]');
  return FILENAME_EXTENSION_REGEX.test(masked) ? FILENAME_REDACTED_MESSAGE : masked;
};

module.exports = { maskPii };
