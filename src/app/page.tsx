"use client";

import { useState, useRef, useEffect } from "react";
import Papa from "papaparse";
import {
  UploadCloud, FileText, Mail, Play, CheckCircle2,
  AlertCircle, Settings, Pause, Eye, X, FolderDown
} from "lucide-react";

/* ─── Types ─── */
type Pos = { x: number; y: number };
type User = { nombre: string; documento: string; correo: string; status: "pending" | "success" | "error" };
type Log = { id: string; msg: string; type: "info" | "success" | "error" };
type Style = { size: number; color: string; font: string };

export default function Home() {
  /* ─── State ─── */
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [tplUrl, setTplUrl] = useState<string | null>(null);

  const [namePos, setNamePos] = useState<Pos>({ x: 50, y: 40 });
  const [docPos, setDocPos] = useState<Pos>({ x: 50, y: 60 });
  const [nameStyle, setNameStyle] = useState<Style>({ size: 48, color: "#000000", font: "HelveticaBold" });
  const [docStyle, setDocStyle] = useState<Style>({ size: 28, color: "#333333", font: "Helvetica" });

  const [users, setUsers] = useState<User[]>([]);

  const [cfg, setCfg] = useState({
    provider: "gmail",
    user: "",
    appPassword: "",
    subject: "Tu Certificado - {nombre}",
    body: "Hola {nombre},\n\nAdjunto encontrarás tu certificado.\n\nSaludos.",
  });

  const [processing, setProcessing] = useState(false);
  const pauseRef = useRef(false);
  const [progress, setProgress] = useState(0);
  const [logs, setLogs] = useState<Log[]>([]);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);

  const cRef = useRef<HTMLDivElement>(null);

  /* ─── Helpers ─── */
  const log = (msg: string, type: Log["type"] = "info") =>
    setLogs((p) => [...p, { id: Math.random().toString(36), msg, type }]);

  const toB64 = (f: File): Promise<string> =>
    new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = rej;
      r.readAsDataURL(f);
    });

  const fontCSS = (f: string) => {
    if (f === "Bodoni") return '"Bodoni", serif';
    if (f === "Montserrat") return '"Montserrat", sans-serif';
    if (f === "GreatVibes") return '"GreatVibes", cursive';
    if (f.startsWith("Times")) return '"Times New Roman", serif';
    if (f.startsWith("Courier")) return '"Courier New", monospace';
    return "Arial, Helvetica, sans-serif";
  };

  /* ─── Template upload ─── */
  const onTplUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setTplFile(f);
      try {
        const b64 = await toB64(f);
        setTplUrl(b64);
      } catch (err) {
        alert("Error al cargar la imagen. Intenta con otra.");
      }
    }
  };

  /* ─── CSV upload (handles Windows-1252) ─── */
  const onCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const buf = ev.target?.result as ArrayBuffer;
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
      } catch {
        text = new TextDecoder("windows-1252").decode(buf);
      }
      Papa.parse(text, {
        header: true,
        skipEmptyLines: true,
        complete: (res) => {
          const list = res.data
            .map((row: any) => {
              const g = (k: string) => {
                const key = Object.keys(row).find((c) => c.toLowerCase().includes(k));
                return key ? String(row[key]).trim() : "";
              };
              return { nombre: g("nombre"), documento: g("documento") || g("doc"), correo: g("correo") || g("email"), status: "pending" as const };
            })
            .filter((u) => u.nombre && u.correo);
          setUsers(list);
        },
      });
    };
    reader.readAsArrayBuffer(f);
  };

  /* ─── Drag logic ─── */
  const startDrag = (e: React.MouseEvent | React.TouchEvent, set: React.Dispatch<React.SetStateAction<Pos>>) => {
    e.preventDefault();
    const touch = e.type.startsWith("touch");

    const move = (ev: MouseEvent | TouchEvent) => {
      if (!cRef.current) return;
      const r = cRef.current.getBoundingClientRect();
      const cx = touch ? (ev as TouchEvent).touches[0].clientX : (ev as MouseEvent).clientX;
      const cy = touch ? (ev as TouchEvent).touches[0].clientY : (ev as MouseEvent).clientY;
      set({ x: Math.max(0, Math.min(100, ((cx - r.left) / r.width) * 100)), y: Math.max(0, Math.min(100, ((cy - r.top) / r.height) * 100)) });
    };

    const stop = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", stop);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", stop);
    };

    if (touch) { document.addEventListener("touchmove", move, { passive: false }); document.addEventListener("touchend", stop); }
    else { document.addEventListener("mousemove", move); document.addEventListener("mouseup", stop); }
  };

  /* ─── Preview PDF ─── */
  const preview = async () => {
    if (!tplFile) return;
    try {
      const { buildPdf } = await import("@/lib/pdfBuilder");
      const b64 = await toB64(tplFile);
      const sampleName = users.length > 0 ? users[0].nombre : "Nombre de Ejemplo";
      const sampleDoc = users.length > 0 ? users[0].documento : "1234567890";
      
      const pdfBytes = await buildPdf(b64, namePos, docPos, nameStyle, docStyle, sampleName, sampleDoc);
      const blob = new Blob([pdfBytes as any], { type: "application/pdf" });
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err: any) {
      alert("Error al previsualizar: " + err.message);
    }
  };

  /* ─── Batch: Crear Certificados por Paquetes ─── */
  const batchDownload = async () => {
    if (!tplFile || users.length === 0) {
      alert("Sube la plantilla y la lista de usuarios primero.");
      return;
    }
    setBatchLoading(true);
    log("📦 Generando paquete de certificados localmente...");
    try {
      const { buildPdf } = await import("@/lib/pdfBuilder");
      const JSZip = (await import("jszip")).default;
      const b64 = await toB64(tplFile);
      const zip = new JSZip();

      for (let i = 0; i < users.length; i++) {
        const u = users[i];
        const pdfBytes = await buildPdf(b64, namePos, docPos, nameStyle, docStyle, u.nombre, u.documento);
        const safeName = u.nombre.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s]/g, "").replace(/\s+/g, "_");
        zip.file(`Certificado_${safeName}.pdf`, pdfBytes);
      }

      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Certificados_Paquete.zip";
      a.click();
      URL.revokeObjectURL(url);
      log(`✅ Paquete descargado con ${users.length} certificados`, "success");
    } catch (err: any) {
      log(`❌ Error: ${err.message}`, "error");
    } finally {
      setBatchLoading(false);
    }
  };

  /* ─── Send process ─── */
  const start = async () => {
    if (!tplFile || users.length === 0 || !cfg.user || !cfg.appPassword) {
      alert("Completa todos los campos: plantilla, usuarios, correo y contraseña.");
      return;
    }

    setProcessing(true);
    pauseRef.current = false;
    log("Iniciando proceso de envío...");

    try {
      const { buildPdf } = await import("@/lib/pdfBuilder");
      const b64 = await toB64(tplFile);
      const total = users.length;

      for (let i = 0; i < total; i++) {
        if (pauseRef.current) { log("⏸ Pausado por el usuario.", "info"); break; }

        const u = users[i];
        if (u.status === "success") continue;

        log(`Generando y enviando [${i + 1}/${total}]: ${u.nombre}...`);

        try {
          // Generar PDF en frontend
          const pdfBytes = await buildPdf(b64, namePos, docPos, nameStyle, docStyle, u.nombre, u.documento);
          
          // Convertir Uint8Array a Base64 para enviar a la API
          let binary = "";
          for (let j = 0; j < pdfBytes.byteLength; j++) {
            binary += String.fromCharCode(pdfBytes[j]);
          }
          const pdfBase64 = btoa(binary);

          const r = await fetch("/api/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user: u, emailConfig: cfg, pdfBase64 }),
          });
          const d = await r.json();
          if (!r.ok) throw new Error(d.error || "Error desconocido");

          log(`✅ Enviado a: ${u.correo}`, "success");
          setUsers((p) => p.map((x, j) => (j === i ? { ...x, status: "success" } : x)));
        } catch (err: any) {
          log(`❌ Error con ${u.correo}: ${err.message}`, "error");
          setUsers((p) => p.map((x, j) => (j === i ? { ...x, status: "error" } : x)));
        }

        setProgress(Math.round(((i + 1) / total) * 100));
        await new Promise((r) => setTimeout(r, 300));
      }

      if (!pauseRef.current) log("🎉 ¡Proceso finalizado!", "success");
    } catch (err: any) {
      log(`Error fatal: ${err.message}`, "error");
    } finally {
      setProcessing(false);
    }
  };

  const hasPending = users.some((u) => u.status !== "success");
  const hasSent = users.some((u) => u.status === "success");
  const isResumable = hasPending && hasSent;

  /* ─── Computed step states ─── */
  const step1Done = !!tplUrl;
  const step2Done = users.length > 0;
  const step3Done = !!cfg.user && !!cfg.appPassword;

  /* ─── Render ─── */
  return (
    <div className="app-container">
      <header className="header">
        <h1>Generador de Certificados</h1>
        <p>Diseña, previsualiza y envía certificados PDF de forma masiva.</p>
      </header>

      {/* Steps */}
      <div className="steps-bar">
        <div className={`step-pill ${step1Done ? "done" : "active"}`}><span className="step-number">1</span>Subir Plantilla</div>
        <div className={`step-pill ${step2Done ? "done" : step1Done ? "active" : ""}`}><span className="step-number">2</span>Cargar Usuarios</div>
        <div className={`step-pill ${step3Done ? "done" : step2Done ? "active" : ""}`}><span className="step-number">3</span>Configurar Correo</div>
        <div className={`step-pill ${hasSent ? "done" : step3Done ? "active" : ""}`}><span className="step-number">4</span>Enviar</div>
      </div>

      <main className="main-grid">
        {/* ─── LEFT COLUMN ─── */}
        <div>
          {/* Card: Template */}
          <div className="card">
            <h2 className="card-title"><UploadCloud size={18} /> Plantilla del Certificado</h2>

            {!tplUrl ? (
              <label className="file-upload">
                <UploadCloud size={36} />
                <span>Haz clic aquí para subir la IMAGEN de tu certificado</span>
                <span style={{ fontSize: "0.8rem", color: "var(--primary-hover)" }}>(Debe ser formato foto: PNG, JPG, JPEG) - ¡NO subas un PDF aquí!</span>
                <input type="file" accept="image/*" onChange={onTplUpload} />
              </label>
            ) : (
              <>
                <div className="template-container" ref={cRef}>
                  <img src={tplUrl} alt="Plantilla" className="template-image" />
                  <div
                    className="draggable-text"
                    style={{ left: `${namePos.x}%`, top: `${namePos.y}%`, fontSize: `${Math.max(nameStyle.size / 3, 12)}px`, color: nameStyle.color, fontFamily: fontCSS(nameStyle.font) }}
                    onMouseDown={(e) => startDrag(e, setNamePos)}
                    onTouchStart={(e) => startDrag(e, setNamePos)}
                  >
                    [Nombre]
                  </div>
                  <div
                    className="draggable-text"
                    style={{ left: `${docPos.x}%`, top: `${docPos.y}%`, fontSize: `${Math.max(docStyle.size / 3, 10)}px`, color: docStyle.color, fontFamily: fontCSS(docStyle.font) }}
                    onMouseDown={(e) => startDrag(e, setDocPos)}
                    onTouchStart={(e) => startDrag(e, setDocPos)}
                  >
                    [Documento]
                  </div>
                </div>
                <p className="drag-hint">↕ Arrastra los textos para posicionarlos en el certificado</p>

                {/* Style controls */}
                <div className="style-controls">
                  <h3 style={{ marginBottom: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" }}><Settings size={16} /> Personalizar Textos</h3>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem" }}>
                    {[
                      { label: "Nombre", style: nameStyle, set: setNameStyle },
                      { label: "Documento", style: docStyle, set: setDocStyle },
                    ].map(({ label, style, set }) => (
                      <div className="style-group" key={label}>
                        <h4 style={{ color: "var(--text-muted)" }}>{label}</h4>
                        <label><span>Tamaño</span><input type="number" value={style.size} min={8} max={200} onChange={(e) => set({ ...style, size: Number(e.target.value) })} /></label>
                        <label><span>Color</span><input type="color" value={style.color} onChange={(e) => set({ ...style, color: e.target.value })} /></label>
                        <label><span>Fuente</span>
                          <select value={style.font} onChange={(e) => set({ ...style, font: e.target.value })}>
                            <option value="Helvetica">Arial</option>
                            <option value="Bodoni">Bodoni MT (Elegante)</option>
                            <option value="Montserrat">Montserrat (Moderna)</option>
                            <option value="GreatVibes">Letra Cursiva</option>
                            <option value="HelveticaBold">Arial Negrita</option>
                            <option value="TimesRoman">Times Roman</option>
                            <option value="TimesRomanBold">Times Negrita</option>
                            <option value="Courier">Courier</option>
                            <option value="CourierBold">Courier Negrita</option>
                          </select>
                        </label>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem", flexWrap: "wrap" }}>
                  <button className="btn btn-preview" onClick={preview}><Eye size={16} /> Previsualizar PDF</button>
                  <button className="btn btn-secondary" onClick={() => { setTplUrl(null); setTplFile(null); }}>Cambiar Plantilla</button>
                </div>
              </>
            )}
          </div>

          {/* Card: Users */}
          <div className="card">
            <h2 className="card-title"><FileText size={18} /> Lista de Usuarios (.csv)</h2>
            <label className="file-upload" style={{ padding: "1.5rem" }}>
              <FileText size={22} />
              <span>Subir archivo CSV — columnas: Nombre, Documento, Correo</span>
              <input type="file" accept=".csv" onChange={onCsvUpload} />
            </label>

            {users.length > 0 && (
              <div style={{ marginTop: "1.25rem" }}>
                <p style={{ marginBottom: "0.5rem", fontSize: "0.9rem" }}>
                  Usuarios cargados: <strong>{users.length}</strong>
                  {hasSent && <> — Enviados: <strong style={{ color: "var(--success)" }}>{users.filter((u) => u.status === "success").length}</strong></>}
                </p>
                <div className="users-table-container">
                  <table className="users-table">
                    <thead><tr><th>Estado</th><th>Nombre</th><th>Documento</th><th>Correo</th></tr></thead>
                    <tbody>
                      {users.slice(0, 50).map((u, i) => (
                        <tr key={i}>
                          <td><span className={`badge ${u.status}`}>{u.status === "success" ? "Enviado" : u.status === "error" ? "Error" : "Pendiente"}</span></td>
                          <td>{u.nombre}</td>
                          <td>{u.documento}</td>
                          <td>{u.correo}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {users.length > 50 && <p className="drag-hint">Mostrando los primeros 50…</p>}
              </div>
            )}
          </div>
        </div>

        {/* ─── RIGHT COLUMN ─── */}
        <div>
          {/* Card: Email config */}
          <div className="card">
            <h2 className="card-title"><Mail size={18} /> Configuración de Correo</h2>

            <div className="input-group">
              <label>Proveedor</label>
              <select className="input" value={cfg.provider} onChange={(e) => setCfg({ ...cfg, provider: e.target.value })}>
                <option value="gmail">Gmail (Contraseña de Aplicación)</option>
                <option value="sendgrid">SendGrid (Masivo Profesional)</option>
              </select>
            </div>

            <div className="input-group">
              <label>{cfg.provider === "sendgrid" ? "Correo remitente autorizado" : "Tu correo de Gmail"}</label>
              <input type="email" className="input" placeholder="tu.correo@gmail.com" value={cfg.user} onChange={(e) => setCfg({ ...cfg, user: e.target.value })} />
            </div>

            <div className="input-group">
              <label>{cfg.provider === "sendgrid" ? "API Key de SendGrid" : "Contraseña de Aplicación"}</label>
              <input type="password" className="input" placeholder={cfg.provider === "sendgrid" ? "SG.xxxxxxx" : "xxxx xxxx xxxx xxxx"} value={cfg.appPassword} onChange={(e) => setCfg({ ...cfg, appPassword: e.target.value })} />
            </div>

            {cfg.provider === "gmail" && (
              <div className="info-box" style={{ marginBottom: "0.85rem" }}>
                <strong>¿Cómo obtener la contraseña?</strong><br />
                1. Ve a <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" style={{ color: "var(--primary-hover)" }}>myaccount.google.com/apppasswords</a><br />
                2. Selecciona &quot;Correo&quot; y genera la contraseña<br />
                3. Copia las 16 letras y pégalas arriba
              </div>
            )}

            <div className="input-group">
              <label>Asunto del correo</label>
              <input type="text" className="input" value={cfg.subject} onChange={(e) => setCfg({ ...cfg, subject: e.target.value })} />
            </div>

            <div className="input-group">
              <label>Cuerpo del correo</label>
              <textarea className="input" style={{ minHeight: "90px", resize: "vertical" }} value={cfg.body} onChange={(e) => setCfg({ ...cfg, body: e.target.value })} />
            </div>

            <div className="info-box">
              Usa <code>{"{nombre}"}</code> y <code>{"{documento}"}</code> para personalizar cada mensaje automáticamente.
            </div>
          </div>

          {/* Card: Execute */}
          <div className="card">
            <h2 className="card-title"><Play size={18} /> Ejecución</h2>

            {/* Batch download */}
            <button
              className="btn btn-full" onClick={batchDownload}
              disabled={batchLoading || !tplFile || users.length === 0}
              style={{ marginBottom: "0.75rem", background: "linear-gradient(135deg, #059669, #10b981)", color: "white", boxShadow: "0 4px 15px rgba(16,185,129,0.3)" }}
            >
              <FolderDown size={18} />
              {batchLoading ? "Generando paquete…" : `Crear Certificados por Paquetes (${users.length} PDFs)`}
            </button>
            <p style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginBottom: "1.25rem", textAlign: "center" }}>
              Descarga un .zip con todos los PDFs sin necesidad de correo.
            </p>

            <div style={{ borderTop: "1px solid var(--border)", paddingTop: "1rem" }}>
              <p style={{ fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.75rem" }}>O enviar por correo:</p>
              <div style={{ display: "flex", gap: "0.75rem" }}>
                <button className="btn btn-primary btn-full" onClick={start} disabled={processing || !tplFile || users.length === 0 || !cfg.user || !cfg.appPassword}>
                  {processing ? "Procesando…" : isResumable ? "▶ Reanudar Envíos" : "▶ Iniciar Envío por Correo"}
                </button>

                {processing && (
                  <button className="btn btn-danger" onClick={() => (pauseRef.current = true)} style={{ minWidth: "120px" }}>
                    <Pause size={16} /> Pausar
                  </button>
                )}
              </div>
            </div>

            {(processing || logs.length > 0) && (
              <div className="progress-container">
                <div className="progress-header"><span>Progreso</span><span>{progress}%</span></div>
                <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${progress}%` }} /></div>
                <div className="logs">
                  {logs.map((l) => (
                    <div key={l.id} className={`log-entry ${l.type}`}>
                      {l.type === "success" && <CheckCircle2 size={11} style={{ display: "inline", marginRight: 4 }} />}
                      {l.type === "error" && <AlertCircle size={11} style={{ display: "inline", marginRight: 4 }} />}
                      {l.msg}
                    </div>
                  ))}
                  <div ref={(el) => el?.scrollIntoView({ behavior: "smooth" })} />
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* ─── Preview Modal ─── */}
      {previewUrl && (
        <div className="modal-overlay" onClick={() => setPreviewUrl(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ width: "850px" }}>
            <h3 style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Vista Previa del Certificado</span>
              <button className="btn btn-secondary" onClick={() => setPreviewUrl(null)} style={{ padding: "0.4rem" }}><X size={18} /></button>
            </h3>
            <iframe src={previewUrl} style={{ width: "100%", height: "550px" }} />
            <div className="modal-actions">
              <a href={previewUrl} download="certificado_ejemplo.pdf" className="btn btn-primary" style={{ textDecoration: "none" }}>Descargar PDF</a>
              <button className="btn btn-secondary" onClick={() => setPreviewUrl(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
