const DiscordAPIError = require("../../classes/DiscordAPIError");

/**
 * Convert a color value to Discord's expected integer format
 * @param {*} color - Color value (hex string, number, etc.)
 * @returns {number|null} Integer color value or null
 */
function resolveColor(color) {
  if (color === null || color === undefined) return null;
  if (typeof color === "number") {
    return Number.isFinite(color) ? color : null;
  }
  if (typeof color === "string") {
    const trimmed = color.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("#")) {
      const parsed = parseInt(trimmed.slice(1), 16);
      return Number.isNaN(parsed) ? null : parsed;
    }
    if (/^0x[0-9a-f]+$/i.test(trimmed)) {
      return parseInt(trimmed.slice(2), 16);
    }
    if (/^\d{7,}$/.test(trimmed)) {
      const decimal = Number(trimmed);
      return Number.isSafeInteger(decimal) && decimal <= 0xffffff
        ? decimal
        : null;
    }
    if (/^[0-9a-f]{1,6}$/i.test(trimmed)) {
      return parseInt(trimmed, 16);
    }
    return null;
  }
  return null;
}

function sleepWithSignal(ms, signal) {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason instanceof Error
        ? signal.reason
        : new Error(String(signal.reason || "Aborted")),
    );
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new Error(String(signal.reason || "Aborted")),
      );
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

class WebhookClient {
  /**
   * Create a new WebhookClient
   * @param {string|object} urlOrId - The webhook URL, an object containing `id` and `token` (or `url`), or just the webhook ID
   * @param {string|object} [tokenOrOptions={}] - The webhook token (if first arg is ID) or default options
   * @param {object} [options={}] - Default options for the webhook (if first two args are ID and token)
   */
  constructor(urlOrId, tokenOrOptions = {}, options = {}) {
    const secondArg = tokenOrOptions || {};
    const thirdArg = options || {};

    if (typeof urlOrId === "object" && urlOrId !== null) {
      // constructor({ id, token, url, ...options }, options)
      const data = urlOrId;

      if (data.url) {
        this.url = data.url.split(/[?#]/, 1)[0].replace(/\/+$/, "");
        try {
          const parsed = WebhookClient.parseURL(data.url);
          this.id = parsed.id;
          this.token = parsed.token;
        } catch {
          // Ignore parse errors for custom/mock URLs
        }
      } else if (data.id && data.token) {
        this.id = data.id.toString();
        this.token = data.token;
        this.url = `https://discord.com/api/webhooks/${this.id}/${this.token}`;
      } else {
        throw new Error(
          "WebhookClient requires either a URL or an ID and Token",
        );
      }

      this.options = {
        ...data,
        ...secondArg,
        username: secondArg.username ?? data.username ?? null,
        avatarURL: secondArg.avatarURL ?? data.avatarURL ?? null,
      };

      // Clean up internal keys from options
      delete this.options.id;
      delete this.options.token;
      delete this.options.url;
    } else if (
      typeof urlOrId === "string" &&
      typeof tokenOrOptions === "string"
    ) {
      // constructor(id, token, options)
      this.id = urlOrId;
      this.token = tokenOrOptions;
      this.url = `https://discord.com/api/webhooks/${this.id}/${this.token}`;
      this.options = {
        username: thirdArg.username || null,
        avatarURL: thirdArg.avatarURL || null,
        ...thirdArg,
      };
    } else if (typeof urlOrId === "string") {
      // constructor(url, options)
      this.url = urlOrId.split(/[?#]/, 1)[0].replace(/\/+$/, "");
      try {
        const parsed = WebhookClient.parseURL(urlOrId);
        this.id = parsed.id;
        this.token = parsed.token;
      } catch {
        // Ignore parse errors for custom/mock URLs
      }
      this.options = {
        username: secondArg.username || null,
        avatarURL: secondArg.avatarURL || null,
        ...secondArg,
      };
    } else {
      throw new Error(
        "Invalid parameters provided to WebhookClient constructor",
      );
    }
  }

  /**
   * Build a webhook endpoint URL with query parameters.
   * @private
   * @param {string} [pathname=""] - Path suffix (e.g. `/messages/123`)
   * @param {object} [query={}] - Query parameters
   * @returns {string} Full request URL
   */
  _buildURL(pathname = "", query = {}) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, String(value));
      }
    }
    const qs = params.toString();
    return `${this.url}${pathname}${qs ? `?${qs}` : ""}`;
  }

  /**
   * Return a token-redacted path for error reporting.
   * @private
   * @param {string} [pathname=""] - Path suffix
   * @returns {string} Redacted webhook path
   */
  _getErrorPath(pathname = "") {
    return `/webhooks/${this.id || "unknown"}${pathname}`;
  }

  /**
   * Prepare JSON or multipart FormData body and headers for a webhook request.
   * @private
   * @param {object} payload - Built webhook payload
   * @returns {{body: string|FormData, headers: object}}
   */
  _prepareRequestBody(payload) {
    const filesToUpload = [];
    const keepAttachments = [];

    const rawAttachments = payload.attachments || [];
    if (Array.isArray(rawAttachments)) {
      for (const att of rawAttachments) {
        if (
          att &&
          typeof att === "object" &&
          (att.data !== undefined || att.attachment !== undefined)
        ) {
          filesToUpload.push(att);
        } else {
          keepAttachments.push(att);
        }
      }
    }

    const rawFiles = payload.files || [];
    if (Array.isArray(rawFiles)) {
      for (const file of rawFiles) {
        if (
          file &&
          typeof file === "object" &&
          (file.data !== undefined || file.attachment !== undefined)
        ) {
          filesToUpload.push(file);
        } else if (file !== undefined && file !== null) {
          filesToUpload.push({ data: file });
        }
      }
    }

    const headers = {};
    if (filesToUpload.length > 0) {
      const formData = new FormData();

      const uploadedAttachmentsMetadata = filesToUpload.map((file, index) => {
        const filename = file.name || `file_${index}`;
        const description = file.description || null;
        return {
          id: index,
          filename,
          description,
        };
      });

      payload.attachments = [
        ...keepAttachments,
        ...uploadedAttachmentsMetadata,
      ];

      delete payload.files;

      formData.append("payload_json", JSON.stringify(payload));

      filesToUpload.forEach((file, index) => {
        const fileData = file.data ?? file.attachment;
        const filename = file.name || `file_${index}`;
        const blob = new Blob([fileData]);
        formData.append(`files[${index}]`, blob, filename);
      });

      return { body: formData, headers };
    }

    headers["Content-Type"] = "application/json";
    return { body: JSON.stringify(payload), headers };
  }

  /**
   * Execute a webhook fetch with 429 retry handling and AbortSignal support.
   * @private
   */
  async _fetchWithRetry(url, init, errorPrefix, errorPath) {
    const maxRetries = 3;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const response = await fetch(url, init);
      if (response.status === 429) {
        const error = await response.json().catch(() => ({}));
        if (attempt === maxRetries - 1) {
          throw new DiscordAPIError(
            `${errorPrefix}: ${error.message || "Rate limited"}`,
            429,
            errorPath,
            error,
          );
        }
        const rawBodyRetry = error?.retry_after;
        const bodyRetryAfter =
          rawBodyRetry !== null &&
          rawBodyRetry !== undefined &&
          rawBodyRetry !== ""
            ? Number(rawBodyRetry)
            : NaN;
        const resetAfter = parseFloat(
          response.headers.get("x-ratelimit-reset-after"),
        );
        const headerRetryAfter = parseFloat(
          response.headers.get("retry-after"),
        );
        const retryAfterSeconds = Number.isFinite(bodyRetryAfter)
          ? bodyRetryAfter
          : Number.isFinite(resetAfter)
            ? resetAfter
            : headerRetryAfter;
        const delayMs = Number.isFinite(retryAfterSeconds)
          ? Math.max(0, retryAfterSeconds * 1000)
          : 2000;
        await sleepWithSignal(delayMs, init?.signal);
        continue;
      }

      if (!response.ok && response.status !== 204) {
        const error = await response
          .json()
          .catch(() => ({ message: "Unknown error" }));
        throw new DiscordAPIError(
          `${errorPrefix}: ${error.message}`,
          response.status,
          errorPath,
          error,
        );
      }

      return response;
    }
  }

  /**
   * Send a message to the webhook
   * @param {string|object|Array} content - Message content, a payload object, or an array of embeds
   * @param {object} [options={}] - Additional options for this specific message
   * @returns {Promise<object|null>} The sent message data, or null if no content is returned
   * @throws {DiscordAPIError} If the request fails
   */
  async send(content, options = {}) {
    const opts = options || {};
    let payload;

    // Handle different input types
    if (typeof content === "string") {
      // send('content', { embeds: [...] })
      payload = this._buildPayload(content, opts);
    } else if (Array.isArray(content)) {
      // send([embed1, embed2])
      payload = this._buildPayload(undefined, { ...opts, embeds: content });
    } else if (content && typeof content === "object") {
      const hasMessageKeys =
        content.content !== undefined ||
        content.embeds !== undefined ||
        content.files !== undefined ||
        content.attachments !== undefined ||
        content.components !== undefined;
      const hasEmbedKeys =
        content.title !== undefined ||
        content.description !== undefined ||
        content.fields !== undefined ||
        content.image !== undefined ||
        content.thumbnail !== undefined ||
        content.author !== undefined ||
        content.footer !== undefined ||
        content.color !== undefined;
      if (!hasMessageKeys && hasEmbedKeys) {
        // send(embed)
        payload = this._buildPayload(undefined, { ...opts, embeds: [content] });
      } else {
        // send({ content: 'text', embeds: [...] })
        payload = this._buildPayload(content, opts);
      }
    } else {
      // Fallback
      payload = this._buildPayload(undefined, opts);
    }

    const threadId =
      opts.threadId ??
      opts.thread_id ??
      (content && typeof content === "object" && !Array.isArray(content)
        ? (content.threadId ?? content.thread_id)
        : undefined);

    const { body: requestBody, headers } = this._prepareRequestBody(payload);
    const url = this._buildURL("", { wait: "true", thread_id: threadId });

    const response = await this._fetchWithRetry(
      url,
      {
        method: "POST",
        headers,
        body: requestBody,
        ...(opts.signal ? { signal: opts.signal } : null),
      },
      "Webhook send failed",
      this._getErrorPath(),
    );

    return await response.json().catch(() => null);
  }

  /**
   * Edit a previously sent message
   * @param {string} messageId - ID of the message to edit
   * @param {string|object} content - New content or payload object
   * @param {object} [options={}] - Additional options
   * @returns {Promise<object|null>} The edited message data
   * @throws {DiscordAPIError} If the request fails
   */
  async edit(messageId, content, options = {}) {
    const opts = options || {};
    const payload = this._buildPayload(content, opts, {
      includeProfile: false,
    });
    const threadId =
      opts.threadId ??
      opts.thread_id ??
      (content && typeof content === "object"
        ? (content.threadId ?? content.thread_id)
        : undefined);

    const { body: requestBody, headers } = this._prepareRequestBody(payload);
    const url = this._buildURL(`/messages/${messageId}`, {
      thread_id: threadId,
    });

    const response = await this._fetchWithRetry(
      url,
      {
        method: "PATCH",
        headers,
        body: requestBody,
        ...(opts.signal ? { signal: opts.signal } : null),
      },
      "Webhook edit failed",
      this._getErrorPath(`/messages/${messageId}`),
    );

    return await response.json().catch(() => null);
  }

  /**
   * Delete a message sent by this webhook
   * @param {string} messageId - ID of the message to delete
   * @param {object} [options={}] - Additional options
   * @returns {Promise<true>}
   * @throws {DiscordAPIError} If the request fails
   */
  async delete(messageId, options = {}) {
    const opts = options || {};
    const url = this._buildURL(`/messages/${messageId}`, {
      thread_id: opts.threadId ?? opts.thread_id,
    });

    await this._fetchWithRetry(
      url,
      {
        method: "DELETE",
        ...(opts.signal ? { signal: opts.signal } : null),
      },
      "Webhook delete failed",
      this._getErrorPath(`/messages/${messageId}`),
    );

    return true;
  }

  /**
   * Fetch a message sent by this webhook
   * @param {string} messageId - ID of the message to fetch
   * @param {object} [options={}] - Additional options
   * @returns {Promise<object>} The message data
   * @throws {DiscordAPIError} If the request fails
   */
  async fetchMessage(messageId, options = {}) {
    const opts = options || {};
    const url = this._buildURL(`/messages/${messageId}`, {
      thread_id: opts.threadId ?? opts.thread_id,
    });

    const response = await this._fetchWithRetry(
      url,
      opts.signal ? { signal: opts.signal } : {},
      "Webhook fetch failed",
      this._getErrorPath(`/messages/${messageId}`),
    );

    return await response.json();
  }

  /**
   * Build the payload for webhook requests.
   * @param {string|object|undefined} content - The main content for the payload.
   * @param {object} [options={}] - Additional options to include.
   * @param {object} [config={}] - Payload builder options.
   * @param {boolean} [config.includeProfile=true] - Whether to include username and avatar_url.
   * @returns {object} The constructed payload.
   * @private
   */
  _buildPayload(content, options = {}, { includeProfile = true } = {}) {
    const opts = options || {};
    const payload = {};

    // Handle content (string or object)
    if (typeof content === "string") {
      payload.content = content;
    } else if (content && typeof content === "object") {
      Object.assign(payload, content);
    }

    if (includeProfile) {
      const username =
        opts.username ?? payload.username ?? this.options.username;
      if (username) {
        payload.username = username;
      }

      const avatarUrl =
        opts.avatarURL ??
        opts.avatar_url ??
        payload.avatar_url ??
        payload.avatarURL ??
        this.options.avatarURL;
      if (avatarUrl) {
        payload.avatar_url = avatarUrl;
      }
    } else {
      delete payload.username;
      delete payload.avatar_url;
    }
    delete payload.avatarURL;

    if (opts.embeds !== undefined) {
      payload.embeds = opts.embeds;
    }
    if (Array.isArray(payload.embeds)) {
      payload.embeds = payload.embeds.map((embed) => ({
        ...embed,
        color: resolveColor(embed.color),
      }));
    }

    if (opts.tts !== undefined) {
      payload.tts = opts.tts;
    }
    if (opts.allowedMentions !== undefined) {
      payload.allowed_mentions = opts.allowedMentions;
    } else if (payload.allowedMentions !== undefined) {
      if (payload.allowed_mentions === undefined) {
        payload.allowed_mentions = payload.allowedMentions;
      }
    }
    delete payload.allowedMentions;

    if (opts.attachments !== undefined) {
      payload.attachments = opts.attachments;
    }
    if (opts.files !== undefined) {
      payload.files = opts.files;
    }
    if (opts.components !== undefined) {
      payload.components = opts.components;
    }
    if (opts.flags !== undefined) {
      payload.flags = opts.flags;
    }

    delete payload.threadId;
    delete payload.thread_id;

    return payload;
  }

  /**
   * Create a simple embed object.
   * @param {object} [data={}] - Embed data.
   * @returns {object} The embed object.
   */
  static createEmbed(data = {}) {
    return {
      title: data.title || null,
      description: data.description || null,
      url: data.url || null,
      timestamp: data.timestamp || null,
      color: resolveColor(data.color),
      footer: data.footer
        ? {
            text: data.footer.text,
            icon_url: data.footer.iconURL || data.footer.icon_url,
          }
        : null,
      image: data.image
        ? typeof data.image === "string"
          ? { url: data.image }
          : data.image
        : null,
      thumbnail: data.thumbnail
        ? typeof data.thumbnail === "string"
          ? { url: data.thumbnail }
          : data.thumbnail
        : null,
      author: data.author
        ? {
            name: data.author.name,
            url: data.author.url,
            icon_url: data.author.iconURL || data.author.icon_url,
          }
        : null,
      fields: data.fields || [],
    };
  }

  /**
   * Parse a webhook URL to get its ID and token.
   * @param {string} url - The webhook URL.
   * @returns {{id: string, token: string}} The webhook ID and token.
   * @throws {Error} If the URL is invalid.
   */
  static parseURL(url) {
    if (typeof url !== "string") {
      throw new Error("Invalid webhook URL");
    }
    const match = url.match(
      /(?:ptb\.|canary\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/(\d+)\/([^/?#]+)/,
    );
    if (!match) {
      throw new Error("Invalid webhook URL");
    }
    return {
      id: match[1],
      token: match[2],
    };
  }
}

module.exports = WebhookClient;
