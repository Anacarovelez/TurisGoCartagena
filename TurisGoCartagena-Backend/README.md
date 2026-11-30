# TurisGo Cartagena — Backend (API REST)

API en Node.js + Express 5 + MySQL para el Marketplace y el SaaS multiempresa de TurisGo Cartagena.

La documentación general (instalación, demo en línea y arquitectura en AWS) está en el [README principal](../README.md), y los diagramas UML en [`docs/uml/`](../docs/uml/).

## Ejecutar

```bash
npm install
cp .env.example .env     # completar las credenciales de MySQL y un JWT_SECRET de 32+ caracteres
npm run dev              # http://localhost:3000  ·  GET /api/health
```

- `src/app.js`, `src/config/db.js` y `src/config/auth.js` cargan siempre el `.env` de esta carpeta (ruta fija), aunque el proceso se inicie desde otra.
- El backend **no arranca sin `DB_NAME`**, ni contra la base protegida `sistema_turismo_cartagena` sin `PERMITIR_BASE_REAL=1` (`src/config/bases.js`).

## Scripts

| Comando | Uso |
|---|---|
| `npm run dev` / `npm start` | Servidor con recarga automática / normal |
| `npm test` | Pruebas de integración sobre una base temporal `turisgo_prueba_*` (nunca sobre la base real ni la de entrega) |
| `npm run prueba-integral` / `npm run prueba-panel` | Recorrido por roles a través del frontend / panel en Chrome real (sobre la copia de prueba) |
| `npm run crear-admin` | Crea un administrador de plataforma en la base del `.env` (pide la contraseña sin mostrarla) |
| `npm run respaldo-bd -- --base <base>` | Respaldo verificado de `turisgo_entrega_prueba` (a `respaldos-entrega/`) o de la base real (a `respaldos/`) |
| `npm run migrar -- <archivo.sql> --base <bd>` | Aplica una migración: exige un respaldo VÁLIDO reciente y, para la base real, confirmaciones explícitas |
| `npm run restablecer-password` | Restablece la contraseña de una cuenta (interactivo) |
| `npm run procesos` | Ejecuta una vez los procesos automáticos (vencimiento de reservas y recordatorios) |
| `npm run instalar-bd -- --base <base> [--sin-datos-demo]` | Instala una base nueva desde cero (000–004), con o sin datos ficticios de demostración |

## Estructura de `src/`

| Carpeta | Contenido |
|---|---|
| `config/` | Conexión MySQL (`db.js`), bases protegidas (`bases.js`), JWT y bcrypt (`auth.js`), matriz de permisos (`permisos.js`) |
| `middlewares/` | `verificarToken` (recarga la sesión desde la base), `permitirRoles`, `autorizar(permiso)`, límites de intentos (login, registro y recuperación) |
| `routes/`, `controllers/` | Un par por recurso: auth, cuenta, usuarios, agencias, empleados, clientes, tours, disponibilidades, reservas, pagos, devoluciones y política (`finanzasEmpresa`), servicios, vehículos, conductores, asignaciones, reportes y notificaciones, procesos |
| `utils/` | `empresa.js` (aislamiento, cartera, último administrador), `finanzas.js`, `flota.js` (ventana de 2 h), `estados.js` (estados y transiciones), `esquema.js` (detección de la migración 004), `auditoria.js`, `notificaciones.js`, `politicas.js`, `procesos.js`, `privacidad.js`, `conductor.js`, `marketplace.js`, `correo.js` (preparado sin proveedor), `validacionesAuth.js` |

**Nunca subas el archivo `.env` al repositorio.**
