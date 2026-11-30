-- =====================================================================
-- TurisGo Cartagena — 01_esquema.sql
-- Estructura completa SIN DATOS: 16 tablas, llaves primarias y foráneas,
-- índices, restricciones CHECK, 2 vistas, 2 triggers y 1 procedimiento.
--
-- Generado el 26-nov-2026 a partir de la estructura real de
-- sistema_turismo_cartagena (mysqldump --no-data, solo lectura).
-- Ajustes para instalación: sin sentencias DROP, sin DEFINER (los objetos
-- quedan a nombre del usuario que ejecuta el script) y sin contadores
-- AUTO_INCREMENT de la base original.
--
-- Ejecutar DESPUÉS de 00_crear_base.sql. Compatible con MySQL Workbench
-- (File > Open SQL Script > Execute) y con el cliente mysql.
-- El USE fija la base de entrega: este script nunca toca sistema_turismo_cartagena.
-- Si la base ya tiene tablas, falla en el primer CREATE TABLE sin borrar nada.
-- =====================================================================

USE `turisgo_entrega_prueba`;

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `agencia` (
  `id_agencia` int NOT NULL AUTO_INCREMENT,
  `nombre_agencia` varchar(100) NOT NULL,
  `nit` varchar(50) DEFAULT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `email` varchar(100) DEFAULT NULL,
  `direccion` varchar(150) DEFAULT NULL,
  `contacto_principal` varchar(100) DEFAULT NULL,
  `estado_agencia` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id_agencia`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `asignacion_servicio` (
  `id_asignacion` int NOT NULL AUTO_INCREMENT,
  `fecha_asignacion` date DEFAULT NULL,
  `hora_asignacion` time DEFAULT NULL,
  `id_servicio` int DEFAULT NULL,
  `id_vehiculo` int DEFAULT NULL,
  `id_conductor` int DEFAULT NULL,
  `observaciones_asignacion` text,
  PRIMARY KEY (`id_asignacion`),
  KEY `id_servicio` (`id_servicio`),
  KEY `id_vehiculo` (`id_vehiculo`),
  KEY `id_conductor` (`id_conductor`),
  CONSTRAINT `asignacion_servicio_ibfk_1` FOREIGN KEY (`id_servicio`) REFERENCES `servicio` (`id_servicio`),
  CONSTRAINT `asignacion_servicio_ibfk_2` FOREIGN KEY (`id_vehiculo`) REFERENCES `vehiculo` (`id_vehiculo`),
  CONSTRAINT `asignacion_servicio_ibfk_3` FOREIGN KEY (`id_conductor`) REFERENCES `conductor` (`id_conductor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `cliente` (
  `id_cliente` int NOT NULL AUTO_INCREMENT,
  `tipo_documento` varchar(20) DEFAULT NULL,
  `numero_documento` varchar(50) DEFAULT NULL,
  `nombres` varchar(100) NOT NULL,
  `apellidos` varchar(100) NOT NULL,
  `telefono` varchar(30) DEFAULT NULL,
  `email` varchar(100) DEFAULT NULL,
  `nacionalidad` varchar(50) DEFAULT NULL,
  `observaciones` text,
  `id_origen_cliente` int DEFAULT NULL,
  `id_agencia` int DEFAULT NULL,
  `id_vendedor` int DEFAULT NULL,
  PRIMARY KEY (`id_cliente`),
  KEY `id_origen_cliente` (`id_origen_cliente`),
  KEY `id_agencia` (`id_agencia`),
  KEY `id_vendedor` (`id_vendedor`),
  KEY `idx_cliente_documento` (`numero_documento`),
  CONSTRAINT `cliente_ibfk_1` FOREIGN KEY (`id_origen_cliente`) REFERENCES `origen_cliente` (`id_origen_cliente`),
  CONSTRAINT `cliente_ibfk_2` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`),
  CONSTRAINT `cliente_ibfk_3` FOREIGN KEY (`id_vendedor`) REFERENCES `vendedor` (`id_vendedor`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `conductor` (
  `id_conductor` int NOT NULL AUTO_INCREMENT,
  `id_agencia` int NOT NULL,
  `tipo_documento` varchar(20) DEFAULT NULL,
  `numero_documento` varchar(50) DEFAULT NULL,
  `nombres` varchar(100) DEFAULT NULL,
  `apellidos` varchar(100) DEFAULT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `numero_licencia` varchar(50) DEFAULT NULL,
  `categoria_licencia` varchar(10) DEFAULT NULL,
  `fecha_vencimiento_licencia` date DEFAULT NULL,
  `estado_conductor` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id_conductor`),
  UNIQUE KEY `unique_doc_conductor` (`numero_documento`),
  KEY `idx_conductor_agencia` (`id_agencia`),
  CONSTRAINT `fk_conductor_agencia` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `disponibilidad_experiencia` (
  `id_disponibilidad` int NOT NULL AUTO_INCREMENT,
  `id_experiencia` int NOT NULL,
  `fecha` date NOT NULL,
  `hora_inicio` time NOT NULL,
  `hora_fin` time DEFAULT NULL,
  `cupos_totales` int NOT NULL,
  `cupos_reservados` int NOT NULL DEFAULT '0',
  `estado_disponibilidad` varchar(20) NOT NULL DEFAULT 'Activa',
  `creado_en` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_disponibilidad`),
  UNIQUE KEY `uq_experiencia_horario` (`id_experiencia`,`fecha`,`hora_inicio`),
  CONSTRAINT `fk_disponibilidad_experiencia` FOREIGN KEY (`id_experiencia`) REFERENCES `experiencia` (`id_experiencia`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `empleado` (
  `id_empleado` int NOT NULL AUTO_INCREMENT,
  `id_agencia` int NOT NULL,
  `tipo_documento` varchar(20) DEFAULT NULL,
  `numero_documento` varchar(50) DEFAULT NULL,
  `nombres` varchar(100) NOT NULL,
  `apellidos` varchar(100) NOT NULL,
  `telefono` varchar(30) DEFAULT NULL,
  `email` varchar(100) DEFAULT NULL,
  `cargo` enum('Administrador','Vendedor','Coordinador','Conductor','Guía','Otro') NOT NULL,
  `tipo_vinculo` varchar(50) DEFAULT NULL,
  `comision_porcentaje` decimal(5,2) DEFAULT NULL,
  `fecha_vinculacion` date DEFAULT NULL,
  `estado_empleado` enum('Activo','Inactivo') NOT NULL DEFAULT 'Activo',
  `id_usuario` int DEFAULT NULL COMMENT 'Acceso al sistema (opcional)',
  `id_conductor` int DEFAULT NULL COMMENT 'Ficha de conductor (licencia), si el empleado conduce',
  `id_vendedor_origen` int DEFAULT NULL COMMENT 'Vendedor del que proviene (migración 003)',
  `creado_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_empleado`),
  UNIQUE KEY `uq_empleado_usuario` (`id_usuario`),
  UNIQUE KEY `uq_empleado_conductor` (`id_conductor`),
  UNIQUE KEY `uq_empleado_vendedor_origen` (`id_vendedor_origen`),
  UNIQUE KEY `uq_empleado_documento` (`id_agencia`,`numero_documento`),
  KEY `idx_empleado_agencia` (`id_agencia`),
  CONSTRAINT `fk_empleado_agencia` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_empleado_conductor` FOREIGN KEY (`id_conductor`) REFERENCES `conductor` (`id_conductor`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_empleado_usuario` FOREIGN KEY (`id_usuario`) REFERENCES `usuario` (`id_usuario`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_empleado_vendedor` FOREIGN KEY (`id_vendedor_origen`) REFERENCES `vendedor` (`id_vendedor`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_empleado_comision` CHECK (((`comision_porcentaje` is null) or ((`comision_porcentaje` >= 0) and (`comision_porcentaje` <= 100))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Trabajadores de cada empresa';
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `experiencia` (
  `id_experiencia` int NOT NULL AUTO_INCREMENT,
  `id_agencia` int NOT NULL,
  `nombre_experiencia` varchar(150) NOT NULL,
  `descripcion` text,
  `ubicacion` varchar(150) DEFAULT NULL,
  `duracion_horas` decimal(5,2) DEFAULT NULL,
  `precio_por_persona` decimal(10,2) NOT NULL DEFAULT '0.00',
  `capacidad_maxima` int DEFAULT NULL,
  `estado_experiencia` varchar(30) NOT NULL DEFAULT 'Activa',
  `imagen_url` varchar(500) DEFAULT NULL,
  `fecha_creacion` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id_experiencia`),
  KEY `fk_experiencia_agencia` (`id_agencia`),
  CONSTRAINT `fk_experiencia_agencia` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `origen_cliente` (
  `id_origen_cliente` int NOT NULL AUTO_INCREMENT,
  `tipo_origen` varchar(50) NOT NULL,
  `descripcion` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`id_origen_cliente`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pago` (
  `id_pago` int NOT NULL AUTO_INCREMENT,
  `fecha_pago` date NOT NULL,
  `monto_pago` decimal(10,2) NOT NULL,
  `metodo_pago` varchar(50) DEFAULT NULL,
  `referencia_pago` varchar(100) DEFAULT NULL,
  `observaciones_pago` text,
  `id_servicio` int DEFAULT NULL,
  `id_reserva` int DEFAULT NULL,
  `estado_pago` enum('Vigente','Anulado') NOT NULL DEFAULT 'Vigente',
  `registrado_por` int DEFAULT NULL,
  `registrado_en` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `anulado_por` int DEFAULT NULL,
  `anulado_en` datetime DEFAULT NULL,
  `motivo_anulacion` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id_pago`),
  KEY `id_servicio` (`id_servicio`),
  KEY `fk_pago_reserva_restrict` (`id_reserva`),
  KEY `fk_pago_registrado_por` (`registrado_por`),
  KEY `fk_pago_anulado_por` (`anulado_por`),
  CONSTRAINT `fk_pago_anulado_por` FOREIGN KEY (`anulado_por`) REFERENCES `usuario` (`id_usuario`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_pago_registrado_por` FOREIGN KEY (`registrado_por`) REFERENCES `usuario` (`id_usuario`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_pago_reserva_restrict` FOREIGN KEY (`id_reserva`) REFERENCES `reserva` (`id_reserva`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `pago_ibfk_1` FOREIGN KEY (`id_servicio`) REFERENCES `servicio` (`id_servicio`),
  CONSTRAINT `chk_pago_anulacion` CHECK ((((`estado_pago` = _utf8mb4'Vigente') and (`anulado_por` is null) and (`anulado_en` is null) and (`motivo_anulacion` is null)) or ((`estado_pago` = _utf8mb4'Anulado') and (`anulado_por` is not null) and (`anulado_en` is not null) and (char_length(trim(`motivo_anulacion`)) >= 10)))),
  CONSTRAINT `chk_pago_monto_positivo` CHECK ((`monto_pago` > 0)),
  CONSTRAINT `chk_pago_un_destino` CHECK (((`id_servicio` is null) <> (`id_reserva` is null)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_0900_ai_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50003 TRIGGER `trg_pago_proteger_historial` BEFORE UPDATE ON `pago` FOR EACH ROW BEGIN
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
END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_0900_ai_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
/*!50003 CREATE*/ /*!50003 TRIGGER `trg_pago_no_eliminar` BEFORE DELETE ON `pago` FOR EACH ROW BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Los pagos no se eliminan. Anule el pago indicando el motivo.';
END */;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `reserva` (
  `id_reserva` int NOT NULL AUTO_INCREMENT,
  `id_cliente` int NOT NULL,
  `id_disponibilidad` int NOT NULL,
  `fecha_reserva` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `cantidad_personas` int NOT NULL,
  `precio_unitario` decimal(10,2) NOT NULL,
  `total` decimal(12,2) NOT NULL,
  `estado_reserva` varchar(20) NOT NULL DEFAULT 'Pendiente',
  `canal` enum('Marketplace','WhatsApp','Llamada','Venta directa','Otro','No registrado') NOT NULL DEFAULT 'Marketplace',
  `creado_por` int DEFAULT NULL,
  `observaciones` text,
  PRIMARY KEY (`id_reserva`),
  KEY `fk_reserva_cliente` (`id_cliente`),
  KEY `fk_reserva_disponibilidad` (`id_disponibilidad`),
  KEY `idx_reserva_canal` (`canal`),
  KEY `fk_reserva_creado_por` (`creado_por`),
  CONSTRAINT `fk_reserva_cliente` FOREIGN KEY (`id_cliente`) REFERENCES `cliente` (`id_cliente`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_reserva_creado_por` FOREIGN KEY (`creado_por`) REFERENCES `usuario` (`id_usuario`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_reserva_disponibilidad` FOREIGN KEY (`id_disponibilidad`) REFERENCES `disponibilidad_experiencia` (`id_disponibilidad`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `schema_migracion` (
  `version` varchar(10) NOT NULL,
  `descripcion` varchar(200) NOT NULL,
  `aplicada_en` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `aplicada_por` varchar(100) NOT NULL,
  PRIMARY KEY (`version`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Registro de migraciones aplicadas. No editar a mano.';
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `servicio` (
  `id_servicio` int NOT NULL AUTO_INCREMENT,
  `fecha_servicio` date DEFAULT NULL,
  `hora_servicio` time DEFAULT NULL,
  `origen_ruta` varchar(100) DEFAULT NULL,
  `destino_ruta` varchar(100) DEFAULT NULL,
  `cantidad_pasajeros` int DEFAULT NULL,
  `valor_total` decimal(10,2) DEFAULT NULL,
  `estado_servicio` varchar(50) DEFAULT NULL,
  `observaciones` text,
  `id_cliente` int DEFAULT NULL,
  `id_tipo_servicio` int DEFAULT NULL,
  `id_agencia` int DEFAULT NULL,
  PRIMARY KEY (`id_servicio`),
  KEY `id_cliente` (`id_cliente`),
  KEY `id_tipo_servicio` (`id_tipo_servicio`),
  KEY `idx_servicio_fecha` (`fecha_servicio`),
  KEY `idx_servicio_estado` (`estado_servicio`),
  KEY `fk_servicio_agencia` (`id_agencia`),
  CONSTRAINT `fk_servicio_agencia` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`),
  CONSTRAINT `servicio_ibfk_1` FOREIGN KEY (`id_cliente`) REFERENCES `cliente` (`id_cliente`),
  CONSTRAINT `servicio_ibfk_2` FOREIGN KEY (`id_tipo_servicio`) REFERENCES `tipo_servicio` (`id_tipo_servicio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `tipo_servicio` (
  `id_tipo_servicio` int NOT NULL AUTO_INCREMENT,
  `nombre_servicio` varchar(100) NOT NULL,
  `descripcion` varchar(200) DEFAULT NULL,
  `capacidad_minima` int DEFAULT NULL,
  `capacidad_maxima` int DEFAULT NULL,
  `tarifa_base` decimal(10,2) DEFAULT NULL,
  `estado_servicio` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id_tipo_servicio`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `usuario` (
  `id_usuario` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `rol` enum('turista','empresa','admin') NOT NULL DEFAULT 'turista',
  `rol_empresa` enum('administrador','vendedor','coordinador','conductor') DEFAULT NULL,
  `id_cliente` int DEFAULT NULL,
  `id_agencia` int DEFAULT NULL,
  `estado_usuario` enum('Activo','Inactivo') NOT NULL DEFAULT 'Activo',
  `fecha_creacion` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `ultimo_acceso` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_usuario_email` (`email`),
  UNIQUE KEY `uq_usuario_cliente` (`id_cliente`),
  KEY `idx_usuario_rol` (`rol`),
  KEY `fk_usuario_agencia` (`id_agencia`),
  CONSTRAINT `fk_usuario_agencia` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_usuario_cliente` FOREIGN KEY (`id_cliente`) REFERENCES `cliente` (`id_cliente`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_usuario_agencia` CHECK ((((`rol` = _utf8mb4'empresa') and (`id_agencia` is not null)) or ((`rol` <> _utf8mb4'empresa') and (`id_agencia` is null)))),
  CONSTRAINT `chk_usuario_cliente` CHECK (((`rol` = _utf8mb4'turista') or (`id_cliente` is null))),
  CONSTRAINT `chk_usuario_rol_empresa` CHECK ((((`rol` = _utf8mb4'empresa') and (`rol_empresa` is not null)) or ((`rol` <> _utf8mb4'empresa') and (`rol_empresa` is null))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `vehiculo` (
  `id_vehiculo` int NOT NULL AUTO_INCREMENT,
  `id_agencia` int NOT NULL,
  `placa` varchar(20) DEFAULT NULL,
  `tipo_vehiculo` varchar(50) DEFAULT NULL,
  `marca` varchar(50) DEFAULT NULL,
  `modelo` varchar(50) DEFAULT NULL,
  `capacidad_pasajeros` int DEFAULT NULL,
  `color` varchar(30) DEFAULT NULL,
  `anio` int DEFAULT NULL,
  `estado_vehiculo` varchar(50) DEFAULT NULL,
  `disponibilidad` varchar(30) DEFAULT 'Disponible',
  PRIMARY KEY (`id_vehiculo`),
  UNIQUE KEY `placa` (`placa`),
  KEY `idx_vehiculo_agencia` (`id_agencia`),
  CONSTRAINT `fk_vehiculo_agencia` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `vendedor` (
  `id_vendedor` int NOT NULL AUTO_INCREMENT,
  `id_agencia` int NOT NULL,
  `nombres` varchar(100) NOT NULL,
  `apellidos` varchar(100) NOT NULL,
  `telefono` varchar(20) DEFAULT NULL,
  `email` varchar(100) DEFAULT NULL,
  `tipo_vinculo` varchar(50) DEFAULT NULL,
  `comision_porcentaje` decimal(5,2) DEFAULT NULL,
  `estado_vendedor` varchar(50) DEFAULT NULL,
  PRIMARY KEY (`id_vendedor`),
  KEY `idx_vendedor_agencia` (`id_agencia`),
  CONSTRAINT `fk_vendedor_agencia` FOREIGN KEY (`id_agencia`) REFERENCES `agencia` (`id_agencia`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `vista_saldo_servicios` AS SELECT 
 1 AS `id_servicio`,
 1 AS `Cliente`,
 1 AS `Valor_Total`,
 1 AS `Total_Pagado`,
 1 AS `Saldo_Pendiente`*/;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
/*!50503 SET character_set_client = utf8mb4 */;
/*!50001 CREATE VIEW `vista_servicios_clientes` AS SELECT 
 1 AS `id_servicio`,
 1 AS `Cliente`,
 1 AS `Tipo_Servicio`,
 1 AS `Fecha`,
 1 AS `Origen`,
 1 AS `Destino`,
 1 AS `Pasajeros`,
 1 AS `Valor_Total`,
 1 AS `Estado`*/;
SET character_set_client = @saved_cs_client;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8mb4 */ ;
/*!50003 SET character_set_results = utf8mb4 */ ;
/*!50003 SET collation_connection  = utf8mb4_0900_ai_ci */ ;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION' */ ;
DELIMITER ;;
CREATE PROCEDURE `migracion_verificar`(IN p_condicion BOOLEAN, IN p_mensaje VARCHAR(255))
    COMMENT 'Detiene la migración con un error si la condición no se cumple'
BEGIN
    IF p_condicion IS NULL OR NOT p_condicion THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = p_mensaje;
    END IF;
END ;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE OR REPLACE ALGORITHM=UNDEFINED */

/*!50001 VIEW `vista_saldo_servicios` AS select `s`.`id_servicio` AS `id_servicio`,concat(`c`.`nombres`,' ',`c`.`apellidos`) AS `Cliente`,`s`.`valor_total` AS `Valor_Total`,coalesce(sum(`p`.`monto_pago`),0) AS `Total_Pagado`,(`s`.`valor_total` - coalesce(sum(`p`.`monto_pago`),0)) AS `Saldo_Pendiente` from ((`servicio` `s` join `cliente` `c` on((`s`.`id_cliente` = `c`.`id_cliente`))) left join `pago` `p` on(((`s`.`id_servicio` = `p`.`id_servicio`) and (`p`.`estado_pago` = 'Vigente')))) group by `s`.`id_servicio`,`c`.`nombres`,`c`.`apellidos`,`s`.`valor_total` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_0900_ai_ci */;
/*!50001 CREATE OR REPLACE ALGORITHM=UNDEFINED */

/*!50001 VIEW `vista_servicios_clientes` AS select `s`.`id_servicio` AS `id_servicio`,concat(`c`.`nombres`,' ',`c`.`apellidos`) AS `Cliente`,`ts`.`nombre_servicio` AS `Tipo_Servicio`,`s`.`fecha_servicio` AS `Fecha`,`s`.`origen_ruta` AS `Origen`,`s`.`destino_ruta` AS `Destino`,`s`.`cantidad_pasajeros` AS `Pasajeros`,`s`.`valor_total` AS `Valor_Total`,`s`.`estado_servicio` AS `Estado` from ((`servicio` `s` join `cliente` `c` on((`s`.`id_cliente` = `c`.`id_cliente`))) join `tipo_servicio` `ts` on((`s`.`id_tipo_servicio` = `ts`.`id_tipo_servicio`))) */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

