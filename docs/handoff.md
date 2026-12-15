# Handoff Ejecutivo - Project Management Platform

## Resumen

Monorepo con `pnpm` y `Turborepo` que contiene:

- `apps/web`: frontend en `Next.js 16` + `React 19`.
- `apps/api`: backend en `NestJS 11` + `MongoDB/Mongoose`.
- `packages/types`: tipos compartidos entre frontend y backend.

El proyecto administra proyectos, actividades, productos, eventos, archivos y catálogos institucionales. El almacenamiento de archivos usa `GridFS`.

## Estado actual

El último cambio funcional quedó en el commit `36c99b0`:

- Se corrigió el borrado de evidencias de actividades para miembros asignados.
- Se endureció la resolución de proyecto padre para archivos con metadata legacy o incompleta.
- Se ajustó la UI para que el backend decida la autorización final de borrado en actividades.

## Entorno y despliegue

- Desarrollo local: `docker compose -f docker-compose.dev.yml up --build`
- Frontend local: `turbo dev --filter=web`
- API local: `pnpm --filter api dev`
- Producción: `docker-compose.yml` + GitHub Actions + runner self-hosted

## Variables y secretos

No se incluyen credenciales reales en el repositorio. Los secretos visibles en configuración son:

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`
- `JWT_SECRET`, `JWT_EXPIRES_IN`, `REFRESH_JWT_SECRET`, `REFRESH_JWT_EXPIRES_IN`
- `SEED_PASSWORD`
- `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM`
- `MONGO_USER`, `MONGO_PASSWORD`, `MONGO_HOST`, `MONGO_DB_NAME`, `MONGO_KEYFILE`

## Riesgos y notas

- El proyecto está pensado para `Node 20.10.0`; versiones más nuevas pueden producir warnings de compatibilidad.
- El repo tolera datos legacy en `entityType` y estados de membresía; cualquier refactor de autorización debe probar compatibilidad histórica.
- No encontré un inventario formal de staging, backups o contactos de escalación.

## Certificaciones

- Los estudiantes consultan certificados por correo; maestros administran sus propios registros y administradores pueden administrar todos.
- Al registrar o editar una certificación se puede seleccionar otro usuario como asesor; los permisos de administración siguen ligados a quien creó el registro. Los lotes se agrupan por identificador y muestran a sus estudiantes al desplegarlos.
- El tablero de archivos de administración también muestra los PDF de constancias y certificaciones completadas, mediante sus respectivos permisos y endpoints.
- Las certificaciones nuevas y las anteriores sin estado de validación comienzan en revisión. Usuarios con `canValidateElements` pueden validarlas o cancelar la validación desde la cola; editar el registro o sustituir su PDF lo devuelve a revisión. Cambiar el grupo devuelve a revisión todos los registros del lote.
- Los lotes se importan desde CSV o XLSX con las columnas `email` y `name`, hasta 1000 estudiantes y 5 MiB por archivo. El nivel se aplica a todos los registros del lote.
- Los PDF de un lote se nombran con la matrícula (la parte anterior a `@` del correo), por ejemplo `12345.pdf`. Se aceptan hasta 50 PDF por envío, de 5 MiB cada uno y 25 MiB en total. Si algún nombre no coincide o es ambiguo, se rechaza todo el envío.
- Los certificados anteriores al cambio conservan el campo `user`: siguen visibles para su propietario y se muestran como completados. No se asigna retroactivamente un asesor distinto ni se modifica la base de datos.
- El grupo pertenece al lote; editarlo desde uno de sus registros cambia el grupo mostrado en todos los registros de ese lote.
- Las métricas de certificaciones filtran por fecha de emisión y cuentan registros solicitados y completados. Los asesores son usuarios distintos de tipo `Maestro`; los registros por lote se cuentan individualmente.

## Referencias

- [README principal](../README.md)
- [README API](../apps/api/README.md)
- [README Web](../apps/web/README.md)
- [Deploy workflow](../.github/workflows/deploy.yml)
- [Verify workflow](../.github/workflows/verify.yml)
