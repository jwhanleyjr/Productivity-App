const googleOAuthConfig = {
  clientId: "",
  redirectUri: "http://localhost:8000/",
  scope: "https://www.googleapis.com/auth/calendar.readonly",
};

const googleOAuthButton = document.getElementById("google-oauth-button");
const clientIdInput = document.getElementById("google-client-id");
const redirectUriInput = document.getElementById("google-redirect-uri");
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

const updateConfigFromInputs = () => {
  googleOAuthConfig.clientId = clientIdInput?.value.trim() ?? "";
  googleOAuthConfig.redirectUri = redirectUriInput?.value.trim() ?? "";
};

const updateHint = (message, isError = false) => {
  if (!oauthHint) return;
  oauthHint.textContent = message;
  oauthHint.classList.toggle("oauth-hint--error", isError);
};

const storeConfig = () => {
  const payload = JSON.stringify({
    clientId: googleOAuthConfig.clientId,
    redirectUri: googleOAuthConfig.redirectUri,
  });
  window.localStorage.setItem("googleOAuthConfig", payload);
};

const loadConfig = () => {
  const stored = window.localStorage.getItem("googleOAuthConfig");
  if (!stored) return;
  try {
    const parsed = JSON.parse(stored);
    if (parsed.clientId) googleOAuthConfig.clientId = parsed.clientId;
    if (parsed.redirectUri) googleOAuthConfig.redirectUri = parsed.redirectUri;
  } catch (error) {
    updateHint("Saved OAuth settings could not be loaded.", true);
  }
};

const validateConfig = () => {
  if (!googleOAuthConfig.clientId) {
    updateHint("Add your Google OAuth client ID before connecting.", true);
    return false;
  }
  if (!googleOAuthConfig.redirectUri) {
    updateHint("Add a redirect URI to continue.", true);
    return false;
  }
  return true;
};

if (clientIdInput && redirectUriInput) {
  loadConfig();
  clientIdInput.value = googleOAuthConfig.clientId;
  redirectUriInput.value = googleOAuthConfig.redirectUri;
  clientIdInput.addEventListener("input", () => {
    updateConfigFromInputs();
    storeConfig();
  });
  redirectUriInput.addEventListener("input", () => {
    updateConfigFromInputs();
    storeConfig();
  });
}

if (googleOAuthButton) {
  googleOAuthButton.addEventListener("click", () => {
    updateConfigFromInputs();
    if (!validateConfig()) {
      if (oauthStatus) oauthStatus.textContent = "Missing OAuth setup";
      return;
    }
    storeConfig();
    if (oauthStatus) oauthStatus.textContent = "Redirecting…";
    updateHint("Launching Google OAuth in a new window.");
    const oauthUrl = buildGoogleOAuthUrl(googleOAuthConfig);
    window.location.assign(oauthUrl);
  });
}
