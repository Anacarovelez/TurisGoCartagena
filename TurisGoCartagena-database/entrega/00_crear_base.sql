-- =====================================================================
-- TurisGo Cartagena — 00_crear_base.sql
-- Crea la BASE DE ENTREGA vacía: turisgo_entrega_prueba
--
-- Esta base es distinta de la base real del proyecto (sistema_turismo_cartagena).
-- Los scripts 01, 02 y 03 hacen USE turisgo_entrega_prueba, así que nunca
-- escriben en la base real aunque esté seleccionada en MySQL Workbench.
--
-- Orden de instalación: 00 → 01 → 02 → 03. Después, 04 para verificar.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `turisgo_entrega_prueba`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE `turisgo_entrega_prueba`;

SELECT DATABASE() AS base_creada, @@version AS version_mysql;
