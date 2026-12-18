import { AppError } from "./errors.js";

const MEDIA_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);
const URL_MEDIA_EXTENSIONS = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 10 * 1024 * 1024;

function isAllowedMediaType(type) {
  return MEDIA_TYPES.has(type);
}

function maxBytesFor(type) {
  return type.startsWith("video/") ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
}

function matchesMediaSignature(type, data) {
  if (type === "image/jpeg") {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (type === "image/png") {
    return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (type === "image/gif") {
    const header = data.subarray(0, 6).toString("ascii");
    return header === "GIF87a" || header === "GIF89a";
  }
  if (type === "image/webp") {
    return (
      data.length >= 12 &&
      data.toString("ascii", 0, 4) === "RIFF" &&
      data.toString("ascii", 8, 12) === "WEBP"
    );
  }
  if (type === "video/webm") {
    return (
      data.length >= 8 &&
      data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
      data.subarray(0, 64).includes(Buffer.from("webm"))
    );
  }
  if (type === "video/mp4" || type === "video/quicktime") {
    if (data.length < 12 || data.toString("ascii", 4, 8) !== "ftyp") return false;
    const brand = data.toString("ascii", 8, 12);
    return type === "video/quicktime" ? brand === "qt  " : brand !== "qt  ";
  }
  return false;
}

function parseDataUrl(value) {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(value);
  if (!match || !isAllowedMediaType(match[1].toLowerCase())) {
    throw new AppError(400, "El comprobante debe ser una imagen o video permitido");
  }
  const type = match[1].toLowerCase();
  const encoded = match[2];
  const data = Buffer.from(encoded, "base64");
  if (
    data.length === 0 ||
    data.length > maxBytesFor(type) ||
    data.toString("base64") !== encoded ||
    !matchesMediaSignature(type, data)
  ) {
    throw new AppError(400, "El comprobante no coincide con su tipo, supera el tamaño permitido o no es válido");
  }
  return { proofUrl: value, proofType: type };
}

function parseMediaUrl(value, proofType) {
  if (typeof value !== "string" || value.length > 2048) {
    throw new AppError(400, "La URL del comprobante no es válida");
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new AppError(400, "La URL del comprobante no es válida");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new AppError(400, "El comprobante debe usar una URL HTTPS válida");
  }

  const extension = url.pathname.split(".").pop()?.toLowerCase();
  const inferredType = URL_MEDIA_EXTENSIONS[extension];
  const type = typeof proofType === "string" ? proofType.toLowerCase() : inferredType;
  if (!type || !isAllowedMediaType(type) || (inferredType && inferredType !== type)) {
    throw new AppError(400, "Indica un tipo de imagen o video permitido para el comprobante");
  }
  return { proofUrl: url.toString(), proofType: type };
}

export function validateProof({ proofDataUrl, proofUrl, proofType } = {}) {
  if (proofDataUrl === undefined && proofUrl === undefined) return {};
  if (proofDataUrl !== undefined && proofUrl !== undefined) {
    throw new AppError(400, "Envía proofDataUrl o proofUrl, no ambos");
  }
  if (proofDataUrl !== undefined) {
    if (typeof proofDataUrl !== "string") {
      throw new AppError(400, "proofDataUrl debe ser una cadena válida");
    }
    return parseDataUrl(proofDataUrl);
  }
  return parseMediaUrl(proofUrl, proofType);
}
