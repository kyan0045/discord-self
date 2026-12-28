const { randomUUID } = require("crypto");
const { fetch: wreqFetch } = require("wreq-js");

const DEFAULT_BROWSER_VERSION = "149.0.0.0";
const DEFAULT_CLIENT_BUILD_NUMBER = 700817;
const DEFAULT_CAPABILITIES = 1767421;
const DEFAULT_LOCALE = "en-US";
const DEFAULT_WREQ_BROWSER = "chrome_149";

let cachedBuildNumber = null;
let pendingBuildNumberFetch = null;

const PLATFORM_DEFAULTS = {
  win32: {
    os: "Windows",
    osVersion: "10",
    wreqOs: "windows",
    uaPlatform: "Windows NT 10.0; Win64; x64",
    secChUaPlatform: '"Windows"',
  },
  darwin: {
    os: "Mac OS X",
    osVersion: "10.15.7",
    wreqOs: "macos",
    uaPlatform: "Macintosh; Intel Mac OS X 10_15_7",
    secChUaPlatform: '"macOS"',
  },
  linux: {
    os: "Linux",
    osVersion: "",
    wreqOs: "linux",
    uaPlatform: "X11; Linux x86_64",
    secChUaPlatform: '"Linux"',
  },
};

const DEFAULT_PLATFORM =
  PLATFORM_DEFAULTS[process.platform] || PLATFORM_DEFAULTS.linux;
const DEFAULT_WREQ_OS = DEFAULT_PLATFORM.wreqOs;
const DEFAULT_USER_AGENT = `Mozilla/5.0 (${DEFAULT_PLATFORM.uaPlatform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${DEFAULT_BROWSER_VERSION} Safari/537.36`;
const DEFAULT_SEC_CH_UA =
  '"Google Chrome";v="149", "Chromium";v="149", "Not)A;Brand";v="24"';
const DEFAULT_SEC_CH_UA_MOBILE = "?0";
const DEFAULT_SEC_CH_UA_PLATFORM = DEFAULT_PLATFORM.secChUaPlatform;
const DEFAULT_TIMEZONE =
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function getClientBuildNumber() {
  return cachedBuildNumber ?? DEFAULT_CLIENT_BUILD_NUMBER;
}

async function fetchClientBuildNumber({
  force = false,
  timeoutMs = 5000,
} = {}) {
  if (!force && cachedBuildNumber !== null) {
    return cachedBuildNumber;
  }
  if (!force && pendingBuildNumberFetch) {
    return pendingBuildNumberFetch;
  }

  const run = (async () => {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      const loginResponse = await wreqFetch("https://discord.com/login", {
        browser: DEFAULT_WREQ_BROWSER,
        os: DEFAULT_WREQ_OS,
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
        },
        signal,
      });
      if (!loginResponse.ok) return getClientBuildNumber();

      const html = await loginResponse.text();
      const scriptMatches = [
        ...html.matchAll(/<script[^>]+src="(\/assets\/[^"]+\.js)"/g),
      ];
      const scriptPaths = scriptMatches.map((match) => match[1]).reverse();

      for (const scriptPath of scriptPaths) {
        const assetResponse = await wreqFetch(
          `https://discord.com${scriptPath}`,
          {
            browser: DEFAULT_WREQ_BROWSER,
            os: DEFAULT_WREQ_OS,
            headers: { "User-Agent": DEFAULT_USER_AGENT },
            signal,
          },
        );
        if (!assetResponse.ok) continue;

        const js = await assetResponse.text();
        const buildMatch = js.match(/build_?[nN]umber\s*:\s*"(\d+)"/);
        if (buildMatch) {
          cachedBuildNumber = Number.parseInt(buildMatch[1], 10);
          return cachedBuildNumber;
        }
      }
    } catch {
      // Fall back to cached or default build number
    }
    return getClientBuildNumber();
  })();

  pendingBuildNumberFetch = run;
  try {
    return await run;
  } finally {
    if (pendingBuildNumberFetch === run) {
      pendingBuildNumberFetch = null;
    }
  }
}

function buildClientProperties(overrides = {}) {
  return {
    os: DEFAULT_PLATFORM.os,
    browser: "Chrome",
    device: "",
    device_model_name: "",
    system_locale: DEFAULT_LOCALE,
    has_client_mods: false,
    browser_user_agent: DEFAULT_USER_AGENT,
    browser_version: DEFAULT_BROWSER_VERSION,
    os_version: DEFAULT_PLATFORM.osVersion,
    referrer: "",
    referring_domain: "",
    referrer_current: "",
    referring_domain_current: "",
    release_channel: "stable",
    client_build_number: getClientBuildNumber(),
    client_event_source: null,
    client_launch_id: randomUUID(),
    launch_signature: randomUUID(),
    client_app_state: "unfocused",
    client_heartbeat_session_id: randomUUID(),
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
  DEFAULT_SEC_CH_UA,
  DEFAULT_SEC_CH_UA_MOBILE,
  DEFAULT_SEC_CH_UA_PLATFORM,
  DEFAULT_TIMEZONE,
  DEFAULT_WREQ_BROWSER,
  DEFAULT_WREQ_OS,
  getClientBuildNumber,
  fetchClientBuildNumber,
  buildClientProperties,
  encodeSuperProperties,
};
