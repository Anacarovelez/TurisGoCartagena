# Base de datos de entrega — scripts para MySQL Workbench

## Dos bases distintas (no confundirlas)

| Base | Para qué | Datos | Quién la usa |
|---|---|---|---|
| **`sistema_turismo_cartagena`** | Base **REAL** del proyecto | Datos históricos del proyecto (incluye INC-001 a INC-004). Contiene datos personales: **no se entrega** | Nadie en desarrollo: el backend se niega a conectarse a ella sin `PERMITIR_BASE_REAL=1` |
| **`turisgo_entrega_prueba`** | Base de **ENTREGA**, instalable desde cero en cualquier computador | **Ficticios** (`03_datos_ejemplo.sql`) | El backend de desarrollo y la demostración (`DB_NAME=turisgo_entrega_prueba`). Tiene además la migración 004 (ver `../migraciones/`) |
| `turisgo_prueba_restauracion` | Copia temporal de las pruebas automáticas | Se recrea en cada `npm test` | Solo las pruebas |

La base de entrega tiene **exactamente la misma estructura** que la real. Verificado el 26-nov-2026 comparando ambas en `information_schema`: 16 tablas, 2 vistas, 157 columnas, 52 índices, 27 llaves foráneas, 7 restricciones CHECK, 2 triggers y 1 procedimiento, con **0 diferencias**.

## Archivos

| Orden | Archivo | Qué hace |
|---|---|---|
| 1 | `00_crear_base.sql` | Crea la base vacía `turisgo_entrega_prueba` (utf8mb4) |
| 2 | `01_esquema.sql` | Estructura completa, sin datos. Generada desde la base real; sin `DROP`, sin `DEFINER` y sin contadores de la base original |
| 3 | `02_datos_base.sql` | Catálogos (tipos de servicio y orígenes de cliente) y registro de las migraciones 000–003 |
| 4 | `03_datos_ejemplo.sql` | Datos ficticios: 2 empresas, una cuenta por perfil, 5 experiencias (una inactiva), 6 horarios **futuros relativos a la fecha de instalación**, reservas, un pago, flota, servicios y una asignación |
| — | `04_consultas_verificacion_workbench.sql` | **Solo lectura.** 18 consultas para comprobar cualquiera de las dos bases |

**Seguridad de los scripts:**
- 01, 02 y 03 empiezan con `USE turisgo_entrega_prueba`, así que **no pueden escribir en la base real** aunque esté seleccionada en Workbench.
- No contienen `DROP`.
- Si se ejecutan sobre una base que ya tiene tablas o datos, fallan en la primera sentencia sin modificar nada.

## Instalar desde cero (otro computador)

**Requisitos:** MySQL 8.0.16 o superior (por los CHECK). Probado en MySQL 9.6.

### Con MySQL Workbench
1. Conéctate al servidor.
2. `File > Open SQL Script…` → `00_crear_base.sql` → ejecuta todo (rayo ⚡).
3. Repite en orden con `01_esquema.sql`, `02_datos_base.sql` y `03_datos_ejemplo.sql`.
   Deja activada la opción por defecto *"Stop script execution on errors"*.
4. Pulsa *Refresh* en el panel **SCHEMAS**: aparece `turisgo_entrega_prueba`.
5. Selecciona esa base (doble clic) y ejecuta `04_consultas_verificacion_workbench.sql`.

### Con el cliente `mysql`
```bash
mysql -u <usuario> -p < 00_crear_base.sql
mysql -u <usuario> -p < 01_esquema.sql
mysql -u <usuario> -p < 02_datos_base.sql
mysql -u <usuario> -p < 03_datos_ejemplo.sql
```

### Conectar el sistema a la base de entrega
En `TurisGoCartagena-Backend/.env`, creado a partir de `.env.example`:
```dotenv
DB_NAME=turisgo_entrega_prueba
```
Luego `npm run dev` en el backend y en el frontend (ver el README principal).

**Cuentas de ejemplo.** Contraseña de todas: `TurisGoDemo2026`. Es pública y solo vale para esta base ficticia.

| Perfil | Correo |
|---|---|
| Administrador de plataforma | `admin.demo@example.com` |
| Administrador de empresa (Caribe Experiencias Demo) | `empresa1.demo@example.com` |
| Vendedor | `vendedor.demo@example.com` |
| Coordinador | `coordinador.demo@example.com` |
| Conductor | `conductor.demo@example.com` |
| Administrador de empresa (Bahía Azul Tours Demo) | `empresa2.demo@example.com` |
| Turista | `turista.demo@example.com` |

## Verificar la base REAL desde MySQL Workbench

1. Conéctate a tu servidor local con la misma conexión que usa el backend: host, puerto y usuario de `TurisGoCartagena-Backend/.env` (no se reproducen aquí).
2. Doble clic sobre **`sistema_turismo_cartagena`** en SCHEMAS.
3. Abre y ejecuta `04_consultas_verificacion_workbench.sql`. Resultados esperados al 26-nov-2026:

| Consulta | Resultado esperado en la base real |
|---|---|
| 1. Base seleccionada | `sistema_turismo_cartagena` |
| 2. Tablas / vistas | 16 / 2 |
| 3. Registros | agencia 6 · asignacion_servicio 4 · cliente 6 · conductor 6 · disponibilidad_experiencia 2 · empleado 5 · experiencia 2 · origen_cliente 6 · pago 8 · reserva 4 · schema_migracion 4 · servicio 5 · tipo_servicio 5 · usuario 3 · vehiculo 6 · vendedor 5 (77 en total) |
| 6. Llaves foráneas | 27 |
| 9–11. Vistas / triggers / procedimientos | 2 / 2 / 1 |
| 12. Migraciones | 000, 001, 002, 003 |
| 13. Integridad | 0 problemas en las 9 comprobaciones |
| 14. Sobrepagos | Reserva 1 y servicio 2 = **INC-001 e INC-002** (históricas, documentadas y sin modificar) |
| 15. Asignaciones con otra empresa o sin capacidad | Asignaciones 2, 3 y 5 = **INC-003 e INC-004** (históricas) |
| 16. Datos de demostración | 0 (la base real no tiene datos ficticios) |
| 18. Cuentas | 1 administrador de plataforma, 1 administrador de empresa y 1 turista |

## Evidencia de las pruebas (26-nov-2026)

| Escenario | Resultado |
|---|---|
| Instalación desde cero (00 → 03) en `turisgo_entrega_prueba` | Sin errores |
| Estructura de entrega frente a la real | 0 diferencias |
| Backend y frontend (proxy de Vite) contra la base de entrega | 26 de 26 comprobaciones: los 7 perfiles inician sesión; el turista reserva; el vendedor registra una reserva interna y un pago, y no puede anular; el coordinador asigna vehículo y conductor; el conductor solo consulta; la empresa 2 no ve datos de la empresa 1; el Marketplace muestra 4 experiencias activas |
| Backend y frontend contra la base real (solo peticiones de lectura, sin iniciar sesión) | `/api/health` conectada; 2 experiencias; Marketplace visible |
| Base real después de todo el trabajo | 16 de 16 tablas idénticas al respaldo VÁLIDO `20261126-163310`. **No se modificó** |
| `04_consultas_verificacion_workbench.sql` en ambas bases | 18 consultas sin errores |
