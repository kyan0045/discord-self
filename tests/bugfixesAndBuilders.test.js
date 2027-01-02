const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { EventEmitter } = require("node:events");

const wreqPath = require.resolve("wreq-js");
const origWreq = require(wreqPath);
if (!global.fetch) {
  throw new Error("Expected global.fetch to exist in Node >= 20");
}
require.cache[wreqPath].exports = {
  ...origWreq,
  fetch: (...args) => global.fetch(...args),
};

const pkg = require("../package.json");
const rootExports = require("../src/index");
const {
  Client,
  WebhookClient,
  Permissions,
  ActionRow,
  SelectMenu,
  RestManager,
} = rootExports;
const Channel = require("../src/classes/Channel");
const Guild = require("../src/classes/Guild");
const GuildMember = require("../src/classes/GuildMember");
const Message = require("../src/classes/Message");
const User = require("../src/classes/User");
const ClientUser = require("../src/classes/ClientUser");
const DiscordWebSocket = require("../src/connection/ws/WebSocket");
const {
  DEFAULT_CLIENT_BUILD_NUMBER,
  fetchClientBuildNumber,
} = require("../src/connection/clientProperties");

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  const values = new Map(
    Object.entries(headers).map(([key, value]) => [
      key.toLowerCase(),
      String(value),
    ]),
  );

  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => values.get(name.toLowerCase()) ?? null },
    json: async () => body,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  };
}

test("Client.connect() does not open orphaned WebSockets on disconnect() or superseding login()", async (t) => {
  const clientPropsPath = require.resolve("../src/connection/clientProperties");
  const discordWsPath = require.resolve("../src/connection/ws/WebSocket");
  const clientPath = require.resolve("../src/classes/Client");
  const origClientProps = require.cache[clientPropsPath];
  const origDiscordWs = require.cache[discordWsPath];
  const origClient = require.cache[clientPath];
  const origWreqExports = require.cache[wreqPath].exports;

  const createdSockets = [];
  class MockWebSocket extends EventEmitter {
    constructor(url, options) {
      super();
      this.url = url;
      this.options = options;
      this.readyState = 1;
      this.closed = false;
      createdSockets.push(this);
    }
    close() {
      this.closed = true;
    }
  }
  MockWebSocket.OPEN = 1;
  MockWebSocket.CONNECTING = 0;

  let releaseBuild;
  let buildCalls = 0;
  const gates = [];

  t.after(() => {
    require.cache[wreqPath].exports = origWreqExports;
    require.cache[clientPropsPath] = origClientProps;
    require.cache[discordWsPath] = origDiscordWs;
    require.cache[clientPath] = origClient;
  });

  require.cache[wreqPath].exports = {
    ...origWreqExports,
    WebSocket: MockWebSocket,
  };
  require.cache[clientPropsPath] = {
    id: clientPropsPath,
    filename: clientPropsPath,
    loaded: true,
    exports: {
      ...origClientProps.exports,
      fetchClientBuildNumber: () => {
        buildCalls++;
        return new Promise((resolve) => {
          releaseBuild = resolve;
          gates.push(resolve);
        });
      },
    },
  };
  delete require.cache[discordWsPath];
  delete require.cache[clientPath];
  const FreshClient = require("../src/classes/Client");

  // 1. disconnect() during fetchClientBuildNumber prevents socket creation
  const client1 = new FreshClient();
  const login1 = client1.login("token-1");
  await new Promise((resolve) => setImmediate(resolve));
  client1.disconnect();
  await assert.rejects(login1, /disconnected/);
  releaseBuild(710000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(createdSockets.length, 0);

  // 2. superseding login() prevents first connect() from opening a socket
  const client2 = new FreshClient();
  const firstLogin = client2.login("token-a");
  await new Promise((resolve) => setImmediate(resolve));
  const secondLogin = client2.login("token-b");
  await assert.rejects(firstLogin, /superseded/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(buildCalls, 3);
  gates[1](710001);
  gates[2](710002);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(createdSockets.length, 1);
  assert.equal(client2.ws.token, "token-b");
  client2.emit("ready", {});
  await secondLogin;
  client2.destroy();
});

test("allowedMentions is normalized in 1-arg and 2-arg payloads and User#send forwards options", async () => {
  const client = new Client();
  const sent = [];
  const edited = [];

  client.rest = {
    sendMessage: async (_channelId, payload) => {
      sent.push(payload);
      return { id: "m2", channel_id: "c1", author: { id: "u1" } };
    },
    editMessage: async (_channelId, _messageId, payload) => {
      edited.push(payload);
      return { id: "m1", channel_id: "c1", author: { id: "u1" } };
    },
    createDM: async () => ({ id: "dm1", type: 1 }),
  };

  const ch = new Channel(client, client.rest, { id: "c1", type: 0 });
  client.channels.set("c1", ch);

  await ch.send({ content: "@everyone", allowedMentions: { parse: [] } });
  assert.deepEqual(sent.at(-1), {
    content: "@everyone",
    allowed_mentions: { parse: [] },
  });

  await client.sendMessage("c1", {
    content: "@here",
    allowedMentions: { parse: [] },
  });
  assert.deepEqual(sent.at(-1), {
    content: "@here",
    allowed_mentions: { parse: [] },
  });

  const msg = new Message(client, {
    id: "m1",
    channel_id: "c1",
    author: { id: "u1", username: "a" },
  });
  await msg.reply({ content: "hi", allowedMentions: { parse: [] } });
  assert.deepEqual(sent.at(-1), {
    content: "hi",
    allowed_mentions: { parse: [] },
    message_reference: { message_id: "m1" },
  });

  await msg.edit({ content: "ed", allowedMentions: { parse: [] } });
  assert.deepEqual(edited.at(-1), {
    content: "ed",
    allowed_mentions: { parse: [] },
  });

  const user = new User(client, { id: "u2", username: "bob" });
  await user.send("hello", { allowedMentions: { parse: [] } });
  assert.deepEqual(sent.at(-1), {
    content: "hello",
    allowed_mentions: { parse: [] },
  });
});

test("WebhookClient handles 1-arg profile overrides, resolveColor, createEmbed objects, image embeds, 429 retry, and signal", async (t) => {
  const webhook = new WebhookClient(
    "https://discord.com/api/webhooks/123456/secret-token",
    { username: "DefaultBot", avatarURL: "https://example.com/default.png" },
  );

  const requests = [];
  let attempt = 0;
  const origFetch = global.fetch;
  t.after(() => {
    global.fetch = origFetch;
  });
  global.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    attempt++;
    if (attempt === 1) {
      return jsonResponse(
        { message: "Rate limited", retry_after: 0 },
        { status: 429, headers: { "x-ratelimit-reset-after": "0" } },
      );
    }
    return jsonResponse({ id: "m1" });
  };

  // 1-arg payload username/avatarURL override client defaults + 429 retry
  await webhook.send({
    content: "hello",
    username: "OverrideBot",
    avatarURL: "https://example.com/override.png",
  });
  assert.equal(requests.length, 2);
  const body1 = JSON.parse(requests[1].options.body);
  assert.equal(body1.username, "OverrideBot");
  assert.equal(body1.avatar_url, "https://example.com/override.png");
  assert.equal(body1.avatarURL, undefined);

  // Image-only embed sent as single object
  await webhook.send({ image: { url: "https://example.com/pic.png" } });
  const body2 = JSON.parse(requests.at(-1).options.body);
  assert.deepEqual(body2.embeds, [
    { image: { url: "https://example.com/pic.png" }, color: null },
  ]);

  // createEmbed accepts both string and object image/thumbnail + color formats
  const embed = WebhookClient.createEmbed({
    color: "0x00ff00",
    image: { url: "https://example.com/img.png" },
    thumbnail: "https://example.com/thumb.png",
  });
  assert.equal(embed.color, 0x00ff00);
  assert.deepEqual(embed.image, { url: "https://example.com/img.png" });
  assert.deepEqual(embed.thumbnail, { url: "https://example.com/thumb.png" });

  assert.equal(
    WebhookClient.createEmbed({ color: "16711680" }).color,
    16711680,
  );
  assert.equal(WebhookClient.createEmbed({ color: "not-a-color" }).color, null);

  // AbortSignal cancels 429 retry wait
  global.fetch = async () =>
    jsonResponse({ message: "Rate limited", retry_after: 5 }, { status: 429 });
  const controller = new AbortController();
  const pending = webhook.send("hi", { signal: controller.signal });
  controller.abort(new Error("aborted-webhook"));
  await assert.rejects(pending, /aborted-webhook/);
});

test("GuildMember#permissions avoids undefined owner match and threads inherit parent overwrites", () => {
  const client = new Client();
  const guild = new Guild(client, client.rest, {
    id: "g1",
    roles: [{ id: "g1", permissions: "0" }],
  });
  const member = new GuildMember(client, { roles: [] }, guild);
  assert.equal(member.id, undefined);
  assert.equal(guild.ownerId, undefined);
  assert.equal(member.hasPermission("ADMINISTRATOR"), false);

  const parent = new Channel(client, client.rest, {
    id: "p1",
    guild_id: "g1",
    type: 0,
    permission_overwrites: [
      {
        id: "g1",
        type: 0,
        allow: Permissions.FLAGS.SEND_MESSAGES.toString(),
        deny: "0",
      },
    ],
  });
  client.channels.set("p1", parent);

  const thread = new Channel(client, client.rest, {
    id: "t1",
    guild_id: "g1",
    parent_id: "p1",
    type: 11,
  });
  assert.equal(thread.permissionsFor(member).has("SEND_MESSAGES"), true);
});

test("RestManager constructor makes zero network calls, discord_android omits web headers, sendMessage sets enforce_nonce, getRouteKey handles 20-digit/webhooks, and bucket lock aborts cleanly", async (t) => {
  let fetchCalls = 0;
  const origFetch = global.fetch;
  t.after(() => {
    global.fetch = origFetch;
  });
  global.fetch = async () => {
    fetchCalls++;
    return jsonResponse({});
  };

  const androidRest = new RestManager("token", 9, {
    browser: "discord_android",
  });
  assert.equal(fetchCalls, 0);

  let capturedHeaders = null;
  let capturedBody = null;
  global.fetch = async (_url, options) => {
    capturedHeaders = options.headers;
    capturedBody = options.body;
    return jsonResponse({ id: "m1" });
  };

  await androidRest.sendMessage("12345678901234567890", "hello");
  assert.equal(capturedHeaders.Origin, undefined);
  assert.equal(capturedHeaders.Referer, undefined);
  assert.equal(capturedHeaders["Sec-Fetch-Dest"], undefined);
  const parsedBody = JSON.parse(capturedBody);
  assert.equal(parsedBody.enforce_nonce, true);

  // 20-digit snowflakes and webhook token redaction
  assert.equal(
    androidRest.getRouteKey(
      "/channels/12345678901234567890/messages/12345678901234567890",
      "DELETE",
    ),
    "DELETE:/channels/12345678901234567890/messages/{id}",
  );
  assert.equal(
    androidRest.getRouteKey(
      "/webhooks/123456789012345678/super-secret-token/messages/987654321098765432",
      "PATCH",
    ),
    "PATCH:/webhooks/123456789012345678/{token}/messages/{id}",
  );

  // acquireBucketLock aborts cleanly without deadlocking subsequent requests
  const bucketHeaders = new Headers({
    "x-ratelimit-bucket": "bucket-lock-test",
    "x-ratelimit-remaining": "5",
    "x-ratelimit-reset-after": "60",
    "x-ratelimit-limit": "5",
  });
  androidRest.updateRateLimits("/channels/1/messages", "POST", bucketHeaders);
  androidRest.updateRateLimits("/channels/1/messages", "PATCH", bucketHeaders);

  let releaseFirst;
  let firstStartedResolve;
  const firstStarted = new Promise((resolve) => {
    firstStartedResolve = resolve;
  });
  global.fetch = async (_url, options) => {
    if (options.method === "POST") {
      firstStartedResolve();
      await new Promise((resolve) => {
        releaseFirst = resolve;
      });
    }
    return jsonResponse({ ok: true });
  };

  const p1 = androidRest.request("/channels/1/messages", { method: "POST" });
  await firstStarted;

  const controller = new AbortController();
  const p2 = androidRest.request("/channels/1/messages", {
    method: "PATCH",
    signal: controller.signal,
  });
  const p3 = androidRest.request("/channels/1/messages", { method: "DELETE" });

  // Wait a tick so p2 enters acquireBucketLock behind p1
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort(new Error("cancelled-in-lock"));
  await assert.rejects(p2, /cancelled-in-lock/);

  releaseFirst();
  await Promise.all([p1, p3]);
  assert.equal(androidRest.bucketLocks.size, 0);
  androidRest.destroy();
});

test("WebSocket omits web headers for discord_android and handles READY.merged_members, GUILD_MEMBER_UPDATE, and GUILD_ROLE_*", async () => {
  const client = new Client({ browser: "discord_android" });
  client.user = new User(client, { id: "self", username: "me" });
  const ws = new DiscordWebSocket(client, "token", client.options);

  // Verify discord_android WebSocket header omission
  const wsPath = require.resolve("wreq-js");
  const origWsClass = require.cache[wsPath].exports.WebSocket;
  let capturedWsOptions = null;
  class StubWs {
    constructor(_url, options) {
      capturedWsOptions = options;
      this.readyState = 1;
    }
    close() {}
  }
  StubWs.OPEN = 1;
  StubWs.CONNECTING = 0;
  require.cache[wsPath].exports.WebSocket = StubWs;
  try {
    // Re-require WebSocket module so it picks up StubWs if needed, or check via constructor
    const discordWsPath = require.resolve("../src/connection/ws/WebSocket");
    delete require.cache[discordWsPath];
    const FreshWs = require("../src/connection/ws/WebSocket");
    const fresh = new FreshWs(client, "token", client.options);
    fresh.connect();
    assert.equal(capturedWsOptions.headers.Origin, undefined);
    assert.equal(capturedWsOptions.headers["Sec-Fetch-Dest"], undefined);
  } finally {
    require.cache[wsPath].exports.WebSocket = origWsClass;
  }

  // READY.merged_members populates guild.members.me
  ws.handleDispatch({
    t: "READY",
    d: {
      session_id: "s1",
      user: { id: "self", username: "me" },
      guilds: [
        {
          id: "g1",
          name: "Guild",
          roles: [
            { id: "g1", permissions: "0" },
            { id: "r1", permissions: "0" },
          ],
        },
      ],
      merged_members: [[{ user_id: "self", roles: ["r1"] }]],
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  const guild = client.getGuild("g1");
  assert.ok(guild.members.me);
  assert.equal(guild.members.me.hasPermission("SEND_MESSAGES"), false);

  // GUILD_ROLE_UPDATE invalidates cached member permissions
  ws.handleDispatch({
    t: "GUILD_ROLE_UPDATE",
    d: {
      guild_id: "g1",
      role: {
        id: "r1",
        permissions: Permissions.FLAGS.SEND_MESSAGES.toString(),
      },
    },
  });
  assert.equal(guild.members.me.hasPermission("SEND_MESSAGES"), true);

  // GUILD_ROLE_DELETE removes role and invalidates cached permissions
  ws.handleDispatch({
    t: "GUILD_ROLE_DELETE",
    d: { guild_id: "g1", role_id: "r1" },
  });
  assert.equal(guild.members.me.hasPermission("SEND_MESSAGES"), false);

  // GUILD_MEMBER_UPDATE updates member and emits guildMemberUpdate
  const updates = [];
  client.on("guildMemberUpdate", (m, prev) => updates.push([m, prev]));
  ws.handleDispatch({
    t: "GUILD_MEMBER_UPDATE",
    d: {
      guild_id: "g1",
      user: { id: "self", username: "me" },
      nick: "Neo",
      roles: [],
    },
  });
  assert.equal(updates.length, 1);
  assert.equal(guild.members.me.nick, "Neo");
});

test("ActionRow, SelectMenu, and Message#selectMenu validate inputs, normalize emojis/defaults, and prefer exact value over label", async () => {
  assert.throws(() => SelectMenu.resolveType(""), RangeError);
  assert.throws(() => SelectMenu.resolveType("   "), RangeError);
  assert.throws(() => SelectMenu.resolveType(99), RangeError);

  const stringMenu = new SelectMenu()
    .setCustomId("pick")
    .addOption({ label: "Red", value: "red", emoji: "<:heart:123456>" })
    .addOption({ label: "Fire", value: "fire", emoji: "🔥" });
  const row = new ActionRow(stringMenu);
  const rowJson = row.toJSON();
  assert.equal(rowJson.type, 1);
  assert.deepEqual(rowJson.components[0].options[0].emoji, {
    name: "heart",
    id: "123456",
  });
  assert.deepEqual(rowJson.components[0].options[1].emoji, { name: "🔥" });

  const userMenu = SelectMenu.user({ customId: "u" }).setDefaultValues("111");
  assert.deepEqual(userMenu.toJSON().default_values, [
    { id: "111", type: "user" },
  ]);

  // Message#selectMenu prefers exact value match over earlier option's label
  const client = new Client();
  client.sessionId = "sess1";
  const submitted = [];
  client.rest = {
    selectMenu: async (...args) => {
      submitted.push(args);
      return {};
    },
  };
  const msg = new Message(client, {
    id: "m1",
    channel_id: "c1",
    guild_id: "g1",
    author: { id: "app1" },
    components: [
      {
        type: 1,
        components: [
          {
            type: 3,
            custom_id: "menu",
            min_values: 1,
            max_values: 2,
            options: [
              { label: "target", value: "wrong_value" },
              { label: "Second", value: "target" },
            ],
          },
        ],
      },
    ],
  });

  await msg.selectMenu("target");
  assert.deepEqual(submitted.at(-1)[6], ["target"]);
  await assert.rejects(msg.selectMenu([]), /at least 1/);
  await assert.rejects(
    msg.selectMenu(["target", "target", "target"]),
    /at most 2/,
  );
});

test("TypeScript declarations exist, package.json types/exports resolve, and all runtime exports are declared", () => {
  const rootDir = path.resolve(__dirname, "..");
  assert.ok(fs.existsSync(path.join(rootDir, pkg.types)));

  for (const [subpath, entry] of Object.entries(pkg.exports)) {
    assert.ok(entry.types, `Missing types for export ${subpath}`);
    assert.ok(entry.default, `Missing default for export ${subpath}`);
    assert.ok(
      fs.existsSync(path.join(rootDir, entry.types)),
      `Missing file ${entry.types}`,
    );
    assert.ok(
      fs.existsSync(path.join(rootDir, entry.default)),
      `Missing file ${entry.default}`,
    );
    assert.equal(Object.keys(entry)[0], "types");
  }

  const dts = fs.readFileSync(path.join(rootDir, pkg.types), "utf8");
  for (const exportName of Object.keys(rootExports)) {
    assert.match(
      dts,
      new RegExp(`export\\s+(?:declare\\s+)?class\\s+${exportName}\\b`),
      `Missing declaration for ${exportName} in src/index.d.ts`,
    );
  }

  for (const typeOnly of [
    "User",
    "ClientUser",
    "GuildMember",
    "Guild",
    "Channel",
    "Message",
  ]) {
    assert.doesNotMatch(
      dts,
      new RegExp(`export\\s+(?:declare\\s+)?class\\s+${typeOnly}\\b`),
      `${typeOnly} should not be exported as a runtime class`,
    );
    assert.match(
      dts,
      new RegExp(`export\\s+type\\s*\\{[^}]*\\b${typeOnly}\\b[^}]*\\}`),
      `${typeOnly} should be exported via export type`,
    );
  }
});

test("ClientUser presence helpers handle defaults, null presence, and disconnected state", () => {
  const client = new Client({ presence: null });
  const sent = [];
  const user = new ClientUser(client, { id: "self", username: "me" });

  assert.throws(() => user.setPresence({ status: "dnd" }), /not connected/);

  client.ws = {
    ready: true,
    send: (payload) => sent.push(payload),
  };

  user.setPresence();
  assert.deepEqual(sent.at(-1), {
    op: 3,
    d: { status: "online", since: 0, activities: [], afk: false },
  });

  client.options.presence = null;
  user.setStatus("dnd");
  assert.equal(sent.at(-1).d.status, "dnd");

  client.options.presence = null;
  user.setActivity({ name: "Coding", type: 0 });
  assert.deepEqual(sent.at(-1).d.activities, [{ name: "Coding", type: 0 }]);
});

test("Message#reference and Message#fetchReference resolve embedded and remote references", async () => {
  const client = new Client();
  const debug = [];
  client.on("debug", (msg) => debug.push(msg));

  const withEmbedded = new Message(client, {
    id: "m2",
    channel_id: "c1",
    referenced_message: { id: "m1", channel_id: "c1", content: "orig" },
  });
  assert.ok(withEmbedded.reference instanceof Message);
  assert.equal(withEmbedded.reference.content, "orig");

  const withoutEmbedded = new Message(client, {
    id: "m3",
    channel_id: "c1",
    message_reference: { message_id: "m1", channel_id: "c1" },
  });
  assert.equal(withoutEmbedded.reference, null);

  client.rest = {
    fetchChannel: async (id) => ({ id, type: 0 }),
    fetchMessage: async (_ch, id) => ({
      id,
      channel_id: "c1",
      content: "fetched",
    }),
  };
  const fetched = await withoutEmbedded.fetchReference();
  assert.ok(fetched instanceof Message);
  assert.equal(fetched.content, "fetched");

  client.rest.fetchMessage = async () => {
    throw new Error("missing");
  };
  const failed = await withoutEmbedded.fetchReference();
  assert.equal(failed, null);
  assert.match(debug.at(-1), /Failed to fetch referenced message m1/);
});

test("fetchClientBuildNumber scrapes build number with browser profile and falls back on failure", async (t) => {
  const origFetch = global.fetch;
  t.after(() => {
    global.fetch = origFetch;
  });

  const calls = [];
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url === "https://discord.com/login") {
      return jsonResponse('<script src="/assets/app.123.js"></script>');
    }
    return jsonResponse('var x={buildNumber:"987654"};');
  };

  const buildNumber = await fetchClientBuildNumber({
    force: true,
    browser: "firefox",
  });
  assert.equal(buildNumber, 987654);
  assert.equal(calls[0].options.browser, "firefox_151");

  global.fetch = async () => jsonResponse("error", { status: 500 });
  const fallback = await fetchClientBuildNumber({ force: true });
  assert.equal(typeof fallback, "number");
  assert.ok(fallback === 987654 || fallback === DEFAULT_CLIENT_BUILD_NUMBER);
});
