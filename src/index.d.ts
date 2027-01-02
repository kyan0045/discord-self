import { EventEmitter } from "node:events";

export type BrowserPreset =
  | "chrome"
  | "brave"
  | "edge"
  | "firefox"
  | "opera"
  | "opera gx"
  | "opera-gx"
  | "operagx"
  | "safari"
  | "discord_desktop"
  | "desktop"
  | "discord-desktop"
  | "discord client"
  | "discord_android"
  | "android"
  | "discord-android"
  | "discord android"
  | "aliucord";

export type PresenceStatus = "online" | "idle" | "dnd" | "invisible";

export interface Activity {
  name: string;
  type?: number;
  url?: string;
}

export interface PresenceData {
  status?: PresenceStatus;
  since?: number;
  activities?: Activity[];
  afk?: boolean;
}

export interface ClientOptions {
  apiVersion?: number;
  presence?: PresenceData;
  maxReconnectAttempts?: number;
  ws?: Record<string, unknown>;
  browser?: BrowserPreset;
  restClass?: typeof RestManager;
  properties?: Record<string, unknown>;
  capabilities?: number;
  qosToken?: string;
}

export interface GatewayError extends Error {
  code?: number | string;
  fatal?: boolean;
}

export interface AllowedMentions {
  parse?: Array<"roles" | "users" | "everyone">;
  roles?: string[];
  users?: string[];
  replied_user?: boolean;
}

export interface EmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface EmbedFooter {
  text: string;
  iconURL?: string;
  icon_url?: string;
}

export interface EmbedAuthor {
  name: string;
  url?: string;
  iconURL?: string;
  icon_url?: string;
}

export interface Embed {
  title?: string | null;
  description?: string | null;
  url?: string | null;
  timestamp?: string | null;
  color?: number | string | null;
  footer?: EmbedFooter | null;
  image?: string | { url: string } | null;
  thumbnail?: string | { url: string } | null;
  author?: EmbedAuthor | null;
  fields?: EmbedField[];
}

export interface FileInput {
  data?: Buffer | string | ArrayBuffer;
  attachment?: Buffer | string | ArrayBuffer;
  name?: string;
  description?: string | null;
}

export interface MessagePayload {
  content?: string;
  embeds?: Embed[];
  tts?: boolean;
  flags?: number;
  nonce?: string;
  enforce_nonce?: boolean;
  allowedMentions?: AllowedMentions;
  allowed_mentions?: AllowedMentions;
  message_reference?: {
    message_id: string;
    channel_id?: string;
    guild_id?: string;
  };
  components?: Array<ActionRow | Record<string, unknown>>;
  files?: Array<MessageAttachment | FileInput | Buffer | string>;
  attachments?: Array<MessageAttachment | FileInput | Record<string, unknown>>;
  [key: string]: unknown;
}

export interface FetchMessagesOptions {
  limit?: number;
  before?: string;
  after?: string;
  around?: string;
}

export interface FetchMembersOptions {
  limit?: number;
  after?: string;
}

export interface AwaitMessageOptions {
  filter?: (message: Message) => boolean;
  time?: number;
  errors?: boolean;
}

export interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | FormData | Buffer;
  signal?: AbortSignal;
  [key: string]: unknown;
}

export interface RateLimitEntry {
  remaining: number;
  reset: number;
  limit: number;
  updatedAt: number;
}

export interface RateLimitStatus {
  routeKey: string;
  bucketKey: string;
  endpoint: string;
  method: string;
  isGloballyLimited: boolean;
  globalReset: Date | null;
  isRouteLimited: boolean;
  routeLimit: {
    remaining: number;
    limit: number;
    reset: Date;
    resetIn: number;
  } | null;
  queueLength: number;
  routeQueueLength: number;
  isProcessing: boolean;
  isRouteProcessing: boolean;
}

export type PermissionFlagName =
  | "CREATE_INSTANT_INVITE"
  | "KICK_MEMBERS"
  | "BAN_MEMBERS"
  | "ADMINISTRATOR"
  | "MANAGE_CHANNELS"
  | "MANAGE_GUILD"
  | "ADD_REACTIONS"
  | "VIEW_AUDIT_LOG"
  | "PRIORITY_SPEAKER"
  | "STREAM"
  | "VIEW_CHANNEL"
  | "SEND_MESSAGES"
  | "SEND_TTS_MESSAGES"
  | "MANAGE_MESSAGES"
  | "EMBED_LINKS"
  | "ATTACH_FILES"
  | "READ_MESSAGE_HISTORY"
  | "MENTION_EVERYONE"
  | "USE_EXTERNAL_EMOJIS"
  | "VIEW_GUILD_INSIGHTS"
  | "CONNECT"
  | "SPEAK"
  | "MUTE_MEMBERS"
  | "DEAFEN_MEMBERS"
  | "MOVE_MEMBERS"
  | "USE_VAD"
  | "CHANGE_NICKNAME"
  | "MANAGE_NICKNAMES"
  | "MANAGE_ROLES"
  | "MANAGE_WEBHOOKS"
  | "MANAGE_EMOJIS_AND_STICKERS"
  | "USE_APPLICATION_COMMANDS"
  | "REQUEST_TO_SPEAK"
  | "MANAGE_EVENTS"
  | "MANAGE_THREADS"
  | "CREATE_PUBLIC_THREADS"
  | "CREATE_PRIVATE_THREADS"
  | "USE_EXTERNAL_STICKERS"
  | "SEND_MESSAGES_IN_THREADS"
  | "START_EMBEDDED_ACTIVITIES"
  | "MODERATE_MEMBERS"
  | "VIEW_CREATOR_MONETIZATION_ANALYTICS"
  | "USE_SOUNDBOARD"
  | "CREATE_GUILD_EXPRESSIONS"
  | "CREATE_EVENTS"
  | "USE_EXTERNAL_SOUNDS"
  | "SEND_VOICE_MESSAGES"
  | "USE_CLYDE_AI"
  | "SET_VOICE_CHANNEL_STATUS"
  | "SEND_POLLS"
  | "USE_EXTERNAL_APPS";

export type BitFieldResolvable =
  | string
  | number
  | bigint
  | BitField
  | BitFieldResolvable[];

export type PermissionResolvable =
  | PermissionFlagName
  | string
  | number
  | bigint
  | Permissions
  | PermissionResolvable[];

export class BitField {
  bitfield: bigint;
  static FLAGS: Record<string, bigint>;
  static defaultBit: bigint;

  constructor(bits?: BitFieldResolvable);
  any(bit: BitFieldResolvable): boolean;
  has(bit: BitFieldResolvable): boolean;
  missing(bits: BitFieldResolvable): string[];
  toArray(has?: boolean): string[];
  static resolve(bit?: BitFieldResolvable): bigint;
}

export class Permissions extends BitField {
  static FLAGS: Record<PermissionFlagName, bigint> & Record<string, bigint>;
  static ALL: bigint;
  static DEFAULT: bigint;
  static STAGE_MODERATOR: bigint;
  static defaultBit: bigint;

  constructor(bits?: PermissionResolvable);
  missing(bits: PermissionResolvable, checkAdmin?: boolean): string[];
  any(permission: PermissionResolvable, checkAdmin?: boolean): boolean;
  has(permission: PermissionResolvable, checkAdmin?: boolean): boolean;
  toArray(): string[];
}

export class DiscordAPIError extends Error {
  status: number | null;
  path: string;
  fullError: Record<string, unknown> | null;
  code: number | string | null;

  constructor(
    message: string,
    status: number | null,
    path: string,
    fullError?: Record<string, unknown> | null,
  );
}

export class RouteQueueFullError extends Error {
  code: "ROUTE_QUEUE_FULL";
  route: string;
  limit: number;

  constructor(route: string, limit: number);
}

export class RestManagerDestroyedError extends Error {
  code: "REST_MANAGER_DESTROYED";

  constructor();
}

export class MessageAttachment {
  data: Buffer | string | ArrayBuffer;
  name: string;
  description: string | null;

  constructor(
    data: Buffer | string | ArrayBuffer,
    name: string,
    description?: string | null,
  );
}

export class ActionRow {
  components: Array<SelectMenu | Record<string, unknown>>;

  constructor(
    ...components: Array<
      | SelectMenu
      | Record<string, unknown>
      | Array<SelectMenu | Record<string, unknown>>
    >
  );
  addComponent(component: SelectMenu | Record<string, unknown>): this;
  addComponents(
    ...components: Array<
      | SelectMenu
      | Record<string, unknown>
      | Array<SelectMenu | Record<string, unknown>>
    >
  ): this;
  setComponents(
    ...components: Array<
      | SelectMenu
      | Record<string, unknown>
      | Array<SelectMenu | Record<string, unknown>>
    >
  ): this;
  toJSON(): { type: 1; components: Record<string, unknown>[] };
}

export interface SelectMenuOption {
  label: string;
  value: string;
  description?: string;
  emoji?: string | { id?: string; name?: string; animated?: boolean };
  default?: boolean;
}

export interface SelectMenuDefaultValue {
  id: string;
  type: "user" | "role" | "channel";
}

export interface SelectMenuOptions {
  type?: number | keyof typeof SelectMenu.TYPES;
  customId?: string;
  custom_id?: string;
  placeholder?: string | null;
  minValues?: number | null;
  min_values?: number | null;
  maxValues?: number | null;
  max_values?: number | null;
  disabled?: boolean;
  options?: SelectMenuOption[];
  channelTypes?: number[] | null;
  channel_types?: number[] | null;
  defaultValues?: Array<SelectMenuDefaultValue | string> | null;
  default_values?: Array<SelectMenuDefaultValue | string> | null;
}

export class SelectMenu {
  static readonly TYPES: Readonly<{
    STRING: 3;
    USER: 5;
    ROLE: 6;
    MENTIONABLE: 7;
    CHANNEL: 8;
  }>;

  type: number;
  customId: string | null;
  placeholder: string | null;
  minValues: number | null;
  maxValues: number | null;
  disabled: boolean;
  options: SelectMenuOption[];
  channelTypes: number[] | null;
  defaultValues: Array<SelectMenuDefaultValue | string> | null;

  constructor(options?: SelectMenuOptions);
  static resolveType(type: number | string): number;
  static string(options?: SelectMenuOptions): SelectMenu;
  static user(options?: SelectMenuOptions): SelectMenu;
  static role(options?: SelectMenuOptions): SelectMenu;
  static mentionable(options?: SelectMenuOptions): SelectMenu;
  static channel(options?: SelectMenuOptions): SelectMenu;

  setType(type: number | string): this;
  setCustomId(customId: string): this;
  setPlaceholder(placeholder: string | null): this;
  setMinValues(minValues: number): this;
  setMaxValues(maxValues: number): this;
  setDisabled(disabled?: boolean): this;
  addOption(option: SelectMenuOption): this;
  addOptions(...options: Array<SelectMenuOption | SelectMenuOption[]>): this;
  setOptions(...options: Array<SelectMenuOption | SelectMenuOption[]>): this;
  setChannelTypes(...channelTypes: Array<number | number[]>): this;
  setDefaultValues(
    ...values: Array<
      SelectMenuDefaultValue | string | Array<SelectMenuDefaultValue | string>
    >
  ): this;
  toJSON(): Record<string, unknown>;
}

export class RestManager {
  token: string;
  baseURL: string;
  rateLimits: Map<string, RateLimitEntry>;
  globalRateLimit: { reset: number } | null;
  destroyed: boolean;
  destroyReason: Error | null;
  onDebug: ((message: string) => void) | null;
  clientProperties: Record<string, unknown>;
  superProperties: string;

  constructor(
    token: string,
    apiVersion?: number,
    options?: { browser?: BrowserPreset },
  );

  setBuildNumber(buildNumber: number): void;
  request<T = unknown>(endpoint: string, options?: RequestOptions): Promise<T>;
  protected getRouteKey(endpoint: string, method: string): string;
  protected getRateLimitKey(routeKey: string): string;
  protected sleep(ms: number, signal?: AbortSignal): Promise<void>;
  destroy(reason?: Error): void;
  isRateLimited(endpoint: string, method?: string): boolean;
  getRateLimitStatus(endpoint: string, method?: string): RateLimitStatus;
  sendMessage(
    channelId: string,
    payload: string | MessagePayload,
  ): Promise<Record<string, unknown> | null>;
  fetchUser(userId: string): Promise<Record<string, unknown>>;
  createDM(recipientId: string): Promise<Record<string, unknown>>;
  fetchWebhooks(channelId: string): Promise<Record<string, unknown>[]>;
  createWebhook(
    channelId: string,
    name: string,
    options?: { avatar?: string; avatarURL?: string; reason?: string },
  ): Promise<Record<string, unknown>>;
  editMessage(
    channelId: string,
    messageId: string,
    payload: string | MessagePayload,
  ): Promise<Record<string, unknown>>;
  deleteMessage(channelId: string, messageId: string): Promise<void>;
  react(
    channelId: string,
    messageId: string,
    emoji: string | { id?: string; name: string },
  ): Promise<void>;
  fetchGuild(guildId: string): Promise<Record<string, unknown>>;
  fetchChannel(channelId: string): Promise<Record<string, unknown>>;
  fetchChannels(guildId: string): Promise<Record<string, unknown>[]>;
  fetchGuildMembers(
    guildId: string,
    options?: FetchMembersOptions,
  ): Promise<Record<string, unknown>[]>;
  fetchGuildMember(guildId: string): Promise<Record<string, unknown>>;
  fetchMessage(
    channelId: string,
    messageId: string,
  ): Promise<Record<string, unknown>>;
  fetchMessages(
    channelId: string,
    options?: FetchMessagesOptions,
  ): Promise<Record<string, unknown>[]>;
  clickButton(
    channelId: string,
    messageId: string,
    applicationId: string,
    guildId: string | null,
    customId: string,
    sessionId: string,
    messageFlags?: number,
  ): Promise<Record<string, unknown> | null>;
  selectMenu(
    channelId: string,
    messageId: string,
    applicationId: string,
    guildId: string | null,
    customId: string,
    componentType: number,
    values: string[],
    sessionId: string,
    messageFlags?: number,
  ): Promise<Record<string, unknown> | null>;
}

declare class User {
  client: Client;
  data: Record<string, unknown>;
  id: string;
  username?: string;
  discriminator?: string;
  avatar?: string | null;
  bot?: boolean;
  system?: boolean;
  [key: string]: unknown;

  constructor(client: Client, data: Record<string, unknown>);
  createDM(): Promise<Channel>;
  getDMChannel(): Promise<Channel>;
  send(
    payload: string | MessagePayload,
    options?: MessagePayload,
  ): Promise<Message | null>;
}

declare class ClientUser extends User {
  setPresence(presence: PresenceData): void;
  setStatus(status: PresenceStatus): void;
  setActivity(activity: Activity | null): void;
}

declare class GuildMember {
  client: Client;
  guild: Guild;
  data: Record<string, unknown>;
  id?: string;
  user?: Record<string, unknown>;
  nick?: string | null;
  roles: string[];
  joinedAt?: string;
  readonly isClient: boolean;
  readonly displayName: string;
  permissions: Permissions;

  constructor(client: Client, data: Record<string, unknown>, guild: Guild);
  hasPermission(
    permissions: PermissionResolvable,
    checkAdmin?: boolean,
  ): boolean;
}

declare class Guild {
  client: Client;
  rest: RestManager;
  data: Record<string, unknown>;
  id: string;
  name: string | null;
  icon?: string | null;
  banner?: string | null;
  ownerId?: string;
  roles: Record<string, unknown>[];
  readonly members: Map<string, GuildMember> & {
    readonly me: GuildMember | undefined;
  };

  constructor(
    client: Client,
    rest: RestManager,
    data: string | Record<string, unknown>,
  );
  getChannel(channelId: string): Channel | null;
  fetchChannel(channelId: string): Promise<Channel>;
  getChannels(): Channel[];
  fetchChannels(): Promise<Channel[]>;
  getIconURL(options?: { size?: number; format?: string }): string | null;
  getBannerURL(options?: { size?: number; format?: string }): string | null;
  fetchMembers(options?: FetchMembersOptions): Promise<GuildMember[]>;
}

declare class Channel {
  client: Client;
  rest: RestManager;
  data: Record<string, unknown>;
  id: string;
  name: string | null;
  type: number | null;
  guildId?: string | null;
  parentId?: string | null;
  permissionOverwrites?: Array<{
    id: string;
    type: number;
    allow: string;
    deny: string;
  }>;
  [key: string]: unknown;

  constructor(
    client: Client,
    rest: RestManager,
    data: string | Record<string, unknown>,
  );
  send(
    content: string | MessagePayload,
    options?: MessagePayload,
  ): Promise<Message | null>;
  sendMessage(
    content: string | MessagePayload,
    options?: MessagePayload,
  ): Promise<Message | null>;
  fetchMessages(options?: FetchMessagesOptions): Promise<Message[]>;
  fetchMessage(messageId: string): Promise<Message>;
  fetchWebhooks(): Promise<
    Array<Record<string, unknown> & { url: string | null }>
  >;
  createWebhook(
    name: string,
    options?: { avatar?: string; avatarURL?: string; reason?: string },
  ): Promise<Record<string, unknown> & { url: string | null }>;
  getGuild(): Guild | null;
  fetchGuild(): Promise<Guild | null>;
  isText(): boolean;
  isVoice(): boolean;
  isCategory(): boolean;
  isDM(): boolean;
  isGroupDM(): boolean;
  isThread(): boolean;
  toString(): string;
  getURL(): string;
  permissionsFor(member: GuildMember): Permissions;
  awaitMessage(
    options: AwaitMessageOptions & { errors: false },
  ): Promise<Message | null>;
  awaitMessage(options?: AwaitMessageOptions): Promise<Message>;
}

declare class Message {
  client: Client;
  data: Record<string, unknown>;
  id: string;
  channelId: string;
  guildId: string | null;
  content: string;
  author: User;
  components: Record<string, unknown>[];
  attachments: Record<string, unknown>[];
  embeds: Record<string, unknown>[];
  mentions: Record<string, unknown>[];
  mentionRoles: string[];
  reactions: Record<string, unknown>[];
  flags?: number;
  applicationId?: string;
  url: string;
  readonly channel: Channel | null;
  readonly guild: Guild | null;
  readonly reference: Message | null;

  constructor(client: Client, data: Record<string, unknown>);
  edit(payload: string | MessagePayload): Promise<this>;
  delete(): Promise<this>;
  reply(
    content: string | MessagePayload,
    options?: MessagePayload,
  ): Promise<Message | null>;
  react(emoji: string | { id?: string; name: string }): Promise<void>;
  clickButton(
    input?: null | number | string,
  ): Promise<Record<string, unknown> | null>;
  selectMenu(
    values:
      | string
      | string[]
      | { id?: string; value?: string }
      | Array<{ id?: string; value?: string }>,
    menu?: null | number | string,
  ): Promise<Record<string, unknown> | null>;
  fetchReference(): Promise<Message | null>;
}

export interface ClientEvents {
  ready: [data: Record<string, unknown>];
  reidentified: [data: Record<string, unknown>];
  resumed: [replayedEvents: number, data: Record<string, unknown>];
  reconnecting: [attempt: number, delay: number];
  connected: [];
  disconnected: [code: number, reason: Buffer | string];
  maxReconnects: [];
  messageCreate: [message: Message];
  messageUpdate: [message: Message];
  guildCreate: [guild: Guild];
  guildUpdate: [guild: Guild, previous: Guild | null];
  guildDelete: [guild: Guild | null];
  guildMemberUpdate: [member: GuildMember, previous: GuildMember | null];
  channelCreate: [channel: Channel];
  channelUpdate: [channel: Channel, previous: Channel | null];
  channelDelete: [channel: Channel];
  threadCreate: [thread: Channel];
  threadUpdate: [thread: Channel, previous: Channel | null];
  threadDelete: [thread: Channel];
  dispatch: [payload: Record<string, unknown>];
  debug: [message: string];
  error: [error: GatewayError];
}

export class Client extends EventEmitter {
  options: ClientOptions;
  token: string | null;
  ws: Record<string, unknown> | null;
  rest: RestManager | null;
  guilds: Map<string, Guild>;
  channels: Map<string, Channel>;
  users: Map<string, User>;
  sessionId: string | null;
  user: ClientUser | null;

  constructor(options?: ClientOptions);
  login(token: string): Promise<void>;
  connect(): Promise<void>;
  disconnect(): void;
  send(payload: Record<string, unknown>): void;
  sendMessage(
    channelId: string,
    content: string | MessagePayload,
    options?: MessagePayload,
  ): Promise<Message | null>;
  createDM(userId: string): Promise<Channel>;
  getChannel(id: string): Channel | null;
  resolveChannel(id: string): Promise<Channel>;
  getGuild(id: string): Guild | null;
  resolveGuild(id: string): Promise<Guild>;
  getUser(id: string): User | null;
  resolveUser(id: string): Promise<User>;
  fetchGuild(id: string): Promise<Guild>;
  fetchUser(id: string): Promise<User>;
  fetchChannel(id: string): Promise<Channel>;
  fetchMessage(channelId: string, messageId: string): Promise<Message>;
  fetchMessages(
    channelId: string,
    options?: FetchMessagesOptions,
  ): Promise<Message[]>;
  getToken(): string | null;
  getRateLimitStatus(endpoint: string, method?: string): RateLimitStatus;
  isRateLimited(endpoint: string, method?: string): boolean;
  destroy(reason?: Error): void;

  on<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void,
  ): this;
  on(event: string | symbol, listener: (...args: any[]) => void): this;
  addListener<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void,
  ): this;
  addListener(event: string | symbol, listener: (...args: any[]) => void): this;
  once<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void,
  ): this;
  once(event: string | symbol, listener: (...args: any[]) => void): this;
  off<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void,
  ): this;
  off(event: string | symbol, listener: (...args: any[]) => void): this;
  removeListener<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void,
  ): this;
  removeListener(
    event: string | symbol,
    listener: (...args: any[]) => void,
  ): this;
  emit<K extends keyof ClientEvents>(
    event: K,
    ...args: ClientEvents[K]
  ): boolean;
  emit(event: string | symbol, ...args: any[]): boolean;
}

export type { User, ClientUser, GuildMember, Guild, Channel, Message };

export interface WebhookOptions {
  username?: string | null;
  avatarURL?: string | null;
  threadId?: string;
  thread_id?: string;
  signal?: AbortSignal;
  embeds?: Embed[];
  tts?: boolean;
  allowedMentions?: AllowedMentions;
  allowed_mentions?: AllowedMentions;
  files?: Array<MessageAttachment | FileInput | Buffer | string>;
  attachments?: Array<MessageAttachment | FileInput | Record<string, unknown>>;
  components?: Array<ActionRow | Record<string, unknown>>;
  flags?: number;
  [key: string]: unknown;
}

export class WebhookClient {
  url: string;
  id?: string;
  token?: string;
  options: Record<string, unknown>;

  constructor(
    urlOrId:
      | string
      | ({ url?: string; id?: string; token?: string } & WebhookOptions),
    tokenOrOptions?: string | WebhookOptions,
    options?: WebhookOptions,
  );

  send(
    content: string | Embed | Embed[] | WebhookOptions,
    options?: WebhookOptions,
  ): Promise<Record<string, unknown> | null>;
  edit(
    messageId: string,
    content: string | WebhookOptions,
    options?: WebhookOptions,
  ): Promise<Record<string, unknown> | null>;
  delete(
    messageId: string,
    options?: { threadId?: string; thread_id?: string; signal?: AbortSignal },
  ): Promise<true>;
  fetchMessage(
    messageId: string,
    options?: { threadId?: string; thread_id?: string; signal?: AbortSignal },
  ): Promise<Record<string, unknown>>;

  static createEmbed(data?: Embed): Record<string, unknown>;
  static parseURL(url: string): { id: string; token: string };
}
