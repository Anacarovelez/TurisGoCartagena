-- =====================================================================
-- REVERSIÓN DE LA MIGRACIÓN 004 — Procesos de negocio
-- Elimina las tablas y columnas agregadas por la 004.
-- ATENCIÓN: se pierden los datos guardados en ellas (auditoría, novedades,
-- políticas, devoluciones, autorizaciones, solicitudes, tokens, notificaciones,
-- estados de asignación y datos de cancelación). Hacer un respaldo antes.
-- La normalización de estados de servicio (Disponible/Activo → Programado)
-- no se revierte: los valores originales quedan en el respaldo previo.
-- Solo para turisgo_entrega_prueba o copias de prueba.
-- =====================================================================

CALL migracion_verificar((SELECT COUNT(*) FROM schema_migracion WHERE version = '004') = 1, 'revertir 004: la migración no está aplicada');
CALL migracion_verificar(DATABASE() <> 'sistema_turismo_cartagena', 'revertir 004: no está autorizada sobre la base real');

DROP TRIGGER IF EXISTS trg_evento_no_modificar;
DROP TRIGGER IF EXISTS trg_evento_no_eliminar;
DROP TRIGGER IF EXISTS trg_devolucion_no_eliminar;

DROP TABLE IF EXISTS notificacion;
DROP TABLE IF EXISTS token_recuperacion;
DROP TABLE IF EXISTS solicitud_titular;
DROP TABLE IF EXISTS autorizacion_titular;
DROP TABLE IF EXISTS devolucion;
DROP TABLE IF EXISTS politica_cancelacion;
DROP TABLE IF EXISTS novedad_asignacion;
DROP TABLE IF EXISTS evento_auditoria;

ALTER TABLE experiencia DROP COLUMN punto_encuentro, DROP COLUMN incluye, DROP COLUMN no_incluye, DROP COLUMN restricciones;
ALTER TABLE agencia DROP COLUMN rnt_numero, DROP COLUMN rnt_vigente_hasta;
ALTER TABLE reserva DROP FOREIGN KEY fk_reserva_cancelado_por;
ALTER TABLE reserva DROP KEY idx_reserva_vencimiento, DROP KEY fk_reserva_cancelado_por,
    DROP COLUMN cancelado_por, DROP COLUMN cancelado_en, DROP COLUMN motivo_cancelacion,
    DROP COLUMN vence_en, DROP COLUMN condiciones_cancelacion, DROP COLUMN condiciones_aceptadas_en;
ALTER TABLE servicio DROP CHECK chk_servicio_estado;
ALTER TABLE servicio MODIFY estado_servicio VARCHAR(50) NULL DEFAULT NULL;
ALTER TABLE asignacion_servicio DROP KEY idx_asignacion_estado,
    DROP COLUMN estado_asignacion, DROP COLUMN motivo_estado, DROP COLUMN estado_actualizado_en;

DELETE FROM schema_migracion WHERE version = '004';

SELECT 'Migración 004 revertida' AS resultado;
