-- =====================================================================
-- TurisGo Cartagena — 04_consultas_verificacion_workbench.sql
-- Consultas de VERIFICACIÓN para MySQL Workbench. SOLO LECTURA (únicamente SELECT).
--
-- Uso en MySQL Workbench:
--   1. Conéctate a tu servidor MySQL.
--   2. En el panel SCHEMAS, doble clic sobre la base que quieres revisar:
--        sistema_turismo_cartagena   → base REAL del proyecto
--        turisgo_entrega_prueba      → base de ENTREGA (datos ficticios)
--      (o descomenta una de las dos líneas USE de abajo).
--   3. Ejecuta todo el script (rayo ⚡) o cada consulta (Ctrl+Enter).
--      Cada consulta abre su propia pestaña de resultados.
--
-- No muestra contraseñas ni hashes.
-- =====================================================================

-- USE `sistema_turismo_cartagena`;
-- USE `turisgo_entrega_prueba`;

-- 1. Base seleccionada, versión del servidor y hora
SELECT DATABASE() AS base_seleccionada, VERSION() AS version_mysql, NOW() AS hora_servidor,
       @@time_zone AS zona_horaria, @@character_set_database AS juego_caracteres;

-- 2. Tablas existentes (deben ser 16) y vistas
SELECT TABLE_NAME AS objeto, TABLE_TYPE AS tipo, ENGINE AS motor
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
ORDER BY TABLE_TYPE, TABLE_NAME;

SELECT SUM(TABLE_TYPE = 'BASE TABLE') AS total_tablas, SUM(TABLE_TYPE = 'VIEW') AS total_vistas
FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE();

-- 3. Cantidad EXACTA de registros por tabla
SELECT 'agencia' AS tabla, COUNT(*) AS registros FROM agencia
UNION ALL SELECT 'asignacion_servicio', COUNT(*) FROM asignacion_servicio
UNION ALL SELECT 'cliente', COUNT(*) FROM cliente
UNION ALL SELECT 'conductor', COUNT(*) FROM conductor
UNION ALL SELECT 'disponibilidad_experiencia', COUNT(*) FROM disponibilidad_experiencia
UNION ALL SELECT 'empleado', COUNT(*) FROM empleado
UNION ALL SELECT 'experiencia', COUNT(*) FROM experiencia
UNION ALL SELECT 'origen_cliente', COUNT(*) FROM origen_cliente
UNION ALL SELECT 'pago', COUNT(*) FROM pago
UNION ALL SELECT 'reserva', COUNT(*) FROM reserva
UNION ALL SELECT 'schema_migracion', COUNT(*) FROM schema_migracion
UNION ALL SELECT 'servicio', COUNT(*) FROM servicio
UNION ALL SELECT 'tipo_servicio', COUNT(*) FROM tipo_servicio
UNION ALL SELECT 'usuario', COUNT(*) FROM usuario
UNION ALL SELECT 'vehiculo', COUNT(*) FROM vehiculo
UNION ALL SELECT 'vendedor', COUNT(*) FROM vendedor;

-- 4. Columnas y tipos de datos
SELECT TABLE_NAME AS tabla, ORDINAL_POSITION AS pos, COLUMN_NAME AS columna, COLUMN_TYPE AS tipo,
       IS_NULLABLE AS admite_nulo, COLUMN_DEFAULT AS valor_por_defecto, COLUMN_KEY AS llave, EXTRA AS extra
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE')
ORDER BY TABLE_NAME, ORDINAL_POSITION;

-- 5. Llaves primarias
SELECT TABLE_NAME AS tabla, GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) AS llave_primaria
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'PRIMARY'
GROUP BY TABLE_NAME ORDER BY TABLE_NAME;

-- 6. Llaves foráneas (deben ser 27)
SELECT k.TABLE_NAME AS tabla, k.COLUMN_NAME AS columna, k.REFERENCED_TABLE_NAME AS referencia_tabla,
       k.REFERENCED_COLUMN_NAME AS referencia_columna, k.CONSTRAINT_NAME AS restriccion,
       r.UPDATE_RULE AS al_actualizar, r.DELETE_RULE AS al_eliminar
FROM information_schema.KEY_COLUMN_USAGE k
JOIN information_schema.REFERENTIAL_CONSTRAINTS r
  ON r.CONSTRAINT_SCHEMA = k.TABLE_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY k.TABLE_NAME, k.COLUMN_NAME;

-- 7. Restricciones CHECK (reglas de pagos, usuarios y empleados)
SELECT tc.TABLE_NAME AS tabla, cc.CONSTRAINT_NAME AS restriccion, cc.CHECK_CLAUSE AS regla
FROM information_schema.CHECK_CONSTRAINTS cc
JOIN information_schema.TABLE_CONSTRAINTS tc
  ON tc.CONSTRAINT_SCHEMA = cc.CONSTRAINT_SCHEMA AND tc.CONSTRAINT_NAME = cc.CONSTRAINT_NAME
WHERE cc.CONSTRAINT_SCHEMA = DATABASE()
ORDER BY tc.TABLE_NAME, cc.CONSTRAINT_NAME;

-- 8. Índices
SELECT TABLE_NAME AS tabla, INDEX_NAME AS indice, NON_UNIQUE = 0 AS es_unico,
       GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columnas
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE
ORDER BY TABLE_NAME, INDEX_NAME;

-- 9. Vistas (deben ser 2)
SELECT TABLE_NAME AS vista, IS_UPDATABLE AS actualizable FROM information_schema.VIEWS WHERE TABLE_SCHEMA = DATABASE();

-- 10. Triggers (deben ser 2: protegen el historial de pagos)
SELECT TRIGGER_NAME AS trigger_nombre, EVENT_MANIPULATION AS evento, ACTION_TIMING AS momento, EVENT_OBJECT_TABLE AS tabla
FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE();

-- 11. Procedimientos (debe existir migracion_verificar)
SELECT ROUTINE_NAME AS rutina, ROUTINE_TYPE AS tipo, ROUTINE_COMMENT AS descripcion
FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE();

-- 12. Migraciones registradas (000–003)
SELECT version, descripcion, aplicada_en FROM schema_migracion ORDER BY version;

-- 13. Integridad de relaciones: cada fila debe mostrar 0 problemas.
--     (En la base real, las incidencias históricas INC-001 a INC-004 aparecen en los puntos 14 y 15.)
SELECT 'Reservas sin cliente'                       AS comprobacion, COUNT(*) AS problemas FROM reserva r LEFT JOIN cliente c ON c.id_cliente = r.id_cliente WHERE c.id_cliente IS NULL
UNION ALL SELECT 'Reservas sin horario',                COUNT(*) FROM reserva r LEFT JOIN disponibilidad_experiencia d ON d.id_disponibilidad = r.id_disponibilidad WHERE d.id_disponibilidad IS NULL
UNION ALL SELECT 'Horarios sin experiencia',            COUNT(*) FROM disponibilidad_experiencia d LEFT JOIN experiencia e ON e.id_experiencia = d.id_experiencia WHERE e.id_experiencia IS NULL
UNION ALL SELECT 'Experiencias sin empresa',            COUNT(*) FROM experiencia e LEFT JOIN agencia a ON a.id_agencia = e.id_agencia WHERE a.id_agencia IS NULL
UNION ALL SELECT 'Pagos sin destino o con dos destinos', COUNT(*) FROM pago WHERE (id_reserva IS NULL) = (id_servicio IS NULL)
UNION ALL SELECT 'Horarios con más reservados que cupos', COUNT(*) FROM disponibilidad_experiencia WHERE cupos_reservados > cupos_totales
UNION ALL SELECT 'Horarios cuyo contador no coincide con sus reservas activas', COUNT(*) FROM (
    SELECT d.id_disponibilidad FROM disponibilidad_experiencia d
    LEFT JOIN reserva r ON r.id_disponibilidad = d.id_disponibilidad AND r.estado_reserva <> 'Cancelada'
    GROUP BY d.id_disponibilidad, d.cupos_reservados
    HAVING d.cupos_reservados <> COALESCE(SUM(r.cantidad_personas), 0)) x
UNION ALL SELECT 'Cuentas de empresa sin empresa',      COUNT(*) FROM usuario WHERE rol = 'empresa' AND id_agencia IS NULL
UNION ALL SELECT 'Empleados con cuenta inexistente',    COUNT(*) FROM empleado e LEFT JOIN usuario u ON u.id_usuario = e.id_usuario WHERE e.id_usuario IS NOT NULL AND u.id_usuario IS NULL;

-- 14. Reservas y servicios con pagos por encima del total (INC-001 e INC-002 en la base real)
SELECT 'reserva' AS destino, r.id_reserva AS id, r.total, SUM(p.monto_pago) AS pagado_vigente
FROM reserva r JOIN pago p ON p.id_reserva = r.id_reserva AND p.estado_pago = 'Vigente'
GROUP BY r.id_reserva, r.total HAVING SUM(p.monto_pago) > r.total
UNION ALL
SELECT 'servicio', s.id_servicio, s.valor_total, SUM(p.monto_pago)
FROM servicio s JOIN pago p ON p.id_servicio = s.id_servicio AND p.estado_pago = 'Vigente'
GROUP BY s.id_servicio, s.valor_total HAVING SUM(p.monto_pago) > s.valor_total;

-- 15. Asignaciones con recursos de otra empresa o sin capacidad (INC-003 e INC-004 en la base real)
SELECT a.id_asignacion, s.id_servicio, s.id_agencia AS empresa_servicio, v.id_agencia AS empresa_vehiculo,
       c.id_agencia AS empresa_conductor, s.cantidad_pasajeros, v.capacidad_pasajeros
FROM asignacion_servicio a
JOIN servicio s ON s.id_servicio = a.id_servicio
JOIN vehiculo v ON v.id_vehiculo = a.id_vehiculo
JOIN conductor c ON c.id_conductor = a.id_conductor
WHERE s.id_agencia <> v.id_agencia OR s.id_agencia <> c.id_agencia OR s.cantidad_pasajeros > v.capacidad_pasajeros;

-- 16. Datos de demostración (en la base de entrega aparecen los registros "Demo";
--     en la base real debe mostrar 0, porque no contiene datos de demostración)
SELECT (SELECT COUNT(*) FROM agencia WHERE nombre_agencia LIKE '%Demo%')       AS empresas_demo,
       (SELECT COUNT(*) FROM usuario WHERE email LIKE '%.demo@example.com')     AS cuentas_demo,
       (SELECT COUNT(*) FROM cliente WHERE apellidos LIKE '%Demo%')             AS clientes_demo;

-- 17. Horarios reservables en el Marketplace (futuros, activos, con cupo, de experiencias y empresas activas)
SELECT d.id_disponibilidad, e.nombre_experiencia, a.nombre_agencia, d.fecha, d.hora_inicio, d.hora_fin,
       d.cupos_totales, d.cupos_reservados, d.cupos_totales - d.cupos_reservados AS cupos_disponibles
FROM disponibilidad_experiencia d
JOIN experiencia e ON e.id_experiencia = d.id_experiencia
JOIN agencia a ON a.id_agencia = e.id_agencia
WHERE TIMESTAMP(d.fecha, d.hora_inicio) > NOW()
  AND d.estado_disponibilidad = 'Activa' AND e.estado_experiencia = 'Activa' AND a.estado_agencia = 'Activa'
  AND d.cupos_totales > d.cupos_reservados
ORDER BY d.fecha, d.hora_inicio;

-- 18. Usuarios y roles (SIN contraseñas ni hashes)
SELECT u.id_usuario, u.nombre, u.email, u.rol, u.rol_empresa, a.nombre_agencia AS empresa,
       u.estado_usuario, u.fecha_creacion, u.ultimo_acceso
FROM usuario u LEFT JOIN agencia a ON a.id_agencia = u.id_agencia
ORDER BY u.rol, u.rol_empresa, u.id_usuario;

SELECT u.rol, COALESCE(u.rol_empresa, '—') AS rol_en_empresa, COUNT(*) AS cuentas
FROM usuario u GROUP BY u.rol, u.rol_empresa ORDER BY u.rol, u.rol_empresa;
