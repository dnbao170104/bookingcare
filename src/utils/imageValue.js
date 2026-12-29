"use strict";

const isValidImageValue = (value, maxLength = 9_000_000) => {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string" || value.length > maxLength) return false;
  if (
    /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/.test(
      value,
    )
  ) {
    return true;
  }
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
};

module.exports = { isValidImageValue };
