-- =====================================================================
-- TurisGo Cartagena - Tercera entrega ISIS
-- Parte 1: Tabla `usuario` para login con roles (turista, empresa, admin)
-- Base de datos: sistema_turismo_cartagena (MySQL 9.6)
-- =====================================================================
--
-- Cada rol se enlaza con una tabla de negocio distinta:
--   turista -> id_cliente (opcional; necesario para reservar, ya que
--              reserva.id_cliente es NOT NULL)
--   empresa -> id_agencia (obligatorio; gestiona solo su agencia)
--   admin   -> sin enlace (control total de la plataforma)
--
-- La contraseña NUNCA se guarda en texto plano: password_hash almacena
-- el hash bcrypt generado por el backend (Parte 2).
--
-- Las llaves foráneas usan RESTRICT porque MySQL no permite CASCADE en
-- columnas usadas por restricciones CHECK.
-- =====================================================================

USE sistema_turismo_cartagena;

CREATE TABLE IF NOT EXISTS `usuario` (
  `id_usuario`      INT NOT NULL AUTO_INCREMENT,
  `nombre`          VARCHAR(100) NOT NULL,
  `email`           VARCHAR(100) NOT NULL,
  `password_hash`   VARCHAR(255) NOT NULL,
  `rol`             ENUM('turista','empresa','admin') NOT NULL DEFAULT 'turista',
  `id_cliente`      INT NULL,
  `id_agencia`      INT NULL,
  `estado_usuario`  ENUM('Activo','Inactivo') NOT NULL DEFAULT 'Activo',
  `fecha_creacion`  TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  `ultimo_acceso`   TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id_usuario`),
  UNIQUE KEY `uq_usuario_email` (`email`),
  UNIQUE KEY `uq_usuario_cliente` (`id_cliente`),
  KEY `idx_usuario_rol` (`rol`),
  KEY `fk_usuario_agencia` (`id_agencia`),
  CONSTRAINT `fk_usuario_cliente` FOREIGN KEY (`id_cliente`)
    REFERENCES `cliente` (`id_cliente`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_usuario_agencia` FOREIGN KEY (`id_agencia`)
    REFERENCES `agencia` (`id_agencia`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  -- empresa debe tener agencia; los demás roles no
  CONSTRAINT `chk_usuario_agencia` CHECK (
    (`rol` = 'empresa' AND `id_agencia` IS NOT NULL) OR
    (`rol` <> 'empresa' AND `id_agencia` IS NULL)
  ),
  -- solo un turista puede estar enlazado a un cliente
  CONSTRAINT `chk_usuario_cliente` CHECK (
    `rol` = 'turista' OR `id_cliente` IS NULL
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- Verificación (opcional)
-- ---------------------------------------------------------------------
-- DESCRIBE usuario;
--
-- Debe FALLAR con error 3819 (empresa sin agencia):
-- INSERT INTO usuario (nombre, email, password_hash, rol)
-- VALUES ('Prueba', 'prueba@test.com', 'x', 'empresa');
