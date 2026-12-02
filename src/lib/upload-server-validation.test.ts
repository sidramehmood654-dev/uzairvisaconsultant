import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  validateServerUpload,
} from "../../supabase/functions/_shared/upload-validation";

const pdfBytes = new TextEncoder().encode("%PDF-1.7\nminimal file\n%%EOF");
const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01, 0xff, 0xd9]);

function pngBytes(): Uint8Array {
  const bytes = new Uint8Array(45);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(bytes.buffer).setUint32(8, 13);
  bytes.set(new TextEncoder().encode("IHDR"), 12);
  new DataView(bytes.buffer).setUint32(16, 1);
  new DataView(bytes.buffer).setUint32(20, 1);
  bytes.set(new TextEncoder().encode("IEND"), 37);
  return bytes;
}

const validate = (overrides: Partial<Parameters<typeof validateServerUpload>[0]> = {}) =>
  validateServerUpload({
    category: "passport-copy",
    fileName: "passport.pdf",
    contentType: "application/pdf",
    size: pdfBytes.length,
    bytes: pdfBytes,
    ...overrides,
  });

describe("server upload validation", () => {
  it("accepts supported document and photo formats when their signatures match", () => {
    expect(validate().valid).toBe(true);
    expect(validate({
      category: "applicant-photo",
      fileName: "portrait.jpg",
      contentType: "image/jpeg",
      size: jpegBytes.length,
      bytes: jpegBytes,
    })).toMatchObject({ valid: true, mimeType: "image/jpeg" });
    expect(validate({
      category: "applicant-photo",
      fileName: "portrait.png",
      contentType: "image/png",
      size: pngBytes().length,
      bytes: pngBytes(),
    })).toMatchObject({ valid: true, mimeType: "image/png" });
  });

  it("rejects unsupported extensions and PDF files in the photo field", () => {
    expect(validate({ fileName: "passport.docx" }).valid).toBe(false);
    expect(validate({ category: "applicant-photo" }).valid).toBe(false);
  });

  it("rejects content that does not match the claimed extension and MIME type", () => {
    expect(validate({ bytes: new TextEncoder().encode("plain text") })).toMatchObject({ valid: false });
    expect(validate({ contentType: "image/png" })).toMatchObject({ valid: false });
  });

  it("enforces the existing 10 MB maximum on the server", () => {
    const maxSizedPdf = new Uint8Array(MAX_UPLOAD_BYTES);
    maxSizedPdf.set(new TextEncoder().encode("%PDF-1.7\n"));
    maxSizedPdf.set(new TextEncoder().encode("%%EOF"), MAX_UPLOAD_BYTES - 5);

    expect(validate({ size: MAX_UPLOAD_BYTES, bytes: maxSizedPdf }).valid).toBe(true);
    expect(validate({ size: MAX_UPLOAD_BYTES + 1 })).toMatchObject({
      valid: false,
      error: expect.stringContaining("10 MB"),
    });
  });

  it("rejects unknown upload categories", () => {
    expect(validate({ category: "passport-photo" })).toMatchObject({ valid: false });
  });
});