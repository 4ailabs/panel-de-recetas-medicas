import { createClient } from '@supabase/supabase-js';

// Llave de servidor: solo existe como variable de entorno en Vercel (sin prefijo VITE_,
// así nunca llega al navegador). Las políticas RLS bloquean la llave pública.
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = SUPABASE_URL && SERVICE_KEY
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const FOLIO_PATTERN = /^[A-Za-z0-9-]{3,64}$/;

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send(renderHTML(null, 'Método no permitido.'));
  }

  if (!supabase) {
    console.error('verificar: falta SUPABASE_SERVICE_ROLE_KEY o SUPABASE_URL');
    return res.status(503).send(renderHTML(null, 'Servicio de verificación no disponible temporalmente.'));
  }

  const folio = typeof req.query.folio === 'string' ? req.query.folio.trim() : '';

  if (!folio) {
    return res.status(400).send(renderHTML(null, 'No se proporcionó folio de receta.'));
  }

  if (!FOLIO_PATTERN.test(folio)) {
    return res.status(400).send(renderHTML(null, 'El folio no tiene un formato válido.'));
  }

  const { data: prescription, error } = await supabase
    .from('prescriptions')
    .select(`
      prescription_id,
      prescription_date,
      is_corrected,
      patients ( name ),
      prescription_medications ( medication_name, dosage, duration, item_number ),
      prescription_supplements ( supplement_name, dosage, duration, item_number )
    `)
    .eq('prescription_id', folio)
    .maybeSingle();

  if (error) {
    console.error('verificar: error de consulta', error.code);
    return res.status(500).send(renderHTML(null, 'No se pudo verificar la receta. Intenta más tarde.'));
  }

  if (!prescription) {
    return res.status(404).send(renderHTML(null, `Receta con folio "${escapeHtml(folio)}" no encontrada.`));
  }

  return res.status(200).send(renderHTML(prescription, null));
}

// Solo iniciales: quien escanea el QR (p. ej. una farmacia) confirma autenticidad
// sin ver el nombre completo del paciente.
function toInitials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + '.')
    .join(' ') || 'N/D';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderHTML(rx, errorMsg) {
  const doctorName = 'Dr. Miguel Ojeda Rios';
  const cedula = '4098976';
  const university = 'UABJO, ISNN';

  if (errorMsg) {
    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Verificacion de Receta</title>
  <style>${getStyles()}</style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Verificacion de Receta Medica</h1>
      <p>${doctorName} &middot; C.P. ${cedula}</p>
    </div>
    <div class="card error">
      <span class="icon">&#10060;</span>
      <h2>Receta no verificada</h2>
      <p>${errorMsg}</p>
    </div>
  </div>
</body>
</html>`;
  }

  const date = new Date(rx.prescription_date).toLocaleDateString('es-MX', {
    year: 'numeric', month: 'long', day: 'numeric'
  });

  const meds = (rx.prescription_medications || [])
    .sort((a, b) => a.item_number - b.item_number)
    .map(m => `<tr><td>${escapeHtml(m.item_number)}</td><td>${escapeHtml(m.medication_name)}</td><td>${escapeHtml(m.dosage || '')}</td><td>${escapeHtml(m.duration || '')}</td></tr>`)
    .join('');

  const supplements = (rx.prescription_supplements || [])
    .sort((a, b) => a.item_number - b.item_number)
    .map(s => `<tr><td>${escapeHtml(s.item_number)}</td><td>${escapeHtml(s.supplement_name)}</td><td>${escapeHtml(s.dosage || '')}</td><td>${escapeHtml(s.duration || '')}</td></tr>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Receta Verificada - ${escapeHtml(rx.prescription_id)}</title>
  <style>${getStyles()}</style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Receta Medica Verificada</h1>
      <p>${doctorName} &middot; C.P. ${cedula}</p>
      <p class="small">${university}</p>
    </div>
    ${rx.is_corrected ? `
    <div class="card warning">
      <span class="icon">&#9888;&#65039;</span>
      <h2>Receta sustituida</h2>
      <p>Esta receta fue emitida por ${doctorName}, pero fue reemplazada por una version corregida. Solicite al paciente la receta vigente.</p>
    </div>` : `
    <div class="card success">
      <span class="icon">&#9989;</span>
      <h2>Receta autentica</h2>
      <p>Esta receta fue emitida por ${doctorName} y se encuentra registrada en el sistema.</p>
    </div>`}
    <div class="details">
      <p><strong>Folio:</strong> ${escapeHtml(rx.prescription_id)}</p>
      <p><strong>Paciente:</strong> ${escapeHtml(toInitials(rx.patients?.name))}</p>
      <p><strong>Fecha:</strong> ${date}</p>
    </div>
    ${meds ? `
    <table>
      <thead><tr><th>#</th><th>Medicamento</th><th>Dosis</th><th>Duracion</th></tr></thead>
      <tbody>${meds}</tbody>
    </table>` : ''}
    ${supplements ? `
    <table class="supplements-table">
      <thead><tr><th>#</th><th>Suplemento</th><th>Dosis</th><th>Duracion</th></tr></thead>
      <tbody>${supplements}</tbody>
    </table>` : ''}
  </div>
</body>
</html>`;
}

function getStyles() {
  return `
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f0f4f8; color: #1a202c; }
    .container { max-width: 600px; margin: 40px auto; padding: 0 16px; }
    .header { text-align: center; margin-bottom: 24px; }
    .header h1 { font-size: 20px; color: #1e40af; }
    .header p { color: #64748b; font-size: 14px; }
    .header .small { font-size: 12px; }
    .card { padding: 24px; border-radius: 12px; text-align: center; margin-bottom: 24px; }
    .card .icon { font-size: 40px; display: block; margin-bottom: 12px; }
    .card h2 { font-size: 18px; margin-bottom: 8px; }
    .card p { font-size: 14px; color: #475569; }
    .success { background: #ecfdf5; border: 1px solid #6ee7b7; }
    .success h2 { color: #065f46; }
    .warning { background: #fffbeb; border: 1px solid #fcd34d; }
    .warning h2 { color: #92400e; }
    .error { background: #fef2f2; border: 1px solid #fca5a5; }
    .error h2 { color: #991b1b; }
    .details { background: white; padding: 20px; border-radius: 12px; margin-bottom: 24px; border: 1px solid #e2e8f0; }
    .details p { margin-bottom: 8px; font-size: 14px; }
    table { width: 100%; background: white; border-radius: 12px; border: 1px solid #e2e8f0; border-collapse: collapse; overflow: hidden; margin-bottom: 18px; }
    .supplements-table { margin-top: 18px; }
    th { background: #1e40af; color: white; padding: 10px; font-size: 13px; text-align: left; }
    td { padding: 10px; font-size: 13px; border-top: 1px solid #e2e8f0; }
  `;
}
