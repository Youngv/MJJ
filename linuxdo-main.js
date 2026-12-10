// MJJ - Linux.do / IDCFlare Extension Content Script (v1.6.0)
(async function () {
  const gm = window.__NSX_GM__;
  if (gm && gm.ready) {
    try { await gm.ready; } catch {}
  }
  const {
    GM_info = { script: { name: "MJJ", version: "1.6.0", namespace: "http://www.nodeseek.com/" } },
    GM_getValue = (_k, d) => d,
    GM_setValue = () => {},
    GM_deleteValue = () => {},
    GM_listValues = () => [],
    GM_addValueChangeListener = () => 0,
    GM_removeValueChangeListener = () => {},
    GM_registerMenuCommand = () => "",
    GM_unregisterMenuCommand = () => {},
    GM_getResourceURL = () => "",
    GM_addStyle = () => null,
    GM_addElement = () => null,
    GM_openInTab = () => {},
    GM_setClipboard = () => {},
    GM_notification = () => {},
    GM_xmlhttpRequest = () => ({ abort() {} }),
    unsafeWindow = window
  } = gm || window;

// === MJJ_DISCOURSE_SUITE_START ===
(function () {
  "use strict";

  const DISCOURSE_SITES = [
    { host: "linux.do", code: "ld", name: "LINUX DO", shortName: "Linux.do" },
    { host: "idcflare.com", code: "idc", name: "IDCFlare", shortName: "IDCFlare" }
  ];

  const site = DISCOURSE_SITES.find((s) => s.host === location.hostname);
  if (!site) return;
  if (location.pathname.includes("/raw/")) return;
  if (window.__MJJ_DISCOURSE_BOOTED__) return;
  window.__MJJ_DISCOURSE_BOOTED__ = true;

  const VERSION = GM_info?.script?.version || "1.6.0";
  const SETTINGS_KEY = "mjj_linuxdo_settings_v1";

  // ===== 工具函数 =====
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));

  const el = (tag, cls, parent, style) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (style) node.style.cssText = style;
    if (parent) parent.appendChild(node);
    return node;
  };

  const debounce = (fn, ms) => {
    let t = null;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
  };

  const deepClone = (obj) => {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch {
      return obj;
    }
  };

  const deepMerge = (target, source) => {
    const out = deepClone(target || {});
    if (!source || typeof source !== "object") return out;
    for (const [k, v] of Object.entries(source)) {
      if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) {
        out[k] = deepMerge(out[k], v);
      } else {
        out[k] = deepClone(v);
      }
    }
    return out;
  };

  const getByPath = (obj, path, fallback) => {
    const parts = String(path || "").split(".").filter(Boolean);
    let cur = obj;
    for (const p of parts) {
      if (cur == null || typeof cur !== "object" || !(p in cur)) return fallback;
      cur = cur[p];
    }
    return cur === undefined ? fallback : cur;
  };

  const setByPath = (obj, path, val) => {
    const parts = String(path || "").split(".").filter(Boolean);
    if (!parts.length) return;
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!cur[p] || typeof cur[p] !== "object" || Array.isArray(cur[p])) cur[p] = {};
      cur = cur[p];
    }
    cur[parts[parts.length - 1]] = val;
  };

  const addStyleOnce = (id, css) => {
    if (document.getElementById(id)) return;
    const style = document.createElement("style");
    style.id = id;
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  };

  const decodeTopicTitle = (raw) => {
    const plain = String(raw?.title ?? "").trim();
    if (plain) return plain;
    const fancy = String(raw?.fancy_title ?? "").trim();
    if (!fancy) return "未命名话题";
    try {
      const doc = new DOMParser().parseFromString(fancy, "text/html");
      return (doc.body?.textContent || "").trim() || fancy;
    } catch {
      return fancy.replace(/<[^>]+>/g, "").trim() || "未命名话题";
    }
  };

  const pad2 = (n) => String(n).padStart(2, "0");

  const formatClockTime = (date) => {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return "";
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };

  const formatRelativeTime = (isoStr) => {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    const ts = d.getTime();
    if (Number.isNaN(ts)) return "";
    const diff = Date.now() - ts;
    if (diff < 60 * 1000) return "刚刚";
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)}分钟前`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)}小时前`;
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const targetDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    if (targetDay.getTime() === yesterday.getTime()) {
      return `昨天 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }
    if (d.getFullYear() === now.getFullYear()) {
      return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    }
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };

  const safeAvatarUrl = (template) => {
    if (!template || typeof template !== "string") return "";
    const sized = template.replace("{size}", "48");
    if (/^https?:\/\//i.test(sized)) return sized;
    if (sized.startsWith("//")) return `${location.protocol}${sized}`;
    if (sized.startsWith("/")) return `${location.origin}${sized}`;
    return "";
  };

  const toDiscourseJsonUrl = (rawUrl) => {
    if (!rawUrl) return "";
    try {
      const u = new URL(rawUrl, location.origin);
      if (u.origin !== location.origin) return "";
      if (!u.pathname.endsWith(".json")) {
        u.pathname = u.pathname.replace(/\/?$/, ".json");
      }
      return u.href;
    } catch {
      return "";
    }
  };

  const parseRgbColor = (colorStr) => {
    if (!colorStr || typeof colorStr !== "string") return null;
    const m = colorStr.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (![r, g, b, a].every(Number.isFinite)) return null;
    return { r, g, b, a };
  };

  const detectDarkMode = () => {
    try {
      const rootEl = document.documentElement;
      const bodyEl = document.body;
      const cls = `${rootEl?.className || ""} ${bodyEl?.className || ""}`;
      if (/\b(dark-mode|discourse-dark-mode|cs-dark|dark-layout|dark-theme)\b/i.test(cls)) {
        return true;
      }
      for (const target of [bodyEl, rootEl]) {
        if (!target) continue;
        const bg = getComputedStyle(target).backgroundColor;
        const rgb = parseRgbColor(bg);
        if (rgb && rgb.a > 0.1) {
          const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
          return luminance < 0.5;
        }
      }
      const scheme = getComputedStyle(rootEl).colorScheme || "";
      if (/\bdark\b/i.test(scheme) && !/\blight\b/i.test(scheme)) return true;
      return !!window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
    } catch {
      return false;
    }
  };

  const syncThemeClass = () => {
    const dark = detectDarkMode();
    document.documentElement.classList.toggle("mjj-ld-dark", dark);
    return dark;
  };

  // ===== 轻量 Toast 提示（贴近 Discourse 原站风格） =====
  const showToast = (message, kind = "info") => {
    let wrap = document.getElementById("mjj-ld-toast-wrap");
    if (!wrap) {
      wrap = el("div", "", document.body);
      wrap.id = "mjj-ld-toast-wrap";
    }
    const item = el("div", `mjj-ld-toast is-${kind}`, wrap);
    item.textContent = String(message || "");
    requestAnimationFrame(() => item.classList.add("is-show"));
    setTimeout(() => {
      item.classList.remove("is-show");
      setTimeout(() => item.remove(), 200);
    }, 2200);
  };

  // ===== 模块化配置与注册中心 =====
  const modules = new Map();
  const defaults = {};
  const metaMap = {};
  let configCache = null;

  const store = {
    registerDefaults(cfg, meta) {
      if (cfg && typeof cfg === "object") {
        Object.assign(defaults, deepMerge(defaults, cfg));
      }
      if (meta && typeof meta === "object") {
        Object.assign(metaMap, meta);
      }
    },
    load() {
      let saved = {};
      try {
        const raw = GM_getValue(SETTINGS_KEY, null);
        if (raw && typeof raw === "object") saved = raw;
      } catch {}
      configCache = deepMerge(defaults, saved);
      return configCache;
    },
    getAll() {
      if (!configCache) this.load();
      return configCache;
    },
    get(path, fallback) {
      return getByPath(this.getAll(), path, fallback);
    },
    set(path, val) {
      const cfg = this.getAll();
      setByPath(cfg, path, val);
      try {
        GM_setValue(SETTINGS_KEY, deepClone(cfg));
      } catch {}
      return cfg;
    },
    replaceAll(nextCfg) {
      configCache = deepMerge(defaults, nextCfg || {});
      try {
        GM_setValue(SETTINGS_KEY, deepClone(configCache));
      } catch {}
      return configCache;
    },
    reset() {
      configCache = deepClone(defaults);
      try {
        GM_setValue(SETTINGS_KEY, deepClone(configCache));
      } catch {}
      return configCache;
    },
    getDefaults() {
      return defaults;
    },
    getMeta() {
      return metaMap;
    }
  };

  const defineModule = (mod) => {
    if (!mod || !mod.id) return;
    modules.set(mod.id, mod);
    store.registerDefaults(mod.cfg, mod.meta);
  };

  // ===== 原生 Discourse 风格样式（全面复用原站 CSS 变量，自动适配浅色/深色及自定义配色） =====
  const STYLES = `
:root {
  --mjj-ld-fb-surface: #ffffff;
  --mjj-ld-fb-surface-sub: #f8f8f8;
  --mjj-ld-fb-hover: #f2f2f2;
  --mjj-ld-fb-text: #222222;
  --mjj-ld-fb-text-sub: #646464;
  --mjj-ld-fb-border: #e9e9e9;
  --mjj-ld-fb-border-strong: #d0d0d0;
  --mjj-ld-fb-accent: #0088cc;
  --mjj-ld-fb-accent-soft: rgba(0, 136, 204, 0.12);
  --mjj-ld-fb-danger: #e45735;
  --mjj-ld-fb-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
  --mjj-ld-fb-modal-shadow: 0 8px 40px rgba(0, 0, 0, 0.22);
}
html.mjj-ld-dark {
  --mjj-ld-fb-surface: #222222;
  --mjj-ld-fb-surface-sub: #2a2a2a;
  --mjj-ld-fb-hover: #313131;
  --mjj-ld-fb-text: #dddddd;
  --mjj-ld-fb-text-sub: #9a9a9a;
  --mjj-ld-fb-border: #3a3a3a;
  --mjj-ld-fb-border-strong: #4d4d4d;
  --mjj-ld-fb-accent: #38a1f3;
  --mjj-ld-fb-accent-soft: rgba(56, 161, 243, 0.16);
  --mjj-ld-fb-danger: #f06e50;
  --mjj-ld-fb-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
  --mjj-ld-fb-modal-shadow: 0 12px 44px rgba(0, 0, 0, 0.58);
}

#mjj-ld-history-panel,
#mjj-cc-overlay,
#mjj-ld-fab,
#mjj-ld-toast-wrap {
  --ld-bg: var(--secondary, var(--mjj-ld-fb-surface));
  --ld-bg-sub: var(--primary-very-low, var(--mjj-ld-fb-surface-sub));
  --ld-hover: var(--d-hover, var(--mjj-ld-fb-hover));
  --ld-selected: var(--d-selected, var(--tertiary-low, var(--mjj-ld-fb-accent-soft)));
  --ld-text: var(--primary, var(--mjj-ld-fb-text));
  --ld-text-high: var(--primary-high, var(--ld-text));
  --ld-text-sub: var(--primary-medium, var(--mjj-ld-fb-text-sub));
  --ld-border: var(--primary-low, var(--mjj-ld-fb-border));
  --ld-border-strong: var(--primary-low-mid, var(--mjj-ld-fb-border-strong));
  --ld-accent: var(--tertiary, var(--mjj-ld-fb-accent));
  --ld-accent-hover: var(--tertiary-hover, var(--ld-accent));
  --ld-accent-low: var(--tertiary-low, var(--mjj-ld-fb-accent-soft));
  --ld-danger: var(--danger, var(--mjj-ld-fb-danger));
  --ld-danger-low: var(--danger-low, rgba(228, 87, 53, 0.12));
  --ld-radius: var(--d-border-radius, 6px);
  --ld-radius-lg: var(--d-border-radius-large, 8px);
  --ld-shadow-drop: var(--shadow-dropdown, var(--mjj-ld-fb-shadow));
  --ld-shadow-modal: var(--shadow-modal, var(--mjj-ld-fb-modal-shadow));
  font-family: var(--font-family, inherit);
}

/* 顶部导航栏按钮（完全复用 Discourse .d-header-icons 风格） */
.d-header-icons .mjj-ld-icon-li {
  position: relative;
}
.d-header-icons .mjj-ld-header-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--header_primary-low-mid, var(--primary-medium, #757575));
}
.d-header-icons .mjj-ld-header-btn:hover {
  background-color: var(--d-hover, rgba(0, 0, 0, 0.05));
  color: var(--header_primary, var(--primary, inherit));
}
.d-header-icons .mjj-ld-header-btn svg {
  width: 1.15em;
  height: 1.15em;
  display: block;
  flex-shrink: 0;
}
.d-header-icons .mjj-ld-icon-li.active .mjj-ld-header-btn,
.d-header-icons .mjj-ld-header-btn.is-active {
  background-color: var(--d-header-icon-bg-color--active, var(--primary-low, rgba(0, 0, 0, 0.06)));
  color: var(--header_primary, var(--primary, inherit));
}
.mjj-ld-nav-badge {
  position: absolute;
  top: 2px;
  right: 1px;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--tertiary, #0088cc);
  color: var(--d-button-primary-text-color, #ffffff);
  font-size: 10px;
  font-weight: 700;
  line-height: 15px;
  text-align: center;
  box-sizing: border-box;
  pointer-events: none;
  display: none;
}
.mjj-ld-nav-badge.is-visible {
  display: inline-block;
}

/* 可选右下角悬浮入口（默认关闭，贴近 Discourse 原站按钮外观） */
#mjj-ld-fab {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 100010;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 12px;
  border-radius: var(--ld-radius-lg);
  border: 1px solid var(--ld-border-strong);
  background: var(--ld-bg);
  color: var(--ld-text);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  box-shadow: var(--ld-shadow-drop);
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
#mjj-ld-fab:hover,
#mjj-ld-fab.is-active {
  background: var(--ld-hover);
  border-color: var(--ld-accent);
  color: var(--ld-accent);
}
#mjj-ld-fab svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}
#mjj-ld-fab .mjj-ld-fab-badge {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--ld-accent);
  color: var(--d-button-primary-text-color, #ffffff);
  line-height: 1.3;
  display: none;
}
#mjj-ld-fab .mjj-ld-fab-badge.is-visible {
  display: inline-block;
}

/* 历史已读下拉菜单面板（贴近 Discourse .menu-panel.drop-down 原站风格） */
#mjj-ld-history-panel {
  position: fixed;
  right: 12px;
  top: 60px;
  width: min(400px, calc(100vw - 24px));
  height: min(640px, calc(100vh - 76px));
  background: var(--ld-bg);
  color: var(--ld-text);
  border: 1px solid var(--ld-border);
  border-radius: var(--ld-radius-lg);
  box-shadow: var(--ld-shadow-drop);
  z-index: 100020;
  display: none;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
}
#mjj-ld-history-panel * {
  box-sizing: border-box;
}
#mjj-ld-history-panel.show {
  display: flex;
}
.mjj-ld-h-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px 8px;
  border-bottom: 1px solid var(--ld-border);
  background: var(--ld-bg);
  flex-shrink: 0;
}
.mjj-ld-h-title-box {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.mjj-ld-h-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.mjj-ld-h-title {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--ld-text);
  line-height: 1.3;
}
.mjj-ld-h-count-pill {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--ld-bg-sub);
  color: var(--ld-text-sub);
  border: 1px solid var(--ld-border);
}
.mjj-ld-h-sub {
  font-size: 11.5px;
  color: var(--ld-text-sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mjj-ld-h-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}
.mjj-ld-h-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 0;
  background: transparent;
  color: var(--ld-text-sub);
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  padding: 5px 7px;
  border-radius: var(--ld-radius);
  text-decoration: none !important;
  transition: background-color 0.14s ease, color 0.14s ease;
}
.mjj-ld-h-action:hover {
  background: var(--ld-hover);
  color: var(--ld-text);
}
.mjj-ld-h-action svg {
  width: 14px;
  height: 14px;
  display: block;
}
@keyframes mjjLdSpin {
  to { transform: rotate(360deg); }
}
.mjj-ld-h-action.is-loading svg {
  animation: mjjLdSpin 0.75s linear infinite;
}
.mjj-ld-h-search {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 12px 6px;
  border: 1px solid var(--ld-border-strong);
  background: var(--d-input-bg-color, var(--ld-bg));
  border-radius: var(--ld-radius);
  padding: 5px 8px;
  flex-shrink: 0;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.mjj-ld-h-search:focus-within {
  border-color: var(--ld-accent);
  box-shadow: 0 0 0 2px var(--ld-accent-low);
}
.mjj-ld-h-search-icon {
  display: inline-flex;
  color: var(--ld-text-sub);
  flex-shrink: 0;
}
.mjj-ld-h-search-icon svg {
  width: 13px;
  height: 13px;
}
.mjj-ld-h-search input {
  border: 0 !important;
  background: transparent !important;
  outline: none !important;
  box-shadow: none !important;
  width: 100%;
  margin: 0 !important;
  padding: 0 !important;
  font-size: 13px;
  color: var(--d-input-text-color, var(--ld-text));
  line-height: 1.4;
}
.mjj-ld-h-search input::placeholder {
  color: var(--ld-text-sub);
}
.mjj-ld-h-search-clear {
  border: 0;
  background: transparent;
  color: var(--ld-text-sub);
  cursor: pointer;
  font-size: 12px;
  padding: 0 2px;
  display: none;
  line-height: 1;
}
.mjj-ld-h-search-clear.is-visible {
  display: inline-flex;
}
.mjj-ld-h-search-clear:hover {
  color: var(--ld-text);
}
.mjj-ld-h-tabs {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 12px;
  border-bottom: 1px solid var(--ld-border);
  flex-shrink: 0;
}
.mjj-ld-h-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  background: transparent;
  cursor: pointer;
  color: var(--ld-text-sub);
  font-size: 12.5px;
  font-weight: 500;
  padding: 6px 2px 7px;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  transition: color 0.14s ease, border-color 0.14s ease;
}
.mjj-ld-h-tab:hover {
  color: var(--ld-text);
}
.mjj-ld-h-tab.is-active {
  color: var(--ld-accent);
  font-weight: 600;
  border-bottom-color: var(--ld-accent);
}
.mjj-ld-h-tab-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--ld-bg-sub);
  color: var(--ld-text-sub);
  line-height: 1.45;
}
.mjj-ld-h-tab.is-active .mjj-ld-h-tab-badge {
  background: var(--ld-accent-low);
  color: var(--ld-accent);
}
.mjj-ld-h-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 0;
  scrollbar-width: thin;
  scrollbar-color: var(--ld-border-strong) transparent;
}
.mjj-ld-h-body::-webkit-scrollbar,
.mjj-cc-content::-webkit-scrollbar,
.mjj-cc-sidebar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.mjj-ld-h-body::-webkit-scrollbar-thumb,
.mjj-cc-content::-webkit-scrollbar-thumb,
.mjj-cc-sidebar::-webkit-scrollbar-thumb {
  background: var(--ld-border-strong);
  border-radius: 999px;
}
.mjj-ld-h-body::-webkit-scrollbar-track,
.mjj-cc-content::-webkit-scrollbar-track,
.mjj-cc-sidebar::-webkit-scrollbar-track {
  background: transparent;
}
.mjj-ld-h-list {
  list-style: none !important;
  margin: 0 !important;
  padding: 0 !important;
}
.mjj-ld-h-item {
  border-bottom: 1px solid var(--ld-border);
  transition: background-color 0.12s ease;
}
.mjj-ld-h-item:last-child {
  border-bottom: none;
}
.mjj-ld-h-item:hover {
  background: var(--ld-hover);
}
.mjj-ld-h-link {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 8px 12px;
  text-decoration: none !important;
  color: inherit !important;
}
.mjj-ld-h-avatar {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--ld-bg-sub);
  border: 1px solid var(--ld-border);
  color: var(--ld-text-sub);
  font-size: 11px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  margin-top: 2px;
}
.mjj-ld-h-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.mjj-ld-h-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.mjj-ld-h-item-title {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--ld-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
  transition: color 0.12s ease;
}
.mjj-ld-h-item:hover .mjj-ld-h-item-title {
  color: var(--ld-accent);
}
.mjj-ld-h-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 11.5px;
  color: var(--ld-text-sub);
  line-height: 1.35;
}
.mjj-ld-h-meta-dot {
  opacity: 0.45;
}
.mjj-ld-h-tag {
  font-size: 11px;
  padding: 0 5px;
  border-radius: 3px;
  background: var(--ld-bg-sub);
  color: var(--ld-text-sub);
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mjj-ld-h-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex-shrink: 0;
  margin-top: 2px;
}
.mjj-ld-h-time {
  font-size: 11px;
  color: var(--ld-text-sub);
  white-space: nowrap;
}
.mjj-ld-h-unread {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--ld-accent);
  color: var(--d-button-primary-text-color, #ffffff);
  line-height: 1.35;
  white-space: nowrap;
}
.mjj-ld-h-state {
  padding: 36px 18px;
  text-align: center;
  color: var(--ld-text-sub);
  font-size: 13px;
  line-height: 1.6;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.mjj-ld-h-spinner {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid var(--ld-border);
  border-top-color: var(--ld-accent);
  animation: mjjLdSpin 0.75s linear infinite;
}
.mjj-ld-h-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--ld-border);
  background: var(--ld-bg-sub);
  flex-shrink: 0;
}
.mjj-ld-h-footer-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: var(--ld-radius);
  border: 1px solid var(--ld-border-strong);
  background: var(--ld-bg);
  color: var(--ld-text-high);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-decoration: none !important;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
.mjj-ld-h-footer-btn:hover:not(:disabled) {
  background: var(--ld-hover);
  border-color: var(--ld-accent);
  color: var(--ld-accent);
}
.mjj-ld-h-footer-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}
.mjj-ld-h-footer-link {
  margin-left: auto;
  font-size: 12px;
  color: var(--ld-accent) !important;
  text-decoration: none !important;
  font-weight: 500;
}
.mjj-ld-h-footer-link:hover {
  text-decoration: underline !important;
}

/* 设置弹窗（贴近 Discourse .d-modal 与偏好设置页风格） */
#mjj-cc-overlay {
  position: fixed;
  inset: 0;
  z-index: 100050;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  opacity: 0;
  transition: opacity 0.16s ease;
  box-sizing: border-box;
}
#mjj-cc-overlay * {
  box-sizing: border-box;
}
#mjj-cc-overlay.mjj-visible {
  opacity: 1;
}
#mjj-cc-modal {
  width: min(780px, 96vw);
  height: min(560px, 88vh);
  background: var(--ld-bg);
  color: var(--ld-text);
  border: 1px solid var(--ld-border);
  border-radius: var(--ld-radius-lg);
  box-shadow: var(--ld-shadow-modal);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translateY(6px);
  transition: transform 0.18s ease;
}
#mjj-cc-overlay.mjj-visible #mjj-cc-modal {
  transform: translateY(0);
}
.mjj-cc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  background: var(--ld-bg);
  border-bottom: 1px solid var(--ld-border);
  flex-shrink: 0;
}
.mjj-cc-brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.mjj-cc-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.mjj-cc-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--ld-text);
  line-height: 1.25;
}
.mjj-cc-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--ld-bg-sub);
  color: var(--ld-text-sub);
  border: 1px solid var(--ld-border);
}
.mjj-cc-subtitle {
  font-size: 12px;
  color: var(--ld-text-sub);
}
.mjj-cc-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.mjj-cc-search-wrap {
  position: relative;
  width: 190px;
}
.mjj-cc-search-input {
  width: 100%;
  height: 32px;
  padding: 0 10px 0 28px !important;
  margin: 0 !important;
  border-radius: var(--ld-radius) !important;
  border: 1px solid var(--ld-border-strong) !important;
  background: var(--d-input-bg-color, var(--ld-bg)) !important;
  color: var(--d-input-text-color, var(--ld-text)) !important;
  font-size: 12.5px !important;
  outline: none !important;
}
.mjj-cc-search-input:focus {
  border-color: var(--ld-accent) !important;
  box-shadow: 0 0 0 2px var(--ld-accent-low) !important;
}
.mjj-cc-search-icon {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  color: var(--ld-text-sub);
  pointer-events: none;
}
.mjj-cc-search-icon svg {
  width: 13px;
  height: 13px;
}
.mjj-cc-save-pill {
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: var(--ld-radius);
  background: var(--ld-bg-sub);
  color: var(--ld-text-sub);
  border: 1px solid var(--ld-border);
  white-space: nowrap;
  transition: all 0.16s ease;
}
.mjj-cc-save-pill.is-saved {
  background: var(--ld-accent-low);
  color: var(--ld-accent);
  border-color: var(--ld-accent);
}
.mjj-cc-close {
  width: 30px;
  height: 30px;
  border-radius: var(--ld-radius);
  border: none;
  background: transparent;
  color: var(--ld-text-sub);
  font-size: 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background-color 0.14s ease, color 0.14s ease;
  padding: 0;
}
.mjj-cc-close:hover {
  background: var(--ld-hover);
  color: var(--ld-text);
}
.mjj-cc-main {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.mjj-cc-sidebar {
  width: 176px;
  background: var(--ld-bg-sub);
  border-right: 1px solid var(--ld-border);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 10px 8px;
  overflow-y: auto;
  flex-shrink: 0;
}
.mjj-cc-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mjj-cc-nav-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border-radius: var(--ld-radius);
  border: none;
  background: transparent;
  color: var(--ld-text-high);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.mjj-cc-nav-btn:hover {
  background: var(--ld-hover);
}
.mjj-cc-nav-btn.is-active {
  background: var(--ld-selected);
  color: var(--ld-accent);
  font-weight: 600;
}
.mjj-cc-nav-count {
  font-size: 11px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--ld-bg);
  color: var(--ld-text-sub);
  border: 1px solid var(--ld-border);
}
.mjj-cc-sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--ld-border);
}
.mjj-cc-side-action {
  padding: 6px 10px;
  border-radius: var(--ld-radius);
  border: 1px solid var(--ld-border-strong);
  background: var(--ld-bg);
  color: var(--ld-text-high);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: center;
  transition: background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.mjj-cc-side-action:hover {
  background: var(--ld-hover);
  border-color: var(--ld-accent);
  color: var(--ld-accent);
}
.mjj-cc-content {
  flex: 1;
  padding: 16px 20px 24px;
  overflow-y: auto;
  background: var(--ld-bg);
}
.mjj-cc-pane {
  display: none;
  flex-direction: column;
  gap: 14px;
}
.mjj-cc-pane.is-active {
  display: flex;
}
.mjj-stats-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.mjj-stat-card {
  background: var(--ld-bg-sub);
  border: 1px solid var(--ld-border);
  border-radius: var(--ld-radius);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.mjj-stat-label {
  font-size: 11.5px;
  color: var(--ld-text-sub);
}
.mjj-stat-val {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--ld-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mjj-stat-sub {
  font-size: 11px;
  color: var(--ld-text-sub);
}
.mjj-suite-card {
  background: var(--ld-bg);
  border: 1px solid var(--ld-border);
  border-radius: var(--ld-radius-lg);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.mjj-suite-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ld-text);
}
.mjj-suite-desc {
  font-size: 12.5px;
  color: var(--ld-text-sub);
  line-height: 1.55;
}
.mjj-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.mjj-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border-radius: var(--ld-radius);
  font-size: 12.5px;
  font-weight: 500;
  border: 1px solid var(--ld-border-strong);
  background: var(--ld-bg-sub);
  color: var(--ld-text);
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
.mjj-btn:hover {
  background: var(--ld-hover);
  border-color: var(--ld-accent);
  color: var(--ld-accent);
}
.mjj-btn.is-primary {
  background: var(--ld-accent);
  border-color: var(--ld-accent);
  color: var(--d-button-primary-text-color, #ffffff);
}
.mjj-btn.is-primary:hover {
  background: var(--ld-accent-hover);
  border-color: var(--ld-accent-hover);
  color: var(--d-button-primary-text-color, #ffffff);
}
.mjj-btn.is-danger:hover {
  border-color: var(--ld-danger);
  color: var(--ld-danger);
  background: var(--ld-danger-low);
}
.mjj-card {
  background: var(--ld-bg);
  border: 1px solid var(--ld-border);
  border-radius: var(--ld-radius-lg);
  overflow: hidden;
}
.mjj-card.is-disabled .mjj-card-body {
  opacity: 0.5;
  pointer-events: none;
}
.mjj-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  background: var(--ld-bg-sub);
  border-bottom: 1px solid var(--ld-border);
}
.mjj-card-header:last-child,
.mjj-card-body:empty {
  border-bottom: none;
}
.mjj-card-body:empty {
  display: none;
}
.mjj-card-title-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}
.mjj-card-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.mjj-card-title {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ld-text);
}
.mjj-card-desc {
  font-size: 12px;
  color: var(--ld-text-sub);
  line-height: 1.45;
}
.mjj-card-key {
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--ld-text-sub);
  background: var(--ld-bg);
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid var(--ld-border);
}
.mjj-card-body {
  padding: 4px 14px;
  display: flex;
  flex-direction: column;
}
.mjj-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--ld-border);
}
.mjj-field:last-child {
  border-bottom: none;
}
.mjj-field-label-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mjj-field-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--ld-text);
}
.mjj-field-hint {
  font-size: 11.5px;
  color: var(--ld-text-sub);
}
.mjj-field-ctrl {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.mjj-switch {
  position: relative;
  display: inline-flex;
  width: 38px;
  height: 22px;
  flex-shrink: 0;
  cursor: pointer;
  margin: 0 !important;
}
.mjj-switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}
.mjj-switch-slider {
  position: absolute;
  inset: 0;
  background: var(--ld-border-strong);
  border-radius: 999px;
  transition: background-color 0.16s ease;
}
.mjj-switch-slider::before {
  content: "";
  position: absolute;
  width: 16px;
  height: 16px;
  left: 3px;
  top: 3px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  transition: transform 0.16s ease;
}
.mjj-switch input:checked + .mjj-switch-slider {
  background: var(--ld-accent);
}
.mjj-switch input:checked + .mjj-switch-slider::before {
  transform: translateX(16px);
}
.mjj-segmented {
  display: inline-flex;
  background: var(--ld-bg-sub);
  border: 1px solid var(--ld-border);
  border-radius: var(--ld-radius);
  padding: 2px;
  gap: 2px;
  flex-wrap: wrap;
}
.mjj-seg-btn {
  border: none;
  background: transparent;
  color: var(--ld-text-sub);
  font-size: 12px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: calc(var(--ld-radius) - 2px);
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.mjj-seg-btn:hover {
  color: var(--ld-text);
}
.mjj-seg-btn.is-active {
  background: var(--ld-bg);
  color: var(--ld-accent);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
.mjj-input {
  border: 1px solid var(--ld-border-strong) !important;
  background: var(--d-input-bg-color, var(--ld-bg)) !important;
  color: var(--d-input-text-color, var(--ld-text)) !important;
  border-radius: var(--ld-radius) !important;
  padding: 5px 9px !important;
  font-size: 12.5px !important;
  outline: none !important;
  margin: 0 !important;
}
.mjj-input:focus {
  border-color: var(--ld-accent) !important;
}
.mjj-input-num {
  width: 86px;
  text-align: right;
}

/* Toast */
#mjj-ld-toast-wrap {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100080;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}
.mjj-ld-toast {
  padding: 7px 14px;
  border-radius: var(--ld-radius);
  background: var(--ld-bg);
  color: var(--ld-text);
  border: 1px solid var(--ld-border-strong);
  box-shadow: var(--ld-shadow-drop);
  font-size: 12.5px;
  font-weight: 500;
  opacity: 0;
  transform: translateY(-6px);
  transition: opacity 0.16s ease, transform 0.16s ease;
}
.mjj-ld-toast.is-show {
  opacity: 1;
  transform: translateY(0);
}
.mjj-ld-toast.is-success {
  border-color: var(--ld-accent);
  color: var(--ld-accent);
}
.mjj-ld-toast.is-error {
  border-color: var(--ld-danger);
  color: var(--ld-danger);
}

@media (max-width: 768px) {
  #mjj-cc-modal {
    width: 100vw;
    height: 92vh;
  }
  .mjj-cc-header {
    flex-wrap: wrap;
    padding: 10px 12px;
  }
  .mjj-cc-search-wrap {
    width: 140px;
  }
  .mjj-cc-main {
    flex-direction: column;
  }
  .mjj-cc-sidebar {
    width: 100%;
    border-right: none;
    border-bottom: 1px solid var(--ld-border);
    padding: 8px;
    overflow-x: auto;
  }
  .mjj-cc-nav {
    flex-direction: row;
    flex-wrap: nowrap;
  }
  .mjj-cc-nav-btn {
    white-space: nowrap;
    width: auto;
  }
  .mjj-cc-sidebar-footer {
    display: none;
  }
  .mjj-stats-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .mjj-field {
    flex-direction: column;
    align-items: flex-start;
  }
}
`;

  // ===== SVG 图标（使用 currentColor，自动贴合原站顶栏图标配色） =====
  const ICON_HISTORY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l4 2"></path></svg>`;
  const ICON_GEAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`;
  const ICON_REFRESH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path><path d="M16 16h5v5"></path></svg>`;
  const ICON_SEARCH = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>`;

  // ===== 历史已读列表模块 (源自 linuxdo-scripts ViewHistoryList) =====
  const readHistoryState = {
    open: false,
    loading: false,
    loadingMore: false,
    error: "",
    needsLogin: false,
    tab: "all",
    kw: "",
    topics: [],
    visibleLimit: 20,
    moreTopicsUrl: "",
    lastUpdatedAt: 0,
    anchorMode: "header"
  };

  let historyPanelEl = null;
  let historyHeaderLi = null;
  let historyHeaderBtn = null;
  let historyHeaderBadge = null;
  let historyFabBtn = null;
  let historyFabBadge = null;
  let activeFetchSeq = 0;

  const getReadHistoryConfig = () => ({
    enabled: !!store.get("read_history.enabled", true),
    limit: Math.max(10, Math.min(200, Number(store.get("read_history.limit", 20)) || 20)),
    openInNewTab: !!store.get("read_history.openInNewTab", true),
    openMode: String(store.get("read_history.openMode", "default") || "default"),
    autoRefreshOnOpen: !!store.get("read_history.autoRefreshOnOpen", false),
    showUnreadBadge: !!store.get("read_history.showUnreadBadge", true),
    floatingButton: !!store.get("read_history.floatingButton", false)
  });

  const normalizeTopic = (raw, usersMap) => {
    if (!raw || !raw.id) return null;
    const posters = Array.isArray(raw.posters) ? raw.posters : [];
    const opPoster =
      posters.find((p) => /original poster|原始发帖|楼主/i.test(String(p?.description || ""))) ||
      posters[0] ||
      null;
    const opUser = opPoster ? usersMap.get(opPoster.user_id) : null;
    const highestPost = Math.max(0, Number(raw.highest_post_number || raw.posts_count || 0) || 0);
    const lastReadPost = Math.max(0, Number(raw.last_read_post_number || 0) || 0);
    let unreadCount = 0;
    if (typeof raw.unread_posts === "number" && Number.isFinite(raw.unread_posts) && raw.unread_posts > 0) {
      unreadCount = raw.unread_posts;
    } else if (lastReadPost > 0 && highestPost > lastReadPost) {
      unreadCount = highestPost - lastReadPost;
    }
    const tags = Array.isArray(raw.tags)
      ? raw.tags
          .map((t) => (typeof t === "string" ? t : t?.name || t?.slug || ""))
          .filter(Boolean)
      : [];
    return {
      id: raw.id,
      title: decodeTopicTitle(raw),
      slug: raw.slug || "",
      author: opUser?.username || opUser?.name || "",
      avatarUrl: safeAvatarUrl(opUser?.avatar_template),
      postsCount: Math.max(0, Number(raw.posts_count || highestPost || 0) || 0),
      highestPost,
      lastReadPost,
      unreadCount,
      lastTime: raw.last_posted_at || raw.bumped_at || raw.created_at || "",
      tags,
      closed: !!raw.closed,
      archived: !!raw.archived
    };
  };

  const buildTopicHref = (topic, openMode) => {
    const base = `${location.origin}/t/topic/${topic.id}`;
    if (openMode === "first") return `${base}/1`;
    if (openMode === "last_read" && topic.lastReadPost > 0) return `${base}/${topic.lastReadPost}`;
    return base;
  };

  const getVisibleTopics = () =>
    readHistoryState.topics.slice(0, readHistoryState.visibleLimit);

  const getUnreadTopicCount = () =>
    getVisibleTopics().reduce((acc, t) => acc + (t.unreadCount > 0 ? 1 : 0), 0);

  const syncBadges = () => {
    const cfg = getReadHistoryConfig();
    const unread = getUnreadTopicCount();
    const show = cfg.showUnreadBadge && unread > 0;
    const label = unread > 99 ? "99+" : String(unread);
    if (historyHeaderBadge) {
      historyHeaderBadge.textContent = label;
      historyHeaderBadge.classList.toggle("is-visible", show);
    }
    if (historyFabBadge) {
      historyFabBadge.textContent = label;
      historyFabBadge.classList.toggle("is-visible", show);
    }
  };

  const fetchReadPage = async (url) => {
    const resp = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest"
      }
    });
    if (resp.status === 401 || resp.status === 403) {
      const err = new Error("请先登录论坛账号后查看历史已读列表");
      err.needsLogin = true;
      throw err;
    }
    if (!resp.ok) {
      throw new Error(`获取历史已读失败（HTTP ${resp.status}）`);
    }
    const contentType = resp.headers.get("content-type") || "";
    const text = await resp.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      const loggedOut = !!document.querySelector(".d-header .login-button") || !contentType.includes("json");
      const err = new Error(
        loggedOut
          ? "当前未登录或会话已过期，请登录后重试"
          : "接口返回数据格式异常，请稍后重试"
      );
      err.needsLogin = loggedOut;
      throw err;
    }
    const usersMap = new Map();
    if (Array.isArray(data?.users)) {
      data.users.forEach((u) => {
        if (u && u.id != null) usersMap.set(u.id, u);
      });
    }
    const rawTopics = Array.isArray(data?.topic_list?.topics) ? data.topic_list.topics : [];
    const topics = rawTopics.map((t) => normalizeTopic(t, usersMap)).filter(Boolean);
    const moreTopicsUrl = toDiscourseJsonUrl(data?.topic_list?.more_topics_url || "");
    return { topics, moreTopicsUrl };
  };

  const refreshReadHistory = async (notify = false) => {
    const cfg = getReadHistoryConfig();
    const seq = ++activeFetchSeq;
    readHistoryState.loading = true;
    readHistoryState.loadingMore = false;
    readHistoryState.error = "";
    readHistoryState.needsLogin = false;
    readHistoryState.visibleLimit = cfg.limit;
    renderHistoryPanel();

    try {
      const seen = new Set();
      const collected = [];
      let nextUrl = `${location.origin}/read.json`;
      let pagesFetched = 0;
      const maxInitialPages = Math.min(4, Math.max(1, Math.ceil(cfg.limit / 30)));

      while (nextUrl && pagesFetched < maxInitialPages && collected.length < cfg.limit) {
        const res = await fetchReadPage(nextUrl);
        if (seq !== activeFetchSeq) return;
        for (const t of res.topics) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            collected.push(t);
          }
        }
        nextUrl = res.moreTopicsUrl;
        pagesFetched += 1;
        if (!res.topics.length) break;
      }

      if (seq !== activeFetchSeq) return;
      readHistoryState.topics = collected;
      readHistoryState.moreTopicsUrl = nextUrl || "";
      readHistoryState.lastUpdatedAt = Date.now();
      readHistoryState.error = "";
      readHistoryState.needsLogin = false;
      syncBadges();
      if (notify) {
        const shown = Math.min(collected.length, readHistoryState.visibleLimit);
        showToast(`已刷新历史已读（${shown} 条）`, "success");
      }
    } catch (err) {
      if (seq !== activeFetchSeq) return;
      readHistoryState.error = err?.message || "获取历史已读失败，请稍后重试";
      readHistoryState.needsLogin = !!err?.needsLogin;
      if (notify) showToast(readHistoryState.error, "error");
    } finally {
      if (seq === activeFetchSeq) {
        readHistoryState.loading = false;
        renderHistoryPanel();
      }
    }
  };

  const loadMoreReadHistory = async () => {
    if (readHistoryState.loading || readHistoryState.loadingMore) return;
    const cfg = getReadHistoryConfig();
    const step = Math.max(20, cfg.limit);

    if (readHistoryState.topics.length > readHistoryState.visibleLimit) {
      readHistoryState.visibleLimit = Math.min(
        readHistoryState.topics.length,
        readHistoryState.visibleLimit + step
      );
      if (readHistoryState.topics.length >= readHistoryState.visibleLimit || !readHistoryState.moreTopicsUrl) {
        syncBadges();
        renderHistoryPanel();
        return;
      }
    }

    if (!readHistoryState.moreTopicsUrl) return;
    const seq = activeFetchSeq;
    readHistoryState.loadingMore = true;
    renderHistoryPanel();

    try {
      const res = await fetchReadPage(readHistoryState.moreTopicsUrl);
      if (seq !== activeFetchSeq) return;
      const seen = new Set(readHistoryState.topics.map((t) => t.id));
      for (const t of res.topics) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          readHistoryState.topics.push(t);
        }
      }
      readHistoryState.moreTopicsUrl = res.moreTopicsUrl || "";
      readHistoryState.visibleLimit = Math.min(
        readHistoryState.topics.length,
        readHistoryState.visibleLimit + step
      );
      readHistoryState.lastUpdatedAt = Date.now();
      syncBadges();
    } catch (err) {
      if (seq !== activeFetchSeq) return;
      showToast(err?.message || "加载更多失败", "error");
    } finally {
      if (seq === activeFetchSeq) {
        readHistoryState.loadingMore = false;
        renderHistoryPanel();
      }
    }
  };

  const positionHistoryPanel = () => {
    if (!historyPanelEl) return;
    if (readHistoryState.anchorMode === "fab" && historyFabBtn && historyFabBtn.isConnected) {
      const r = historyFabBtn.getBoundingClientRect();
      const bottomGap = Math.max(16, window.innerHeight - r.top + 8);
      historyPanelEl.style.top = "auto";
      historyPanelEl.style.bottom = `${bottomGap}px`;
      historyPanelEl.style.right = "16px";
      historyPanelEl.style.height = `${Math.min(600, Math.max(260, window.innerHeight - bottomGap - 20))}px`;
      return;
    }
    historyPanelEl.style.bottom = "auto";
    let top = 60;
    const header = document.querySelector("header.d-header");
    if (header) {
      const hr = header.getBoundingClientRect();
      if (hr.bottom > 0 && hr.bottom < window.innerHeight * 0.5) {
        top = Math.round(hr.bottom + 6);
      }
    } else if (historyHeaderBtn && historyHeaderBtn.isConnected) {
      const r = historyHeaderBtn.getBoundingClientRect();
      if (r.bottom > 0 && r.bottom < window.innerHeight * 0.5) {
        top = Math.round(r.bottom + 6);
      }
    }
    historyPanelEl.style.top = `${top}px`;
    historyPanelEl.style.right = "12px";
    historyPanelEl.style.height = `${Math.min(640, Math.max(280, window.innerHeight - top - 16))}px`;
  };

  const ensureHistoryPanel = () => {
    if (historyPanelEl && historyPanelEl.isConnected) return historyPanelEl;
    const panel = el("div", "", document.body);
    panel.id = "mjj-ld-history-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "历史已读列表");
    panel.innerHTML = `
      <div class="mjj-ld-h-header">
        <div class="mjj-ld-h-title-box">
          <div class="mjj-ld-h-title-row">
            <span class="mjj-ld-h-title">历史已读</span>
            <span class="mjj-ld-h-count-pill" data-role="count">0 条</span>
          </div>
          <div class="mjj-ld-h-sub" data-role="sub">${esc(site.name)} · /read.json</div>
        </div>
        <div class="mjj-ld-h-actions">
          <button type="button" class="mjj-ld-h-action" data-action="refresh" title="刷新历史已读">${ICON_REFRESH}<span>刷新</span></button>
          <button type="button" class="mjj-ld-h-action" data-action="settings" title="历史已读设置">${ICON_GEAR}</button>
        </div>
      </div>
      <div class="mjj-ld-h-search">
        <span class="mjj-ld-h-search-icon">${ICON_SEARCH}</span>
        <input type="text" data-role="search" placeholder="筛选标题、作者或标签..." autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" data-form-type="other" />
        <button type="button" class="mjj-ld-h-search-clear" data-action="clear-search" title="清空搜索">✕</button>
      </div>
      <div class="mjj-ld-h-tabs">
        <button type="button" class="mjj-ld-h-tab is-active" data-tab="all">
          <span>全部已读</span>
          <span class="mjj-ld-h-tab-badge" data-role="tab-all-count">0</span>
        </button>
        <button type="button" class="mjj-ld-h-tab" data-tab="unread">
          <span>有新回复</span>
          <span class="mjj-ld-h-tab-badge" data-role="tab-unread-count">0</span>
        </button>
      </div>
      <div class="mjj-ld-h-body" data-role="body"></div>
      <div class="mjj-ld-h-footer" data-role="footer">
        <button type="button" class="mjj-ld-h-footer-btn" data-action="load-more" style="display:none">加载更多</button>
        <a class="mjj-ld-h-footer-link" href="${esc(location.origin)}/read" target="_blank" rel="noopener noreferrer">查看全部已读 →</a>
      </div>
    `;

    const searchInp = panel.querySelector("[data-role='search']");
    const clearBtn = panel.querySelector("[data-action='clear-search']");
    if (searchInp) {
      searchInp.addEventListener("input", () => {
        readHistoryState.kw = searchInp.value.trim().toLowerCase();
        clearBtn?.classList.toggle("is-visible", !!readHistoryState.kw);
        renderHistoryPanel();
      });
    }

    panel.addEventListener("click", (e) => {
      e.stopPropagation();
      const tabBtn = e.target.closest("[data-tab]");
      if (tabBtn) {
        readHistoryState.tab = tabBtn.dataset.tab || "all";
        renderHistoryPanel();
        return;
      }
      const actBtn = e.target.closest("[data-action]");
      if (actBtn) {
        const act = actBtn.dataset.action;
        if (act === "refresh" || act === "retry") {
          refreshReadHistory(false);
        } else if (act === "load-more") {
          loadMoreReadHistory();
        } else if (act === "clear-search") {
          readHistoryState.kw = "";
          if (searchInp) {
            searchInp.value = "";
            searchInp.focus();
          }
          clearBtn?.classList.remove("is-visible");
          renderHistoryPanel();
        } else if (act === "settings") {
          closeHistoryPanel();
          openControlCenter("辅助工具", "read_history");
        }
        return;
      }
      const link = e.target.closest("a.mjj-ld-h-link");
      if (link && !getReadHistoryConfig().openInNewTab) {
        closeHistoryPanel();
      }
    });

    historyPanelEl = panel;
    return panel;
  };

  const renderHistoryPanel = () => {
    if (!historyPanelEl) return;
    const cfg = getReadHistoryConfig();
    const visibleTopics = readHistoryState.topics.slice(0, readHistoryState.visibleLimit);
    const unreadTopics = visibleTopics.filter((t) => t.unreadCount > 0);

    const countEl = historyPanelEl.querySelector("[data-role='count']");
    const subEl = historyPanelEl.querySelector("[data-role='sub']");
    const refreshBtn = historyPanelEl.querySelector("[data-action='refresh']");
    const allCountEl = historyPanelEl.querySelector("[data-role='tab-all-count']");
    const unreadCountEl = historyPanelEl.querySelector("[data-role='tab-unread-count']");
    const bodyEl = historyPanelEl.querySelector("[data-role='body']");
    const loadMoreBtn = historyPanelEl.querySelector("[data-action='load-more']");

    if (countEl) countEl.textContent = `${visibleTopics.length} 条`;
    if (allCountEl) allCountEl.textContent = String(visibleTopics.length);
    if (unreadCountEl) unreadCountEl.textContent = String(unreadTopics.length);
    if (refreshBtn) refreshBtn.classList.toggle("is-loading", readHistoryState.loading);

    if (subEl) {
      if (readHistoryState.loading) {
        subEl.textContent = `${site.name} · 正在同步...`;
      } else if (readHistoryState.lastUpdatedAt) {
        subEl.textContent = `${site.name} · ${formatClockTime(new Date(readHistoryState.lastUpdatedAt))} 更新`;
      } else {
        subEl.textContent = `${site.name} · /read.json`;
      }
    }

    historyPanelEl.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === readHistoryState.tab);
    });

    const canLoadMore =
      !readHistoryState.loading &&
      !readHistoryState.kw &&
      visibleTopics.length > 0 &&
      (readHistoryState.topics.length > readHistoryState.visibleLimit || !!readHistoryState.moreTopicsUrl);

    if (loadMoreBtn) {
      loadMoreBtn.style.display = canLoadMore ? "" : "none";
      loadMoreBtn.disabled = readHistoryState.loadingMore;
      loadMoreBtn.textContent = readHistoryState.loadingMore ? "正在加载..." : "加载更多";
    }

    if (!bodyEl) return;

    if (readHistoryState.loading && !visibleTopics.length) {
      bodyEl.innerHTML = `
        <div class="mjj-ld-h-state">
          <div class="mjj-ld-h-spinner"></div>
          <div>正在获取历史已读列表...</div>
        </div>
      `;
      return;
    }

    if (readHistoryState.error && !visibleTopics.length) {
      bodyEl.innerHTML = `
        <div class="mjj-ld-h-state">
          <div>${esc(readHistoryState.error)}</div>
          <button type="button" class="mjj-btn" data-action="retry">重试</button>
        </div>
      `;
      return;
    }

    let list = readHistoryState.tab === "unread" ? unreadTopics : visibleTopics;
    if (readHistoryState.kw) {
      const q = readHistoryState.kw;
      list = list.filter((t) => {
        const hay = `${t.title} ${t.author} ${t.tags.join(" ")}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (!list.length) {
      const emptyMsg = readHistoryState.kw
        ? "没有匹配的历史已读帖子"
        : readHistoryState.tab === "unread"
          ? "当前已读帖子暂无新回复"
          : "暂无历史已读记录";
      bodyEl.innerHTML = `<div class="mjj-ld-h-state"><div>${esc(emptyMsg)}</div></div>`;
      return;
    }

    const targetAttr = cfg.openInNewTab ? ` target="_blank" rel="noopener noreferrer"` : "";
    const rowsHtml = list
      .map((t) => {
        const href = buildTopicHref(t, cfg.openMode);
        const initial = esc((t.author || t.title || "?").slice(0, 1).toUpperCase());
        const avatarHtml = t.avatarUrl
          ? `<img src="${esc(t.avatarUrl)}" alt="" loading="lazy" onerror="this.style.display='none'">`
          : initial;
        const progressText =
          t.lastReadPost > 0 && t.highestPost > 0
            ? `已读 ${t.lastReadPost}/${t.highestPost}`
            : t.postsCount > 0
              ? `${t.postsCount} 贴`
              : "";
        const metaParts = [];
        if (t.author) metaParts.push(`<span>@${esc(t.author)}</span>`);
        if (progressText) metaParts.push(`<span>${esc(progressText)}</span>`);
        const tagsHtml = t.tags
          .slice(0, 2)
          .map((tag) => `<span class="mjj-ld-h-tag">${esc(tag)}</span>`)
          .join("");
        const unreadHtml =
          cfg.showUnreadBadge && t.unreadCount > 0
            ? `<span class="mjj-ld-h-unread" title="有 ${t.unreadCount} 条未读回复">${t.unreadCount > 99 ? "99+" : t.unreadCount}</span>`
            : "";
        const timeStr = formatRelativeTime(t.lastTime);
        return `
          <li class="mjj-ld-h-item">
            <a class="mjj-ld-h-link" href="${esc(href)}"${targetAttr} title="${esc(t.title)}">
              <span class="mjj-ld-h-avatar"${t.author ? ` title="@${esc(t.author)}"` : ""}>${avatarHtml}</span>
              <span class="mjj-ld-h-main">
                <span class="mjj-ld-h-item-title">${esc(t.title)}</span>
                <span class="mjj-ld-h-meta">
                  ${metaParts.join('<span class="mjj-ld-h-meta-dot">·</span>')}
                  ${tagsHtml}
                </span>
              </span>
              <span class="mjj-ld-h-right">
                ${unreadHtml}
                ${timeStr ? `<span class="mjj-ld-h-time">${esc(timeStr)}</span>` : ""}
              </span>
            </a>
          </li>
        `;
      })
      .join("");

    bodyEl.innerHTML = `<ul class="mjj-ld-h-list">${rowsHtml}</ul>`;
  };

  const setTriggerActive = (active) => {
    historyHeaderLi?.classList.toggle("active", active);
    historyHeaderBtn?.classList.toggle("is-active", active);
    historyHeaderBtn?.setAttribute("aria-expanded", active ? "true" : "false");
    historyFabBtn?.classList.toggle("is-active", active);
  };

  const openHistoryPanel = (anchorMode = "header", forceRefresh = false) => {
    syncThemeClass();
    const cfg = getReadHistoryConfig();
    readHistoryState.anchorMode = anchorMode;
    const panel = ensureHistoryPanel();
    positionHistoryPanel();
    panel.classList.add("show");
    readHistoryState.open = true;
    setTriggerActive(true);
    renderHistoryPanel();

    if (forceRefresh || !readHistoryState.topics.length || cfg.autoRefreshOnOpen) {
      refreshReadHistory(false);
    }
  };

  const closeHistoryPanel = () => {
    if (historyPanelEl) historyPanelEl.classList.remove("show");
    readHistoryState.open = false;
    setTriggerActive(false);
  };

  const toggleHistoryPanel = (anchorMode = "header") => {
    if (readHistoryState.open) closeHistoryPanel();
    else openHistoryPanel(anchorMode, false);
  };

  const syncFloatingButton = () => {
    const cfg = getReadHistoryConfig();
    const shouldShow = cfg.enabled && cfg.floatingButton;
    if (!shouldShow) {
      if (historyFabBtn) {
        historyFabBtn.remove();
        historyFabBtn = null;
        historyFabBadge = null;
      }
      return;
    }
    if (!historyFabBtn || !historyFabBtn.isConnected) {
      const btn = el("button", "", document.body);
      btn.id = "mjj-ld-fab";
      btn.type = "button";
      btn.title = "查看历史已读列表";
      btn.innerHTML = `${ICON_HISTORY}<span>已读</span><span class="mjj-ld-fab-badge"></span>`;
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleHistoryPanel("fab");
      });
      historyFabBtn = btn;
      historyFabBadge = btn.querySelector(".mjj-ld-fab-badge");
      syncBadges();
      setTriggerActive(readHistoryState.open);
    }
  };

  // ===== 顶部导航栏图标注入 (原生 Discourse ul.d-header-icons 风格，防重绘循环) =====
  let settingsHeaderLi = null;

  const ensureHeaderIcons = () => {
    const iconsUl = document.querySelector("header.d-header ul.d-header-icons");
    if (!iconsUl) return false;
    const cfg = getReadHistoryConfig();

    // 1. 设置图标（始终保留，便于打开 MJJ 设置弹窗）
    if (!settingsHeaderLi || !settingsHeaderLi.isConnected) {
      const existingSettings = iconsUl.querySelector("#mjj-ld-settings-li");
      if (existingSettings) {
        settingsHeaderLi = existingSettings;
      } else {
        const li = document.createElement("li");
        li.id = "mjj-ld-settings-li";
        li.className = "header-dropdown-toggle mjj-ld-icon-li";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "mjj-ld-settings-trigger";
        btn.className = "icon btn-flat mjj-ld-header-btn";
        btn.title = "MJJ 扩展设置 (Alt + M)";
        btn.setAttribute("aria-label", "MJJ 扩展设置");
        btn.innerHTML = ICON_GEAR;
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          closeHistoryPanel();
          openControlCenter("overview");
        });
        li.appendChild(btn);
        iconsUl.insertBefore(li, iconsUl.firstChild);
        settingsHeaderLi = li;
      }
    }

    // 2. 历史已读图标（受 read_history.enabled 控制）
    if (cfg.enabled) {
      if (!historyHeaderLi || !historyHeaderLi.isConnected) {
        const existingHistory = iconsUl.querySelector("#mjj-ld-history-li");
        if (existingHistory) {
          historyHeaderLi = existingHistory;
          historyHeaderBtn = existingHistory.querySelector("#mjj-ld-history-trigger");
          historyHeaderBadge = existingHistory.querySelector(".mjj-ld-nav-badge");
        } else {
          const li = document.createElement("li");
          li.id = "mjj-ld-history-li";
          li.className = "header-dropdown-toggle mjj-ld-icon-li";
          const btn = document.createElement("button");
          btn.type = "button";
          btn.id = "mjj-ld-history-trigger";
          btn.className = "icon btn-flat mjj-ld-header-btn";
          btn.title = "历史已读列表";
          btn.setAttribute("aria-label", "历史已读列表");
          btn.setAttribute("aria-expanded", readHistoryState.open ? "true" : "false");
          btn.innerHTML = `${ICON_HISTORY}<span class="mjj-ld-nav-badge"></span>`;
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleHistoryPanel("header");
          });
          li.appendChild(btn);
          iconsUl.insertBefore(li, settingsHeaderLi);
          historyHeaderLi = li;
          historyHeaderBtn = btn;
          historyHeaderBadge = btn.querySelector(".mjj-ld-nav-badge");
          syncBadges();
          setTriggerActive(readHistoryState.open);
        }
      }
    } else if (historyHeaderLi && historyHeaderLi.isConnected) {
      historyHeaderLi.remove();
      historyHeaderLi = null;
      historyHeaderBtn = null;
      historyHeaderBadge = null;
    }

    return true;
  };

  // 注册「历史已读列表」模块
  defineModule({
    id: "read_history",
    order: 100,
    cfg: {
      read_history: {
        enabled: true,
        limit: 20,
        openInNewTab: true,
        openMode: "default",
        autoRefreshOnOpen: false,
        showUnreadBadge: true,
        floatingButton: false
      }
    },
    meta: {
      read_history: {
        label: "历史已读列表",
        desc: "在顶部导航栏提供历史已读下拉列表，通过 /read.json 拉取近期已读话题，支持搜索、未读筛选与分页加载。",
        group: "辅助工具",
        fields: {
          limit: {
            type: "SEGMENTED",
            label: "默认加载条数",
            hint: "首次打开或刷新时默认展示的条数",
            options: [
              { value: 20, label: "20 条" },
              { value: 30, label: "30 条" },
              { value: 50, label: "50 条" },
              { value: 100, label: "100 条" }
            ]
          },
          openMode: {
            type: "SEGMENTED",
            label: "点击帖子跳转位置",
            hint: "控制点击列表条目时的目标楼层",
            options: [
              { value: "default", label: "默认位置" },
              { value: "last_read", label: "上次已读" },
              { value: "first", label: "始终 1 楼" }
            ]
          },
          openInNewTab: {
            type: "SWITCH",
            label: "新标签页打开帖子"
          },
          autoRefreshOnOpen: {
            type: "SWITCH",
            label: "每次打开自动刷新"
          },
          showUnreadBadge: {
            type: "SWITCH",
            label: "显示未读回复标记"
          },
          floatingButton: {
            type: "SWITCH",
            label: "右下角悬浮快捷入口"
          }
        }
      }
    },
    init() {
      readHistoryState.visibleLimit = getReadHistoryConfig().limit;
      ensureHeaderIcons();
      syncFloatingButton();
    },
    onConfigChange(changedPaths) {
      const cfg = getReadHistoryConfig();
      if (!cfg.enabled) {
        closeHistoryPanel();
      }
      if (changedPaths.some((p) => p === "read_history.limit" || p === "*")) {
        readHistoryState.visibleLimit = cfg.limit;
      }
      ensureHeaderIcons();
      syncFloatingButton();
      syncBadges();
      if (readHistoryState.open) {
        if (changedPaths.some((p) => p === "read_history.limit") && readHistoryState.topics.length < cfg.limit && readHistoryState.moreTopicsUrl) {
          refreshReadHistory(false);
        } else {
          renderHistoryPanel();
        }
      }
    }
  });

  // ===== 应用运行时配置更新 =====
  const applyConfigChanges = (changedPaths = ["*"]) => {
    modules.forEach((mod) => {
      try {
        mod.onConfigChange?.(changedPaths);
      } catch (err) {
        console.error(`[MJJ Linux.do Module ${mod.id}]`, err);
      }
    });
    regMenus();
  };

  // ===== 导入 / 导出配置 =====
  const exportConfig = () => {
    try {
      const payload = {
        app: "MJJ",
        suite: "discourse",
        version: VERSION,
        exportedAt: new Date().toISOString(),
        settings: store.getAll()
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const now = new Date();
      const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
      a.href = url;
      a.download = `mjj-linuxdo-settings-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("已导出配置文件", "success");
    } catch (err) {
      showToast(`导出失败：${err?.message || err}`, "error");
    }
  };

  const importConfig = (onDone) => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".json,application/json";
    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          const next = parsed && typeof parsed.settings === "object" ? parsed.settings : parsed;
          if (!next || typeof next !== "object" || Array.isArray(next)) {
            throw new Error("无效的 JSON 配置结构");
          }
          store.replaceAll(next);
          applyConfigChanges(["*"]);
          showToast("配置导入成功并已生效", "success");
          onDone?.();
        } catch (err) {
          showToast(`导入失败：${err?.message || "JSON 格式错误"}`, "error");
        }
      };
      reader.readAsText(file);
    };
    inp.click();
  };

  // ===== MJJ 扩展设置弹窗（贴近 Discourse 原站偏好设置与弹窗风格） =====
  const openControlCenter = (initialTab = "overview", highlightCardKey = "") => {
    syncThemeClass();
    const existing = document.getElementById("mjj-cc-overlay");
    if (existing) existing.remove();

    const defs = store.getDefaults();
    const metas = store.getMeta();
    const metaToOrder = new Map();
    modules.forEach((m) => {
      if (m.meta) {
        Object.keys(m.meta).forEach((k) => metaToOrder.set(k, m.order || 999));
      }
    });

    const entries = Object.entries(metas)
      .filter(([k]) => defs[k])
      .map(([k, m]) => ({ key: k, meta: m, order: metaToOrder.get(k) || 999 }))
      .sort((a, b) => a.order - b.order);

    const groups = {};
    const groupOrder = [];
    entries.forEach((entry) => {
      const g = entry.meta.group || "辅助工具";
      if (!groups[g]) {
        groups[g] = [];
        groupOrder.push(g);
      }
      groups[g].push(entry);
    });

    const overlay = el("div", "", document.body);
    overlay.id = "mjj-cc-overlay";
    const modal = el("div", "", overlay);
    modal.id = "mjj-cc-modal";

    const closeModal = () => {
      window.removeEventListener("keydown", onKeyDown);
      overlay.classList.remove("mjj-visible");
      setTimeout(() => overlay.remove(), 170);
    };

    // Header
    const header = el("div", "mjj-cc-header", modal);
    const brand = el("div", "mjj-cc-brand", header);
    const titleRow = el("div", "mjj-cc-title-row", brand);
    const titleEl = el("span", "mjj-cc-title", titleRow);
    titleEl.textContent = "MJJ 扩展设置";
    const verBadge = el("span", "mjj-cc-badge", titleRow);
    verBadge.textContent = `v${VERSION}`;
    const subEl = el("div", "mjj-cc-subtitle", brand);
    subEl.textContent = `${site.name} · 修改即时自动保存`;

    const headerRight = el("div", "mjj-cc-header-right", header);
    const searchWrap = el("div", "mjj-cc-search-wrap", headerRight);
    const searchIcon = el("span", "mjj-cc-search-icon", searchWrap);
    searchIcon.innerHTML = ICON_SEARCH;
    const searchInput = el("input", "mjj-cc-search-input", searchWrap);
    searchInput.type = "search";
    searchInput.placeholder = "搜索设置项...";
    searchInput.autocomplete = "off";
    searchInput.autocapitalize = "off";
    searchInput.spellcheck = false;
    searchInput.setAttribute("data-lpignore", "true");
    searchInput.setAttribute("data-1p-ignore", "true");
    searchInput.setAttribute("data-bwignore", "true");
    searchInput.setAttribute("data-form-type", "other");

    const savePill = el("span", "mjj-cc-save-pill", headerRight);
    savePill.textContent = "自动保存";
    let saveTimer = null;
    const flashSaved = (label = "已保存并生效") => {
      savePill.textContent = label;
      savePill.classList.add("is-saved");
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        savePill.textContent = "自动保存";
        savePill.classList.remove("is-saved");
      }, 1800);
    };

    const closeBtn = el("button", "mjj-cc-close", headerRight);
    closeBtn.type = "button";
    closeBtn.title = "关闭 (Esc)";
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", closeModal);

    // Main layout
    const main = el("div", "mjj-cc-main", modal);
    const sidebar = el("div", "mjj-cc-sidebar", main);
    const nav = el("div", "mjj-cc-nav", sidebar);
    const content = el("div", "mjj-cc-content", main);

    const panes = new Map();
    const navButtons = new Map();
    const tabEnterHooks = new Map();

    const switchTab = (tabId, scrollSelector = "") => {
      searchInput.value = "";
      panes.forEach((pane, id) => {
        pane.classList.toggle("is-active", id === tabId);
        pane.querySelectorAll(".mjj-card").forEach((c) => {
          c.style.display = "";
        });
      });
      navButtons.forEach((btn, id) => {
        btn.classList.toggle("is-active", id === tabId);
      });
      content.scrollTop = 0;
      tabEnterHooks.get(tabId)?.();
      if (scrollSelector) {
        setTimeout(() => {
          const target = content.querySelector(scrollSelector);
          target?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 50);
      }
    };

    const addNavTab = (tabId, label, badgeText) => {
      const btn = el("button", "mjj-cc-nav-btn", nav);
      btn.type = "button";
      const span = el("span", "", btn);
      span.textContent = label;
      if (badgeText !== undefined && badgeText !== "") {
        const b = el("span", "mjj-cc-nav-count", btn);
        b.textContent = String(badgeText);
      }
      btn.addEventListener("click", () => switchTab(tabId));
      navButtons.set(tabId, btn);
      const pane = el("div", "mjj-cc-pane", content);
      pane.dataset.tabId = tabId;
      panes.set(tabId, pane);
      return pane;
    };

    const commitValue = (path, val) => {
      const prev = store.get(path);
      if (JSON.stringify(prev) === JSON.stringify(val)) return;
      store.set(path, val);
      applyConfigChanges([path]);
      flashSaved();
    };

    // 1. 总览
    const overviewPane = addNavTab("overview", "总览");
    const renderOverview = () => {
      const cfg = getReadHistoryConfig();
      const loadedCount = getVisibleTopics().length;
      const unreadCount = getUnreadTopicCount();
      overviewPane.innerHTML = "";

      const statsGrid = el("div", "mjj-stats-grid", overviewPane);
      const statItems = [
        { label: "当前站点", val: site.name, sub: site.host },
        { label: "历史已读", val: cfg.enabled ? "已开启" : "已关闭", sub: `默认加载 ${cfg.limit} 条` },
        {
          label: "已拉取记录",
          val: loadedCount ? `${loadedCount} 条` : "未拉取",
          sub: readHistoryState.lastUpdatedAt ? `${formatClockTime(new Date(readHistoryState.lastUpdatedAt))} 更新` : "打开抽屉即刻同步"
        },
        {
          label: "有新回复",
          val: loadedCount ? `${unreadCount} 贴` : "--",
          sub: cfg.showUnreadBadge ? "未读标记已开启" : "未读标记已关闭"
        }
      ];
      statItems.forEach((st) => {
        const card = el("div", "mjj-stat-card", statsGrid);
        el("div", "mjj-stat-label", card).textContent = st.label;
        el("div", "mjj-stat-val", card).textContent = st.val;
        el("div", "mjj-stat-sub", card).textContent = st.sub;
      });

      const suiteCard = el("div", "mjj-suite-card", overviewPane);
      el("div", "mjj-suite-title", suiteCard).textContent = "历史已读列表";
      el("div", "mjj-suite-desc", suiteCard).textContent =
        `在顶部导航栏快速查看 ${site.name} 浏览过的已读话题（调用 /read.json），支持实时筛选、未读回复查看、分页加载与自定义跳转楼层。`;
      const btnRow = el("div", "mjj-btn-row", suiteCard);

      const openDrawerBtn = el("button", "mjj-btn is-primary", btnRow);
      openDrawerBtn.type = "button";
      openDrawerBtn.textContent = "打开历史已读列表";
      openDrawerBtn.addEventListener("click", () => {
        closeModal();
        openHistoryPanel("header", false);
      });

      const refreshBtn = el("button", "mjj-btn", btnRow);
      refreshBtn.type = "button";
      refreshBtn.textContent = "立即刷新并查看";
      refreshBtn.addEventListener("click", () => {
        closeModal();
        openHistoryPanel("header", true);
      });

      const goCfgBtn = el("button", "mjj-btn", btnRow);
      goCfgBtn.type = "button";
      goCfgBtn.textContent = "调整选项";
      goCfgBtn.addEventListener("click", () => switchTab("辅助工具", "[data-card-key='read_history']"));
    };
    tabEnterHooks.set("overview", renderOverview);

    // 2. 动态渲染模块分组卡片
    const buildModuleCard = (entry) => {
      const { key, meta } = entry;
      const defObj = defs[key] || {};
      const hasEnabled = Object.prototype.hasOwnProperty.call(defObj, "enabled");
      const isEnabled = hasEnabled ? !!store.get(`${key}.enabled`, true) : true;

      const card = el("div", `mjj-card${hasEnabled && !isEnabled ? " is-disabled" : ""}`);
      card.dataset.cardKey = key;
      const fieldSearchTexts = Object.values(meta.fields || {})
        .map((f) => `${f.label || ""} ${f.hint || ""}`)
        .join(" ");
      card.dataset.searchText = `${meta.label || ""} ${meta.desc || ""} ${key} ${fieldSearchTexts}`.toLowerCase();

      const cHead = el("div", "mjj-card-header", card);
      const tWrap = el("div", "mjj-card-title-wrap", cHead);
      const tLine = el("div", "mjj-card-title-line", tWrap);
      el("span", "mjj-card-title", tLine).textContent = meta.label || key;
      el("span", "mjj-card-key", tLine).textContent = key;
      if (meta.desc) {
        el("div", "mjj-card-desc", tWrap).textContent = meta.desc;
      }

      if (hasEnabled) {
        const sw = el("label", "mjj-switch", cHead);
        const cb = el("input", "", sw);
        cb.type = "checkbox";
        cb.checked = isEnabled;
        el("span", "mjj-switch-slider", sw);
        cb.addEventListener("change", () => {
          card.classList.toggle("is-disabled", !cb.checked);
          commitValue(`${key}.enabled`, cb.checked);
        });
      }

      const body = el("div", "mjj-card-body", card);
      const fields = meta.fields || {};
      Object.entries(fields).forEach(([fk, fMeta]) => {
        const path = `${key}.${fk}`;
        const curVal = store.get(path, defObj[fk]);
        const row = el("div", "mjj-field", body);
        const lWrap = el("div", "mjj-field-label-wrap", row);
        el("span", "mjj-field-label", lWrap).textContent = fMeta.label || fk;
        if (fMeta.hint) {
          el("span", "mjj-field-hint", lWrap).textContent = fMeta.hint;
        }
        const ctrl = el("div", "mjj-field-ctrl", row);

        if (fMeta.type === "SWITCH") {
          const sw = el("label", "mjj-switch", ctrl);
          const cb = el("input", "", sw);
          cb.type = "checkbox";
          cb.checked = !!curVal;
          el("span", "mjj-switch-slider", sw);
          cb.addEventListener("change", () => commitValue(path, cb.checked));
        } else if (fMeta.type === "SEGMENTED") {
          const seg = el("div", "mjj-segmented", ctrl);
          const btns = [];
          (fMeta.options || []).forEach((opt) => {
            const b = el("button", `mjj-seg-btn${opt.value === curVal ? " is-active" : ""}`, seg);
            b.type = "button";
            b.textContent = opt.label;
            b.addEventListener("click", () => {
              btns.forEach((x) => x.classList.remove("is-active"));
              b.classList.add("is-active");
              commitValue(path, opt.value);
            });
            btns.push(b);
          });
        } else if (fMeta.type === "NUMBER") {
          const inp = el("input", "mjj-input mjj-input-num", ctrl);
          inp.type = "number";
          if (fMeta.min !== undefined) inp.min = String(fMeta.min);
          if (fMeta.max !== undefined) inp.max = String(fMeta.max);
          inp.value = String(curVal ?? "");
          inp.addEventListener("change", () => {
            let n = Number(inp.value);
            if (!Number.isFinite(n)) return;
            if (fMeta.min !== undefined) n = Math.max(fMeta.min, n);
            if (fMeta.max !== undefined) n = Math.min(fMeta.max, n);
            inp.value = String(n);
            commitValue(path, n);
          });
        }
      });

      return card;
    };

    groupOrder.forEach((groupName) => {
      const list = groups[groupName];
      const pane = addNavTab(groupName, groupName, list.length);
      list.forEach((entry) => {
        pane.appendChild(buildModuleCard(entry));
      });
    });

    // 3. 配置备份
    const backupPane = addNavTab("backup", "配置备份");
    const backupCard = el("div", "mjj-suite-card", backupPane);
    el("div", "mjj-suite-title", backupCard).textContent = "配置导入、导出与重置";
    el("div", "mjj-suite-desc", backupCard).textContent =
      "此处配置在 LINUX DO 与 IDCFlare 之间共享，与 NodeSeek / DeepFlood 配置及密钥完全隔离。";
    const backupBtnRow = el("div", "mjj-btn-row", backupCard);

    const expBtn = el("button", "mjj-btn", backupBtnRow);
    expBtn.type = "button";
    expBtn.textContent = "导出配置 JSON";
    expBtn.addEventListener("click", exportConfig);

    const impBtn = el("button", "mjj-btn", backupBtnRow);
    impBtn.type = "button";
    impBtn.textContent = "导入配置 JSON";
    impBtn.addEventListener("click", () => {
      importConfig(() => {
        closeModal();
        openControlCenter("overview");
      });
    });

    let resetArmed = false;
    let resetTimer = null;
    const resetBtn = el("button", "mjj-btn is-danger", backupBtnRow);
    resetBtn.type = "button";
    resetBtn.textContent = "恢复默认设置";
    resetBtn.addEventListener("click", () => {
      if (!resetArmed) {
        resetArmed = true;
        resetBtn.textContent = "再次点击确认恢复默认";
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          resetArmed = false;
          resetBtn.textContent = "恢复默认设置";
        }, 3000);
        return;
      }
      clearTimeout(resetTimer);
      resetArmed = false;
      store.reset();
      applyConfigChanges(["*"]);
      showToast("已恢复默认设置", "success");
      closeModal();
      openControlCenter("overview");
    });

    // Sidebar Footer
    const sideFooter = el("div", "mjj-cc-sidebar-footer", sidebar);
    const sideOpenHistory = el("button", "mjj-cc-side-action", sideFooter);
    sideOpenHistory.type = "button";
    sideOpenHistory.textContent = "打开历史已读";
    sideOpenHistory.addEventListener("click", () => {
      closeModal();
      openHistoryPanel("header", false);
    });
    const sideExport = el("button", "mjj-cc-side-action", sideFooter);
    sideExport.type = "button";
    sideExport.textContent = "导出配置";
    sideExport.addEventListener("click", exportConfig);

    // Search
    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase();
      if (!q) {
        switchTab("overview");
        return;
      }
      navButtons.forEach((btn) => btn.classList.remove("is-active"));
      panes.forEach((pane, id) => {
        if (id === "overview" || id === "backup") {
          pane.classList.remove("is-active");
          return;
        }
        let hasMatch = false;
        pane.querySelectorAll(".mjj-card").forEach((card) => {
          const hit = (card.dataset.searchText || "").includes(q);
          card.style.display = hit ? "" : "none";
          if (hit) hasMatch = true;
        });
        pane.classList.toggle("is-active", hasMatch);
      });
    });

    // Close handlers
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal();
    });
    const onKeyDown = (e) => {
      if (e.key === "Escape" && document.body.contains(overlay)) {
        closeModal();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    const normalizedTab = initialTab === "🧭 辅助工具" ? "辅助工具" : initialTab;
    switchTab(
      panes.has(normalizedTab) ? normalizedTab : "overview",
      highlightCardKey ? `[data-card-key='${highlightCardKey}']` : ""
    );
    requestAnimationFrame(() => overlay.classList.add("mjj-visible"));
  };

  // ===== 油猴菜单注册 =====
  const menuIds = [];
  const regMenus = () => {
    while (menuIds.length) {
      try { GM_unregisterMenuCommand(menuIds.pop()); } catch {}
    }
    const cfg = getReadHistoryConfig();
    const items = [
      ["🎛️ MJJ 扩展设置", () => openControlCenter("overview")],
      ["🕘 打开历史已读列表", () => openHistoryPanel("header", false)],
      [
        `历史已读入口: ${cfg.enabled ? "✅ 开启" : "❌ 关闭"}`,
        () => {
          store.set("read_history.enabled", !cfg.enabled);
          applyConfigChanges(["read_history.enabled"]);
        }
      ],
      ["📦 导出配置", exportConfig],
      ["♻️ 导入配置", () => importConfig()]
    ];
    items.forEach(([label, cb]) => {
      try {
        const id = GM_registerMenuCommand(label, cb);
        if (id !== undefined) menuIds.push(id);
      } catch {}
    });
  };

  // ===== 暴露统一运行时接口给 Popup 与桥接层 =====
  window.__nsxRuntime ||= {};
  window.__nsxRuntime.openControlCenter = (tab = "overview", cardKey = "") =>
    openControlCenter(tab, cardKey);
  window.__nsxRuntime.triggerTopDrawer = (drawer) => {
    if (drawer === "readHistory" || drawer === "history") {
      openHistoryPanel("header", false);
    } else {
      openControlCenter("overview");
    }
  };
  window.__nsxRuntime.toggleReadHistory = () => {
    const next = !store.get("read_history.enabled", true);
    store.set("read_history.enabled", next);
    applyConfigChanges(["read_history.enabled"]);
    showToast(next ? "已开启历史已读列表" : "已关闭历史已读列表", "success");
  };
  window.__nsxRuntime.toggleNewTab = () => {
    const next = !store.get("read_history.openInNewTab", true);
    store.set("read_history.openInNewTab", next);
    applyConfigChanges(["read_history.openInNewTab"]);
    showToast(next ? "已开启新标签页打开帖子" : "已关闭新标签页打开帖子", "success");
  };
  window.__nsxRuntime.refreshReadHistory = () => {
    openHistoryPanel("header", true);
  };
  window.__nsxRuntime.exportFullConfig = exportConfig;
  window.__nsxRuntime.importFullConfig = () => importConfig();
  window.__nsxRuntime.getQuickStatus = () => {
    const cfg = getReadHistoryConfig();
    return {
      siteKind: "discourse",
      siteCode: site.code,
      siteName: site.name,
      version: VERSION,
      readHistoryEnabled: cfg.enabled,
      readHistoryText: cfg.enabled ? "✅ 开启" : "❌ 关闭",
      readHistoryLimit: cfg.limit,
      readHistoryCount: getVisibleTopics().length,
      readHistoryUnreadCount: getUnreadTopicCount(),
      newTabEnabled: cfg.openInNewTab,
      newTabText: cfg.openInNewTab ? "✅ 开启" : "❌ 关闭",
      autoRefreshOnOpen: cfg.autoRefreshOnOpen,
      floatingButton: cfg.floatingButton
    };
  };

  // ===== 启动入口 =====
  const boot = () => {
    store.load();
    addStyleOnce("mjj-ld-styles", STYLES);
    syncThemeClass();

    modules.forEach((mod) => {
      try {
        mod.init?.();
      } catch (err) {
        console.error(`[MJJ Linux.do Init ${mod.id}]`, err);
      }
    });

    regMenus();

    // 监听 Ember SPA 头部重绘与主题切换（只在图标缺失时补挂，避免 MutationObserver 死循环）
    const scheduleSync = debounce(() => {
      syncThemeClass();
      const cfg = getReadHistoryConfig();
      const needSettings = !settingsHeaderLi || !settingsHeaderLi.isConnected;
      const needHistory = cfg.enabled
        ? !historyHeaderLi || !historyHeaderLi.isConnected
        : !!(historyHeaderLi && historyHeaderLi.isConnected);
      if (needSettings || needHistory) {
        ensureHeaderIcons();
      }
    }, 150);

    if (document.body) {
      new MutationObserver(scheduleSync).observe(document.body, {
        childList: true,
        subtree: true
      });
    }
    new MutationObserver(debounce(syncThemeClass, 80)).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-color-scheme"]
    });
    window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", syncThemeClass);

    // 延迟兜底挂载（应对慢网速 SPA 首屏渲染）
    setTimeout(ensureHeaderIcons, 500);
    setTimeout(ensureHeaderIcons, 1600);

    // 点击空白处或原站其它菜单按钮时关闭抽屉（使用捕获阶段防止原站事件阻止冒泡导致面板重叠）
    document.addEventListener("click", (e) => {
      if (!readHistoryState.open) return;
      if (historyPanelEl?.contains(e.target)) return;
      if (historyHeaderBtn?.contains(e.target)) return;
      if (historyFabBtn?.contains(e.target)) return;
      closeHistoryPanel();
    }, true);

    window.addEventListener("keydown", (e) => {
      if (e.altKey && (e.key === "m" || e.key === "M")) {
        e.preventDefault();
        const existing = document.getElementById("mjj-cc-overlay");
        if (existing) {
          existing.remove();
        } else {
          closeHistoryPanel();
          openControlCenter("overview");
        }
        return;
      }
      if (e.key === "Escape" && readHistoryState.open && !document.getElementById("mjj-cc-overlay")) {
        closeHistoryPanel();
      }
    });

    window.addEventListener("resize", debounce(() => {
      if (readHistoryState.open) positionHistoryPanel();
    }, 100));

    // 跨标签页配置实时同步
    try {
      GM_addValueChangeListener(SETTINGS_KEY, (_key, _oldVal, newVal, remote) => {
        if (!remote || !newVal || typeof newVal !== "object") return;
        configCache = deepMerge(defaults, newVal);
        applyConfigChanges(["*"]);
      });
    } catch {}
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
// === MJJ_DISCOURSE_SUITE_END ===
})();
