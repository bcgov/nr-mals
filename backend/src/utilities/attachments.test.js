import { describe, it, expect } from "vitest";
import {
  DEFAULT_MAX_SIZE_MB,
  TITLE_MAX_LENGTH,
  getMaxSizeMb,
  getMaxSizeBytes,
  validateTitle,
  isPdf,
  sanitizeFileName,
  contentDisposition,
} from "./attachments";

describe("getMaxSizeMb / getMaxSizeBytes", () => {
  it("defaults to 5 MB when unset", () => {
    expect(DEFAULT_MAX_SIZE_MB).toBe(5);
    expect(getMaxSizeMb({})).toBe(5);
    expect(getMaxSizeBytes({})).toBe(5 * 1024 * 1024);
  });

  it("uses ATTACHMENT_MAX_SIZE_MB when it is a positive number", () => {
    expect(getMaxSizeMb({ ATTACHMENT_MAX_SIZE_MB: "10" })).toBe(10);
    expect(getMaxSizeBytes({ ATTACHMENT_MAX_SIZE_MB: "2.5" })).toBe(
      2.5 * 1024 * 1024
    );
  });

  it.each(["", "abc", "0", "-3"])("falls back to the default for %j", (v) => {
    expect(getMaxSizeMb({ ATTACHMENT_MAX_SIZE_MB: v })).toBe(5);
  });
});

describe("validateTitle", () => {
  it("trims and accepts a normal title", () => {
    expect(validateTitle("  Inspection report ")).toEqual({
      value: "Inspection report",
    });
  });

  it("accepts exactly 256 characters", () => {
    const title = "x".repeat(TITLE_MAX_LENGTH);
    expect(validateTitle(title)).toEqual({ value: title });
  });

  it("rejects more than 256 characters", () => {
    expect(validateTitle("x".repeat(257)).error).toMatch(/256/);
  });

  it.each([undefined, null, "", "   ", 42])("rejects %j", (title) => {
    expect(validateTitle(title).error).toBe("A title is required.");
  });
});

describe("isPdf", () => {
  it("accepts content starting with %PDF-", () => {
    expect(isPdf(Buffer.from("%PDF-1.7\n..."))).toBe(true);
  });

  it.each([
    ["empty", Buffer.alloc(0)],
    ["too short", Buffer.from("%PD")],
    ["not a pdf", Buffer.from("PK\u0003\u0004 zip file")],
    ["pdf header later in file", Buffer.from("junk%PDF-1.7")],
    ["not a buffer", "%PDF-1.7"],
  ])("rejects %s", (_label, value) => {
    expect(isPdf(value)).toBe(false);
  });
});

describe("sanitizeFileName", () => {
  it("keeps a normal name", () => {
    expect(sanitizeFileName("Dairy Scan.pdf")).toBe("Dairy Scan.pdf");
  });

  it("strips directories", () => {
    expect(sanitizeFileName("C:\\Users\\me\\report.pdf")).toBe("report.pdf");
    expect(sanitizeFileName("../../etc/report.pdf")).toBe("report.pdf");
  });

  it("removes control characters and quotes", () => {
    expect(sanitizeFileName('bad"\r\nname.pdf')).toBe("badname.pdf");
  });

  it("keeps accented characters", () => {
    expect(sanitizeFileName("rapport-été.pdf")).toBe("rapport-été.pdf");
  });

  it.each([undefined, "", "   ", "..", "folder/"])(
    "falls back to attachment.pdf for %j",
    (name) => {
      expect(sanitizeFileName(name)).toBe("attachment.pdf");
    }
  );

  it("limits the length to 255 characters", () => {
    expect(sanitizeFileName(`${"a".repeat(300)}.pdf`)).toHaveLength(255);
  });
});

describe("contentDisposition", () => {
  it("includes an ASCII fallback and the UTF-8 name", () => {
    expect(contentDisposition("rapport-été (1).pdf")).toBe(
      "attachment; filename=\"rapport-_t_ (1).pdf\"; filename*=UTF-8''rapport-%C3%A9t%C3%A9%20%281%29.pdf"
    );
  });

  it("cannot be broken by quotes or new lines in the name", () => {
    const header = contentDisposition('a"; evil=1\r\n.pdf');
    expect(header).not.toMatch(/[\r\n]/);
    expect(header.startsWith('attachment; filename="a; evil=1.pdf"')).toBe(
      true
    );
  });
});
