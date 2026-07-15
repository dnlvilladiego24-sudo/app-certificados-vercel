import { NextResponse } from "next/server";
import { google } from "googleapis";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");
  const clientSecret = searchParams.get("clientSecret");

  if (!clientId || !clientSecret) {
    return NextResponse.json({ error: "Falta Client ID o Client Secret" }, { status: 400 });
  }

  // Define the redirect URI
  const redirectUri = "http://localhost:3000/api/auth/callback";

  const oauth2Client = new google.auth.OAuth2(
    clientId,
    clientSecret,
    redirectUri
  );

  // Pasamos los IDs en el estado para recuperarlos en el callback
  const state = Buffer.from(JSON.stringify({ clientId, clientSecret })).toString('base64');

  const scopes = [
    "https://mail.google.com/",
    "https://www.googleapis.com/auth/userinfo.email"
  ];

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent", // Force to get refresh token
    scope: scopes,
    state: state,
  });

  return NextResponse.redirect(authUrl);
}
