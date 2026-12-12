export const TITLE_MAX_LENGTH = 256;
export const DEFAULT_MAX_SIZE_MB = 5;

// e.g. 2048 -> "2 KB", 2202009 -> "2.1 MB"
export function formatFileSize(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return "";
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Returns an error message for the chosen file, or null when it is fine.
// The server checks the file contents as well; this gives faster feedback.
export function validateFile(file, maxSizeMb = DEFAULT_MAX_SIZE_MB) {
  if (!file) return "Please choose a PDF file.";
  const isPdfName = /\.pdf$/i.test(file.name || "");
  const isPdfType = file.type === "application/pdf";
  if (!isPdfName && !isPdfType) return "Only PDF files can be attached.";
  if (file.size === 0) return "The file is empty.";
  if (file.size > maxSizeMb * 1024 * 1024) {
    return `The file must be ${maxSizeMb} MB or smaller.`;
  }
  return null;
}
