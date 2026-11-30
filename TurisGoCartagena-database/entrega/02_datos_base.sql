-- =====================================================================
-- TurisGo Cartagena — 02_datos_base.sql
-- Catálogos que el sistema necesita para funcionar (sin datos personales):
--   · tipo_servicio      tipos de servicio de transporte
--   · origen_cliente     canales de captación de clientes
--   · schema_migracion   marca las migraciones 000–003 como aplicadas, porque
--                        01_esquema.sql ya contiene la estructura final
-- Ejecutar después de 01_esquema.sql.
-- =====================================================================

USE `turisgo_entrega_prueba`;

START TRANSACTION;

INSERT INTO tipo_servicio (id_tipo_servicio, nombre_servicio, descripcion, capacidad_minima, capacidad_maxima, tarifa_base, estado_servicio) VALUES
  (1, 'Rumba en Chiva',      'Tour nocturno en chiva',         10, 40, 150000.00, 'Activo'),
  (2, 'Traslado Aeropuerto', 'Servicio aeropuerto-hotel',       1, 10,  80000.00, 'Activo'),
  (3, 'Tour Islas',          'Tour a las Islas del Rosario',    2, 30, 250000.00, 'Activo'),
  (4, 'Van Privada',         'Servicio privado en van',         1, 15, 120000.00, 'Activo'),
  (5, 'Buseta Turística',    'Recorrido turístico en buseta',   5, 25, 180000.00, 'Activo');

INSERT INTO origen_cliente (id_origen_cliente, tipo_origen, descripcion) VALUES
  (1, 'Instagram',      'Cliente captado desde Instagram'),
  (2, 'Facebook',       'Cliente captado desde Facebook'),
  (3, 'Agencia',        'Cliente remitido por agencia aliada'),
  (4, 'Referido',       'Cliente referido por otro cliente'),
  (5, 'Pagina Web',     'Cliente captado desde la página web'),
  (6, 'Redes sociales', 'Clientes captados por Instagram, Facebook y TikTok');

INSERT INTO schema_migracion (version, descripcion, aplicada_por) VALUES
  ('000', 'Control de migraciones (incluida en 01_esquema.sql)', 'instalacion_entrega'),
  ('001', 'Tabla usuario con roles (incluida en 01_esquema.sql)', 'instalacion_entrega'),
  ('002', 'Pagos con historial inmodificable y anulación trazable (incluida en 01_esquema.sql)', 'instalacion_entrega'),
  ('003', 'Multiempresa: recursos por agencia, empleados, rol en la empresa y canal (incluida en 01_esquema.sql)', 'instalacion_entrega');

COMMIT;

SELECT 'tipo_servicio' AS tabla, COUNT(*) AS filas FROM tipo_servicio
UNION ALL SELECT 'origen_cliente', COUNT(*) FROM origen_cliente
UNION ALL SELECT 'schema_migracion', COUNT(*) FROM schema_migracion;
