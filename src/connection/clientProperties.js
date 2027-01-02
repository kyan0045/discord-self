const { randomUUID } = require("crypto");
const { fetch: wreqFetch } = require("wreq-js");

const DEFAULT_BROWSER_VERSION = "149.0.0.0";
const DEFAULT_CLIENT_BUILD_NUMBER = 700817;
const DEFAULT_CAPABILITIES = 1767421;
const DEFAULT_LOCALE =
  Intl.DateTimeFormat().resolvedOptions().locale || "en-US";
const DEFAULT_WREQ_BROWSER = "chrome_149";

let cachedBuildNumber = null;
let pendingBuildNumberFetch = null;

const PLATFORM_DEFAULTS = {
  win32: {
    os: "Windows",
    osVersion: "10",
    wreqOs: "windows",
    uaPlatform: "Windows NT 10.0; Win64; x64",
    firefoxUaPlatform: "Windows NT 10.0; Win64; x64",
    secChUaPlatform: '"Windows"',
  },
  darwin: {
    os: "Mac OS X",
    osVersion: "10.15.7",
    wreqOs: "macos",
    uaPlatform: "Macintosh; Intel Mac OS X 10_15_7",
    firefoxUaPlatform: "Macintosh; Intel Mac OS X 10.15",
    secChUaPlatform: '"macOS"',
  },
  linux: {
    os: "Linux",
    osVersion: "",
    wreqOs: "linux",
    uaPlatform: "X11; Linux x86_64",
    firefoxUaPlatform: "X11; Linux x86_64",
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

const BROWSER_PRESETS = {
  chrome: {
    name: "chrome",
    browser: "Chrome",
    browserVersion: DEFAULT_BROWSER_VERSION,
    wreqBrowser: DEFAULT_WREQ_BROWSER,
    userAgent: DEFAULT_USER_AGENT,
    extraHeaders: {
      "Sec-CH-UA": DEFAULT_SEC_CH_UA,
      "Sec-CH-UA-Mobile": DEFAULT_SEC_CH_UA_MOBILE,
      "Sec-CH-UA-Platform": DEFAULT_SEC_CH_UA_PLATFORM,
    },
    extraProperties: {},
  },
  brave: {
    name: "brave",
    browser: "Brave",
    browserVersion: DEFAULT_BROWSER_VERSION,
    wreqBrowser: DEFAULT_WREQ_BROWSER,
    userAgent: DEFAULT_USER_AGENT,
    extraHeaders: {
      "Sec-CH-UA": '"Brave";v="149", "Chromium";v="149", "Not)A;Brand";v="24"',
      "Sec-CH-UA-Mobile": DEFAULT_SEC_CH_UA_MOBILE,
      "Sec-CH-UA-Platform": DEFAULT_SEC_CH_UA_PLATFORM,
    },
    extraProperties: {},
  },
  edge: {
    name: "edge",
    browser: "Edge",
    browserVersion: "148.0.0.0",
    wreqBrowser: "edge_148",
    userAgent: `Mozilla/5.0 (${DEFAULT_PLATFORM.uaPlatform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36 Edg/148.0.0.0`,
    extraHeaders: {
      "Sec-CH-UA":
        '"Chromium";v="148", "Microsoft Edge";v="148", "Not/A)Brand";v="99"',
      "Sec-CH-UA-Mobile": DEFAULT_SEC_CH_UA_MOBILE,
      "Sec-CH-UA-Platform": DEFAULT_SEC_CH_UA_PLATFORM,
    },
    extraProperties: {},
  },
  firefox: {
    name: "firefox",
    browser: "Firefox",
    browserVersion: "151.0",
    wreqBrowser: "firefox_151",
    userAgent: `Mozilla/5.0 (${DEFAULT_PLATFORM.firefoxUaPlatform}; rv:151.0) Gecko/20100101 Firefox/151.0`,
    extraHeaders: {},
    extraProperties: {},
  },
  discord_desktop: {
    name: "discord_desktop",
    browser: "Discord Client",
    browserVersion: DEFAULT_BROWSER_VERSION,
    wreqBrowser: DEFAULT_WREQ_BROWSER,
    userAgent: `Mozilla/5.0 (${DEFAULT_PLATFORM.uaPlatform}) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9275 Chrome/${DEFAULT_BROWSER_VERSION} Electron/44.13.2 Safari/537.36`,
    extraHeaders: {},
    extraProperties: {
      client_version: "1.0.9275",
      native_build_number: 101989,
      os_arch: process.arch,
    },
  },
  discord_android: {
    name: "discord_android",
    browser: "Discord Android",
    browserVersion: "",
    os: "Android",
    osVersion: "14",
    wreqOs: "android",
    wreqBrowser: "okhttp_4.12",
    isWebBrowser: false,
    userAgent: "Discord-Android/260013;RNA",
    extraHeaders: {},
    extraProperties: {
      device: "Pixel 8",
      os_sdk_version: "34",
      client_version: "260.13 - Stable",
    },
  },
  opera: {
    name: "opera",
    browser: "Opera",
    browserVersion: "131.0.0.0",
    wreqBrowser: "opera_131",
    userAgent: `Mozilla/5.0 (${DEFAULT_PLATFORM.uaPlatform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36 OPR/131.0.0.0`,
    extraHeaders: {
      "Sec-CH-UA": '"Opera";v="131", "Not.A/Brand";v="8", "Chromium";v="147"',
      "Sec-CH-UA-Mobile": DEFAULT_SEC_CH_UA_MOBILE,
      "Sec-CH-UA-Platform": DEFAULT_SEC_CH_UA_PLATFORM,
    },
    extraProperties: {},
  },
  safari: {
    name: "safari",
    browser: "Safari",
    browserVersion: "26.4",
    os: "Mac OS X",
    osVersion: "10.15.7",
    wreqOs: "macos",
    wreqBrowser: "safari_26.4",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.4 Safari/605.1.15",
    extraHeaders: {},
    extraProperties: {},
  },
};

const PRESET_ALIASES = {
  desktop: "discord_desktop",
  "discord-desktop": "discord_desktop",
  "discord client": "discord_desktop",
  android: "discord_android",
  "discord-android": "discord_android",
  "discord android": "discord_android",
  aliucord: "discord_android",
  "opera gx": "opera",
  "opera-gx": "opera",
  operagx: "opera",
};

function resolveBrowserPreset(preset = "chrome") {
  if (preset === undefined || preset === null) {
    return BROWSER_PRESETS.chrome;
  }
  if (typeof preset === "string") {
    const raw = preset.trim().toLowerCase();
    const key = PRESET_ALIASES[raw] ?? raw;
    if (Object.hasOwn(BROWSER_PRESETS, key)) {
      return BROWSER_PRESETS[key];
    }
  }
  throw new RangeError(
    `Unsupported browser preset "${preset}". Expected "chrome", "brave", "edge", "firefox", "opera", "safari", "discord_desktop", or "discord_android".`,
  );
}

function getClientBuildNumber() {
  return cachedBuildNumber ?? DEFAULT_CLIENT_BUILD_NUMBER;
}

async function fetchClientBuildNumber({
  force = false,
  timeoutMs = 5000,
  browser = "chrome",
  signal: callerSignal = null,
} = {}) {
  if (!force && cachedBuildNumber !== null) {
    return cachedBuildNumber;
  }
  if (!force && pendingBuildNumberFetch) {
    return pendingBuildNumberFetch;
  }

  const profile = resolveBrowserPreset(browser);
  const fetchBrowser = profile.wreqBrowser;
  const fetchOs = profile.wreqOs ?? DEFAULT_WREQ_OS;
  const fetchUa = profile.userAgent;

  const run = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(
      () => controller.abort(new DOMException("TimeoutError", "TimeoutError")),
      timeoutMs,
    );
    const onCallerAbort = () => controller.abort(callerSignal.reason);
    if (callerSignal) {
      if (callerSignal.aborted) {
        onCallerAbort();
      } else {
        callerSignal.addEventListener("abort", onCallerAbort, { once: true });
      }
    }
    const signal = controller.signal;
    try {
      const loginResponse = await wreqFetch("https://discord.com/login", {
        browser: fetchBrowser,
        os: fetchOs,
        headers: {
          "User-Agent": fetchUa,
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
            browser: fetchBrowser,
            os: fetchOs,
            headers: { "User-Agent": fetchUa },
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
    } finally {
      clearTimeout(timeoutId);
      if (callerSignal) {
        callerSignal.removeEventListener("abort", onCallerAbort);
      }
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

function buildClientProperties(overrides = {}, preset = "chrome") {
  const profile = resolveBrowserPreset(preset);
  return {
    os: profile.os ?? DEFAULT_PLATFORM.os,
    browser: profile.browser,
    device: "",
    device_model_name: "",
    system_locale: DEFAULT_LOCALE,
    has_client_mods: false,
    browser_user_agent: profile.userAgent,
    browser_version: profile.browserVersion,
    os_version: profile.osVersion ?? DEFAULT_PLATFORM.osVersion,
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
    ...profile.extraProperties,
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
  BROWSER_PRESETS,
  resolveBrowserPreset,
  getClientBuildNumber,
  fetchClientBuildNumber,
  buildClientProperties,
  encodeSuperProperties,
};
