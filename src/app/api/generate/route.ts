import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { user, emailConfig, pdfBase64 } = body;

    if (!user || !emailConfig || !pdfBase64) {
      return NextResponse.json({ error: "Faltan datos requeridos" }, { status: 400 });
    }

    const pdfBuffer = Buffer.from(pdfBase64, "base64");

    // ── Build transporter ──
    let transporter;

    if (emailConfig.provider === "sendgrid") {
      transporter = nodemailer.createTransport({
        host: "smtp.sendgrid.net",
        port: 587,
        auth: { user: "apikey", pass: emailConfig.appPassword },
      });
    } else {
      transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 587,
        secure: false,  // STARTTLS
        auth: {
          user: emailConfig.user,
          pass: emailConfig.appPassword,
        },
        tls: {
          rejectUnauthorized: false,
        },
      });
    }

    // ── Build mail ──
    const replaceVars = (str: string) =>
      str.replace(/{nombre}/g, user.nombre).replace(/{documento}/g, user.documento || "");

    const subject = emailConfig.subject ? replaceVars(emailConfig.subject) : `Tu Certificado - ${user.nombre}`;
    const text = emailConfig.body ? replaceVars(emailConfig.body) : `Hola ${user.nombre},\n\nAdjunto encontrarás tu certificado.\n\nSaludos.`;

    await transporter.sendMail({
      from: `"Certificados" <${emailConfig.user}>`,
      to: user.correo,
      subject,
      text,
      attachments: [{ filename: `Certificado_${user.nombre.replace(/\s+/g, "_")}.pdf`, content: pdfBuffer }],
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error envío:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
