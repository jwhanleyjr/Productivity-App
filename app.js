const googleOAuthConfig = {
  clientId: "YOUR_GOOGLE_CLIENT_ID",
  redirectUri: "http://localhost:8000/",
  scope: "https://www.googleapis.com/auth/calendar.readonly",
};

const googleOAuthButton = document.getElementById("google-oauth-button");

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

if (googleOAuthButton) {
  googleOAuthButton.addEventListener("click", () => {
    const oauthUrl = buildGoogleOAuthUrl(googleOAuthConfig);
    window.location.assign(oauthUrl);
  });
}
