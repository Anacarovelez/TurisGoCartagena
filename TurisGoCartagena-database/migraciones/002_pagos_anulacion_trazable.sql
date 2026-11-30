-- =====================================================================
-- MIGRACIÓN 002 — Pagos con historial inmodificable y anulación trazable
-- Proyecto: TurisGo Cartagena · Base: sistema_turismo_cartagena (MySQL 9.6)
-- Requiere: 000
-- ---------------------------------------------------------------------
-- POR QUÉ
--   Un pago es un movimiento de dinero: no se borra ni se reescribe.
--   Si fue un error, se ANULA conservando quién, cuándo y por qué,
--   y se registra uno nuevo si corresponde.
--
-- QUÉ HACE (tabla pago)
--   1. Nuevas columnas (los 7 pagos existentes NO cambian de valor):
--        estado_pago       'Vigente' | 'Anulado'   (existentes -> 'Vigente')
--        registrado_por    usuario que registró el pago (existentes -> NULL:
--                          se registraron antes de existir la trazabilidad)
--        registrado_en     fecha y hora de registro (existentes -> NULL, por
--                          la misma razón; los nuevos toman la hora actual)
--        anulado_por, anulado_en, motivo_anulacion
--   2. monto_pago y fecha_pago pasan a ser obligatorios (hoy ningún pago
--      los tiene vacíos; se verifica antes).
--   3. Restricciones:
--        chk_pago_un_destino      el pago es de un servicio O de una reserva
--        chk_pago_monto_positivo  monto > 0
--        chk_pago_anulacion       si está anulado, debe tener quién, cuándo y
--                                 un motivo de al menos 10 caracteres
--        fk_pago_registrado_por / fk_pago_anulado_por -> usuario
--      La llave fk_pago_reserva (ON UPDATE CASCADE) se reemplaza por
--      fk_pago_reserva_restrict (ON UPDATE RESTRICT), porque MySQL no permite
--      CHECK sobre columnas con acciones en cascada. Lleva otro nombre porque
--      MySQL no admite borrar y crear una llave con el mismo nombre en un solo
--      ALTER, y el cambio debe ser atómico. Los id_reserva nunca se
--      actualizan, así que no hay cambio funcional.
--   4. Triggers (protección también fuera de la API, p. ej. desde Workbench):
--        trg_pago_no_eliminar          impide DELETE sobre pago
--        trg_pago_proteger_historial   impide cambiar monto, fecha, destino o
--                                      registro, y cualquier cambio a un pago
--                                      anulado
--   5. La vista vista_saldo_servicios suma solo los pagos 'Vigente'.
--
-- TABLAS AFECTADAS
--   pago (estructura; sus datos no se modifican) · vista_saldo_servicios
--
-- REVERSIÓN
--   002_pagos_anulacion_trazable.revertir.sql
--
-- ANTES DE EJECUTAR
--   npm run respaldo-bd   (desde TurisGoCartagena-Backend) -> debe decir VÁLIDO
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. VERIFICACIÓN PREVIA (cualquier fallo detiene el script sin cambios)
-- ---------------------------------------------------------------------
CALL migracion_verificar(
    (SELECT COUNT(*) FROM schema_migracion WHERE version = '000') = 1,
    '002 cancelada: falta aplicar la migración 000');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM schema_migracion WHERE version = '002') = 0,
    '002 cancelada: esta migración ya fue aplicada');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = 'pago' AND column_name = 'estado_pago') = 0,
    '002 cancelada: la columna estado_pago ya existe (estado inconsistente; revisar a mano)');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM pago WHERE (id_servicio IS NULL) = (id_reserva IS NULL)) = 0,
    '002 cancelada: hay pagos sin destino o con servicio y reserva a la vez');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM pago WHERE monto_pago IS NULL OR monto_pago <= 0) = 0,
    '002 cancelada: hay pagos con monto vacío, cero o negativo');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM pago WHERE fecha_pago IS NULL) = 0,
    '002 cancelada: hay pagos sin fecha');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM information_schema.referential_constraints
      WHERE constraint_schema = DATABASE() AND constraint_name = 'fk_pago_reserva') = 1,
    '002 cancelada: no existe la llave fk_pago_reserva esperada');

-- Foto de los datos ANTES: cantidad, suma y huella SHA-256 del contenido
SET SESSION group_concat_max_len = 4194304;
SET @pagos_antes = (SELECT COUNT(*) FROM pago);
SET @suma_antes  = (SELECT SUM(monto_pago) FROM pago);
SET @huella_antes = (
    SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_pago, IFNULL(fecha_pago,'NULL'), IFNULL(monto_pago,'NULL'),
               IFNULL(metodo_pago,'NULL'), IFNULL(referencia_pago,'NULL'), IFNULL(observaciones_pago,'NULL'),
               IFNULL(id_servicio,'NULL'), IFNULL(id_reserva,'NULL')) ORDER BY id_pago SEPARATOR '\n'), 256)
    FROM pago);

SELECT @pagos_antes AS pagos_antes, @suma_antes AS suma_antes, @huella_antes AS huella_antes;

-- ---------------------------------------------------------------------
-- 2. CAMBIOS DE ESTRUCTURA (una sola sentencia ALTER: se aplica completa o no se aplica)
-- ---------------------------------------------------------------------
ALTER TABLE pago
    DROP FOREIGN KEY fk_pago_reserva,
    MODIFY COLUMN fecha_pago DATE NOT NULL,
    MODIFY COLUMN monto_pago DECIMAL(10,2) NOT NULL,
    ADD COLUMN estado_pago      ENUM('Vigente','Anulado') NOT NULL DEFAULT 'Vigente' AFTER id_reserva,
    ADD COLUMN registrado_por   INT NULL AFTER estado_pago,
    ADD COLUMN registrado_en    TIMESTAMP NULL DEFAULT NULL AFTER registrado_por,
    ADD COLUMN anulado_por      INT NULL AFTER registrado_en,
    ADD COLUMN anulado_en       DATETIME NULL AFTER anulado_por,
    ADD COLUMN motivo_anulacion VARCHAR(255) NULL AFTER anulado_en,
    ADD CONSTRAINT fk_pago_reserva_restrict FOREIGN KEY (id_reserva)
        REFERENCES reserva (id_reserva) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_pago_registrado_por FOREIGN KEY (registrado_por)
        REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT fk_pago_anulado_por FOREIGN KEY (anulado_por)
        REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT chk_pago_un_destino CHECK ((id_servicio IS NULL) <> (id_reserva IS NULL)),
    ADD CONSTRAINT chk_pago_monto_positivo CHECK (monto_pago > 0),
    ADD CONSTRAINT chk_pago_anulacion CHECK (
        (estado_pago = 'Vigente' AND anulado_por IS NULL AND anulado_en IS NULL AND motivo_anulacion IS NULL)
        OR
        (estado_pago = 'Anulado' AND anulado_por IS NOT NULL AND anulado_en IS NOT NULL
         AND CHAR_LENGTH(TRIM(motivo_anulacion)) >= 10)
    );

-- Los pagos NUEVOS toman la hora actual; los 7 existentes conservan NULL
ALTER TABLE pago
    MODIFY COLUMN registrado_en TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP;

-- ---------------------------------------------------------------------
-- 3. TRIGGERS DE PROTECCIÓN DEL HISTORIAL
-- ---------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_pago_no_eliminar;
DROP TRIGGER IF EXISTS trg_pago_proteger_historial;

DELIMITER //
CREATE TRIGGER trg_pago_no_eliminar
BEFORE DELETE ON pago
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Los pagos no se eliminan. Anule el pago indicando el motivo.';
END//

CREATE TRIGGER trg_pago_proteger_historial
BEFORE UPDATE ON pago
FOR EACH ROW
BEGIN
    IF OLD.estado_pago = 'Anulado' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Un pago anulado no se puede modificar.';
    END IF;

    IF NOT (NEW.monto_pago     <=> OLD.monto_pago)
       OR NOT (NEW.fecha_pago     <=> OLD.fecha_pago)
       OR NOT (NEW.id_servicio    <=> OLD.id_servicio)
       OR NOT (NEW.id_reserva     <=> OLD.id_reserva)
       OR NOT (NEW.registrado_por <=> OLD.registrado_por)
       OR NOT (NEW.registrado_en  <=> OLD.registrado_en) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'El monto, la fecha, el destino y el registro de un pago no se modifican. Anule el pago y registre uno nuevo.';
    END IF;
END//
DELIMITER ;

-- ---------------------------------------------------------------------
-- 4. LA VISTA DE SALDOS CUENTA SOLO PAGOS VIGENTES
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW vista_saldo_servicios AS
SELECT s.id_servicio                                     AS id_servicio,
       CONCAT(c.nombres, ' ', c.apellidos)               AS Cliente,
       s.valor_total                                     AS Valor_Total,
       COALESCE(SUM(p.monto_pago), 0)                    AS Total_Pagado,
       (s.valor_total - COALESCE(SUM(p.monto_pago), 0))  AS Saldo_Pendiente
FROM servicio s
JOIN cliente c ON s.id_cliente = c.id_cliente
LEFT JOIN pago p ON s.id_servicio = p.id_servicio AND p.estado_pago = 'Vigente'
GROUP BY s.id_servicio, c.nombres, c.apellidos, s.valor_total;

-- ---------------------------------------------------------------------
-- 5. VERIFICACIÓN POSTERIOR (los datos deben ser idénticos a los de antes)
-- ---------------------------------------------------------------------
SET @huella_despues = (
    SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_pago, IFNULL(fecha_pago,'NULL'), IFNULL(monto_pago,'NULL'),
               IFNULL(metodo_pago,'NULL'), IFNULL(referencia_pago,'NULL'), IFNULL(observaciones_pago,'NULL'),
               IFNULL(id_servicio,'NULL'), IFNULL(id_reserva,'NULL')) ORDER BY id_pago SEPARATOR '\n'), 256)
    FROM pago);

CALL migracion_verificar((SELECT COUNT(*) FROM pago) = @pagos_antes, '002: cambió la cantidad de pagos');
CALL migracion_verificar((SELECT SUM(monto_pago) FROM pago) = @suma_antes, '002: cambió la suma de los pagos');
CALL migracion_verificar(@huella_despues = @huella_antes, '002: cambió el contenido de algún pago');
CALL migracion_verificar(
    (SELECT COUNT(*) FROM pago WHERE estado_pago = 'Vigente' AND registrado_en IS NULL) = @pagos_antes,
    '002: los pagos existentes debían quedar Vigentes y sin fecha de registro');
CALL migracion_verificar(
    (SELECT COUNT(*) FROM information_schema.triggers
      WHERE trigger_schema = DATABASE() AND event_object_table = 'pago'
        AND trigger_name IN ('trg_pago_no_eliminar', 'trg_pago_proteger_historial')) = 2,
    '002: no se crearon los dos triggers');
CALL migracion_verificar(
    (SELECT COUNT(*) FROM information_schema.check_constraints
      WHERE constraint_schema = DATABASE()
        AND constraint_name IN ('chk_pago_un_destino', 'chk_pago_monto_positivo', 'chk_pago_anulacion')) = 3,
    '002: no se crearon las tres restricciones CHECK');

INSERT INTO schema_migracion (version, descripcion, aplicada_por)
VALUES ('002', 'Pagos con historial inmodificable y anulación trazable', CURRENT_USER());

SELECT COUNT(*) AS pagos_despues, SUM(monto_pago) AS suma_despues, @huella_despues AS huella_despues,
       IF(@huella_despues = @huella_antes, 'IDÉNTICOS', 'DIFERENTES') AS datos_vs_antes
FROM pago;

SELECT estado_pago, COUNT(*) AS pagos, SUM(monto_pago) AS suma FROM pago GROUP BY estado_pago;

-- ---------------------------------------------------------------------
-- PRUEBAS MANUALES OPCIONALES (no alteran datos: terminan en ROLLBACK)
-- Ejecutar una a una; las dos primeras deben fallar con error 1644.
-- ---------------------------------------------------------------------
-- START TRANSACTION; DELETE FROM pago WHERE id_pago = 1; ROLLBACK;
-- START TRANSACTION; UPDATE pago SET monto_pago = 1 WHERE id_pago = 1; ROLLBACK;
-- START TRANSACTION; UPDATE pago SET observaciones_pago = 'prueba' WHERE id_pago = 1; ROLLBACK;  -- permitido
