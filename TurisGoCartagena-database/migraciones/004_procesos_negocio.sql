-- =====================================================================
-- MIGRACIÓN 004 — Procesos de negocio: auditoría, estados, cancelaciones,
--                 vencimientos, políticas, devoluciones, operador, privacidad,
--                 recuperación de contraseña y notificaciones
-- Proyecto: TurisGo Cartagena (MySQL 9.6) · Requiere: 003
-- ---------------------------------------------------------------------
-- AUTORIZACIÓN (2026-11-26): SOLO sobre turisgo_entrega_prueba (base de
-- desarrollo y entrega). NO se aplica a sistema_turismo_cartagena (base real).
-- Las pruebas automáticas (npm test) la aplican también a la copia temporal
-- turisgo_prueba_restauracion, que se reconstruye en cada ejecución.
-- El backend detecta si la 004 está aplicada (schema_migracion) y, si no lo
-- está, conserva el comportamiento anterior: la base real sigue funcionando.
--
-- QUÉ HACE (solo agrega; no borra ni reemplaza tablas ni registros)
--   1. evento_auditoria: registro inmodificable de acciones (triggers).
--   2. asignacion_servicio: estado de la asignación (Asignada, Confirmada,
--      Rechazada, En curso, Finalizada, Con novedad, Cancelada), motivo y fecha.
--      Las asignaciones existentes toman un estado derivado de su servicio.
--   3. novedad_asignacion: novedades reportadas por el conductor.
--   4. servicio: estados controlados (Programado, En curso, Realizado,
--      Cancelado). Los valores heredados (Disponible, Activo, vacíos) pasan a
--      Programado y se agrega una restricción CHECK.
--   5. reserva: motivo, responsable y fecha de cancelación; fecha de
--      vencimiento de las pendientes; condiciones aceptadas al reservar.
--   6. politica_cancelacion: política configurable por empresa.
--   7. devolucion: devoluciones registradas aparte del pago (el pago original
--      no se modifica); estados Solicitada, Aprobada, Procesada, Rechazada.
--   8. agencia: RNT informado por la empresa y su vigencia.
--   9. experiencia: punto de encuentro, qué incluye, qué no incluye, restricciones.
--  10. autorizacion_titular y solicitud_titular: autorizaciones de datos
--      personales (versión y fecha) y solicitudes de los titulares.
--  11. token_recuperacion: recuperación de contraseña con tokens temporales
--      (solo se guarda el hash SHA-256 del token).
--  12. notificacion: notificaciones dentro de la aplicación.
-- Reversión: 004_procesos_negocio.revertir.sql
-- =====================================================================

-- ---------- Condiciones previas ----------
CALL migracion_verificar((SELECT COUNT(*) FROM schema_migracion WHERE version = '003') = 1, '004: requiere la migración 003');
CALL migracion_verificar((SELECT COUNT(*) FROM schema_migracion WHERE version = '004') = 0, '004: ya está aplicada');
CALL migracion_verificar(DATABASE() <> 'sistema_turismo_cartagena', '004: no está autorizada sobre la base real sistema_turismo_cartagena');
CALL migracion_verificar((SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN
    ('evento_auditoria','novedad_asignacion','politica_cancelacion','devolucion','autorizacion_titular','solicitud_titular','token_recuperacion','notificacion')) = 0,
    '004: alguna tabla nueva ya existe');

-- Huellas del contenido existente que NO debe cambiar
SET @h_reserva = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_reserva, id_cliente, id_disponibilidad, fecha_reserva, cantidad_personas, precio_unitario, total,
    estado_reserva, canal, IFNULL(creado_por,'∅'), IFNULL(observaciones,'∅')) ORDER BY id_reserva SEPARATOR '\n'), 256) FROM reserva);
SET @h_pago = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_pago, fecha_pago, monto_pago, IFNULL(metodo_pago,'∅'), IFNULL(id_servicio,'∅'), IFNULL(id_reserva,'∅'),
    estado_pago, IFNULL(registrado_por,'∅')) ORDER BY id_pago SEPARATOR '\n'), 256) FROM pago);
SET @h_usuario = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_usuario, email, password_hash, rol, IFNULL(rol_empresa,'∅'), estado_usuario) ORDER BY id_usuario SEPARATOR '\n'), 256) FROM usuario);
SET @h_asig = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_asignacion, IFNULL(id_servicio,'∅'), IFNULL(id_vehiculo,'∅'), IFNULL(id_conductor,'∅')) ORDER BY id_asignacion SEPARATOR '\n'), 256) FROM asignacion_servicio);
SET @n_asig = (SELECT COUNT(*) FROM asignacion_servicio);

-- ---------- 1. Auditoría ----------
CREATE TABLE evento_auditoria (
    id_evento      BIGINT       NOT NULL AUTO_INCREMENT,
    fecha          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    id_usuario     INT          NULL,
    id_agencia     INT          NULL,
    entidad        VARCHAR(40)  NOT NULL,
    id_entidad     INT          NOT NULL,
    accion         VARCHAR(40)  NOT NULL,
    valor_anterior JSON         NULL,
    valor_nuevo    JSON         NULL,
    motivo         VARCHAR(500) NULL,
    PRIMARY KEY (id_evento),
    KEY idx_evento_entidad (entidad, id_entidad),
    KEY idx_evento_agencia_fecha (id_agencia, fecha),
    CONSTRAINT fk_evento_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
    CONSTRAINT fk_evento_agencia FOREIGN KEY (id_agencia) REFERENCES agencia (id_agencia)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

DELIMITER ;;
CREATE TRIGGER trg_evento_no_modificar BEFORE UPDATE ON evento_auditoria FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El registro de auditoría no se puede modificar';
END ;;
CREATE TRIGGER trg_evento_no_eliminar BEFORE DELETE ON evento_auditoria FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'El registro de auditoría no se puede eliminar';
END ;;
DELIMITER ;

-- ---------- 2. Estado de la asignación ----------
ALTER TABLE asignacion_servicio
    ADD COLUMN estado_asignacion ENUM('Asignada','Confirmada','Rechazada','En curso','Finalizada','Con novedad','Cancelada') NOT NULL DEFAULT 'Asignada',
    ADD COLUMN motivo_estado VARCHAR(500) NULL,
    ADD COLUMN estado_actualizado_en DATETIME NULL,
    ADD KEY idx_asignacion_estado (estado_asignacion);

-- Estado derivado para las asignaciones existentes (según su servicio)
UPDATE asignacion_servicio a JOIN servicio s ON s.id_servicio = a.id_servicio
SET a.estado_asignacion = CASE s.estado_servicio WHEN 'Realizado' THEN 'Finalizada' WHEN 'Cancelado' THEN 'Cancelada' ELSE 'Asignada' END;

-- ---------- 3. Novedades ----------
CREATE TABLE novedad_asignacion (
    id_novedad    INT           NOT NULL AUTO_INCREMENT,
    id_asignacion INT           NOT NULL,
    id_usuario    INT           NULL,
    descripcion   VARCHAR(1000) NOT NULL,
    fecha         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atendida_por  INT           NULL,
    atendida_en   DATETIME      NULL,
    respuesta     VARCHAR(1000) NULL,
    PRIMARY KEY (id_novedad),
    KEY idx_novedad_asignacion (id_asignacion),
    CONSTRAINT fk_novedad_asignacion FOREIGN KEY (id_asignacion) REFERENCES asignacion_servicio (id_asignacion),
    CONSTRAINT fk_novedad_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
    CONSTRAINT fk_novedad_atendida FOREIGN KEY (atendida_por) REFERENCES usuario (id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------- 4. Estados del servicio ----------
UPDATE servicio SET estado_servicio = 'Programado'
WHERE estado_servicio IS NULL OR estado_servicio NOT IN ('Programado','En curso','Realizado','Cancelado');
ALTER TABLE servicio
    MODIFY estado_servicio VARCHAR(50) NOT NULL DEFAULT 'Programado',
    ADD CONSTRAINT chk_servicio_estado CHECK (estado_servicio IN ('Programado','En curso','Realizado','Cancelado'));

-- ---------- 5. Reservas: cancelación, vencimiento y condiciones ----------
ALTER TABLE reserva
    ADD COLUMN cancelado_por INT NULL,
    ADD COLUMN cancelado_en DATETIME NULL,
    ADD COLUMN motivo_cancelacion VARCHAR(500) NULL,
    ADD COLUMN vence_en DATETIME NULL,
    ADD COLUMN condiciones_cancelacion TEXT NULL,
    ADD COLUMN condiciones_aceptadas_en DATETIME NULL,
    ADD KEY idx_reserva_vencimiento (estado_reserva, vence_en),
    ADD CONSTRAINT fk_reserva_cancelado_por FOREIGN KEY (cancelado_por) REFERENCES usuario (id_usuario);

-- ---------- 6. Política de cancelación por empresa ----------
CREATE TABLE politica_cancelacion (
    id_agencia                  INT          NOT NULL,
    horas_minimas_cancelacion   INT          NOT NULL DEFAULT 24,
    admite_devolucion           TINYINT(1)   NOT NULL DEFAULT 0,
    porcentaje_devolucion       DECIMAL(5,2) NULL,
    horas_vencimiento_pendiente INT          NOT NULL DEFAULT 24,
    texto_condiciones           TEXT         NOT NULL,
    vigente_desde               DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_por             INT          NULL,
    actualizado_en              DATETIME     NULL,
    PRIMARY KEY (id_agencia),
    CONSTRAINT fk_politica_agencia FOREIGN KEY (id_agencia) REFERENCES agencia (id_agencia),
    CONSTRAINT fk_politica_usuario FOREIGN KEY (actualizado_por) REFERENCES usuario (id_usuario),
    CONSTRAINT chk_politica_horas CHECK (horas_minimas_cancelacion BETWEEN 0 AND 720 AND horas_vencimiento_pendiente BETWEEN 1 AND 720),
    CONSTRAINT chk_politica_porcentaje CHECK (porcentaje_devolucion IS NULL OR porcentaje_devolucion BETWEEN 0 AND 100),
    CONSTRAINT chk_politica_devolucion CHECK (admite_devolucion = 1 OR porcentaje_devolucion IS NULL OR porcentaje_devolucion = 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------- 7. Devoluciones ----------
CREATE TABLE devolucion (
    id_devolucion  INT           NOT NULL AUTO_INCREMENT,
    id_pago        INT           NOT NULL,
    id_reserva     INT           NULL,
    monto          DECIMAL(10,2) NOT NULL,
    motivo         VARCHAR(500)  NOT NULL,
    estado         ENUM('Solicitada','Aprobada','Procesada','Rechazada') NOT NULL DEFAULT 'Solicitada',
    referencia     VARCHAR(100)  NULL,
    observaciones  VARCHAR(500)  NULL,
    solicitado_por INT           NULL,
    solicitado_en  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resuelto_por   INT           NULL,
    resuelto_en    DATETIME      NULL,
    procesado_por  INT           NULL,
    procesado_en   DATETIME      NULL,
    PRIMARY KEY (id_devolucion),
    KEY idx_devolucion_pago (id_pago),
    KEY idx_devolucion_reserva (id_reserva),
    CONSTRAINT fk_devolucion_pago FOREIGN KEY (id_pago) REFERENCES pago (id_pago),
    CONSTRAINT fk_devolucion_reserva FOREIGN KEY (id_reserva) REFERENCES reserva (id_reserva),
    CONSTRAINT fk_devolucion_solicitado FOREIGN KEY (solicitado_por) REFERENCES usuario (id_usuario),
    CONSTRAINT fk_devolucion_resuelto FOREIGN KEY (resuelto_por) REFERENCES usuario (id_usuario),
    CONSTRAINT fk_devolucion_procesado FOREIGN KEY (procesado_por) REFERENCES usuario (id_usuario),
    CONSTRAINT chk_devolucion_monto CHECK (monto > 0),
    CONSTRAINT chk_devolucion_procesada CHECK (estado <> 'Procesada' OR procesado_en IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

DELIMITER ;;
CREATE TRIGGER trg_devolucion_no_eliminar BEFORE DELETE ON devolucion FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Las devoluciones no se eliminan; se rechazan con un motivo';
END ;;
DELIMITER ;

-- ---------- 8 y 9. Operador y experiencia ----------
ALTER TABLE agencia
    ADD COLUMN rnt_numero VARCHAR(30) NULL,
    ADD COLUMN rnt_vigente_hasta DATE NULL;
ALTER TABLE experiencia
    ADD COLUMN punto_encuentro VARCHAR(255) NULL,
    ADD COLUMN incluye TEXT NULL,
    ADD COLUMN no_incluye TEXT NULL,
    ADD COLUMN restricciones TEXT NULL;

-- ---------- 10. Datos personales ----------
CREATE TABLE autorizacion_titular (
    id_autorizacion INT         NOT NULL AUTO_INCREMENT,
    id_usuario      INT         NULL,
    id_cliente      INT         NULL,
    tipo            ENUM('tratamiento_datos','terminos_uso','comunicaciones') NOT NULL,
    version         VARCHAR(30) NOT NULL,
    aceptada        TINYINT(1)  NOT NULL,
    canal           VARCHAR(30) NOT NULL,
    registrada_en   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revocada_en     DATETIME    NULL,
    PRIMARY KEY (id_autorizacion),
    KEY idx_autorizacion_usuario (id_usuario, tipo),
    CONSTRAINT fk_autorizacion_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
    CONSTRAINT fk_autorizacion_cliente FOREIGN KEY (id_cliente) REFERENCES cliente (id_cliente),
    CONSTRAINT chk_autorizacion_titular CHECK (id_usuario IS NOT NULL OR id_cliente IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE solicitud_titular (
    id_solicitud INT           NOT NULL AUTO_INCREMENT,
    id_usuario   INT           NOT NULL,
    tipo         ENUM('consulta','actualizacion','rectificacion','supresion','revocacion','reclamo') NOT NULL,
    descripcion  VARCHAR(2000) NOT NULL,
    estado       ENUM('Recibida','En trámite','Resuelta','Rechazada') NOT NULL DEFAULT 'Recibida',
    creada_en    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    respuesta    VARCHAR(2000) NULL,
    resuelta_por INT           NULL,
    resuelta_en  DATETIME      NULL,
    PRIMARY KEY (id_solicitud),
    KEY idx_solicitud_estado (estado),
    CONSTRAINT fk_solicitud_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
    CONSTRAINT fk_solicitud_resuelta FOREIGN KEY (resuelta_por) REFERENCES usuario (id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------- 11. Recuperación de contraseña ----------
CREATE TABLE token_recuperacion (
    id_token   INT      NOT NULL AUTO_INCREMENT,
    id_usuario INT      NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expira_en  DATETIME NOT NULL,
    usado_en   DATETIME NULL,
    creado_en  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_token),
    UNIQUE KEY uq_token_hash (token_hash),
    KEY idx_token_usuario (id_usuario),
    CONSTRAINT fk_token_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------- 12. Notificaciones ----------
CREATE TABLE notificacion (
    id_notificacion BIGINT       NOT NULL AUTO_INCREMENT,
    id_usuario      INT          NOT NULL,
    id_agencia      INT          NULL,
    tipo            VARCHAR(40)  NOT NULL,
    titulo          VARCHAR(150) NOT NULL,
    mensaje         VARCHAR(500) NOT NULL,
    entidad         VARCHAR(40)  NULL,
    id_entidad      INT          NULL,
    creada_en       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    leida_en        DATETIME     NULL,
    envio_correo    ENUM('No aplica','Pendiente','Enviado','Fallido') NOT NULL DEFAULT 'No aplica',
    PRIMARY KEY (id_notificacion),
    KEY idx_notificacion_usuario (id_usuario, leida_en),
    KEY idx_notificacion_evento (tipo, entidad, id_entidad),
    CONSTRAINT fk_notificacion_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
    CONSTRAINT fk_notificacion_agencia FOREIGN KEY (id_agencia) REFERENCES agencia (id_agencia)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------- Verificación posterior ----------
CALL migracion_verificar(@h_reserva <=> (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_reserva, id_cliente, id_disponibilidad, fecha_reserva, cantidad_personas, precio_unitario, total,
    estado_reserva, canal, IFNULL(creado_por,'∅'), IFNULL(observaciones,'∅')) ORDER BY id_reserva SEPARATOR '\n'), 256) FROM reserva), '004: cambió el contenido de reserva');
CALL migracion_verificar(@h_pago <=> (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_pago, fecha_pago, monto_pago, IFNULL(metodo_pago,'∅'), IFNULL(id_servicio,'∅'), IFNULL(id_reserva,'∅'),
    estado_pago, IFNULL(registrado_por,'∅')) ORDER BY id_pago SEPARATOR '\n'), 256) FROM pago), '004: cambió el contenido de pago');
CALL migracion_verificar(@h_usuario <=> (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_usuario, email, password_hash, rol, IFNULL(rol_empresa,'∅'), estado_usuario) ORDER BY id_usuario SEPARATOR '\n'), 256) FROM usuario),
    '004: cambió el contenido de usuario');
CALL migracion_verificar(@h_asig <=> (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_asignacion, IFNULL(id_servicio,'∅'), IFNULL(id_vehiculo,'∅'), IFNULL(id_conductor,'∅')) ORDER BY id_asignacion SEPARATOR '\n'), 256) FROM asignacion_servicio),
    '004: cambiaron los recursos de alguna asignación');
CALL migracion_verificar((SELECT COUNT(*) FROM asignacion_servicio) = @n_asig, '004: cambió el número de asignaciones');
CALL migracion_verificar((SELECT COUNT(*) FROM servicio WHERE estado_servicio NOT IN ('Programado','En curso','Realizado','Cancelado')) = 0, '004: quedó un servicio con estado no válido');
CALL migracion_verificar((SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN
    ('evento_auditoria','novedad_asignacion','politica_cancelacion','devolucion','autorizacion_titular','solicitud_titular','token_recuperacion','notificacion')) = 8,
    '004: no se crearon todas las tablas');

INSERT INTO schema_migracion (version, descripcion, aplicada_por)
VALUES ('004', 'Procesos de negocio: auditoría, estados, cancelaciones, vencimientos, políticas, devoluciones, operador, privacidad y notificaciones', CURRENT_USER());

SELECT estado_asignacion, COUNT(*) AS asignaciones FROM asignacion_servicio GROUP BY estado_asignacion;
SELECT estado_servicio, COUNT(*) AS servicios FROM servicio GROUP BY estado_servicio;
