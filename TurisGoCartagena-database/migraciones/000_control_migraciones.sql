-- =====================================================================
-- MIGRACIÓN 000 — Control de migraciones
-- Proyecto: TurisGo Cartagena · Base: sistema_turismo_cartagena (MySQL 9.6)
-- ---------------------------------------------------------------------
-- QUÉ HACE
--   1. Crea la tabla schema_migracion: registro de qué migraciones se
--      aplicaron, cuándo y con qué usuario de MySQL.
--   2. Crea el procedimiento migracion_verificar(condición, mensaje):
--      detiene el script con un error si una verificación no se cumple.
--   3. Registra la 000 y la 001 (tabla usuario, aplicada en la Parte 1 con
--      ../01_tabla_usuario.sql), solo si la tabla usuario existe.
--
-- TABLAS AFECTADAS
--   Ninguna existente. Solo crea objetos nuevos.
--
-- REVERSIÓN
--   000_control_migraciones.revertir.sql
--
-- CÓMO EJECUTAR
--   Workbench: seleccionar la base (doble clic en el esquema) y ejecutar
--   el script completo con el rayo (Ctrl+Shift+Enter).
--   Consola:   npm run migrar -- ../TurisGoCartagena-database/migraciones/000_control_migraciones.sql --base <base>
-- =====================================================================

-- ---------------------------------------------------------------------
-- VERIFICACIÓN PREVIA (informativa)
-- ---------------------------------------------------------------------
SELECT DATABASE() AS base_en_uso,
       (SELECT COUNT(*) FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = 'schema_migracion') AS tabla_control_ya_existe,
       (SELECT COUNT(*) FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = 'usuario') AS tabla_usuario_existe;

-- ---------------------------------------------------------------------
-- CAMBIOS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_migracion (
    version       VARCHAR(10)  NOT NULL,
    descripcion   VARCHAR(200) NOT NULL,
    aplicada_en   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    aplicada_por  VARCHAR(100) NOT NULL,
    PRIMARY KEY (version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='Registro de migraciones aplicadas. No editar a mano.';

DROP PROCEDURE IF EXISTS migracion_verificar;

DELIMITER //
CREATE PROCEDURE migracion_verificar(IN p_condicion BOOLEAN, IN p_mensaje VARCHAR(255))
    COMMENT 'Detiene la migración con un error si la condición no se cumple'
BEGIN
    IF p_condicion IS NULL OR NOT p_condicion THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = p_mensaje;
    END IF;
END//
DELIMITER ;

INSERT IGNORE INTO schema_migracion (version, descripcion, aplicada_por)
VALUES ('000', 'Control de migraciones', CURRENT_USER());

INSERT INTO schema_migracion (version, descripcion, aplicada_por)
SELECT '001', 'Tabla usuario con roles (Parte 1, archivo ../01_tabla_usuario.sql)', CURRENT_USER()
FROM DUAL
WHERE EXISTS (SELECT 1 FROM information_schema.tables
               WHERE table_schema = DATABASE() AND table_name = 'usuario')
  AND NOT EXISTS (SELECT 1 FROM schema_migracion WHERE version = '001');

-- ---------------------------------------------------------------------
-- VERIFICACIÓN POSTERIOR (detiene el script si algo falla)
-- ---------------------------------------------------------------------
CALL migracion_verificar(
    (SELECT COUNT(*) FROM schema_migracion WHERE version = '000') = 1,
    '000: la migración no quedó registrada');

SELECT version, descripcion, aplicada_en, aplicada_por
FROM schema_migracion ORDER BY version;
