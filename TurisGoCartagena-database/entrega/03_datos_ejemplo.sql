-- =====================================================================
-- TurisGo Cartagena — 03_datos_ejemplo.sql
-- DATOS FICTICIOS para la base de entrega (turisgo_entrega_prueba).
-- Ninguna persona, empresa, NIT, documento, placa ni correo es real
-- (los correos usan el dominio reservado example.com).
--
-- Los horarios y servicios se crean con fechas RELATIVAS a hoy (CURDATE()),
-- así siempre hay horarios futuros reservables, se instale el día que se instale.
--
-- Contraseña de TODAS las cuentas de ejemplo: TurisGoDemo2026
-- (pública y solo para esta base de demostración; nunca en producción).
--
-- Cuentas (una por perfil):
--   admin.demo@example.com        Administrador de plataforma
--   empresa1.demo@example.com     Administrador de empresa  (Caribe Experiencias Demo)
--   vendedor.demo@example.com     Vendedor                  (Caribe Experiencias Demo)
--   coordinador.demo@example.com  Coordinador               (Caribe Experiencias Demo)
--   conductor.demo@example.com    Conductor                 (Caribe Experiencias Demo)
--   empresa2.demo@example.com     Administrador de empresa  (Bahía Azul Tours Demo)
--   turista.demo@example.com      Turista
--
-- Ejecutar después de 02_datos_base.sql. Si la base ya tiene datos, falla
-- en el primer INSERT (llave primaria duplicada) sin modificar nada.
-- =====================================================================

USE `turisgo_entrega_prueba`;

START TRANSACTION;

-- Empresas operadoras
INSERT INTO agencia (id_agencia, nombre_agencia, nit, telefono, email, direccion, contacto_principal, estado_agencia) VALUES
  (1, 'Caribe Experiencias Demo', '900000001-1', '6050000001', 'contacto@caribe-demo.example.com', 'Centro Histórico, Cartagena', 'Laura Pérez (ficticia)', 'Activa'),
  (2, 'Bahía Azul Tours Demo',    '900000002-2', '6050000002', 'info@bahia-demo.example.com',      'Bocagrande, Cartagena',      'Mario Rojas (ficticio)', 'Activa');

-- Clientes (el 1 es el perfil del turista del Marketplace; 2-3 de la empresa 1; 4 de la empresa 2)
INSERT INTO cliente (id_cliente, tipo_documento, numero_documento, nombres, apellidos, telefono, email, nacionalidad, observaciones, id_origen_cliente, id_agencia, id_vendedor) VALUES
  (1, NULL, NULL,        'Valentina', 'Ruiz Demo',     '3000000001', 'turista.demo@example.com', 'Colombiana', 'Registrado desde la plataforma web (dato ficticio)', 5, NULL, NULL),
  (2, 'CC', 'DEMO-1002', 'Andrés',    'Gómez Demo',    '3000000002', 'andres.demo@example.com',  'Colombiana', 'Cliente de ejemplo (dato ficticio)', 4, 1, NULL),
  (3, 'CE', 'DEMO-1003', 'Sofía',     'Martínez Demo', '3000000003', 'sofia.demo@example.com',   'Mexicana',   'Cliente de ejemplo (dato ficticio)', 1, 1, NULL),
  (4, 'CC', 'DEMO-2001', 'Camila',    'Torres Demo',   '3000000004', 'camila.demo@example.com',  'Colombiana', 'Cliente de ejemplo (dato ficticio)', 3, 2, NULL);

-- Cuentas (contraseña: TurisGoDemo2026, cifrada con bcrypt)
INSERT INTO usuario (id_usuario, nombre, email, password_hash, rol, rol_empresa, id_cliente, id_agencia, estado_usuario) VALUES
  (1, 'Administración TurisGo (demo)', 'admin.demo@example.com',       '$2b$10$GAnZs7hKDO4LCZMgmRWExuDuJKCmSSZ5XeOCSTVOu02mgx7YzHWy2', 'admin',   NULL,            NULL, NULL, 'Activo'),
  (2, 'Laura Pérez Demo',              'empresa1.demo@example.com',    '$2b$10$GAnZs7hKDO4LCZMgmRWExuDuJKCmSSZ5XeOCSTVOu02mgx7YzHWy2', 'empresa', 'administrador', NULL, 1,    'Activo'),
  (3, 'Carlos Vega Demo',              'vendedor.demo@example.com',    '$2b$10$GAnZs7hKDO4LCZMgmRWExuDuJKCmSSZ5XeOCSTVOu02mgx7YzHWy2', 'empresa', 'vendedor',      NULL, 1,    'Activo'),
  (4, 'Diana Ortiz Demo',              'coordinador.demo@example.com', '$2b$10$GAnZs7hKDO4LCZMgmRWExuDuJKCmSSZ5XeOCSTVOu02mgx7YzHWy2', 'empresa', 'coordinador',   NULL, 1,    'Activo'),
  (5, 'Julián Herrera Demo',           'conductor.demo@example.com',   '$2b$10$GAnZs7hKDO4LCZMgmRWExuDuJKCmSSZ5XeOCSTVOu02mgx7YzHWy2', 'empresa', 'conductor',     NULL, 1,    'Activo'),
  (6, 'Mario Rojas Demo',              'empresa2.demo@example.com',    '$2b$10$GAnZs7hKDO4LCZMgmRWExuDuJKCmSSZ5XeOCSTVOu02mgx7YzHWy2', 'empresa', 'administrador', NULL, 2,    'Activo'),
  (7, 'Valentina Ruiz Demo',           'turista.demo@example.com',     '$2b$10$GAnZs7hKDO4LCZMgmRWExuDuJKCmSSZ5XeOCSTVOu02mgx7YzHWy2', 'turista', NULL,            1,    NULL, 'Activo');

-- Flota
INSERT INTO conductor (id_conductor, id_agencia, tipo_documento, numero_documento, nombres, apellidos, telefono, numero_licencia, categoria_licencia, fecha_vencimiento_licencia, estado_conductor) VALUES
  (1, 1, 'CC', 'DEMO-C01', 'Julián', 'Herrera Demo', '3010000001', 'LIC-DEMO-01', 'C2', '2028-12-31', 'Activo'),
  (2, 1, 'CC', 'DEMO-C02', 'Pedro',  'Castro Demo',  '3010000002', 'LIC-DEMO-02', 'C2', '2029-06-30', 'Activo'),
  (3, 2, 'CC', 'DEMO-C03', 'Rafael', 'Díaz Demo',    '3010000003', 'LIC-DEMO-03', 'C3', '2028-03-31', 'Activo');

INSERT INTO vehiculo (id_vehiculo, id_agencia, placa, tipo_vehiculo, marca, modelo, capacidad_pasajeros, color, anio, estado_vehiculo, disponibilidad) VALUES
  (1, 1, 'DEM101', 'Van',        'Toyota',    'Hiace',  12, 'Blanco', 2022, 'Activo', 'Disponible'),
  (2, 1, 'DEM102', 'Buseta',     'Chevrolet', 'NPR',    25, 'Azul',   2021, 'Activo', 'Disponible'),
  (3, 1, 'DEM103', 'Automóvil',  'Renault',   'Duster',  4, 'Gris',   2023, 'Activo', 'Disponible'),
  (4, 2, 'DEM201', 'Van',        'Hyundai',   'H1',     15, 'Blanco', 2022, 'Activo', 'Disponible');

-- Equipo de cada empresa (vinculado a las cuentas; el conductor, además, a su ficha de conductor)
INSERT INTO empleado (id_empleado, id_agencia, tipo_documento, numero_documento, nombres, apellidos, telefono, email, cargo, tipo_vinculo, comision_porcentaje, fecha_vinculacion, estado_empleado, id_usuario, id_conductor) VALUES
  (1, 1, 'CC', 'DEMO-E01', 'Laura',  'Pérez Demo',   '3020000001', 'empresa1.demo@example.com',    'Administrador', 'Interno', NULL, '2026-01-15', 'Activo', 2, NULL),
  (2, 1, 'CC', 'DEMO-E02', 'Carlos', 'Vega Demo',    '3020000002', 'vendedor.demo@example.com',    'Vendedor',      'Interno', 5.00, '2026-02-01', 'Activo', 3, NULL),
  (3, 1, 'CC', 'DEMO-E03', 'Diana',  'Ortiz Demo',   '3020000003', 'coordinador.demo@example.com', 'Coordinador',   'Interno', NULL, '2026-02-01', 'Activo', 4, NULL),
  (4, 1, 'CC', 'DEMO-C01', 'Julián', 'Herrera Demo', '3010000001', 'conductor.demo@example.com',   'Conductor',     'Interno', NULL, '2026-03-01', 'Activo', 5, 1),
  (5, 2, 'CC', 'DEMO-E05', 'Mario',  'Rojas Demo',   '3020000005', 'empresa2.demo@example.com',    'Administrador', 'Interno', NULL, '2026-01-20', 'Activo', 6, NULL);

-- Catálogo (las imágenes se asignan en el frontend según el destino del nombre)
INSERT INTO experiencia (id_experiencia, id_agencia, nombre_experiencia, descripcion, ubicacion, duracion_horas, precio_por_persona, capacidad_maxima, estado_experiencia, imagen_url) VALUES
  (1, 1, 'Tour a las Islas del Rosario',       'Recorrido en lancha por el archipiélago, con tiempo de playa y snorkel (descripción de ejemplo).', 'Islas del Rosario, Cartagena', 8.00, 250000.00, 20, 'Activa',   NULL),
  (2, 1, 'Día de playa en Playa Blanca, Barú', 'Traslado y día de playa en Barú (descripción de ejemplo).',                                       'Barú, Cartagena',              7.00, 180000.00, 15, 'Activa',   NULL),
  (3, 1, 'Recorrido por el Centro Histórico',  'Caminata guiada por la ciudad amurallada (descripción de ejemplo).',                               'Centro Histórico, Cartagena',  3.00,  90000.00, 15, 'Activa',   NULL),
  (4, 2, 'Excursión a Tierra Bomba',           'Visita a la isla de Tierra Bomba y sus playas (descripción de ejemplo).',                         'Tierra Bomba, Cartagena',      5.00, 150000.00, 12, 'Activa',   NULL),
  (5, 2, 'Paseo nocturno en chiva',            'Experiencia inactiva de ejemplo: no aparece en el Marketplace.',                                    'Cartagena',                    3.00,  70000.00, 30, 'Inactiva', NULL);

-- Horarios futuros (relativos a hoy). cupos_reservados coincide con las reservas activas de abajo.
INSERT INTO disponibilidad_experiencia (id_disponibilidad, id_experiencia, fecha, hora_inicio, hora_fin, cupos_totales, cupos_reservados, estado_disponibilidad) VALUES
  (1, 1, DATE_ADD(CURDATE(), INTERVAL 3 DAY),  '08:00:00', '16:00:00', 20, 2, 'Activa'),
  (2, 1, DATE_ADD(CURDATE(), INTERVAL 10 DAY), '08:00:00', '16:00:00', 20, 0, 'Activa'),
  (3, 2, DATE_ADD(CURDATE(), INTERVAL 4 DAY),  '09:00:00', '16:00:00', 15, 3, 'Activa'),
  (4, 3, DATE_ADD(CURDATE(), INTERVAL 2 DAY),  '16:00:00', '19:00:00', 15, 0, 'Activa'),
  (5, 3, DATE_ADD(CURDATE(), INTERVAL 7 DAY),  '16:00:00', '19:00:00', 15, 0, 'Activa'),
  (6, 4, DATE_ADD(CURDATE(), INTERVAL 5 DAY),  '09:00:00', '14:00:00', 12, 0, 'Activa');

-- Reservas: una del Marketplace (turista) y una interna por WhatsApp (vendedor)
INSERT INTO reserva (id_reserva, id_cliente, id_disponibilidad, cantidad_personas, precio_unitario, total, estado_reserva, canal, creado_por, observaciones) VALUES
  (1, 1, 1, 2, 250000.00, 500000.00, 'Pendiente',  'Marketplace', 7, 'Reserva de ejemplo (dato ficticio)'),
  (2, 2, 3, 3, 180000.00, 540000.00, 'Confirmada', 'WhatsApp',    3, 'Reserva de ejemplo por WhatsApp (dato ficticio)');

-- Pago de ejemplo: anticipo de la reserva 2 (queda "Abonada", con saldo pendiente de 340.000)
INSERT INTO pago (id_pago, fecha_pago, monto_pago, metodo_pago, referencia_pago, observaciones_pago, id_servicio, id_reserva, estado_pago, registrado_por) VALUES
  (1, CURDATE(), 200000.00, 'Transferencia', 'DEMO-0001', 'Anticipo de ejemplo (dato ficticio)', NULL, 2, 'Vigente', 3);

-- Servicios de transporte (futuros): el 1 ya tiene vehículo y conductor; el 2 queda sin asignar
INSERT INTO servicio (id_servicio, fecha_servicio, hora_servicio, origen_ruta, destino_ruta, cantidad_pasajeros, valor_total, estado_servicio, observaciones, id_cliente, id_tipo_servicio, id_agencia) VALUES
  (1, DATE_ADD(CURDATE(), INTERVAL 2 DAY), '07:00:00', 'Aeropuerto Rafael Núñez', 'Hotel en Bocagrande', 2,  80000.00, 'Programado', 'Servicio de ejemplo (dato ficticio)', 3, 2, 1),
  (2, DATE_ADD(CURDATE(), INTERVAL 4 DAY), '06:30:00', 'Muelle La Bodeguita',     'Playa Blanca, Barú',  3, 300000.00, 'Programado', 'Servicio de ejemplo sin asignar (dato ficticio)', 2, 3, 1);

INSERT INTO asignacion_servicio (id_asignacion, fecha_asignacion, hora_asignacion, id_servicio, id_vehiculo, id_conductor, observaciones_asignacion) VALUES
  (1, CURDATE(), '08:00:00', 1, 3, 1, 'Asignación de ejemplo (dato ficticio)');

COMMIT;

SELECT 'agencia' AS tabla, COUNT(*) AS filas FROM agencia
UNION ALL SELECT 'usuario', COUNT(*) FROM usuario
UNION ALL SELECT 'empleado', COUNT(*) FROM empleado
UNION ALL SELECT 'cliente', COUNT(*) FROM cliente
UNION ALL SELECT 'experiencia', COUNT(*) FROM experiencia
UNION ALL SELECT 'disponibilidad_experiencia', COUNT(*) FROM disponibilidad_experiencia
UNION ALL SELECT 'reserva', COUNT(*) FROM reserva
UNION ALL SELECT 'pago', COUNT(*) FROM pago
UNION ALL SELECT 'vehiculo', COUNT(*) FROM vehiculo
UNION ALL SELECT 'conductor', COUNT(*) FROM conductor
UNION ALL SELECT 'servicio', COUNT(*) FROM servicio
UNION ALL SELECT 'asignacion_servicio', COUNT(*) FROM asignacion_servicio;
