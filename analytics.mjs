const measurementId = "G-BTJ12NF0D6";
const productionOrigin = "https://calbearsquared2025.github.io";
const productionPath = "/college-football-attendance-site/";
const preferenceKey = "attendance-atlas-analytics";
const consent = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
};
let send;
let enabled = false;

function productionPage(location) {
  if (location.origin !== productionOrigin || !location.pathname.startsWith(productionPath)) return null;
  const file = location.pathname.slice(productionPath.length);
  if (file === "" || file === "index.html") return productionOrigin + productionPath;
  if (file === "methodology.html" || file === "game-attendance.html") return productionOrigin + productionPath + file;
  return null;
}

function start(page) {
  if (enabled || !/^G-[A-Z0-9]+$/.test(measurementId)) return;
  try {
    const layer = window.dataLayer ||= [];
    send = function () { layer.push(arguments); };
    send("consent", "default", consent);
    send("consent", "update", {analytics_storage: "granted"});
    send("js", new Date());
    let referrer = "";
    if (document.referrer) {
      try { referrer = new URL(document.referrer).origin; } catch {}
    }
    send("config", measurementId, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      allow_interest_groups: false,
      ads_data_redaction: true,
      cookie_path: productionPath,
      cookie_domain: "none",
      page_location: page,
      page_referrer: referrer,
    });
    const script = document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
    document.head.append(script);
    enabled = true;
  } catch {
    send = undefined;
  }
}

export function track(event, parameters) {
  if (!enabled) return;
  try { send("event", event, parameters); } catch {}
}

const page = productionPage(window.location);
if (page && /^G-[A-Z0-9]+$/.test(measurementId) && !navigator.webdriver && navigator.globalPrivacyControl !== true) {
  try {
    if (localStorage.getItem(preferenceKey) !== "denied") start(page);
  } catch {}
}
