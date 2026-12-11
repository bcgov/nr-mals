// Helpers for licence PDF attachments (MALS2-125).

const DEFAULT_MAX_SIZE_MB = 5;
const TITLE_MAX_LENGTH = 256;
const FILE_NAME_MAX_LENGTH = 255;
const DEFAULT_FILE_NAME = "attachment.pdf";
const PDF_MIME_TYPE = "application/pdf";
const PDF_SIGNATURE = Buffer.from("%PDF-", "ascii");

// Maximum upload size in MB, from ATTACHMENT_MAX_SIZE_MB. Falls back to the
// default when unset or not a positive number.
function getMaxSizeMb(env = process.env) {
  const parsed = Number(env.ATTACHMENT_MAX_SIZE_MB);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_SIZE_MB;
}

function getMaxSizeBytes(env = process.env) {
  return Math.floor(getMaxSizeMb(env) * 1024 * 1024);
}

// Returns { value } with the trimmed title, or { error } with a message.
function validateTitle(title) {
  if (typeof title !== "string" || title.trim() === "") {
    return { error: "A title is required." };
  }
  const value = title.trim();
  if (value.length > TITLE_MAX_LENGTH) {
    return {
      error: `The title must be ${TITLE_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { value };
}

// Checks the file contents, not the extension or the browser-supplied type.
function isPdf(buffer) {
  return (
    Buffer.isBuffer(buffer) &&
    buffer.length >= PDF_SIGNATURE.length &&
    buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)
  );
}

// Keeps only the base name and drops control characters, so the stored name
// is safe to show and to send back in a Content-Disposition header.
function sanitizeFileName(name) {
  if (typeof name !== "string") {
    return DEFAULT_FILE_NAME;
  }
  const baseName = name.split(/[\\/]/).pop();
  // eslint-disable-next-line no-control-regex
  const cleaned = baseName.replace(/[\u0000-\u001f\u007f"]/g, "").trim();
  if (cleaned === "" || cleaned === "." || cleaned === "..") {
    return DEFAULT_FILE_NAME;
  }
  return cleaned.slice(0, FILE_NAME_MAX_LENGTH);
}

// Content-Disposition with an ASCII fallback plus the UTF-8 name (RFC 6266).
function contentDisposition(fileName) {
  const safeName = sanitizeFileName(fileName);
  const asciiName = safeName.replace(/[^\x20-\x7e]/g, "_").replace(/\\/g, "_");
  const encodedName = encodeURIComponent(safeName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`;
}

module.exports = {
  DEFAULT_MAX_SIZE_MB,
  TITLE_MAX_LENGTH,
  PDF_MIME_TYPE,
  getMaxSizeMb,
  getMaxSizeBytes,
  validateTitle,
  isPdf,
  sanitizeFileName,
  contentDisposition,
};
