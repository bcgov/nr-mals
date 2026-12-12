import { formatFileSize, validateFile } from "./attachmentUtility";

const MB = 1024 * 1024;
const fakeFile = (name, size, type = "application/pdf") => ({ name, size, type });

describe("formatFileSize", () => {
  test.each([
    [0, "0 B"],
    [512, "512 B"],
    [2048, "2 KB"],
    [2.1 * MB, "2.1 MB"],
  ])("formats %d bytes as %s", (bytes, expected) => {
    expect(formatFileSize(bytes)).toBe(expected);
  });

  test.each([undefined, null, -1, NaN])("returns blank for %p", (bytes) => {
    expect(formatFileSize(bytes)).toBe("");
  });
});

describe("validateFile", () => {
  test("accepts a PDF under the limit", () => {
    expect(validateFile(fakeFile("scan.pdf", 2 * MB))).toBeNull();
  });

  test("accepts a PDF exactly at the limit", () => {
    expect(validateFile(fakeFile("scan.pdf", 5 * MB))).toBeNull();
  });

  test("accepts a .PDF name even when the browser gives no type", () => {
    expect(validateFile(fakeFile("SCAN.PDF", 100, ""))).toBeNull();
  });

  test("requires a file", () => {
    expect(validateFile(null)).toBe("Please choose a PDF file.");
  });

  test("rejects other file types", () => {
    expect(validateFile(fakeFile("photo.jpg", 100, "image/jpeg"))).toBe(
      "Only PDF files can be attached."
    );
  });

  test("rejects an empty file", () => {
    expect(validateFile(fakeFile("scan.pdf", 0))).toBe("The file is empty.");
  });

  test("rejects a file over the limit", () => {
    expect(validateFile(fakeFile("scan.pdf", 5 * MB + 1))).toBe(
      "The file must be 5 MB or smaller."
    );
  });

  test("uses the configured limit", () => {
    expect(validateFile(fakeFile("scan.pdf", 8 * MB), 10)).toBeNull();
    expect(validateFile(fakeFile("scan.pdf", 3 * MB), 2)).toBe(
      "The file must be 2 MB or smaller."
    );
  });
});
