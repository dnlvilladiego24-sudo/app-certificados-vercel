import { NextResponse } from "next/server";
import { google } from "googleapis";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const stateStr = searchParams.get("state");

  if (!code || !stateStr) {
    return NextResponse.json({ error: "Faltan parámetros de autorización" }, { status: 400 });
  }

  try {
    const { clientId, clientSecret } = JSON.parse(Buffer.from(stateStr, 'base64').toString('utf-8'));

    const redirectUri = "http://localhost:3000/api/auth/callback";
    const oauth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri
    );

    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    // Obtener el correo electrónico asociado
    const oauth2 = google.oauth2({
      auth: oauth2Client,
      version: 'v2'
    });
    const userInfo = await oauth2.userinfo.get();
    const email = userInfo.data.email;

    // Redirigir de vuelta a la página principal con el refreshToken en la URL
    // (En una app real en producción, no se debe poner tokens sensibles en la URL, 
    // pero como esta es una app local para el mismo usuario, es el método más rápido y confiable sin bases de datos)
    const baseUrl = req.url.split("/api")[0];
    const targetUrl = new URL(baseUrl);
    targetUrl.searchParams.set("refreshToken", tokens.refresh_token || "");
    targetUrl.searchParams.set("email", email || "");
    
    return NextResponse.redirect(targetUrl.toString());

  } catch (error: any) {
    console.error("Error en callback OAuth:", error);
    return NextResponse.json({ error: "No se pudo obtener el token de acceso" }, { status: 500 });
  }
}
