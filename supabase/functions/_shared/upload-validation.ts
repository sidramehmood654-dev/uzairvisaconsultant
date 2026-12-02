export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const UPLOAD_CATEGORIES = [
  "passport-copy",
  "applicant-photo",
  "bank-statement",
  "travel-insurance",
  "accommodation-booking",
  "admission-employment",
  "police-clearance",
  "other-visa-document",
] as const;

export type UploadCategory = (typeof UPLOAD_CATEGORIES)[number];

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

const PHOTO_CATEGORIES = new Set<UploadCategory>(["applicant-photo"]);

export interface ServerUploadInput {
  category: string;
  fileName: string;
  contentType: string;
  size: number;
  bytes: Uint8Array;
}

export type ServerUploadValidation =
  | { valid: true; mimeType: string }
  | { valid: false; error: string };

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 8 || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") return false;
  const tail = new TextDecoder().decode(bytes.slice(-1024)).trimEnd();
  return tail.endsWith("%%EOF");
}

function hasJpegSignature(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || !startsWith(bytes, [0xff, 0xd8, 0xff])) return false;
  for (let index = Math.max(2, bytes.length - 4096); index < bytes.length - 1; index += 1) {
    if (bytes[index] === 0xff && bytes[index + 1] === 0xd9) return true;
  }
  return false;
}

function hasPngSignature(bytes: Uint8Array): boolean {
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 45 || !startsWith(bytes, pngSignature)) return false;
  if (new TextDecoder().decode(bytes.slice(12, 16)) !== "IHDR") return false;
  if (new TextDecoder().decode(bytes.slice(-8, -4)) !== "IEND") return false;
  const width = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(16);
  const height = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(20);
  return width > 0 && height > 0;
}

export function validateServerUpload(input: ServerUploadInput): ServerUploadValidation {
  if (!UPLOAD_CATEGORIES.includes(input.category as UploadCategory)) {
    return { valid: false, error: "Choose a valid document type before uploading." };
  }

  const category = input.category as UploadCategory;
  const extension = input.fileName.split(".").pop()?.toLowerCase() ?? "";
  const expectedMime = MIME_BY_EXTENSION[extension];

  if (!Number.isSafeInteger(input.size) || input.size <= 0) {
    return { valid: false, error: "This file is empty or invalid. Choose a non-empty file." };
  }
  if (input.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: "This file is larger than 10 MB. Choose a smaller file." };
  }
  if (input.bytes.byteLength !== input.size) {
    return { valid: false, error: "The uploaded file could not be verified. Choose the file again and retry." };
  }
  if (!expectedMime || (PHOTO_CATEGORIES.has(category) && !expectedMime.startsWith("image/"))) {
    return {
      valid: false,
      error: PHOTO_CATEGORIES.has(category)
        ? "Applicant photos must be JPG or PNG. Choose a JPG or PNG image."
        : "Only PDF, JPG and PNG files are accepted.",
    };
  }
  if (input.contentType && input.contentType.toLowerCase() !== expectedMime) {
    return { valid: false, error: "The file type does not match its file name. Choose a genuine PDF, JPG or PNG file." };
  }

  const signatureMatches = extension === "pdf"
    ? hasPdfSignature(input.bytes)
    : extension === "png"
      ? hasPngSignature(input.bytes)
      : hasJpegSignature(input.bytes);

  if (!signatureMatches) {
    return { valid: false, error: "The file contents do not match a valid PDF, JPG or PNG. Choose a different file." };
  }

  return { valid: true, mimeType: expectedMime };
}