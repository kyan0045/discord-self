/**
 * Safely convert a value to BigInt, returning 0n for nullish or invalid inputs.
 * @param {*} value - Value to convert to BigInt
 * @returns {bigint} BigInt representation
 */
function toBigInt(value) {
  if (typeof value === "bigint") return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return /^\d+$/.test(trimmed) ? BigInt(trimmed) : 0n;
  }
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return BigInt(value);
  }
  return 0n;
}

/**
 * Normalize outgoing message payloads across 1-arg and 2-arg call shapes.
 * @param {string|object} content - Message content or payload object
 * @param {object} [options] - Additional message options
 * @param {object|null} [extra=null] - Extra fields merged last (e.g. message_reference)
 * @returns {string|object} Normalized payload
 */
function normalizeMessagePayload(content, options, extra = null) {
  const hasOptions = Boolean(options && typeof options === "object");
  const hasExtra = Boolean(extra && typeof extra === "object");

  if (typeof content === "string" && !hasOptions && !hasExtra) {
    return content;
  }

  const base =
    typeof content === "string"
      ? { content }
      : content && typeof content === "object"
        ? { ...content }
        : {};

  const payload = {
    ...base,
    ...(hasOptions ? options : null),
    ...(hasExtra ? extra : null),
  };

  if (payload.allowedMentions !== undefined) {
    if (payload.allowed_mentions === undefined) {
      payload.allowed_mentions = payload.allowedMentions;
    }
    delete payload.allowedMentions;
  }

  return payload;
}

module.exports = {
  toBigInt,
  normalizeMessagePayload,
};
