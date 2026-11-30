-- =====================================================================
-- REVERSIÓN DE LA MIGRACIÓN 000 — Control de migraciones
-- ---------------------------------------------------------------------
-- QUÉ HACE
--   Elimina la tabla schema_migracion y el procedimiento migracion_verificar.
--   No toca ninguna tabla de negocio.
--
-- CONDICIÓN
--   Solo se permite si no queda aplicada ninguna migración posterior a la 001
--   (primero hay que revertir esas, en orden inverso).
-- =====================================================================

CALL migracion_verificar(
    (SELECT COUNT(*) FROM schema_migracion WHERE version > '001') = 0,
    'Reversión 000 cancelada: revierte primero las migraciones posteriores a la 001');

DROP PROCEDURE IF EXISTS migracion_verificar;
DROP TABLE IF EXISTS schema_migracion;

-- VERIFICACIÓN POSTERIOR: ambos valores deben ser 0
SELECT (SELECT COUNT(*) FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = 'schema_migracion') AS tabla_control,
       (SELECT COUNT(*) FROM information_schema.routines
         WHERE routine_schema = DATABASE() AND routine_name = 'migracion_verificar') AS procedimiento;
