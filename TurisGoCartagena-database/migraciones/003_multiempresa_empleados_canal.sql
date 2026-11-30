-- =====================================================================
-- MIGRACIÓN 003 — Multiempresa: recursos por agencia, empleados, rol en la
--                 empresa y origen de las reservas
-- Proyecto: TurisGo Cartagena · Base: sistema_turismo_cartagena (MySQL 9.6)
-- Requiere: 002
-- ---------------------------------------------------------------------
-- DECISIONES APROBADAS (2026-11-24)
--   - Se conserva la tabla agencia como empresa (tenant).
--   - Vehículos, conductores y vendedores actuales pasan a la agencia 1.
--   - Los vendedores se convierten en empleados con cargo "Vendedor".
--
-- QUÉ HACE
--   1. vehiculo, conductor, vendedor: columna id_agencia (obligatoria, FK a
--      agencia). Las filas existentes quedan en la agencia 1 dentro del mismo
--      ALTER; después se quita el valor por defecto para que los registros
--      nuevos tengan que indicar su agencia.
--   2. usuario: columna rol_empresa (administrador | vendedor | coordinador |
--      conductor), obligatoria para rol 'empresa' y vacía para los demás.
--      Los usuarios empresa existentes pasan a 'administrador'.
--   3. Tabla nueva empleado (trabajadores de cada empresa, con acceso
--      opcional al sistema mediante id_usuario). Los 5 vendedores se copian
--      como empleados "Vendedor" (id_vendedor_origen conserva el vínculo).
--      La tabla vendedor NO se borra: cliente.id_vendedor sigue apuntando a ella.
--   4. reserva: canal (Marketplace | WhatsApp | Llamada | Venta directa | Otro |
--      No registrado) y creado_por (usuario). Las 2 reservas existentes quedan
--      con canal 'No registrado' y creado_por vacío: no se inventa su origen.
--
-- TABLAS AFECTADAS
--   vehiculo, conductor, vendedor, usuario, reserva (estructura; los valores
--   existentes no cambian) · empleado (nueva)
--
-- REVERSIÓN: 003_multiempresa_empleados_canal.revertir.sql
-- ANTES DE EJECUTAR: npm run respaldo-bd -> VÁLIDO
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. VERIFICACIÓN PREVIA
-- ---------------------------------------------------------------------
CALL migracion_verificar((SELECT COUNT(*) FROM schema_migracion WHERE version = '002') = 1,
    '003 cancelada: falta aplicar la migración 002');
CALL migracion_verificar((SELECT COUNT(*) FROM schema_migracion WHERE version = '003') = 0,
    '003 cancelada: esta migración ya fue aplicada');
CALL migracion_verificar((SELECT COUNT(*) FROM agencia WHERE id_agencia = 1) = 1,
    '003 cancelada: no existe la agencia 1, destino de los recursos actuales');
CALL migracion_verificar((SELECT COUNT(*) FROM information_schema.columns
      WHERE table_schema = DATABASE() AND column_name = 'id_agencia'
        AND table_name IN ('vehiculo', 'conductor', 'vendedor')) = 0,
    '003 cancelada: alguna de las tablas ya tiene id_agencia (estado inconsistente)');
CALL migracion_verificar((SELECT COUNT(*) FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = 'empleado') = 0,
    '003 cancelada: la tabla empleado ya existe');

-- Foto de los datos ANTES (columnas existentes de cada tabla afectada)
SET SESSION group_concat_max_len = 4194304;
SET @h_vehiculo = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_vehiculo, IFNULL(placa,'∅'), IFNULL(tipo_vehiculo,'∅'), IFNULL(marca,'∅'),
    IFNULL(modelo,'∅'), IFNULL(capacidad_pasajeros,'∅'), IFNULL(color,'∅'), IFNULL(anio,'∅'), IFNULL(estado_vehiculo,'∅'),
    IFNULL(disponibilidad,'∅')) ORDER BY id_vehiculo SEPARATOR '\n'), 256) FROM vehiculo);
SET @h_conductor = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_conductor, IFNULL(tipo_documento,'∅'), IFNULL(numero_documento,'∅'),
    IFNULL(nombres,'∅'), IFNULL(apellidos,'∅'), IFNULL(telefono,'∅'), IFNULL(numero_licencia,'∅'), IFNULL(categoria_licencia,'∅'),
    IFNULL(fecha_vencimiento_licencia,'∅'), IFNULL(estado_conductor,'∅')) ORDER BY id_conductor SEPARATOR '\n'), 256) FROM conductor);
SET @h_vendedor = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_vendedor, nombres, apellidos, IFNULL(telefono,'∅'), IFNULL(email,'∅'),
    IFNULL(tipo_vinculo,'∅'), IFNULL(comision_porcentaje,'∅'), IFNULL(estado_vendedor,'∅')) ORDER BY id_vendedor SEPARATOR '\n'), 256) FROM vendedor);
SET @h_usuario = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_usuario, nombre, email, password_hash, rol, IFNULL(id_cliente,'∅'),
    IFNULL(id_agencia,'∅'), estado_usuario) ORDER BY id_usuario SEPARATOR '\n'), 256) FROM usuario);
SET @h_reserva = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_reserva, id_cliente, id_disponibilidad, fecha_reserva, cantidad_personas,
    precio_unitario, total, estado_reserva, IFNULL(observaciones,'∅')) ORDER BY id_reserva SEPARATOR '\n'), 256) FROM reserva);
SET @n_vendedores = (SELECT COUNT(*) FROM vendedor);

SELECT (SELECT COUNT(*) FROM vehiculo) AS vehiculos, (SELECT COUNT(*) FROM conductor) AS conductores,
       @n_vendedores AS vendedores, (SELECT COUNT(*) FROM usuario) AS usuarios, (SELECT COUNT(*) FROM reserva) AS reservas;

-- ---------------------------------------------------------------------
-- 2. RECURSOS POR AGENCIA (un ALTER atómico por tabla; existentes -> agencia 1)
-- ---------------------------------------------------------------------
ALTER TABLE vehiculo
    ADD COLUMN id_agencia INT NOT NULL DEFAULT 1 AFTER id_vehiculo,
    ADD KEY idx_vehiculo_agencia (id_agencia),
    ADD CONSTRAINT fk_vehiculo_agencia FOREIGN KEY (id_agencia)
        REFERENCES agencia (id_agencia) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE vehiculo ALTER COLUMN id_agencia DROP DEFAULT;

ALTER TABLE conductor
    ADD COLUMN id_agencia INT NOT NULL DEFAULT 1 AFTER id_conductor,
    ADD KEY idx_conductor_agencia (id_agencia),
    ADD CONSTRAINT fk_conductor_agencia FOREIGN KEY (id_agencia)
        REFERENCES agencia (id_agencia) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE conductor ALTER COLUMN id_agencia DROP DEFAULT;

ALTER TABLE vendedor
    ADD COLUMN id_agencia INT NOT NULL DEFAULT 1 AFTER id_vendedor,
    ADD KEY idx_vendedor_agencia (id_agencia),
    ADD CONSTRAINT fk_vendedor_agencia FOREIGN KEY (id_agencia)
        REFERENCES agencia (id_agencia) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE vendedor ALTER COLUMN id_agencia DROP DEFAULT;

-- ---------------------------------------------------------------------
-- 3. ROL DENTRO DE LA EMPRESA
-- ---------------------------------------------------------------------
ALTER TABLE usuario
    ADD COLUMN rol_empresa ENUM('administrador','vendedor','coordinador','conductor') NULL AFTER rol;

UPDATE usuario SET rol_empresa = 'administrador' WHERE rol = 'empresa' AND rol_empresa IS NULL;

ALTER TABLE usuario
    ADD CONSTRAINT chk_usuario_rol_empresa CHECK (
        (rol = 'empresa' AND rol_empresa IS NOT NULL) OR (rol <> 'empresa' AND rol_empresa IS NULL)
    );

-- ---------------------------------------------------------------------
-- 4. EMPLEADOS
-- ---------------------------------------------------------------------
CREATE TABLE empleado (
    id_empleado         INT NOT NULL AUTO_INCREMENT,
    id_agencia          INT NOT NULL,
    tipo_documento      VARCHAR(20)  NULL,
    numero_documento    VARCHAR(50)  NULL,
    nombres             VARCHAR(100) NOT NULL,
    apellidos           VARCHAR(100) NOT NULL,
    telefono            VARCHAR(30)  NULL,
    email               VARCHAR(100) NULL,
    cargo               ENUM('Administrador','Vendedor','Coordinador','Conductor','Guía','Otro') NOT NULL,
    tipo_vinculo        VARCHAR(50)  NULL,
    comision_porcentaje DECIMAL(5,2) NULL,
    fecha_vinculacion   DATE         NULL,
    estado_empleado     ENUM('Activo','Inactivo') NOT NULL DEFAULT 'Activo',
    id_usuario          INT NULL COMMENT 'Acceso al sistema (opcional)',
    id_conductor        INT NULL COMMENT 'Ficha de conductor (licencia), si el empleado conduce',
    id_vendedor_origen  INT NULL COMMENT 'Vendedor del que proviene (migración 003)',
    creado_en           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id_empleado),
    UNIQUE KEY uq_empleado_usuario (id_usuario),
    UNIQUE KEY uq_empleado_conductor (id_conductor),
    UNIQUE KEY uq_empleado_vendedor_origen (id_vendedor_origen),
    UNIQUE KEY uq_empleado_documento (id_agencia, numero_documento),
    KEY idx_empleado_agencia (id_agencia),
    CONSTRAINT fk_empleado_agencia   FOREIGN KEY (id_agencia)   REFERENCES agencia (id_agencia)   ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_empleado_usuario   FOREIGN KEY (id_usuario)   REFERENCES usuario (id_usuario)   ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_empleado_conductor FOREIGN KEY (id_conductor) REFERENCES conductor (id_conductor) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_empleado_vendedor  FOREIGN KEY (id_vendedor_origen) REFERENCES vendedor (id_vendedor) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT chk_empleado_comision CHECK (comision_porcentaje IS NULL OR (comision_porcentaje >= 0 AND comision_porcentaje <= 100))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  COMMENT='Trabajadores de cada empresa';

INSERT INTO empleado (id_agencia, nombres, apellidos, telefono, email, cargo, tipo_vinculo,
                      comision_porcentaje, estado_empleado, id_vendedor_origen)
SELECT v.id_agencia, v.nombres, v.apellidos, v.telefono, v.email, 'Vendedor', v.tipo_vinculo,
       v.comision_porcentaje, IF(v.estado_vendedor = 'Activo', 'Activo', 'Inactivo'), v.id_vendedor
FROM vendedor v
ORDER BY v.id_vendedor;

-- ---------------------------------------------------------------------
-- 5. ORIGEN DE LAS RESERVAS
-- ---------------------------------------------------------------------
ALTER TABLE reserva
    ADD COLUMN canal ENUM('Marketplace','WhatsApp','Llamada','Venta directa','Otro','No registrado')
        NOT NULL DEFAULT 'No registrado' AFTER estado_reserva,
    ADD COLUMN creado_por INT NULL AFTER canal,
    ADD KEY idx_reserva_canal (canal),
    ADD CONSTRAINT fk_reserva_creado_por FOREIGN KEY (creado_por)
        REFERENCES usuario (id_usuario) ON DELETE RESTRICT ON UPDATE RESTRICT;
-- Las reservas nuevas deben declarar su canal (la API lo envía siempre)
ALTER TABLE reserva ALTER COLUMN canal SET DEFAULT 'Marketplace';

-- ---------------------------------------------------------------------
-- 6. VERIFICACIÓN POSTERIOR
-- ---------------------------------------------------------------------
CALL migracion_verificar(@h_vehiculo = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_vehiculo, IFNULL(placa,'∅'), IFNULL(tipo_vehiculo,'∅'),
    IFNULL(marca,'∅'), IFNULL(modelo,'∅'), IFNULL(capacidad_pasajeros,'∅'), IFNULL(color,'∅'), IFNULL(anio,'∅'), IFNULL(estado_vehiculo,'∅'),
    IFNULL(disponibilidad,'∅')) ORDER BY id_vehiculo SEPARATOR '\n'), 256) FROM vehiculo), '003: cambió el contenido de vehiculo');
CALL migracion_verificar(@h_conductor = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_conductor, IFNULL(tipo_documento,'∅'),
    IFNULL(numero_documento,'∅'), IFNULL(nombres,'∅'), IFNULL(apellidos,'∅'), IFNULL(telefono,'∅'), IFNULL(numero_licencia,'∅'),
    IFNULL(categoria_licencia,'∅'), IFNULL(fecha_vencimiento_licencia,'∅'), IFNULL(estado_conductor,'∅')) ORDER BY id_conductor SEPARATOR '\n'), 256)
    FROM conductor), '003: cambió el contenido de conductor');
CALL migracion_verificar(@h_vendedor = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_vendedor, nombres, apellidos, IFNULL(telefono,'∅'),
    IFNULL(email,'∅'), IFNULL(tipo_vinculo,'∅'), IFNULL(comision_porcentaje,'∅'), IFNULL(estado_vendedor,'∅')) ORDER BY id_vendedor SEPARATOR '\n'), 256)
    FROM vendedor), '003: cambió el contenido de vendedor');
CALL migracion_verificar(@h_usuario = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_usuario, nombre, email, password_hash, rol,
    IFNULL(id_cliente,'∅'), IFNULL(id_agencia,'∅'), estado_usuario) ORDER BY id_usuario SEPARATOR '\n'), 256) FROM usuario),
    '003: cambió el contenido de usuario');
CALL migracion_verificar(@h_reserva = (SELECT SHA2(GROUP_CONCAT(CONCAT_WS('|', id_reserva, id_cliente, id_disponibilidad, fecha_reserva,
    cantidad_personas, precio_unitario, total, estado_reserva, IFNULL(observaciones,'∅')) ORDER BY id_reserva SEPARATOR '\n'), 256) FROM reserva),
    '003: cambió el contenido de reserva');
CALL migracion_verificar(
    (SELECT COUNT(*) FROM vehiculo WHERE id_agencia <> 1) + (SELECT COUNT(*) FROM conductor WHERE id_agencia <> 1)
    + (SELECT COUNT(*) FROM vendedor WHERE id_agencia <> 1) = 0,
    '003: algún recurso existente no quedó en la agencia 1');
CALL migracion_verificar((SELECT COUNT(*) FROM empleado WHERE cargo = 'Vendedor' AND id_vendedor_origen IS NOT NULL) = @n_vendedores,
    '003: no se copiaron todos los vendedores como empleados');
CALL migracion_verificar((SELECT COUNT(*) FROM reserva WHERE canal <> 'No registrado' OR creado_por IS NOT NULL) = 0,
    '003: las reservas existentes debían quedar con canal No registrado y sin creador');

INSERT INTO schema_migracion (version, descripcion, aplicada_por)
VALUES ('003', 'Multiempresa: recursos por agencia, empleados, rol en la empresa y canal de reservas', CURRENT_USER());

SELECT 'vehiculo' AS tabla, id_agencia, COUNT(*) AS filas FROM vehiculo GROUP BY id_agencia
UNION ALL SELECT 'conductor', id_agencia, COUNT(*) FROM conductor GROUP BY id_agencia
UNION ALL SELECT 'vendedor', id_agencia, COUNT(*) FROM vendedor GROUP BY id_agencia
UNION ALL SELECT 'empleado', id_agencia, COUNT(*) FROM empleado GROUP BY id_agencia;
SELECT canal, COUNT(*) AS reservas FROM reserva GROUP BY canal;
SELECT rol, rol_empresa, COUNT(*) AS usuarios FROM usuario GROUP BY rol, rol_empresa;
