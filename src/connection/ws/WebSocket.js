const { WebSocket } = require("wreq-js");
const Message = require("../../classes/Message");
const Guild = require("../../classes/Guild");
const Channel = require("../../classes/Channel");
const ClientUser = require("../../classes/ClientUser");
const {
  DEFAULT_CAPABILITIES,
  DEFAULT_LOCALE,
  DEFAULT_WREQ_OS,
  buildClientProperties,
  getClientBuildNumber,
  resolveBrowserPreset,
} = require("../clientProperties");
class DiscordWebSocket {
  constructor(client, token, options = {}) {
    this.client = client;
    this.token = token;
    this.options = options;
    this.browserProfile = resolveBrowserPreset(this.options?.browser);
    this.ws = null;
    this.heartbeatInterval = null;
    this.sequence = null;
    this.closeSequence = null;
    this.sessionId = null;
    this.resumeGatewayUrl = null;
    this.ready = false;
    this.hasEmittedReady = false;
    this.lastHeartbeatAcknowledged = true;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = this.options.maxReconnectAttempts ?? 5;
    this.reconnectTimer = null;
    this.identifyTimer = null;
    this.shouldReconnect = true;
    this.gatewayVersion = this.options.apiVersion || 9;
    this.gatewayUrl = `wss://gateway.discord.gg/?v=${this.gatewayVersion}&encoding=json`;
  }

  connect() {
    this.shouldReconnect = true;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const gatewayUrl = this.resumeGatewayUrl
      ? `${this.resumeGatewayUrl.replace(/\/$/, "")}/?v=${this.gatewayVersion}&encoding=json`
      : this.gatewayUrl;
    const userWsOptions =
      this.options?.ws && typeof this.options.ws === "object"
        ? this.options.ws
        : {};
    const webHeaders =
      this.browserProfile.isWebBrowser !== false
        ? {
            Origin: "https://discord.com",
            "Sec-Fetch-Dest": "empty",
            "Sec-Fetch-Mode": "websocket",
            "Sec-Fetch-Site": "cross-site",
          }
        : null;
    const wsOptions = {
      browser: this.browserProfile.wreqBrowser,
      os: this.browserProfile.wreqOs ?? DEFAULT_WREQ_OS,
      ...userWsOptions,
      headers: {
        "User-Agent": this.browserProfile.userAgent,
        ...this.browserProfile.extraHeaders,
        "Accept-Language": `${DEFAULT_LOCALE},en;q=0.9`,
        ...webHeaders,
        ...userWsOptions.headers,
      },
    };
    const ws = new WebSocket(gatewayUrl, wsOptions);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.client.emit("debug", "WebSocket connected");
      this.client.emit("connected");
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      this.handleMessage(event.data);
    };

    ws.onclose = (event) => {
      this.handleClose(ws, event.code, event.reason);
    };

    ws.onerror = (event) => {
      if (this.ws !== ws) return;

      const error = event?.error ?? event?.message ?? event;
      const err = error instanceof Error ? error : new Error(String(error));
      err.fatal = false;
      this.client.emit("error", err);
    };
  }

  /**
   * Handle a gateway socket closing.
   * @private
   * @param {WebSocket} ws - The socket that closed
   * @param {number} code - Gateway close code
   * @param {Buffer|string} reason - Close reason
   */
  handleClose(ws, code, reason) {
    if (this.ws !== ws) return;

    this.client.emit("debug", `WebSocket closed: ${code} - ${reason}`);
    const wasReady = this.ready;
    this.ws = null;
    this.ready = false;
    if (!wasReady && this.resumeGatewayUrl) {
      this.resumeGatewayUrl = null;
    }
    if (this.sequence !== null) this.closeSequence = this.sequence;
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.identifyTimer) {
      clearTimeout(this.identifyTimer);
      this.identifyTimer = null;
    }
    this.client.emit("disconnected", code, reason);

    const terminalCodes = [4003, 4004, 4010, 4011, 4012, 4013, 4014];

    if (terminalCodes.includes(code)) {
      this.shouldReconnect = false;
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.resetSession();

      const message =
        code === 4004 || code === 4003
          ? `Authentication failed (close code ${code}). Please check your token and try again.`
          : `Terminal gateway close code ${code}. Connection will not be restarted. (Reason: ${reason || "no reason"})`;
      this.emitFatalError(message, code);
      return;
    }

    if ([4005, 4007, 4009].includes(code)) {
      this.resetSession();
    }

    const reconnectableNormalClose =
      code === 1000 && this.shouldReconnect && this.hasEmittedReady;

    if ((code !== 1000 && this.shouldReconnect) || reconnectableNormalClose) {
      this.reconnect(code === 4000 ? 0 : undefined);
      return;
    }

    // A close before the first READY cannot resolve login and will not retry.
    if (!this.hasEmittedReady) {
      this.shouldReconnect = false;
      this.emitFatalError(
        `Gateway closed before ready (code ${code}${reason ? `: ${reason}` : ""}).`,
        code,
      );
    }
  }

  /**
   * Emit a terminal gateway error that callers can use to stop the client.
   * @private
   * @param {string} message - Error message
   * @param {number|string} code - Gateway close code or terminal state code
   */
  emitFatalError(message, code) {
    const error = new Error(message);
    error.code = code;
    error.fatal = true;
    this.client.emit("error", error);
  }

  disconnect() {
    this.shouldReconnect = false;
    this.ready = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.identifyTimer) {
      clearTimeout(this.identifyTimer);
      this.identifyTimer = null;
    }
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.close(1000, "Client disconnect");
    }
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  handleMessage(data) {
    let message;
    try {
      message = JSON.parse(data.toString());
    } catch (error) {
      this.client.emit(
        "debug",
        `Failed to parse gateway message: ${error && error.message ? error.message : String(error)}`,
      );
      return;
    }

    if (!message || typeof message !== "object" || Array.isArray(message)) {
      this.client.emit(
        "debug",
        "Ignoring gateway message that is not an object",
      );
      return;
    }

    if (message.s !== null && message.s !== undefined) {
      this.sequence = message.s;
    }

    switch (message.op) {
      case 10: // Hello
        if (
          !message.d ||
          typeof message.d.heartbeat_interval !== "number" ||
          !Number.isFinite(message.d.heartbeat_interval) ||
          message.d.heartbeat_interval <= 0
        ) {
          this.client.emit(
            "debug",
            "Ignoring gateway Hello with invalid heartbeat_interval",
          );
          return;
        }
        this.startHeartbeat(message.d.heartbeat_interval);
        if (this.sessionId && this.sequence !== null) {
          this.sendResume();
        } else {
          this.sendIdentify();
        }
        break;
      case 1: // Heartbeat requested
        this.sendHeartbeat();
        break;
      case 11: // Heartbeat acknowledged
        this.lastHeartbeatAcknowledged = true;
        break;
      case 7: // Reconnect requested
        this.client.emit("debug", "Discord requested a WebSocket reconnect");
        if (this.ws) this.ws.close(4000, "Gateway requested reconnect");
        break;
      case 9: // Invalid session
        this.handleInvalidSession(message.d);
        break;
      case 0: // Dispatch
        this.handleDispatch(message);
        break;
      default:
        this.client.emit("debug", `Unhandled op: ${message.op}`);
    }
  }

  sendIdentify() {
    const customProperties =
      this.options?.properties && typeof this.options.properties === "object"
        ? this.options.properties
        : {};
    const baseProperties =
      this.client?.rest?.clientProperties &&
      typeof this.client.rest.clientProperties === "object"
        ? this.client.rest.clientProperties
        : buildClientProperties({}, this.browserProfile.name);
    const payload = {
      op: 2,
      d: {
        token: this.token,
        capabilities: this.options?.capabilities ?? DEFAULT_CAPABILITIES,
        properties: {
          ...baseProperties,
          client_build_number: getClientBuildNumber(),
          is_fast_connect: false,
          gateway_connect_reasons: "AppSkeleton",
          ...customProperties,
        },
        presence: this.client.options.presence,
        compress: false,
        client_state: {
          guild_versions: {},
        },
        ...(this.options?.qosToken ? { qos_token: this.options.qosToken } : {}),
      },
    };
    this.send(payload);
  }

  sendResume() {
    this.send({
      op: 6,
      d: {
        token: this.token,
        session_id: this.sessionId,
        seq: this.sequence,
      },
    });
  }

  sendHeartbeat() {
    this.lastHeartbeatAcknowledged = false;
    this.send({
      op: 1,
      d: this.sequence,
    });
  }

  startHeartbeat(interval) {
    if (!Number.isFinite(interval) || interval <= 0) return;
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.lastHeartbeatAcknowledged = true;
    this.heartbeatInterval = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        if (!this.lastHeartbeatAcknowledged) {
          this.client.emit(
            "debug",
            "Heartbeat was not acknowledged; reconnecting WebSocket",
          );
          this.ws.close(4000, "Heartbeat acknowledgement timeout");
          return;
        }
        this.sendHeartbeat();
      }
    }, interval);
  }

  handleInvalidSession(resumable) {
    this.client.emit("debug", `Invalid session (resumable: ${resumable})`);
    if (this.identifyTimer) {
      clearTimeout(this.identifyTimer);
      this.identifyTimer = null;
    }

    if (
      resumable &&
      this.sessionId &&
      this.sequence !== null &&
      this.reconnectAttempts < this.maxReconnectAttempts
    ) {
      this.reconnectAttempts++;
      this.sendResume();
      return;
    }

    this.resetSession();
    this.ready = false;

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.disconnect();
      this.emitFatalError(
        `Max reconnect attempts reached (${this.maxReconnectAttempts}).`,
        "MAX_RECONNECTS",
      );
      this.client.emit("maxReconnects");
      return;
    }

    this.reconnectAttempts++;
    const delay = 1000 + Math.floor(Math.random() * 4000);
    this.client.emit("reconnecting", this.reconnectAttempts, delay);
    this.identifyTimer = setTimeout(() => {
      this.identifyTimer = null;
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendIdentify();
      }
    }, delay);
  }

  resetSession() {
    this.sessionId = null;
    this.client.sessionId = null;
    this.sequence = null;
    this.closeSequence = null;
    this.resumeGatewayUrl = null;
  }

  handleDispatch(message) {
    switch (message.t) {
      case "READY":
        if (!message.d || typeof message.d !== "object") return;
        this.sessionId = message.d.session_id;
        this.client.sessionId = message.d.session_id;
        this.resumeGatewayUrl = message.d.resume_gateway_url || null;
        if (message.d.user && typeof message.d.user === "object") {
          this.client.user = new ClientUser(this.client, message.d.user);
        }

        // Process guilds from READY payload
        if (Array.isArray(message.d.guilds)) {
          const mergedMembers = Array.isArray(message.d.merged_members)
            ? message.d.merged_members
            : [];
          for (let i = 0; i < message.d.guilds.length; i++) {
            const guildData = message.d.guilds[i];
            this.handleGuildCreate(guildData, mergedMembers[i]).catch((err) =>
              this.client.emit(
                "debug",
                `Failed to handle guild on READY: ${err && err.message ? err.message : String(err)}`,
              ),
            );
          }
        }

        // Private (DM/group DM) channels are only delivered on READY.
        for (const channelData of message.d.private_channels || []) {
          this.cacheChannel(channelData);
        }

        this.ready = true;
        this.reconnectAttempts = 0;
        if (this.hasEmittedReady) {
          this.client.emit("reidentified", message.d);
        } else {
          this.hasEmittedReady = true;
          this.client.emit("ready", message.d);
        }
        break;
      case "RESUMED": {
        const replayedEvents =
          this.sequence === null || this.closeSequence === null
            ? 0
            : Math.max(0, this.sequence - this.closeSequence);
        this.closeSequence = null;
        this.ready = true;
        this.reconnectAttempts = 0;
        this.client.emit("resumed", replayedEvents, message.d);
        break;
      }
      case "MESSAGE_CREATE": {
        if (!message.d || typeof message.d !== "object") return;
        const msg = new Message(this.client, message.d);
        this.client.emit("messageCreate", msg);
        break;
      }
      case "MESSAGE_UPDATE": {
        if (!message.d || typeof message.d !== "object") return;
        const msg = new Message(this.client, message.d);
        this.client.emit("messageUpdate", msg);
        break;
      }
      case "GUILD_CREATE": {
        if (!message.d || typeof message.d !== "object") return;
        this.handleGuildCreate(message.d).catch((err) =>
          this.client.emit(
            "debug",
            `Failed to handle GUILD_CREATE: ${err && err.message ? err.message : String(err)}`,
          ),
        );
        break;
      }
      case "GUILD_UPDATE": {
        this.handleGuildUpdate(message.d);
        break;
      }
      case "GUILD_DELETE": {
        this.handleGuildDelete(message.d);
        break;
      }
      case "GUILD_MEMBER_UPDATE": {
        this.handleGuildMemberUpdate(message.d);
        break;
      }
      case "GUILD_ROLE_CREATE": {
        this.handleGuildRoleCreate(message.d);
        break;
      }
      case "GUILD_ROLE_UPDATE": {
        this.handleGuildRoleUpdate(message.d);
        break;
      }
      case "GUILD_ROLE_DELETE": {
        this.handleGuildRoleDelete(message.d);
        break;
      }
      case "CHANNEL_CREATE": {
        const channel = this.cacheChannel(message.d);
        if (channel) this.client.emit("channelCreate", channel);
        break;
      }
      case "CHANNEL_UPDATE": {
        const previous = this.client.channels.get(message.d?.id) || null;
        const channel = this.cacheChannel(message.d);
        if (channel) this.client.emit("channelUpdate", channel, previous);
        break;
      }
      case "CHANNEL_DELETE": {
        const channel = this.uncacheChannel(message.d);
        if (channel) this.client.emit("channelDelete", channel);
        break;
      }
      case "THREAD_CREATE": {
        const channel = this.cacheChannel(message.d);
        if (channel) this.client.emit("threadCreate", channel);
        break;
      }
      case "THREAD_UPDATE": {
        const previous = this.client.channels.get(message.d?.id) || null;
        const channel = this.cacheChannel(message.d);
        if (channel) this.client.emit("threadUpdate", channel, previous);
        break;
      }
      case "THREAD_DELETE": {
        const channel = this.uncacheChannel(message.d);
        if (channel) this.client.emit("threadDelete", channel);
        break;
      }
      default:
        this.client.emit("dispatch", message);
    }
  }

  /**
   * Create or replace a cached channel from gateway data.
   * @private
   * @param {object} data - Raw channel data
   * @returns {Channel|null} The cached channel instance
   */
  cacheChannel(data) {
    if (!data || !data.id) return null;
    const channel = new Channel(this.client, this.client.rest, data);
    this.client.channels.set(channel.id, channel);
    return channel;
  }

  /**
   * Remove a channel from the cache.
   * @private
   * @param {object} data - Raw channel data from the gateway
   * @returns {Channel|null} The removed channel, or a detached instance if it
   * was not cached
   */
  uncacheChannel(data) {
    if (!data || !data.id) return null;
    const cached = this.client.channels.get(data.id) || null;
    this.client.channels.delete(data.id);
    return cached || new Channel(this.client, this.client.rest, data);
  }

  /**
   * Cache every channel and active thread sent with a guild.
   * @private
   * @param {object} data - GUILD_CREATE payload
   */
  cacheGuildChannels(data) {
    for (const channelData of data.channels || []) {
      this.cacheChannel(channelData);
    }
    for (const threadData of data.threads || []) {
      this.cacheChannel(threadData);
    }
  }

  /**
   * Apply a GUILD_UPDATE payload to the cached guild, preserving its members.
   * @private
   * @param {object} data - GUILD_UPDATE payload
   */
  handleGuildUpdate(data) {
    if (!data || !data.id) return;

    const previous = this.client.guilds.get(data.id) || null;
    const guild = new Guild(this.client, this.client.rest, data);

    if (previous) {
      guild._members = previous._members;
      for (const member of guild._members.values()) {
        if (member && typeof member === "object") {
          member.guild = guild;
          if ("_permissions" in member) member._permissions = null;
        }
      }
    }

    this.client.guilds.set(guild.id, guild);
    this.client.emit("guildUpdate", guild, previous);
  }

  /**
   * Remove a guild and its channels from the cache.
   * @private
   * @param {object} data - GUILD_DELETE payload
   */
  handleGuildDelete(data) {
    if (!data || !data.id) return;

    // `unavailable: true` means a guild outage; keep the cached data.
    if (data.unavailable) return;

    const guild = this.client.guilds.get(data.id) || null;
    this.client.guilds.delete(data.id);

    for (const [channelId, channel] of this.client.channels) {
      if (channel.guildId === data.id) {
        this.client.channels.delete(channelId);
      }
    }

    this.client.emit("guildDelete", guild);
  }

  async handleGuildCreate(data, mergedMembers = null) {
    if (!data || !data.id || data.unavailable) return;

    const guild = new Guild(this.client, this.client.rest, data);
    this.client.guilds.set(guild.id, guild);

    // GUILD_CREATE carries the full channel list (plus active threads), which
    // is the only automatic source for the channel cache.
    this.cacheGuildChannels(data);

    // Populate the client's member information for this guild
    const clientUserId = this.client.user?.id;
    if (clientUserId) {
      const membersList = Array.isArray(data.members)
        ? data.members
        : Array.isArray(mergedMembers)
          ? mergedMembers
          : null;
      const clientMember = membersList?.find(
        (member) => (member?.user?.id ?? member?.user_id) === clientUserId,
      );
      if (clientMember) {
        const GuildMember = require("../../classes/GuildMember");
        const memberData = clientMember.user
          ? clientMember
          : {
              ...clientMember,
              user: this.client.user.data ?? this.client.user,
            };
        const member = new GuildMember(this.client, memberData, guild);
        guild._members.set(clientUserId, member);
      }
    }

    this.client.emit("guildCreate", guild);
  }

  /**
   * Update a cached guild member when GUILD_MEMBER_UPDATE arrives.
   * @private
   * @param {object} data - GUILD_MEMBER_UPDATE payload
   */
  handleGuildMemberUpdate(data) {
    if (!data || !data.guild_id || !data.user?.id) return;
    const guild = this.client.guilds.get(data.guild_id);
    if (!guild) return;

    const GuildMember = require("../../classes/GuildMember");
    const previous = guild._members.get(data.user.id) || null;
    const member = new GuildMember(this.client, data, guild);
    guild._members.set(data.user.id, member);
    this.client.emit("guildMemberUpdate", member, previous);
  }

  /**
   * Invalidate cached member permissions for a guild.
   * @private
   * @param {Guild} guild - The cached guild
   */
  _invalidateGuildMemberPermissions(guild) {
    for (const member of guild._members.values()) {
      if (member && typeof member === "object" && "_permissions" in member) {
        member._permissions = null;
      }
    }
  }

  /**
   * Add or update a role in a cached guild on GUILD_ROLE_CREATE.
   * @private
   * @param {object} data - GUILD_ROLE_CREATE payload
   */
  handleGuildRoleCreate(data) {
    if (!data || !data.guild_id || !data.role?.id) return;
    const guild = this.client.guilds.get(data.guild_id);
    if (!guild) return;

    const roles = Array.isArray(guild.roles) ? [...guild.roles] : [];
    const index = roles.findIndex((r) => r.id === data.role.id);
    if (index === -1) {
      roles.push(data.role);
    } else {
      roles[index] = data.role;
    }
    guild.roles = roles;
    this._invalidateGuildMemberPermissions(guild);
  }

  /**
   * Update a role in a cached guild on GUILD_ROLE_UPDATE.
   * @private
   * @param {object} data - GUILD_ROLE_UPDATE payload
   */
  handleGuildRoleUpdate(data) {
    this.handleGuildRoleCreate(data);
  }

  /**
   * Remove a role from a cached guild on GUILD_ROLE_DELETE.
   * @private
   * @param {object} data - GUILD_ROLE_DELETE payload
   */
  handleGuildRoleDelete(data) {
    if (!data || !data.guild_id || !data.role_id) return;
    const guild = this.client.guilds.get(data.guild_id);
    if (!guild || !Array.isArray(guild.roles)) return;

    guild.roles = guild.roles.filter((r) => r.id !== data.role_id);
    this._invalidateGuildMemberPermissions(guild);
  }

  reconnect(delay) {
    if (this.reconnectTimer || !this.shouldReconnect) return;

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.shouldReconnect = false;
      this.emitFatalError(
        `Max reconnect attempts reached (${this.maxReconnectAttempts}).`,
        "MAX_RECONNECTS",
      );
      this.client.emit("maxReconnects");
      return;
    }

    this.reconnectAttempts++;
    if (delay === undefined) {
      delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    }
    this.client.emit("debug", `Reconnecting in ${delay}ms...`);
    this.client.emit("reconnecting", this.reconnectAttempts, delay);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }
}

module.exports = DiscordWebSocket;
