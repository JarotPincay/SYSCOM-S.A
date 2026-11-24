# Política de Privacidad — Extractor XML Sysconsa

**Última actualización:** 2025-11-24  
**Versión:** 1.0  
**Contacto:** privacy@sysconsa.com (o tu correo de soporte)

---

## 1. Responsable del tratamiento
**Sysconsa** (en adelante, "nosotros", "nuestro") es el responsable del tratamiento de los datos personales que se recopilan a través de la extensión de Chrome **"Extractor XML - Sysconsa"**.

---

## 2. Qué datos recopilamos y por qué

| Dato | Finalidad | Base legal |
|------|-----------|------------|
| **Correo electrónico y contraseña** (al iniciar sesión) | Autenticar al usuario contra Supabase Auth y verificar su suscripción activa | Ejecución de contrato (suscripción) |
| **Token de acceso (JWT) y refresh token** | Mantener la sesión activa y llamar a la API de Supabase (ingesta de XML) | Ejecución de contrato |
| **Claves de acceso de comprobantes SRI** (leídas de la página `srienlinea.sri.gob.ec`) | Consultar el servicio web del SRI y enviar el XML autorizado a tu backend | Ejecución de contrato / Interés legítimo (procesamiento masivo autorizado por el usuario) |
| **XML de comprobantes autorizados** | Almacenar en tu base de datos Supabase para posterior contabilización | Ejecución de contrato |
| **Logs de actividad mínimos** (timestamp, acción, éxito/fallo) | Auditoría, depuración y detección de cambios de esquema del SRI | Interés legítimo (mejora continua del servicio) |

**No recopilamos:** historial de navegación, datos de otras webs, información bancaria, ni datos de terceros ajenos al flujo SRI → Sysconsa.

---

## 3. Dónde se almacenan los datos

| Componente | Proveedor | Ubicación | Cifrado |
|------------|-----------|-----------|---------|
| Auth (email, hash, tokens) | **Supabase Auth** | Proyecto `ivlpkditjwbsvoeyxeqo` (EU/EEA según config) | En tránsito (TLS 1.2+) y en reposo (AES-256) |
| XML de comprobantes + logs | **Supabase Postgres** | Mismo proyecto | En tránsito y en reposo |
| Cola de procesamiento local | **chrome.storage.local** (navegador del usuario) | Dispositivo del usuario | Cifrado por el SO / perfil de Chrome |

Los tokens **nunca salen del navegador del usuario** salvo hacia `https://ivlpkditjwbsvoeyxeqo.supabase.co` (API Auth y REST) y `https://cel.sri.gob.ec` (SOAP SRI).

---

## 4. Compartición de datos

- **No vendemos ni alquilamos** datos a terceros.
- **Subprocesadores:** Supabase Inc. (EE. UU./UE) como procesador de datos bajo DPA estándar; SRI (Servicio de Rentas Internas del Ecuador) como destino de consultas SOAP iniciadas por el usuario.
- **Acceso interno:** Solo personal autorizado de Sysconsa con necesidad estricta (soporte, ingeniería).

---

## 5. Retención

| Dato | Periodo |
|------|---------|
| Sesión (tokens) | Hasta logout o expiración (1 h access / 30 d refresh) |
| XML comprobantes | Según política de retención contractual (mín. 7 años por normativa tributaria EC) |
| Logs de actividad | 90 días (rolling) |
| Cola local | Se elimina al completar cada extracción |

El usuario puede solicitar supresión anticipada contactando a `privacy@sysconsa.com`.

---

## 6. Derechos del usuario (GDPR / LOPD Ecuador)

- **Acceso / Rectificación / Supresión / Limitación / Portabilidad / Oposición:** enviando correo a `privacy@sysconsa.com`.
- **Retirar consentimiento:** cerrar sesión en la extensión → se borra `chrome.storage.local` + se revoca refresh token en Supabase.
- **Reclamación ante autoridad de control:** AEPD (España), Superintendencia de Protección de Datos (Ecuador), u otra competente.

---

## 7. Seguridad

- Comunicación **exclusivamente HTTPS** (TLS 1.2+).
- Tokens JWT de corta vida (1 h) + rotación automática.
- Content Security Policy estricta en la extensión (`script-src 'self'`).
- Sin `eval()`, `innerHTML` con datos no confiables, ni scripts remotos.

---

## 8. Menores de edad

La extensión **no está dirigida a menores de 18 años**. No recopilamos datos de menores intencionadamente.

---

## 9. Cambios en esta política

Publicaremos la versión actualizada en esta misma URL (Notion / GitHub Pages) y, si el cambio es sustancial, notificaremos por correo a los usuarios registrados.

---

## 10. Alojamiento gratuito de esta política

Puedes publicar este mismo archivo **tal cual** en:

- **GitHub Pages:** crea repo `sysconsa-privacy`, sube `PRIVACY_POLICY.md` como `index.md` (o con Jekyll), habilita Pages → `https://tuusuario.github.io/sysconsa-privacy/`
- **Notion:** página pública → *Share → Publish to web* → URL tipo `https://sysconsa.notion.site/Privacy-Policy-xxx`

Ambas opciones son **gratuitas, HTTPS y cumplen el requisito de "URL accesible públicamente" del Chrome Web Store**.