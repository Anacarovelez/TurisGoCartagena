# TurisGo Cartagena — Frontend

Aplicación web en React 19 + Vite: Marketplace para turistas, panel de empresa y panel del administrador de plataforma.

La documentación general del proyecto está en el [README principal](../README.md), y los diagramas UML en [`docs/uml/`](../docs/uml/).

## Ejecutar

```bash
npm install
npm run dev        # http://localhost:5173 (proxy /api → http://localhost:3000)
npm run lint       # oxlint
npm run build      # build de producción en dist/
```

El proxy de Vite apunta a `API_PROXY` (por defecto `http://localhost:3000`). En producción se puede definir `VITE_API_URL`.

## Estructura de `src/`

| Carpeta | Contenido |
|---|---|
| `pages/` | `Home` (Marketplace), `Experiencia` (detalle, condiciones y reserva), `Login`, `Registro`, `Recuperar` (recuperar y restablecer contraseña), `Privacidad`, `MisReservas`, `MiCuenta`, `Empresa` (panel de empresa), `Admin` (panel de plataforma) |
| `components/` | Módulos del panel de empresa: reservas, pagos y devoluciones, catálogo, horarios, clientes, equipo, Mi empresa (política de cancelación y datos públicos), reportes; `Notificaciones` |
| `components/flota/` | Vehículos, conductores, servicios y asignaciones con estados (acciones del conductor y supervisión del coordinador, historial) |
| `components/admin/` | Empresas, cuentas (enlace de recuperación) y solicitudes de datos personales |
| `components/ui/` | Componentes genéricos: `TablaDatos` (tabla con vista de tarjetas en móvil), `PanelFormulario`, `Campo` |
| `context/` | Sesión (`AuthContext`) |
| `services/api.js` | Cliente de la API (token JWT, errores, cierre de sesión ante un 401) |
| `utils/` | Formato (dinero, fechas, horarios), permisos (copia de la matriz del backend), estados (copia de `src/utils/estados.js` del backend, comprobada por prueba) |

Los permisos del frontend solo muestran u ocultan acciones; el backend vuelve a verificarlos en cada petición.
