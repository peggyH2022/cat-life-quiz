/**
 * renderers.js
 * 三大題型渲染器（grid_3 / list_3 / step_sequence）、
 * 安全懶載入圖片與缺圖佔位框、內建手繪風 SVG 俯視圖、以及位置感知規則比對引擎。
 */

import { playClick, playSlotPlace, playSlotRemove } from "./audio.js";

const SAFE_ASSET_RE = /^assets\/[a-zA-Z0-9_./-]+$/;

export function isSafeAssetPath(path) {
  return typeof path === "string" && SAFE_ASSET_RE.test(path) && !path.includes("..");
}

function getBasename(path) {
  if (typeof path !== "string" || !path) return "unknown.webp";
  const parts = path.split("/");
  return parts[parts.length - 1] || path;
}

/**
 * 建立可愛手繪缺圖佔位框（明確標註檔名，方便後續補齊圖片）
 */
export function createMissingPlaceholder(filePath, label = "圖片待補") {
  const box = document.createElement("div");
  box.className = "img-placeholder";
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", `${label}：${getBasename(filePath)}`);

  const paw = document.createElement("span");
  paw.className = "placeholder-paw";
  paw.textContent = "🐾";

  const hint = document.createElement("span");
  hint.className = "placeholder-hint";
  hint.textContent = label;

  const fileBadge = document.createElement("code");
  fileBadge.className = "placeholder-file";
  fileBadge.textContent = getBasename(filePath);

  box.append(paw, hint, fileBadge);
  return box;
}

/**
 * 建立安全圖片元件（預設 loading="lazy"，載入失敗自動降級為可愛佔位框）
 */
export function createSafeImage(src, alt, extraClass = "", options = {}) {
  const placeholderLabel = options.placeholderLabel || "圖片待補";
  const wrap = document.createElement("div");
  wrap.style.width = "100%";
  wrap.style.height = "100%";

  if (options.placeholderOnly || !isSafeAssetPath(src)) {
    wrap.appendChild(createMissingPlaceholder(String(src || "missing.webp"), placeholderLabel));
    return wrap;
  }

  const img = document.createElement("img");
  img.src = src;
  img.alt = alt || "";
  img.loading = options.eager ? "eager" : "lazy";
  img.decoding = "async";
  img.className = `safe-img ${extraClass}`.trim();

  img.addEventListener("error", () => {
    wrap.replaceChildren(createMissingPlaceholder(src, placeholderLabel));
  });

  wrap.appendChild(img);
  return wrap;
}

/**
 * 內建白名單 SVG 俯視圖（僅限程式靜態模板，絕不接受外部任意 HTML）
 */
const SVG_PRESETS = {
  mw_center: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="50" cy="50" r="35" fill="#F6EDE0" stroke="#C8A882" stroke-width="2.5" stroke-dasharray="5 3"/>
      <circle cx="50" cy="50" r="19" fill="#E89D6B" stroke="#7D4C2D" stroke-width="2.5"/>
      <circle cx="50" cy="50" r="12" fill="#FFF6DF" stroke="#B67648" stroke-width="1.8"/>
      <circle cx="50" cy="50" r="4" fill="#7AB8DC"/>
      <text x="50" y="92" text-anchor="middle" font-size="9" fill="#7F6755" font-weight="700">正中央</text>
    </svg>
  `,
  mw_edge: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="50" cy="50" r="35" fill="#F6EDE0" stroke="#C8A882" stroke-width="2.5" stroke-dasharray="5 3"/>
      <path d="M 32 28 A 24 24 0 0 1 70 30" fill="none" stroke="#E57F4B" stroke-width="2" stroke-dasharray="3 3"/>
      <circle cx="67" cy="52" r="16" fill="#E89D6B" stroke="#7D4C2D" stroke-width="2.5"/>
      <circle cx="67" cy="52" r="10" fill="#FFF6DF" stroke="#B67648" stroke-width="1.8"/>
      <circle cx="50" cy="50" r="2.5" fill="#C8A882"/>
      <text x="50" y="92" text-anchor="middle" font-size="9" fill="#7F6755" font-weight="700">靠邊緣</text>
    </svg>
  `,
  mw_ring: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="50" cy="50" r="35" fill="#F6EDE0" stroke="#C8A882" stroke-width="2.5" stroke-dasharray="5 3"/>
      <circle cx="65" cy="50" r="17" fill="#E89D6B" stroke="#7D4C2D" stroke-width="2.5"/>
      <circle cx="65" cy="50" r="12" fill="#FFF3C8" stroke="#B67648" stroke-width="2"/>
      <circle cx="65" cy="50" r="5.5" fill="#FFFDF8" stroke="#C8A882" stroke-width="2" stroke-dasharray="2.5 2"/>
      <path d="M 27 42 Q 32 34 38 42" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 25 56 Q 31 48 37 56" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <text x="50" y="92" text-anchor="middle" font-size="9" fill="#4D9E70" font-weight="800">環狀＋靠邊</text>
    </svg>
  `,
  microwave_oven: `
    <svg viewBox="0 0 120 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="10" width="108" height="64" rx="11" fill="#FFFDF8" stroke="#7D4C2D" stroke-width="3.2"/>
      <rect x="14" y="18" width="66" height="48" rx="7" fill="#FFE8A3" stroke="#B67648" stroke-width="2.5"/>
      <ellipse cx="47" cy="56" rx="22" ry="4.5" fill="#E6C999" stroke="#9C6A44" stroke-width="1.6"/>
      <rect x="33" y="42" width="28" height="13" rx="5" fill="#E89D6B" stroke="#7D4C2D" stroke-width="2"/>
      <path d="M 38 35 Q 41 30 44 35" fill="none" stroke="#E57F4B" stroke-width="2" stroke-linecap="round"/>
      <path d="M 48 34 Q 51 29 54 34" fill="none" stroke="#E57F4B" stroke-width="2" stroke-linecap="round"/>
      <line x1="84" y1="22" x2="84" y2="62" stroke="#DEC8AA" stroke-width="2"/>
      <rect x="90" y="20" width="18" height="12" rx="3" fill="#47362B"/>
      <circle cx="99" cy="43" r="5.5" fill="#F6EDE0" stroke="#7D4C2D" stroke-width="2"/>
      <line x1="99" y1="43" x2="102" y2="40" stroke="#E57F4B" stroke-width="2" stroke-linecap="round"/>
      <circle cx="99" cy="58" r="4.5" fill="#E57F4B" stroke="#7D4C2D" stroke-width="1.8"/>
      <rect x="16" y="74" width="14" height="5" rx="2" fill="#7D4C2D"/>
      <rect x="90" y="74" width="14" height="5" rx="2" fill="#7D4C2D"/>
    </svg>
  `,
  shallow_box: `
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M 22 15 Q 24 10 26 15" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 32 13 Q 34 8 36 13" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 42 15 Q 44 10 46 15" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 10 29 L 54 29 L 50 49 Q 49 52 46 52 L 18 52 Q 15 52 14 49 Z" fill="#EAF5FA" stroke="#5A86A3" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M 14 36 L 50 36 L 47.5 48 Q 47 49.5 45 49.5 L 19 49.5 Q 17 49.5 16.5 48 Z" fill="#E39758"/>
      <rect x="20" y="39" width="8" height="6" rx="2" fill="#9E562E"/>
      <rect x="31" y="38" width="9" height="7" rx="2" fill="#8B4724"/>
      <circle cx="44" cy="43" r="3" fill="#D96B38"/>
      <rect x="7" y="22" width="50" height="7" rx="3.5" fill="#8CC5E3" stroke="#4D7A96" stroke-width="2.4"/>
      <rect x="5" y="25" width="5" height="9" rx="2" fill="#5A86A3"/>
      <rect x="54" y="25" width="5" height="9" rx="2" fill="#5A86A3"/>
    </svg>
  `,
  chipped_scissors: `
    <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M 27 32 L 54 10 L 57 14 L 49 21 L 46 18 L 43 24 L 38 22 L 36 28 L 29 35 Z" fill="#CBD3DA" stroke="#5C493C" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M 28 33 L 58 31 L 56 37 L 48 36 L 45 40 L 40 36 L 29 38 Z" fill="#AEB8C2" stroke="#5C493C" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="44" cy="18" r="2.2" fill="#B85D3B"/>
      <circle cx="47" cy="34" r="2" fill="#B85D3B"/>
      <line x1="39" y1="15" x2="36" y2="10" stroke="#D65A53" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="49" y1="24" x2="54" y2="23" stroke="#D65A53" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="29" cy="35" r="3.2" fill="#7D4C2D"/>
      <circle cx="17" cy="24" r="8" fill="none" stroke="#D65A53" stroke-width="4.2"/>
      <circle cx="17" cy="46" r="8" fill="none" stroke="#D65A53" stroke-width="4.2"/>
      <line x1="23" y1="29" x2="29" y2="35" stroke="#D65A53" stroke-width="4" stroke-linecap="round"/>
      <line x1="23" y1="41" x2="29" y2="35" stroke="#D65A53" stroke-width="4" stroke-linecap="round"/>
    </svg>
  `,
  pot_overnight: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 74 20 A 9 9 0 1 0 82 32 A 7 7 0 1 1 74 20 Z" fill="#E6B341" stroke="#B67648" stroke-width="1.6"/>
      <path d="M 24 50 L 76 50 L 72 78 Q 71 82 66 82 L 34 82 Q 29 82 28 78 Z" fill="#8C7A6B" stroke="#47362B" stroke-width="2.6" stroke-linejoin="round"/>
      <rect x="16" y="54" width="8" height="6" rx="3" fill="#47362B"/>
      <rect x="76" y="54" width="8" height="6" rx="3" fill="#47362B"/>
      <path d="M 22 50 Q 50 36 78 50 Z" fill="#A89888" stroke="#47362B" stroke-width="2.6" stroke-linejoin="round"/>
      <circle cx="50" cy="41" r="4.5" fill="#7D4C2D"/>
      <path d="M 35 34 Q 38 26 35 20" fill="none" stroke="#78A86B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 52 30 Q 55 22 52 16" fill="none" stroke="#78A86B" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  pot_counter: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="72" cy="26" r="12" fill="#FFF6DF" stroke="#7D4C2D" stroke-width="2.4"/>
      <line x1="72" y1="26" x2="72" y2="19" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="72" y1="26" x2="78" y2="29" stroke="#7D4C2D" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 22 52 L 70 52 L 66 79 Q 65 83 60 83 L 32 83 Q 27 83 26 79 Z" fill="#C97D4E" stroke="#47362B" stroke-width="2.6" stroke-linejoin="round"/>
      <ellipse cx="46" cy="52" rx="24" ry="6" fill="#E3A26B" stroke="#47362B" stroke-width="2.4"/>
      <path d="M 36 40 Q 39 33 36 27" fill="none" stroke="#C8A882" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 48 38 Q 51 31 48 25" fill="none" stroke="#C8A882" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  pot_shallow: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 34 22 Q 37 16 40 22" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 48 20 Q 51 14 54 20" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 20 38 L 80 38 L 76 55 Q 75 58 71 58 L 29 58 Q 25 58 24 55 Z" fill="#EAF5FA" stroke="#4D7A96" stroke-width="2.5"/>
      <rect x="27" y="44" width="46" height="10" rx="3" fill="#D88A4E"/>
      <rect x="17" y="31" width="66" height="8" rx="4" fill="#8CC5E3" stroke="#4D7A96" stroke-width="2.4"/>
      <path d="M 20 65 L 80 65 L 76 82 Q 75 85 71 85 L 29 85 Q 25 85 24 82 Z" fill="#EAF5FA" stroke="#4D7A96" stroke-width="2.5"/>
      <rect x="27" y="71" width="46" height="10" rx="3" fill="#C9733C"/>
      <rect x="17" y="58" width="66" height="8" rx="4" fill="#8CC5E3" stroke="#4D7A96" stroke-width="2.4"/>
    </svg>
  `,
  plug_overload: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="14" y="58" width="72" height="22" rx="7" fill="#F2E8D8" stroke="#47362B" stroke-width="2.6"/>
      <rect x="20" y="38" width="12" height="20" rx="3" fill="#D65A53" stroke="#47362B" stroke-width="2.2"/>
      <rect x="36" y="38" width="12" height="20" rx="3" fill="#E57F4B" stroke="#47362B" stroke-width="2.2"/>
      <rect x="52" y="38" width="12" height="20" rx="3" fill="#D65A53" stroke="#47362B" stroke-width="2.2"/>
      <rect x="68" y="38" width="12" height="20" rx="3" fill="#E57F4B" stroke="#47362B" stroke-width="2.2"/>
      <path d="M 26 38 C 26 24 18 22 18 16" fill="none" stroke="#47362B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 42 38 C 42 24 46 22 46 16" fill="none" stroke="#47362B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 58 38 C 58 24 62 22 66 16" fill="none" stroke="#47362B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 74 38 C 74 24 82 22 82 16" fill="none" stroke="#47362B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 32 22 L 36 28 L 30 28" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 74 26 L 79 20" stroke="#D65A53" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  plug_bundled: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <ellipse cx="50" cy="56" rx="28" ry="18" fill="none" stroke="#47362B" stroke-width="5"/>
      <ellipse cx="50" cy="56" rx="20" ry="12" fill="none" stroke="#6E5A4C" stroke-width="4.5"/>
      <rect x="44" y="34" width="12" height="44" rx="4" fill="#D65A53" stroke="#47362B" stroke-width="2.4"/>
      <path d="M 32 28 Q 36 20 32 15" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M 50 26 Q 54 18 50 13" fill="none" stroke="#D65A53" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M 68 28 Q 72 20 68 15" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `,
  plug_wall: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="26" y="18" width="48" height="54" rx="8" fill="#F6EDE0" stroke="#7D4C2D" stroke-width="2.6"/>
      <rect x="38" y="28" width="24" height="14" rx="4" fill="#FFFDF8" stroke="#7D4C2D" stroke-width="2"/>
      <line x1="45" y1="32" x2="45" y2="38" stroke="#47362B" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="55" y1="32" x2="55" y2="38" stroke="#47362B" stroke-width="2.4" stroke-linecap="round"/>
      <rect x="38" y="48" width="24" height="16" rx="5" fill="#4D9E70" stroke="#2F6647" stroke-width="2.4"/>
      <path d="M 50 64 L 50 86" fill="none" stroke="#47362B" stroke-width="3.6" stroke-linecap="round"/>
    </svg>
  `,
  jar_twist: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="30" y="34" width="40" height="48" rx="10" fill="#FDE6C4" stroke="#7D4C2D" stroke-width="2.6"/>
      <rect x="35" y="46" width="30" height="28" rx="6" fill="#E57F4B"/>
      <rect x="27" y="24" width="46" height="12" rx="4" fill="#D65A53" stroke="#47362B" stroke-width="2.4"/>
      <path d="M 20 20 Q 14 28 20 36" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M 80 20 Q 86 28 80 36" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M 78 46 Q 84 52 78 56 Q 73 52 78 46 Z" fill="#7AB8DC"/>
    </svg>
  `,
  jar_lighter: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="22" y="36" width="36" height="46" rx="9" fill="#FDE6C4" stroke="#7D4C2D" stroke-width="2.6"/>
      <rect x="26" y="48" width="28" height="26" rx="5" fill="#E57F4B"/>
      <rect x="19" y="26" width="42" height="11" rx="4" fill="#5A4B42" stroke="#47362B" stroke-width="2.4"/>
      <rect x="68" y="46" width="16" height="34" rx="4" fill="#D65A53" stroke="#47362B" stroke-width="2.4"/>
      <rect x="70" y="39" width="12" height="7" rx="2" fill="#CBD3DA" stroke="#47362B" stroke-width="2"/>
      <path d="M 76 38 Q 67 28 74 18 Q 84 26 76 38 Z" fill="#F4A236" stroke="#D65A53" stroke-width="1.8"/>
    </svg>
  `,
  jar_spoon: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="24" y="36" width="38" height="46" rx="9" fill="#FDE6C4" stroke="#7D4C2D" stroke-width="2.6"/>
      <rect x="28" y="48" width="30" height="26" rx="5" fill="#E57F4B"/>
      <rect x="21" y="25" width="44" height="11" rx="4" fill="#4D9E70" stroke="#2F6647" stroke-width="2.4"/>
      <path d="M 60 36 L 84 56" stroke="#7D8A96" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="59" cy="35" rx="6" ry="3.5" fill="#CBD3DA" stroke="#5C6975" stroke-width="2"/>
      <line x1="66" y1="22" x2="72" y2="16" stroke="#E6B341" stroke-width="2.8" stroke-linecap="round"/>
      <line x1="72" y1="28" x2="80" y2="26" stroke="#E6B341" stroke-width="2.8" stroke-linecap="round"/>
    </svg>
  `,
  toast_cut: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 24 38 Q 22 22 36 22 L 64 22 Q 78 22 76 38 L 76 78 Q 76 82 70 82 L 30 82 Q 24 82 24 78 Z" fill="#FFF3D6" stroke="#B67648" stroke-width="3"/>
      <circle cx="66" cy="32" r="6" fill="#6AA86D"/>
      <circle cx="60" cy="29" r="3" fill="#4F8A52"/>
      <line x1="48" y1="18" x2="82" y2="48" stroke="#D65A53" stroke-width="2.6" stroke-dasharray="5 4" stroke-linecap="round"/>
    </svg>
  `,
  toast_oven: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="16" y="28" width="68" height="48" rx="9" fill="#E8D8C3" stroke="#7D4C2D" stroke-width="2.6"/>
      <rect x="24" y="36" width="52" height="32" rx="6" fill="#FFBE73" stroke="#B67648" stroke-width="2.2"/>
      <line x1="28" y1="42" x2="72" y2="42" stroke="#D65A53" stroke-width="3" stroke-linecap="round"/>
      <rect x="38" y="48" width="24" height="16" rx="4" fill="#C97D4E" stroke="#7D4C2D" stroke-width="2"/>
      <circle cx="56" cy="54" r="3" fill="#5D8C5F"/>
      <line x1="28" y1="76" x2="28" y2="82" stroke="#7D4C2D" stroke-width="4" stroke-linecap="round"/>
      <line x1="72" y1="76" x2="72" y2="82" stroke="#7D4C2D" stroke-width="4" stroke-linecap="round"/>
    </svg>
  `,
  toast_bag: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 30 34 L 70 34 L 66 80 Q 65 84 60 84 L 40 84 Q 35 84 34 80 Z" fill="#D5E4ED" stroke="#4D7A96" stroke-width="2.6"/>
      <rect x="24" y="28" width="52" height="7" rx="3" fill="#8CC5E3" stroke="#4D7A96" stroke-width="2.4"/>
      <path d="M 42 28 L 42 22 Q 42 19 46 19 L 54 19 Q 58 19 58 22 L 58 28" fill="none" stroke="#4D7A96" stroke-width="2.6"/>
      <line x1="42" y1="44" x2="43" y2="74" stroke="#7EA4BC" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="50" y1="44" x2="50" y2="74" stroke="#7EA4BC" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="58" y1="44" x2="57" y2="74" stroke="#7EA4BC" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  water_teabag: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 28 46 L 68 46 L 64 80 Q 63 84 58 84 L 38 84 Q 33 84 32 80 Z" fill="#FFFDF8" stroke="#7D4C2D" stroke-width="2.6"/>
      <path d="M 67 52 Q 80 52 80 63 Q 80 74 65 74" fill="none" stroke="#7D4C2D" stroke-width="3"/>
      <path d="M 38 42 Q 48 16 58 42" fill="none" stroke="#7AB8DC" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="42" cy="22" r="3" fill="#7AB8DC"/>
      <circle cx="58" cy="24" r="3" fill="#7AB8DC"/>
      <rect x="44" y="28" width="10" height="11" rx="2" fill="#E6C999" stroke="#7D4C2D" stroke-width="2"/>
    </svg>
  `,
  water_calm: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 28 42 L 68 42 L 64 80 Q 63 84 58 84 L 38 84 Q 33 84 32 80 Z" fill="#FFFDF8" stroke="#7D4C2D" stroke-width="2.6"/>
      <path d="M 67 50 Q 80 50 80 62 Q 80 73 65 73" fill="none" stroke="#7D4C2D" stroke-width="3"/>
      <ellipse cx="48" cy="44" rx="19" ry="4.5" fill="#BFE2F5" stroke="#5A86A3" stroke-width="2"/>
      <path d="M 36 30 Q 48 24 60 30" fill="none" stroke="#D65A53" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round"/>
      <path d="M 39 22 Q 48 17 57 22" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round"/>
    </svg>
  `,
  water_chopstick: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 28 44 L 68 44 L 64 80 Q 63 84 58 84 L 38 84 Q 33 84 32 80 Z" fill="#FFFDF8" stroke="#7D4C2D" stroke-width="2.6"/>
      <path d="M 67 52 Q 80 52 80 63 Q 80 74 65 74" fill="none" stroke="#7D4C2D" stroke-width="3"/>
      <ellipse cx="48" cy="46" rx="19" ry="4.5" fill="#BFE2F5" stroke="#5A86A3" stroke-width="2"/>
      <line x1="68" y1="16" x2="40" y2="74" stroke="#B67648" stroke-width="4.4" stroke-linecap="round"/>
      <circle cx="44" cy="36" r="2.8" fill="#7AB8DC"/>
      <circle cx="52" cy="32" r="2.2" fill="#7AB8DC"/>
    </svg>
  `,
  pan_coldwater: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 22 22 L 48 22 L 48 30" fill="none" stroke="#7D8A96" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="48" y1="32" x2="48" y2="62" stroke="#62B2E0" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="48" cy="70" rx="26" ry="10" fill="#47362B" stroke="#2D221B" stroke-width="2.5"/>
      <line x1="72" y1="70" x2="88" y2="66" stroke="#7D4C2D" stroke-width="5" stroke-linecap="round"/>
      <path d="M 32 54 Q 34 45 40 48" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M 64 54 Q 62 45 56 48" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `,
  pan_steelwool: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="44" cy="54" r="26" fill="#47362B" stroke="#2D221B" stroke-width="2.6"/>
      <line x1="68" y1="62" x2="86" y2="70" stroke="#7D4C2D" stroke-width="5.5" stroke-linecap="round"/>
      <line x1="30" y1="44" x2="54" y2="64" stroke="#E6C999" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="32" y1="58" x2="56" y2="42" stroke="#E6C999" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="48" cy="48" r="12" fill="#AEB8C2" stroke="#5C6975" stroke-width="2.4" stroke-dasharray="4 2"/>
    </svg>
  `,
  pan_sponge: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="44" cy="54" r="26" fill="#47362B" stroke="#2D221B" stroke-width="2.6"/>
      <line x1="68" y1="62" x2="86" y2="70" stroke="#7D4C2D" stroke-width="5.5" stroke-linecap="round"/>
      <rect x="34" y="42" width="22" height="16" rx="5" fill="#F4CF5D" stroke="#B67648" stroke-width="2.2"/>
      <circle cx="32" cy="36" r="4" fill="#EAF5FA" stroke="#7AB8DC" stroke-width="1.8"/>
      <circle cx="58" cy="36" r="3" fill="#EAF5FA" stroke="#7AB8DC" stroke-width="1.8"/>
      <circle cx="52" cy="64" r="3.5" fill="#EAF5FA" stroke="#7AB8DC" stroke-width="1.8"/>
    </svg>
  `,
  kettle_steel: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 28 34 L 64 34 L 68 78 Q 68 82 62 82 L 30 82 Q 24 82 24 78 Z" fill="#DDE4EA" stroke="#47362B" stroke-width="2.5"/>
      <path d="M 66 44 Q 80 44 80 58 Q 80 72 67 72" fill="none" stroke="#47362B" stroke-width="3.2"/>
      <circle cx="46" cy="60" r="13" fill="#9EAAB6" stroke="#47362B" stroke-width="2.2" stroke-dasharray="4 2"/>
      <line x1="36" y1="52" x2="56" y2="68" stroke="#D65A53" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="38" y1="68" x2="54" y2="52" stroke="#D65A53" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `,
  kettle_soda: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 28 42 L 64 42 L 68 80 Q 68 84 62 84 L 30 84 Q 24 84 24 80 Z" fill="#DDE4EA" stroke="#47362B" stroke-width="2.5"/>
      <path d="M 66 50 Q 80 50 80 62 Q 80 74 67 74" fill="none" stroke="#47362B" stroke-width="3.2"/>
      <rect x="44" y="16" width="24" height="18" rx="4" fill="#8CC5E3" stroke="#4D7A96" stroke-width="2.2" transform="rotate(-20 56 25)"/>
      <circle cx="44" cy="36" r="2.2" fill="#FFFDF8" stroke="#7D8A96" stroke-width="1.4"/>
      <circle cx="49" cy="40" r="2.2" fill="#FFFDF8" stroke="#7D8A96" stroke-width="1.4"/>
      <ellipse cx="46" cy="76" rx="14" ry="4" fill="#FFFDF8" stroke="#C8A882" stroke-width="1.8"/>
    </svg>
  `,
  kettle_citric: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 26 40 L 62 40 L 66 80 Q 66 84 60 84 L 28 84 Q 22 84 22 80 Z" fill="#EAF5FA" stroke="#4D7A96" stroke-width="2.5"/>
      <path d="M 64 50 Q 78 50 78 62 Q 78 74 65 74" fill="none" stroke="#4D7A96" stroke-width="3.2"/>
      <circle cx="62" cy="27" r="13" fill="#F4CF5D" stroke="#C88D22" stroke-width="2.4"/>
      <circle cx="62" cy="27" r="8" fill="#FFF6DB"/>
      <line x1="62" y1="19" x2="62" y2="35" stroke="#E6B341" stroke-width="1.8"/>
      <line x1="54" y1="27" x2="70" y2="27" stroke="#E6B341" stroke-width="1.8"/>
      <circle cx="38" cy="60" r="3" fill="#8CC5E3"/>
      <circle cx="48" cy="52" r="2.5" fill="#8CC5E3"/>
    </svg>
  `,
  meat_faucet: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 20 22 L 48 22 L 48 30" fill="none" stroke="#7D8A96" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="48" y1="32" x2="48" y2="62" stroke="#62B2E0" stroke-width="5" stroke-linecap="round"/>
      <ellipse cx="48" cy="70" rx="22" ry="12" fill="#F29B8E" stroke="#9E483E" stroke-width="2.4"/>
      <path d="M 30 56 Q 22 44 18 50" fill="none" stroke="#62B2E0" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 66 56 Q 74 44 78 50" fill="none" stroke="#62B2E0" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="24" cy="40" r="3" fill="#78A86B"/>
      <circle cx="74" cy="38" r="3" fill="#78A86B"/>
    </svg>
  `,
  meat_sponge: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="18" y="54" width="28" height="20" rx="5" fill="#F4CF5D" stroke="#B67648" stroke-width="2.4"/>
      <rect x="18" y="54" width="28" height="6" rx="3" fill="#5E9C66"/>
      <path d="M 58 44 L 82 44 L 78 78 Q 77 82 72 82 L 68 82 Q 63 82 62 78 Z" fill="#EAF5FA" stroke="#4D7A96" stroke-width="2.4"/>
      <path d="M 38 46 Q 52 24 66 38" fill="none" stroke="#78A86B" stroke-width="2.6" stroke-dasharray="4 3" stroke-linecap="round"/>
      <circle cx="48" cy="32" r="3.2" fill="#78A86B"/>
      <circle cx="62" cy="34" r="3" fill="#78A86B"/>
    </svg>
  `,
  meat_towel: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <ellipse cx="48" cy="68" rx="24" ry="12" fill="#F29B8E" stroke="#9E483E" stroke-width="2.4"/>
      <rect x="24" y="34" width="48" height="24" rx="5" fill="#FFFDF8" stroke="#7D8A96" stroke-width="2.4" stroke-dasharray="5 3"/>
      <path d="M 48 18 L 48 30" stroke="#4D9E70" stroke-width="3" stroke-linecap="round"/>
      <path d="M 42 25 L 48 31 L 54 25" fill="none" stroke="#4D9E70" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `,
  box_sponge: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="18" y="42" width="64" height="38" rx="8" fill="#EAF5FA" stroke="#5A86A3" stroke-width="2.6"/>
      <rect x="34" y="24" width="32" height="20" rx="5" fill="#5E9C66" stroke="#2F6647" stroke-width="2.4" transform="rotate(-12 50 34)"/>
      <line x1="28" y1="54" x2="70" y2="68" stroke="#D65A53" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="30" y1="70" x2="68" y2="52" stroke="#D65A53" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  box_soap: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="18" y="54" width="64" height="28" rx="7" fill="#EAF5FA" stroke="#5A86A3" stroke-width="2.5"/>
      <rect x="52" y="16" width="22" height="28" rx="6" fill="#4D9E70" stroke="#2F6647" stroke-width="2.2" transform="rotate(-28 63 30)"/>
      <circle cx="34" cy="48" r="7" fill="#FFFDF8" stroke="#8CC5E3" stroke-width="2"/>
      <circle cx="48" cy="44" r="9" fill="#FFFDF8" stroke="#8CC5E3" stroke-width="2"/>
      <circle cx="62" cy="50" r="7" fill="#FFFDF8" stroke="#8CC5E3" stroke-width="2"/>
      <ellipse cx="48" cy="72" rx="18" ry="4" fill="#F4CF5D"/>
    </svg>
  `,
  box_shake: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <g transform="rotate(-8 50 54)">
        <rect x="24" y="38" width="52" height="36" rx="8" fill="#EAF5FA" stroke="#4D7A96" stroke-width="2.6"/>
        <rect x="21" y="32" width="58" height="8" rx="4" fill="#8CC5E3" stroke="#4D7A96" stroke-width="2.4"/>
        <rect x="34" y="46" width="18" height="14" rx="3" fill="#FFFDF8" stroke="#C8A882" stroke-width="1.8"/>
        <circle cx="60" cy="54" r="5" fill="#BFE2F5"/>
        <circle cx="54" cy="64" r="3.5" fill="#BFE2F5"/>
      </g>
      <path d="M 16 42 Q 12 52 16 62" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M 84 42 Q 88 52 84 62" fill="none" stroke="#E57F4B" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `,
  shower_ice: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 22 22 L 48 22 L 56 30" fill="none" stroke="#7D8A96" stroke-width="4.5" stroke-linecap="round"/>
      <ellipse cx="58" cy="33" rx="12" ry="6" fill="#CBD3DA" stroke="#5C6975" stroke-width="2.2" transform="rotate(-25 58 33)"/>
      <line x1="48" y1="44" x2="42" y2="62" stroke="#4DA6DB" stroke-width="2.8" stroke-linecap="round"/>
      <line x1="58" y1="44" x2="54" y2="64" stroke="#4DA6DB" stroke-width="2.8" stroke-linecap="round"/>
      <line x1="68" y1="42" x2="66" y2="60" stroke="#4DA6DB" stroke-width="2.8" stroke-linecap="round"/>
      <rect x="32" y="68" width="14" height="14" rx="3" fill="#BFE2F5" stroke="#4D7A96" stroke-width="2"/>
      <rect x="52" y="68" width="14" height="14" rx="3" fill="#BFE2F5" stroke="#4D7A96" stroke-width="2"/>
    </svg>
  `,
  shower_hot: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 22 22 L 48 22 L 56 30" fill="none" stroke="#7D8A96" stroke-width="4.5" stroke-linecap="round"/>
      <ellipse cx="58" cy="33" rx="12" ry="6" fill="#CBD3DA" stroke="#5C6975" stroke-width="2.2" transform="rotate(-25 58 33)"/>
      <line x1="48" y1="44" x2="42" y2="62" stroke="#D65A53" stroke-width="2.8" stroke-linecap="round"/>
      <line x1="58" y1="44" x2="54" y2="64" stroke="#E57F4B" stroke-width="2.8" stroke-linecap="round"/>
      <line x1="68" y1="42" x2="66" y2="60" stroke="#D65A53" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M 32 82 Q 38 72 32 64" fill="none" stroke="#E57F4B" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M 50 82 Q 56 72 50 64" fill="none" stroke="#D65A53" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M 68 82 Q 74 72 68 64" fill="none" stroke="#E57F4B" stroke-width="2.8" stroke-linecap="round"/>
    </svg>
  `,
  shower_warm: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="30" cy="30" r="12" fill="#FFF6DF" stroke="#7D4C2D" stroke-width="2.2"/>
      <line x1="30" y1="30" x2="30" y2="23" stroke="#4D9E70" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="30" y1="30" x2="36" y2="33" stroke="#7D4C2D" stroke-width="2.2" stroke-linecap="round"/>
      <rect x="52" y="22" width="28" height="22" rx="5" fill="#FDE9DC" stroke="#E57F4B" stroke-width="2.2"/>
      <line x1="58" y1="30" x2="74" y2="30" stroke="#E57F4B" stroke-width="2" stroke-linecap="round"/>
      <line x1="58" y1="36" x2="70" y2="36" stroke="#E57F4B" stroke-width="2" stroke-linecap="round"/>
      <path d="M 28 66 Q 50 54 72 66 Q 50 78 28 66 Z" fill="#BFE2F5" stroke="#4D7A96" stroke-width="2.4"/>
      <path d="M 42 78 Q 50 72 58 78" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  thaw_counter: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <circle cx="72" cy="24" r="9" fill="#F4CF5D" stroke="#E57F4B" stroke-width="2.2"/>
      <rect x="18" y="68" width="64" height="10" rx="4" fill="#DEC8AA" stroke="#7D4C2D" stroke-width="2.2"/>
      <ellipse cx="48" cy="58" rx="24" ry="12" fill="#E87C73" stroke="#8C3B34" stroke-width="2.4"/>
      <path d="M 36 40 Q 39 32 36 26" fill="none" stroke="#78A86B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 52 38 Q 55 30 52 24" fill="none" stroke="#78A86B" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  thaw_basin: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 18 46 L 82 46 L 74 78 Q 72 82 66 82 L 34 82 Q 28 82 26 78 Z" fill="#BFE2F5" stroke="#4D7A96" stroke-width="2.6"/>
      <ellipse cx="50" cy="60" rx="18" ry="10" fill="#E87C73" stroke="#8C3B34" stroke-width="2.2"/>
      <line x1="24" y1="50" x2="76" y2="50" stroke="#4D7A96" stroke-width="2"/>
      <circle cx="34" cy="30" r="8" fill="#FFF6DF" stroke="#7D4C2D" stroke-width="2"/>
      <line x1="34" y1="30" x2="34" y2="25" stroke="#E57F4B" stroke-width="2" stroke-linecap="round"/>
      <line x1="34" y1="30" x2="39" y2="32" stroke="#7D4C2D" stroke-width="2" stroke-linecap="round"/>
    </svg>
  `,
  thaw_fridge: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="26" y="16" width="48" height="68" rx="8" fill="#EAF5FA" stroke="#4D7A96" stroke-width="2.6"/>
      <line x1="26" y1="42" x2="74" y2="42" stroke="#4D7A96" stroke-width="2.4"/>
      <line x1="66" y1="24" x2="66" y2="34" stroke="#4D7A96" stroke-width="3" stroke-linecap="round"/>
      <line x1="66" y1="50" x2="66" y2="66" stroke="#4D7A96" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="46" cy="62" rx="13" ry="8" fill="#E87C73" stroke="#8C3B34" stroke-width="2"/>
      <circle cx="46" cy="29" r="5" fill="#8CC5E3"/>
    </svg>
  `,
  garlic_nail: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 46 28 Q 62 42 62 60 Q 62 78 46 78 Q 30 78 30 60 Q 30 42 46 28 Z" fill="#FFF6DF" stroke="#B67648" stroke-width="2.6"/>
      <path d="M 60 40 L 82 52 L 74 64 L 54 50 Z" fill="#FDE0CC" stroke="#9E562E" stroke-width="2.2"/>
      <line x1="58" y1="30" x2="64" y2="24" stroke="#D65A53" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="68" y1="36" x2="76" y2="32" stroke="#D65A53" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `,
  garlic_boil: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 22 44 L 78 44 L 73 74 Q 72 78 66 78 L 34 78 Q 28 78 27 74 Z" fill="#8C7A6B" stroke="#47362B" stroke-width="2.5"/>
      <circle cx="42" cy="40" r="8" fill="#FFF6DF" stroke="#B67648" stroke-width="2"/>
      <circle cx="58" cy="40" r="8" fill="#FFF6DF" stroke="#B67648" stroke-width="2"/>
      <path d="M 34 86 Q 40 78 46 86 Q 52 78 58 86 Q 64 78 70 86" fill="none" stroke="#D65A53" stroke-width="3" stroke-linecap="round"/>
      <path d="M 42 26 Q 46 18 42 14" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 58 26 Q 62 18 58 14" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  garlic_warm: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 20 50 L 80 50 Q 76 80 50 80 Q 24 80 20 50 Z" fill="#BFE2F5" stroke="#4D7A96" stroke-width="2.6"/>
      <ellipse cx="42" cy="54" rx="9" ry="11" fill="#FFF6DF" stroke="#B67648" stroke-width="2.2"/>
      <ellipse cx="58" cy="54" rx="9" ry="11" fill="#FFF6DF" stroke="#B67648" stroke-width="2.2"/>
      <path d="M 38 34 Q 42 26 38 20" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 54 32 Q 58 24 54 18" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  honey_fridge: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="30" y="34" width="40" height="48" rx="10" fill="#F4CF5D" stroke="#9C6817" stroke-width="2.6"/>
      <rect x="34" y="60" width="32" height="18" rx="4" fill="#FFFDF8"/>
      <rect x="28" y="24" width="44" height="11" rx="4" fill="#B67648" stroke="#7D4C2D" stroke-width="2.2"/>
      <line x1="74" y1="22" x2="74" y2="38" stroke="#4DA6DB" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="66" y1="30" x2="82" y2="30" stroke="#4DA6DB" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  honey_boil: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <rect x="30" y="28" width="40" height="44" rx="9" fill="#F4CF5D" stroke="#9C6817" stroke-width="2.5"/>
      <rect x="28" y="20" width="44" height="10" rx="4" fill="#B67648" stroke="#7D4C2D" stroke-width="2.2"/>
      <path d="M 30 82 Q 38 70 46 82 Q 54 70 62 82 Q 68 74 74 82" fill="none" stroke="#D65A53" stroke-width="3.2" stroke-linecap="round"/>
      <line x1="22" y1="38" x2="16" y2="34" stroke="#D65A53" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="78" y1="38" x2="84" y2="34" stroke="#D65A53" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `,
  honey_warm: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 18 54 L 82 54 Q 78 84 50 84 Q 22 84 18 54 Z" fill="#BFE2F5" stroke="#4D7A96" stroke-width="2.6"/>
      <rect x="34" y="30" width="32" height="38" rx="8" fill="#F4CF5D" stroke="#9C6817" stroke-width="2.4"/>
      <rect x="32" y="22" width="36" height="9" rx="3" fill="#B67648" stroke="#7D4C2D" stroke-width="2.2"/>
      <path d="M 24 44 Q 27 37 24 32" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 76 44 Q 79 37 76 32" fill="none" stroke="#E57F4B" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `,
  egg_dry: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <ellipse cx="50" cy="54" rx="22" ry="28" fill="#FFFDF8" stroke="#9C6A44" stroke-width="2.6"/>
      <path d="M 38 42 L 46 50 L 40 58 L 50 64" fill="none" stroke="#D65A53" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="58" cy="48" r="4" fill="#E6C999"/>
      <circle cx="54" cy="64" r="3" fill="#E6C999"/>
    </svg>
  `,
  egg_hotpot: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 20 48 L 80 48 L 75 78 Q 74 82 68 82 L 32 82 Q 26 82 25 78 Z" fill="#C97D4E" stroke="#47362B" stroke-width="2.5"/>
      <ellipse cx="42" cy="52" rx="10" ry="13" fill="#FFFDF8" stroke="#9C6A44" stroke-width="2.2"/>
      <ellipse cx="58" cy="52" rx="10" ry="13" fill="#FFFDF8" stroke="#9C6A44" stroke-width="2.2"/>
      <path d="M 40 30 Q 43 22 40 16" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M 58 28 Q 61 20 58 14" fill="none" stroke="#E57F4B" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `,
  egg_ice: `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="6" width="88" height="88" rx="14" fill="#FFFDF8" stroke="#C8A882" stroke-width="3"/>
      <path d="M 18 50 L 82 50 Q 78 82 50 82 Q 22 82 18 50 Z" fill="#BFE2F5" stroke="#4D7A96" stroke-width="2.6"/>
      <ellipse cx="50" cy="50" rx="14" ry="18" fill="#FFFDF8" stroke="#4D7A96" stroke-width="2.4"/>
      <rect x="24" y="42" width="12" height="12" rx="3" fill="#EAF5FA" stroke="#4DA6DB" stroke-width="2"/>
      <rect x="64" y="42" width="12" height="12" rx="3" fill="#EAF5FA" stroke="#4DA6DB" stroke-width="2"/>
      <line x1="50" y1="20" x2="50" y2="26" stroke="#E6B341" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="38" y1="24" x2="42" y2="28" stroke="#E6B341" stroke-width="2.6" stroke-linecap="round"/>
      <line x1="62" y1="24" x2="58" y2="28" stroke="#E6B341" stroke-width="2.6" stroke-linecap="round"/>
    </svg>
  `,
};

/**
 * Fisher-Yates 隨機洗牌（回傳新陣列，不更動原始題庫陣列）
 */
function shuffleArray(items) {
  const arr = [...(items || [])];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getSvgPreset(presetName) {
  const svgMarkup = SVG_PRESETS[presetName];
  if (!svgMarkup) return null;
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgMarkup.trim(), "image/svg+xml");
  const svgEl = doc.documentElement;
  if (!svgEl || svgEl.tagName.toLowerCase() !== "svg") return null;
  return document.importNode(svgEl, true);
}

/**
 * 題型 1：grid_3（3 格橫排正方形小卡，支援手繪 SVG 俯視圖）
 */
export function renderGrid3(question, container, onSelect) {
  const wrap = document.createElement("div");
  wrap.className = "grid-3-wrap";

  for (const opt of shuffleArray(question.options)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "grid-3-card";
    btn.dataset.optionId = opt.id;

    const visual = document.createElement("div");
    visual.className = "grid-3-visual";

    if (opt.visual_type === "svg_preset") {
      const svgNode = getSvgPreset(opt.visual_value);
      if (svgNode) {
        visual.appendChild(svgNode);
      } else {
        visual.textContent = "🍱";
      }
    } else if (opt.visual_type === "image" && opt.visual_value) {
      visual.appendChild(createSafeImage(opt.visual_value, opt.label));
    } else {
      visual.textContent = opt.icon || "🐾";
    }

    const label = document.createElement("span");
    label.className = "grid-3-label";
    label.textContent = opt.label || "";

    const sub = document.createElement("span");
    sub.className = "grid-3-sub";
    sub.textContent = opt.sub || "";

    btn.append(visual, label, sub);
    btn.addEventListener("click", () => {
      playClick();
      onSelect(opt);
    });

    wrap.appendChild(btn);
  }

  container.replaceChildren(wrap);
}

/**
 * 題型 2：list_3（3 條左圖右文橫條卡片）
 */
export function renderList3(question, container, onSelect) {
  const wrap = document.createElement("div");
  wrap.className = "list-3-wrap";

  for (const opt of shuffleArray(question.options)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "list-3-card";
    btn.dataset.optionId = opt.id;

    const iconBox = document.createElement("div");
    iconBox.className = "list-3-icon";
    if (opt.visual_type === "svg_preset") {
      const svgNode = getSvgPreset(opt.visual_value);
      if (svgNode) {
        iconBox.appendChild(svgNode);
      } else {
        iconBox.textContent = opt.icon || "🐾";
      }
    } else if (opt.visual_type === "image" && opt.visual_value) {
      iconBox.appendChild(createSafeImage(opt.visual_value, opt.label));
    } else {
      iconBox.textContent = opt.icon || "🎒";
    }

    const body = document.createElement("div");
    body.className = "list-3-body";

    const label = document.createElement("span");
    label.className = "list-3-label";
    label.textContent = opt.label || "";

    const sub = document.createElement("span");
    sub.className = "list-3-sub";
    sub.textContent = opt.sub || "";

    body.append(label, sub);
    btn.append(iconBox, body);
    btn.addEventListener("click", () => {
      playClick();
      onSelect(opt);
    });

    wrap.appendChild(btn);
  }

  container.replaceChildren(wrap);
}

/**
 * 位置感知規則比對引擎（嚴格依照 rules 陣列先後順序判斷）
 */
export function evaluateSequenceRules(selectedIds, rules = []) {
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") continue;

    if (rule.match === "exact" && Array.isArray(rule.order)) {
      const sameLength = selectedIds.length === rule.order.length;
      if (sameLength && rule.order.every((id, idx) => selectedIds[idx] === id)) {
        return rule.ending;
      }
    } else if (rule.match === "contains" && typeof rule.item === "string") {
      if (selectedIds.includes(rule.item)) {
        return rule.ending;
      }
    } else if (rule.match === "starts_with" && typeof rule.item === "string") {
      if (selectedIds[0] === rule.item) {
        return rule.ending;
      }
    } else if (rule.match === "fallback") {
      return rule.ending;
    }
  }
  return null;
}

/**
 * 題型 3：step_sequence（① → ② → ③ 槽位＋貼紙池，點槽位可取消）
 */
export function renderStepSequence(question, container, onSubmit) {
  const slotCount = Number(question.slots) || 3;
  const pool = shuffleArray(question.pool);
  const poolMap = new Map(pool.map((item) => [item.id, item]));
  const selected = new Array(slotCount).fill(null);

  const wrap = document.createElement("div");
  wrap.className = "seq-wrap";

  const slotsRow = document.createElement("div");
  slotsRow.className = "seq-slots-row";

  const hint = document.createElement("p");
  hint.className = "seq-hint";
  hint.textContent = "點下方貼紙依序填入步驟，點擊已填槽位可取消重選";

  const poolBox = document.createElement("div");
  poolBox.className = "seq-pool";

  const actionRow = document.createElement("div");
  actionRow.className = "btn-row";

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "btn btn-secondary";
  resetBtn.textContent = "🔄 全部清空";

  const submitBtn = document.createElement("button");
  submitBtn.type = "button";
  submitBtn.className = "btn btn-primary";
  submitBtn.textContent = "🫧 開始急救！";

  actionRow.append(resetBtn, submitBtn);
  wrap.append(slotsRow, hint, poolBox, actionRow);

  const circledNums = ["①", "②", "③", "④", "⑤"];

  function syncUI() {
    // 重繪槽位
    slotsRow.replaceChildren();
    for (let i = 0; i < slotCount; i += 1) {
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      slotBtn.className = `seq-slot ${selected[i] ? "filled" : ""}`.trim();
      slotBtn.setAttribute("aria-label", `第 ${i + 1} 步驟槽位`);

      const numEl = document.createElement("span");
      numEl.className = "seq-slot-num";
      numEl.textContent = circledNums[i] || `${i + 1}`;
      slotBtn.appendChild(numEl);

      if (selected[i]) {
        const item = poolMap.get(selected[i]);
        const em = document.createElement("span");
        em.className = "seq-slot-emoji";
        em.textContent = item?.emoji || "✨";

        const tx = document.createElement("span");
        tx.className = "seq-slot-text";
        tx.textContent = item?.label || selected[i];

        slotBtn.append(em, tx);
        slotBtn.addEventListener("click", () => {
          selected[i] = null;
          playSlotRemove();
          syncUI();
        });
      } else {
        const empty = document.createElement("span");
        empty.className = "seq-slot-empty";
        empty.textContent = "點貼紙填入";
        slotBtn.appendChild(empty);
      }

      slotsRow.appendChild(slotBtn);

      if (i < slotCount - 1) {
        const arrow = document.createElement("span");
        arrow.className = "seq-arrow";
        arrow.setAttribute("aria-hidden", "true");
        arrow.textContent = "→";
        slotsRow.appendChild(arrow);
      }
    }

    // 重繪貼紙池
    poolBox.replaceChildren();
    for (const item of pool) {
      const used = selected.includes(item.id);
      const sticker = document.createElement("button");
      sticker.type = "button";
      sticker.className = `seq-sticker ${used ? "used" : ""}`.trim();
      sticker.disabled = used;
      sticker.textContent = `${item.emoji} ${item.label}`;

      sticker.addEventListener("click", () => {
        const emptyIndex = selected.indexOf(null);
        if (emptyIndex === -1) return;
        selected[emptyIndex] = item.id;
        playSlotPlace();
        syncUI();
      });

      poolBox.appendChild(sticker);
    }

    const filledCount = selected.filter(Boolean).length;
    resetBtn.disabled = filledCount === 0;
    submitBtn.disabled = filledCount < slotCount;
  }

  resetBtn.addEventListener("click", () => {
    selected.fill(null);
    playSlotRemove();
    syncUI();
  });

  submitBtn.addEventListener("click", () => {
    if (selected.includes(null)) return;
    playClick();
    const matchedKey = evaluateSequenceRules(selected, question.rules);
    const endingsMap = question.endings || {};
    const fallbackEntry = Object.entries(endingsMap)[0];
    const resolvedKey = endingsMap[matchedKey] ? matchedKey : fallbackEntry?.[0];
    const rawEnding = resolvedKey ? endingsMap[resolvedKey] : null;
    if (rawEnding) {
      const endingObj = rawEnding.id ? rawEnding : { ...rawEnding, id: resolvedKey };
      onSubmit(endingObj, [...selected]);
    }
  });

  syncUI();
  container.replaceChildren(wrap);
}
