# Consignación — panel de captación (Ansar Automotriz)

Sin wrangler.toml a propósito: la base y las variables se configuran en el panel de Cloudflare.

Sitio estático (`public/`) + API en Pages Functions (`functions/api`) + base de datos D1.
Acceso protegido con Cloudflare Access (solo tu correo).

## Puesta en marcha (una sola vez)

1. **Base de datos D1**
   Cloudflare → Storage & Databases → D1 → *Create* → nombre `consignacion`.
   En la pestaña *Console* pega y ejecuta el contenido de `schema.sql`.

2. **Proyecto Pages**
   Workers & Pages → *Create* → Pages → *Connect to Git* → elige este repo.
   - Framework preset: *None*
   - Build command: (vacío)
   - Build output directory: `public`

3. **Conectar la base**
   Proyecto → Settings → Bindings → *Add* → D1 database → variable `DB` → base `consignacion`.

4. **Proteger con Cloudflare Access**
   Zero Trust → Access → Applications → *Add* → Self-hosted.
   - Dominios: `consignacion.pages.dev` (y tu subdominio propio si lo agregas, p. ej. `consigna.serenavisuales.cl`).
   - Política: *Allow* → Emails → tu correo. Método de ingreso: código por email (One-time PIN).
   - Copia el **Application Audience (AUD) Tag** de la aplicación.

5. **Variables del proyecto** (Settings → Variables and Secrets, entorno Production)
   - `TEAM_DOMAIN` = `<tu-equipo>.cloudflareaccess.com`
   - `POLICY_AUD` = el AUD Tag del paso 4
   - `ALLOWED_EMAILS` = tu correo (varios separados por coma)

6. *Retry deployment* (o haz un push). Abre la URL, ingresa el código que llega a tu correo, y listo.

Sin los pasos 4 y 5 la API responde 401: tus datos nunca quedan abiertos.

## Desarrollo local
```
npm i
echo 'DEV_BYPASS="1"' > .dev.vars
npx wrangler pages dev public --d1 DB=consignacion
# en otra terminal, la primera vez:
npx wrangler d1 execute consignacion --local --file=schema.sql
```
