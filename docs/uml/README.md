# Diagramas UML — TurisGo Cartagena

Diagramas del sistema **tal como está implementado y desplegado** al 30-nov-2026 (los 12 y 13 muestran la producción en AWS). El diagrama 02 representa la base real, **sin** la migración 004; el 10 muestra lo que añade la 004 (generado por `diagramas-004.js`). Cada uno se generó a partir del código y del esquema real, no de un diseño previo.

| Archivo | Diagrama | Fuentes en el proyecto |
|---|---|---|
| `01-casos-de-uso` | Casos de uso | `src/config/permisos.js` (matriz por rol), rutas del backend (`autorizar`, `permitirRoles`, rutas públicas) y páginas del frontend (`App.jsx`, `RutaProtegida`) |
| `02-clases-dominio` | Clases del dominio | Esquema MySQL real (respaldo `20261126-163310`): columnas, tipos, `ENUM`, llaves únicas, `CHECK` y 27 llaves foráneas |
| `03-componentes` | Componentes | Estructura de `TurisGoCartagena-frontend/src` y `TurisGoCartagena-Backend/src`, `app.js`, `vite.config.js` |
| `04-despliegue` | Despliegue | `vite.config.js` (proxy y puerto 5173), `app.js` (puerto 3000), nombres de las variables de `.env` (sin valores), scripts de `package.json` |
| `05-secuencia-reserva` | Secuencia: reserva | `pages/Experiencia.jsx`, `services/api.js`, `middlewares/authMiddleware.js`, `reservasController.crearReserva` |
| `06-secuencia-servicio-asignacion` | Secuencia: servicio y asignación | `flota/NuevoServicioForm.jsx`, `flota/AsignacionesFlota.jsx`, `servicioController`, `asignacionesController.validarAsignacion`, `utils/flota.choqueDeHorario` (paso 3 actualizado: el conductor ve solo lo suyo) |
| `07-estados` | Máquinas de estado (004) | `src/utils/estados.js` (fuente única): servicio, asignación, reserva y devolución |
| `08-secuencia-operacion-conductor` | Secuencia: operación del conductor (004) | `AsignacionesFlota.jsx`, `asignacionesController.cambiarEstadoAsignacion` y `historialAsignacion`, `utils/conductor`, `utils/auditoria`, `utils/notificaciones` |
| `09-secuencia-cancelacion-devolucion` | Secuencia: cancelación, vencimiento y devolución (004) | `reservasController.eliminarReserva`, `utils/procesos.vencerReservas`, `finanzasEmpresaController` |
| `12-arquitectura-aws-desplegada` | Arquitectura **desplegada** en AWS el 29-nov-2026: CloudFront, S3 (OAC), EC2, RDS, IAM, Budgets | Recursos creados con la AWS CLI (generado por `diagrama-aws-desplegado.js`) |
| `13-despliegue-aws` | Diagrama de despliegue UML de producción: nodos, entornos de ejecución y artefactos | Igual que el 12 |
| `10-clases-migracion-004` | Clases añadidas por la 004 | `migraciones/004_procesos_negocio.sql` (aplicada solo en `turisgo_entrega_prueba`) |

Cada diagrama existe en **SVG** (vectorial, para ampliar sin perder calidad) y en **PNG** (para insertar en documentos).

## Cómo regenerarlos

```bash
node docs/uml/generar-diagramas.js
```

El script (`generar-diagramas.js` + `lib-svg.js`) no tiene dependencias. Escribe los SVG y, si encuentra Chrome o Edge, los convierte a PNG.

## Alcance y límites (qué representa y qué no)

- **Clases del dominio.** El backend está escrito en JavaScript con controladores y consultas SQL; **no tiene clases ni un ORM**. Por eso el diagrama de clases representa el **modelo de dominio persistido**: las 15 tablas de negocio con sus atributos reales, y sus llaves foráneas dibujadas como asociaciones con multiplicidad. No se dibujan operaciones, porque no existen métodos de clase en el código. La tabla técnica `schema_migracion` se omite porque no forma parte del dominio.
- **Multiplicidades.** Salen de la nulabilidad y la unicidad de cada llave foránea. En `Servicio — AsignacionServicio` aparece "0..1", que es una **regla de la API** (`SERVICIO_YA_ASIGNADO`), no una restricción de la base.
- **Despliegue.** El diagrama 04 representa el **entorno de desarrollo local** (navegador, Vite, API Express y MySQL en el mismo equipo). La **producción en AWS**, desplegada el 29-nov-2026, está en los diagramas 12 (arquitectura) y 13 (despliegue UML): CloudFront, S3 privado con OAC, EC2 con Node.js y PM2, y RDS for MySQL.
- **Casos de uso.** Muestran los casos principales de cada rol. Las consultas de solo lectura que la matriz también concede (por ejemplo, que el vendedor vea la flota o que el coordinador vea el equipo) se omiten para no saturar el diagrama (están completas en `TurisGoCartagena-Backend/src/config/permisos.js`). Los actores "Usuario registrado" y "Personal de empresa" corresponden a datos reales: toda cuenta de la tabla `usuario` y el rol de plataforma `empresa`.
- **Secuencias.** Muestran los mensajes, validaciones y códigos de respuesta reales del código. Los SQL aparecen resumidos.
