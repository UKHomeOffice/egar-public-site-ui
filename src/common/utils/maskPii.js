const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const FILENAME_REGEX = /[^\s/\\'"]+\.(pdf|docx?|xlsx?|csv|odt|ods|txt|rtf|jpe?g|png)\b/gi;

// Masks emails and filenames (which can embed names) in free-text error messages
const maskPii = (text) => {
  if (text === undefined || text === null) {
    return text;
  }
  return String(text).replace(EMAIL_REGEX, '[email]').replace(FILENAME_REGEX, '[filename]');
};

module.exports = { maskPii };
