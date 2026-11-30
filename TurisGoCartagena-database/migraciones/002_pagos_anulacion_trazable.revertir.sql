-- =====================================================================
-- REVERSIÓN DE LA MIGRACIÓN 002 — Pagos con anulación trazable
-- ---------------------------------------------------------------------
-- QUÉ HACE
--   Deja la tabla pago y la vista vista_saldo_servicios exactamente como
--   estaban antes de la 002. Los montos, fechas y destinos no se tocan.
--
-- PROTECCIONES
--   - Se cancela si existe algún pago ANULADO: revertir borraría quién,
--     cuándo y por qué se anuló, y el pago volvería a contar en los saldos.
--   - Se cancela si hay pagos con registrado_por (registrados después de
--     la 002), salvo que antes se ejecute explícitamente:
--         SET @confirmo_perder_trazabilidad = 1;
-- =====================================================================

CALL migracion_verificar(
    (SELECT COUNT(*) FROM schema_migracion WHERE version = '002') = 1,
    'Reversión 002 cancelada: la migración 002 no está aplicada');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM pago WHERE estado_pago = 'Anulado') = 0,
    'Reversión 002 cancelada: hay pagos anulados y se perdería su trazabilidad');

CALL migracion_verificar(
    (SELECT COUNT(*) FROM pago WHERE registrado_por IS NOT NULL) = 0
    OR IFNULL(@confirmo_perder_trazabilidad, 0) = 1,
    'Reversión 002 cancelada: hay pagos con registrado_por (ver cabecera: @confirmo_perder_trazabilidad)');

-- Foto ANTES de revertir
SET SESSION group_concat_max_len = 4194304;
SET @pagos_antes = (SELECT COUNT(*) FROM pago);
SET @huella_antes = (
    SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_pago, IFNULL(fecha_pago,'NULL'), IFNULL(monto_pago,'NULL'),
               IFNULL(metodo_pago,'NULL'), IFNULL(referencia_pago,'NULL'), IFNULL(observaciones_pago,'NULL'),
               IFNULL(id_servicio,'NULL'), IFNULL(id_reserva,'NULL')) ORDER BY id_pago SEPARATOR '\n'), 256)
    FROM pago);

DROP TRIGGER IF EXISTS trg_pago_no_eliminar;
DROP TRIGGER IF EXISTS trg_pago_proteger_historial;

-- Vista original (suma todos los pagos)
CREATE OR REPLACE VIEW vista_saldo_servicios AS
SELECT s.id_servicio                                     AS id_servicio,
       CONCAT(c.nombres, ' ', c.apellidos)               AS Cliente,
       s.valor_total                                     AS Valor_Total,
       COALESCE(SUM(p.monto_pago), 0)                    AS Total_Pagado,
       (s.valor_total - COALESCE(SUM(p.monto_pago), 0))  AS Saldo_Pendiente
FROM servicio s
JOIN cliente c ON s.id_cliente = c.id_cliente
LEFT JOIN pago p ON s.id_servicio = p.id_servicio
GROUP BY s.id_servicio, c.nombres, c.apellidos, s.valor_total;

-- Una sola sentencia ALTER: se aplica completa o no se aplica
ALTER TABLE pago
    DROP CHECK chk_pago_un_destino,
    DROP CHECK chk_pago_monto_positivo,
    DROP CHECK chk_pago_anulacion,
    DROP FOREIGN KEY fk_pago_registrado_por,
    DROP FOREIGN KEY fk_pago_anulado_por,
    DROP FOREIGN KEY fk_pago_reserva_restrict,
    DROP COLUMN motivo_anulacion,
    DROP COLUMN anulado_en,
    DROP COLUMN anulado_por,
    DROP COLUMN registrado_en,
    DROP COLUMN registrado_por,
    DROP COLUMN estado_pago,
    MODIFY COLUMN fecha_pago DATE DEFAULT NULL,
    MODIFY COLUMN monto_pago DECIMAL(10,2) DEFAULT NULL,
    ADD CONSTRAINT fk_pago_reserva FOREIGN KEY (id_reserva)
        REFERENCES reserva (id_reserva) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Según la base, MySQL pudo dejar el índice de id_reserva con el nombre de la
-- llave nueva; se le devuelve su nombre original (si ya lo tiene, no hace nada).
SET @renombrar_indice = IF(
    (SELECT COUNT(*) FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND table_name = 'pago' AND index_name = 'fk_pago_reserva_restrict') > 0,
    'ALTER TABLE pago RENAME INDEX fk_pago_reserva_restrict TO fk_pago_reserva',
    'DO 0');
PREPARE renombrar FROM @renombrar_indice;
EXECUTE renombrar;
DEALLOCATE PREPARE renombrar;

-- VERIFICACIÓN POSTERIOR
SET @huella_despues = (
    SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_pago, IFNULL(fecha_pago,'NULL'), IFNULL(monto_pago,'NULL'),
               IFNULL(metodo_pago,'NULL'), IFNULL(referencia_pago,'NULL'), IFNULL(observaciones_pago,'NULL'),
               IFNULL(id_servicio,'NULL'), IFNULL(id_reserva,'NULL')) ORDER BY id_pago SEPARATOR '\n'), 256)
    FROM pago);

CALL migracion_verificar((SELECT COUNT(*) FROM pago) = @pagos_antes, 'Reversión 002: cambió la cantidad de pagos');
CALL migracion_verificar(@huella_despues = @huella_antes, 'Reversión 002: cambió el contenido de algún pago');

DELETE FROM schema_migracion WHERE version = '002';

SELECT COUNT(*) AS pagos, SUM(monto_pago) AS suma,
       IF(@huella_despues = @huella_antes, 'IDÉNTICOS', 'DIFERENTES') AS datos_vs_antes
FROM pago;
