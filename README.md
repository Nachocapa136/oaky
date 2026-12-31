# Tienda Lomitería Oaky's

## Publicar (GitHub → Cloudflare)
1. En GitHub creá un repositorio nuevo (ej: `lomiteria-oakys`).
2. "Add file" → "Upload files" y arrastrá TODO el contenido de esta carpeta (incluida la carpeta `public`). Tocá "Commit changes".
3. En Cloudflare: Workers & Pages → Create → importar el repositorio → Deploy.
4. En el proyecto: Settings → Variables and Secrets → Add → tipo **Secret**, nombre `ADMIN_PASSWORD`, valor: una contraseña larga. Deploy.

La tienda queda en `https://lomiteria-oakys.TU-USUARIO.workers.dev` y el panel en `/admin.html`.
