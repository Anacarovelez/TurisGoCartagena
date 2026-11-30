-- =====================================================================
-- REVERSIÓN DE LA MIGRACIÓN 003 — Multiempresa, empleados y canal
-- ---------------------------------------------------------------------
-- Deja vehiculo, conductor, vendedor, usuario y reserva como antes de la 003
-- y elimina la tabla empleado. Los valores originales no se tocan.
--
-- PROTECCIONES (se cancela si se perdería información creada después de la 003):
--   - empleados que no provienen de la migración,
--   - vehículos, conductores o vendedores de otra agencia distinta de la 1,
--   - usuarios empresa (su rol_empresa se perdería),
--   - reservas con canal o creador registrados.
--   Para revertir de todos modos: SET @confirmo_perder_datos_003 = 1;
-- =====================================================================

CALL migracion_verificar((SELECT COUNT(*) FROM schema_migracion WHERE version = '003') = 1,
    'Reversión 003 cancelada: la migración 003 no está aplicada');
CALL migracion_verificar((SELECT COUNT(*) FROM schema_migracion WHERE version > '003') = 0,
    'Reversión 003 cancelada: revierte primero las migraciones posteriores');
CALL migracion_verificar(
    IFNULL(@confirmo_perder_datos_003, 0) = 1 OR (
        (SELECT COUNT(*) FROM empleado WHERE id_vendedor_origen IS NULL) = 0
        AND (SELECT COUNT(*) FROM vehiculo WHERE id_agencia <> 1) = 0
        AND (SELECT COUNT(*) FROM conductor WHERE id_agencia <> 1) = 0
        AND (SELECT COUNT(*) FROM vendedor WHERE id_agencia <> 1) = 0
        AND (SELECT COUNT(*) FROM usuario WHERE rol_empresa IS NOT NULL) = 0
        AND (SELECT COUNT(*) FROM reserva WHERE canal <> 'No registrado' OR creado_por IS NOT NULL) = 0),
    'Reversión 003 cancelada: se perderían datos posteriores a la 003 (ver cabecera: @confirmo_perder_datos_003)');

DROP TABLE empleado;

-- Al borrar cada columna, MySQL elimina también sus índices
ALTER TABLE reserva
    DROP FOREIGN KEY fk_reserva_creado_por,
    DROP COLUMN creado_por,
    DROP COLUMN canal;

ALTER TABLE usuario
    DROP CHECK chk_usuario_rol_empresa,
    DROP COLUMN rol_empresa;

ALTER TABLE vendedor  DROP FOREIGN KEY fk_vendedor_agencia,  DROP COLUMN id_agencia;
ALTER TABLE conductor DROP FOREIGN KEY fk_conductor_agencia, DROP COLUMN id_agencia;
ALTER TABLE vehiculo  DROP FOREIGN KEY fk_vehiculo_agencia,  DROP COLUMN id_agencia;

DELETE FROM schema_migracion WHERE version = '003';

SELECT (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'empleado') AS tabla_empleado,
       (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE()
         AND ((table_name IN ('vehiculo','conductor','vendedor') AND column_name = 'id_agencia')
           OR (table_name = 'usuario' AND column_name = 'rol_empresa')
           OR (table_name = 'reserva' AND column_name IN ('canal','creado_por')))) AS columnas_003_restantes;
