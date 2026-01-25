const googleOAuthConfig = {
  clientId: "",
  redirectUri: "http://localhost:8000/",
  scope: "https://www.googleapis.com/auth/calendar.readonly",
};

const googleOAuthButton = document.getElementById("google-oauth-button");
const oauthStatus = document.getElementById("oauth-status");
const oauthHint = document.getElementById("oauth-hint");

const buildGoogleOAuthUrl = ({ clientId, redirectUri, scope }) => {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "token",
    scope,
    include_granted_scopes: "true",
    prompt: "consent",
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
};

const updateHint = (message, isError = false) => {
  if (!oauthHint) return;
  oauthHint.textContent = message;
  oauthHint.classList.toggle("oauth-hint--error", isError);
};

const loadWindowEnv = () => {
  const env = window.__ENV__;
  if (!env) return false;
  googleOAuthConfig.clientId = env.GOOGLE_CLIENT_ID ?? "";
  googleOAuthConfig.redirectUri = env.GOOGLE_REDIRECT_URI ?? "";
  return Boolean(googleOAuthConfig.clientId && googleOAuthConfig.redirectUri);
};

const validateConfig = () => {
  if (!googleOAuthConfig.clientId) {
    updateHint("Missing GOOGLE_CLIENT_ID in env.js.", true);
    return false;
  }
  if (!googleOAuthConfig.redirectUri) {
    updateHint("Missing GOOGLE_REDIRECT_URI in env.js.", true);
    return false;
  }
  return true;
};

const parseEnvFile = (text) =>
  text.split("\n").reduce((accumulator, line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return accumulator;
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) return accumulator;
    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    accumulator[key] = value.replace(/^"(.+)"$/, "$1");
    return accumulator;
  }, {});

const loadEnvConfig = async () => {
  if (loadWindowEnv()) {
    updateHint("OAuth config loaded from env.js.");
    return;
  }
  try {
    const response = await fetch(".env.local", { cache: "no-store" });
    if (!response.ok) {
      updateHint("Add env.js (or .env.local locally) with Google OAuth values.", true);
      return;
    }
    const envText = await response.text();
    const env = parseEnvFile(envText);
    googleOAuthConfig.clientId = env.GOOGLE_CLIENT_ID ?? "";
    googleOAuthConfig.redirectUri =
      env.GOOGLE_REDIRECT_URI ?? googleOAuthConfig.redirectUri;
    if (googleOAuthConfig.clientId && googleOAuthConfig.redirectUri) {
      updateHint("OAuth config loaded from .env.local.");
    }
  } catch (error) {
    updateHint(
      "Unable to read .env.local. Ensure it is served by the dev server.",
      true
    );
  }
};

void loadEnvConfig();

if (googleOAuthButton) {
  googleOAuthButton.addEventListener("click", () => {
    if (!validateConfig()) {
      if (oauthStatus) oauthStatus.textContent = "Missing OAuth setup";
      return;
    }
    if (oauthStatus) oauthStatus.textContent = "Redirecting…";
    updateHint("Launching Google OAuth in a new window.");
    const oauthUrl = buildGoogleOAuthUrl(googleOAuthConfig);
    window.location.assign(oauthUrl);
  });
}
