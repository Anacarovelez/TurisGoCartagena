# Migraciones de base de datos — TurisGo Cartagena

Cada cambio de estructura de `sistema_turismo_cartagena` es un script numerado que se aplica **una sola vez y en orden**. La tabla `schema_migracion` registra cuáles están aplicadas.

## Reglas

1. **Nunca se edita una migración ya aplicada.** Si algo cambia, se crea una migración nueva.
2. **Antes de aplicar cualquier migración sobre la base real:** `npm run respaldo-bd` (desde `TurisGoCartagena-Backend`) y continuar solo si dice `Verificación: VÁLIDO`.
3. **Se prueba primero en una copia restaurada** (`turisgo_prueba_restauracion`), incluida su reversión.
4. Cada migración trae:
   - **Verificación previa**: si una condición no se cumple, se detiene sin cambiar nada (`migracion_verificar`).
   - **Cambios** agrupados en un solo `ALTER TABLE` por tabla cuando es posible (MySQL lo aplica completo o no lo aplica).
   - **Verificación posterior**: cantidad, suma y huella SHA-256 del contenido iguales a las de antes.
   - **Script de reversión** (`.revertir.sql`) con sus propias protecciones.
5. No se borran datos. Las columnas nuevas se agregan sin alterar los valores existentes.

## Migraciones

| Versión | Archivo | Qué hace | Reversión |
| --- | --- | --- | --- |
| 000 | `000_control_migraciones.sql` | Tabla `schema_migracion` y procedimiento `migracion_verificar` | `000_control_migraciones.revertir.sql` |
| 001 | `../01_tabla_usuario.sql` | Tabla `usuario` con roles (aplicada en la Parte 1; la 000 la registra) | — (borraría las cuentas: usar el respaldo) |
| 002 | `002_pagos_anulacion_trazable.sql` | Pagos inmodificables, anulación con quién/cuándo/por qué, restricciones y triggers | `002_pagos_anulacion_trazable.revertir.sql` (se niega si hay pagos anulados) |
| 003 | `003_multiempresa_empleados_canal.sql` | `id_agencia` en vehículo, conductor y vendedor (existentes → agencia 1); `rol_empresa` en usuario; tabla `empleado` (vendedores copiados); `canal` y `creado_por` en reserva | `003_multiempresa_empleados_canal.revertir.sql` (se niega si hay datos posteriores a la 003) |
| 004 | `004_procesos_negocio.sql` | Auditoría (`evento_auditoria`, inmodificable), estados de asignación y `novedad_asignacion`, estados normalizados del servicio, cancelación y vencimiento en `reserva`, `politica_cancelacion`, `devolucion`, RNT en agencia, información de la experiencia, `autorizacion_titular`, `solicitud_titular`, `token_recuperacion`, `notificacion`. **Autorizada solo para `turisgo_entrega_prueba`**: se niega a ejecutarse sobre `sistema_turismo_cartagena` | `004_procesos_negocio.revertir.sql` (no revierte la normalización de estados heredados del servicio) |

Las pruebas automáticas (`npm test`) restauran el respaldo válido más reciente en `turisgo_prueba_restauracion` y aplican todas las migraciones pendientes antes de cada archivo de prueba.

## Cómo aplicar una migración

**Opción A — consola (recomendada, guarda registro):**

```
cd TurisGoCartagena-Backend
npm run respaldo-bd
npm run migrar -- ../TurisGoCartagena-database/migraciones/000_control_migraciones.sql --base sistema_turismo_cartagena --confirmo-base-real
npm run migrar -- ../TurisGoCartagena-database/migraciones/002_pagos_anulacion_trazable.sql --base sistema_turismo_cartagena --confirmo-base-real
```

Sin `--confirmo-base-real` el script se niega a tocar la base real. Cada ejecución queda en `migraciones/registros/`.

**Opción B — MySQL Workbench:** abrir el archivo, seleccionar la base (doble clic en el esquema) y ejecutar el script completo (rayo, Ctrl+Shift+Enter). Workbench se detiene en el primer error.

## Cómo revertir

Igual que aplicar, con el archivo `.revertir.sql`, **en orden inverso** (primero 002, luego 000).

## Cómo comprobar qué está aplicado

```sql
SELECT version, descripcion, aplicada_en, aplicada_por FROM schema_migracion ORDER BY version;
```
