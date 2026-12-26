const { randomUUID } = require("crypto");

const DEFAULT_BROWSER_VERSION = "162.0";
const DEFAULT_CLIENT_BUILD_NUMBER = 700817;
const DEFAULT_CAPABILITIES = 1767421;
const DEFAULT_LOCALE = "en-US";

const PLATFORM_DEFAULTS = {
  win32: { os: "Windows", uaPlatform: "Windows NT 10.0; Win64; x64" },
  darwin: { os: "Mac OS X", uaPlatform: "Macintosh; Intel Mac OS X 10.15" },
  linux: { os: "Linux", uaPlatform: "X11; Linux x86_64" },
};

const DEFAULT_PLATFORM =
  PLATFORM_DEFAULTS[process.platform] || PLATFORM_DEFAULTS.linux;
const DEFAULT_USER_AGENT = `Mozilla/5.0 (${DEFAULT_PLATFORM.uaPlatform}; rv:${DEFAULT_BROWSER_VERSION}) Gecko/20100101 Firefox/${DEFAULT_BROWSER_VERSION}`;
const DEFAULT_TIMEZONE =
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function buildClientProperties(overrides = {}) {
  return {
    os: DEFAULT_PLATFORM.os,
    browser: "Firefox",
    device: "",
    device_model_name: "",
    system_locale: DEFAULT_LOCALE,
    has_client_mods: false,
    browser_user_agent: DEFAULT_USER_AGENT,
    browser_version: DEFAULT_BROWSER_VERSION,
    os_version: "",
    referrer: "",
    referring_domain: "",
    referrer_current: "",
    referring_domain_current: "",
    release_channel: "stable",
    client_build_number: DEFAULT_CLIENT_BUILD_NUMBER,
    client_event_source: null,
    client_launch_id: randomUUID(),
    launch_signature: randomUUID(),
    client_app_state: "unfocused",
    ...overrides,
  };
}

function encodeSuperProperties(properties) {
  return Buffer.from(JSON.stringify(properties)).toString("base64");
}

module.exports = {
  DEFAULT_BROWSER_VERSION,
  DEFAULT_CLIENT_BUILD_NUMBER,
  DEFAULT_CAPABILITIES,
  DEFAULT_LOCALE,
  DEFAULT_PLATFORM,
  DEFAULT_USER_AGENT,
  DEFAULT_TIMEZONE,
  buildClientProperties,
  encodeSuperProperties,
};
