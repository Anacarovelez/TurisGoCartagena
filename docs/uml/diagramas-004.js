// Diagramas de la migración 004 (procesos de negocio). Los usa generar-diagramas.js.
// Fuentes: TurisGoCartagena-database/migraciones/004_procesos_negocio.sql, src/utils/estados.js,
// asignacionesController.cambiarEstadoAsignacion, servicioController.cambiarEstadoServicio,
// reservasController (cancelar), utils/procesos.js y finanzasEmpresaController (devoluciones).
module.exports = function diagramas004({ diagramaCajas, diagramaSecuencia, altoClase }) {
    const d = {};

    // =================================================================
    // 7. MÁQUINAS DE ESTADO  (fuente única: src/utils/estados.js)
    // =================================================================
    {
        const est = (id, x, y, texto, w = 130) => ({ tipo: 'caso', id, x, y, w, h: 44, texto });
        const ini = (id, x, y) => ({ tipo: 'caso', id, x, y, w: 18, h: 18, texto: '●' });
        const f = (de, a, etiqueta, extra = {}) => ({ de, a, tipo: 'flujo', etiqueta, ...extra });
        const elementos = [
            { tipo: 'paquete', x: 20, y: 60, w: 760, h: 330, nombre: 'Servicio de transporte (PATCH /api/servicios/:id/estado)' },
            ini('s0', 45, 160), est('sProg', 100, 145, 'Programado'), est('sCurso', 330, 145, 'En curso'), est('sReal', 590, 145, 'Realizado'), est('sCanc', 330, 300, 'Cancelado'),
            { tipo: 'paquete', x: 810, y: 60, w: 960, h: 520, nombre: 'Asignación (PATCH /api/asignaciones/:id/estado)' },
            ini('a0', 835, 160), est('aAsig', 890, 145, 'Asignada'), est('aConf', 1130, 145, 'Confirmada'), est('aCurso', 1390, 145, 'En curso'), est('aFin', 1610, 145, 'Finalizada'),
            est('aRech', 890, 330, 'Rechazada'), est('aNov', 1390, 330, 'Con novedad'), est('aCanc', 1130, 480, 'Cancelada'),
            { tipo: 'paquete', x: 20, y: 420, w: 760, h: 380, nombre: 'Reserva' },
            ini('r0', 45, 520), est('rPend', 100, 505, 'Pendiente'), est('rConf', 360, 505, 'Confirmada'), est('rComp', 610, 505, 'Completada'),
            est('rCanc', 360, 700, 'Cancelada'), est('rVenc', 100, 700, 'Vencida'),
            { tipo: 'paquete', x: 810, y: 610, w: 960, h: 190, nombre: 'Devolución (PATCH /api/devoluciones/:id)' },
            ini('d0', 835, 690), est('dSol', 890, 675, 'Solicitada'), est('dApr', 1150, 675, 'Aprobada'), est('dProc', 1420, 675, 'Procesada'), est('dRech', 1610, 740, 'Rechazada', 120),
            { tipo: 'nota', x: 20, y: 820, w: 1750, h: 70, texto: 'Realizado, Cancelado (servicio), Rechazada, Finalizada, Cancelada (asignación), Completada (reserva), Procesada y Rechazada (devolución) son estados finales.\nCada transición queda en evento_auditoria (quién, cuándo, valor anterior y nuevo, motivo). Las acciones con "motivo" lo exigen (5 a 500 caracteres).\nConductor: solo sobre SUS asignaciones (usuario → empleado → conductor). Coordinador o administrador: cancelar, atender novedad y estados del servicio.' }
        ];
        const lineas = [
            f('s0', 'sProg', ''), f('sProg', 'sCurso', 'iniciar\n(asignación confirmada)'), f('sCurso', 'sReal', 'marcar realizado\n(sin novedad pendiente)'),
            f('sProg', 'sCanc', 'cancelar + motivo', { via: [[165, 322]] }), f('sCurso', 'sCanc', 'cancelar + motivo'),
            f('a0', 'aAsig', ''), f('aAsig', 'aConf', 'confirmar (conductor)'), f('aConf', 'aCurso', 'iniciar (conductor)'), f('aCurso', 'aFin', 'finalizar\n(conductor)'),
            f('aAsig', 'aRech', 'rechazar + motivo\n(conductor)'), f('aCurso', 'aNov', 'novedad + descripción\n(conductor)', { dx: 0, dy: 30 }),
            f('aConf', 'aNov', 'novedad', { dy: -10 }), f('aNov', 'aCurso', 'atender novedad\n(coordinador)', { via: [[1600, 352], [1600, 180]], dx: 10 }),
            f('aAsig', 'aCanc', 'cancelar + motivo\n(coordinador)', { via: [[1075, 190], [1075, 502]] }), f('aConf', 'aCanc', ''), f('aNov', 'aCanc', '', { via: [[1455, 502]] }),
            f('r0', 'rPend', ''), f('rPend', 'rConf', 'confirmar o pagar'), f('rConf', 'rComp', 'completar'),
            f('rPend', 'rCanc', 'cancelar + motivo,\nresponsable y fecha', { dx: 30 }), f('rConf', 'rCanc', ''),
            f('rPend', 'rVenc', 'vence_en cumplido y\nsin pagos vigentes (proceso)'), f('rCanc', 'rPend', 'reactivar\n(con cupos)', { via: [[470, 620]], dx: 30 }),
            f('d0', 'dSol', ''), f('dSol', 'dApr', 'aprobar'), f('dApr', 'dProc', 'procesar\n(la empresa la realizó)'),
            f('dSol', 'dRech', 'rechazar + observaciones', { via: [[955, 780]] }), f('dApr', 'dRech', '', { via: [[1215, 762]] })
        ];
        d['07-estados'] = diagramaCajas({ titulo: 'Diagramas de estado — servicio, asignación, reserva y devolución (migración 004)', w: 1790, h: 910, elementos, lineas });
    }

    // =================================================================
    // 8. SECUENCIA: OPERACIÓN DEL CONDUCTOR Y SUPERVISIÓN
    // =================================================================
    d['08-secuencia-operacion-conductor'] = diagramaSecuencia({
        titulo: 'Diagrama de secuencia — El conductor opera su asignación y el coordinador supervisa (migración 004)',
        separacion: 230,
        participantes: [
            { id: 'k', nombre: 'Conductor', tipo: 'actor' },
            { id: 'o', nombre: 'Coordinador', tipo: 'actor' },
            { id: 'f', nombre: 'Frontend\nAsignacionesFlota.jsx' },
            { id: 'a', nombre: 'asignacionesController\ncambiarEstadoAsignacion' },
            { id: 'u', nombre: 'utils\nconductor · auditoria\nnotificaciones' },
            { id: 'd', nombre: 'MySQL', tipo: 'bd' }
        ],
        pasos: [
            { de: 'k', a: 'f', texto: 'Pulsa "Confirmar" en SU asignación' },
            { de: 'f', a: 'a', texto: 'PATCH /api/asignaciones/:id/estado\n{ accion: confirmar }' },
            { de: 'a', a: 'u', texto: 'conductorDelUsuario(req)\n(usuario → empleado → conductor, misma empresa)' },
            { de: 'a', a: 'd', texto: 'BEGIN · SELECT asignación + servicio FOR UPDATE' },
            { frag: 'alt', cond: 'no es su asignación', desde: 'f', hasta: 'd' },
            { de: 'a', a: 'f', texto: 'ROLLBACK · 404', tipo: 'ret' },
            { sino: 'acción no permitida desde el estado actual' },
            { de: 'a', a: 'f', texto: 'ROLLBACK · 409 TRANSICION_NO_VALIDA', tipo: 'ret' },
            { sino: 'transición válida' },
            { de: 'a', a: 'd', texto: 'UPDATE asignacion_servicio SET estado_asignacion = Confirmada' },
            { de: 'a', a: 'u', texto: 'registrarEvento(confirmar) · notificar(coordinadores)' },
            { de: 'u', a: 'd', texto: 'INSERT evento_auditoria · INSERT notificacion' },
            { de: 'a', a: 'f', texto: 'COMMIT · 200 { estado_asignacion: Confirmada }', tipo: 'ret' },
            { fin: true },
            { de: 'k', a: 'f', texto: '"Iniciar" → PATCH { accion: iniciar }' },
            { de: 'a', a: 'd', texto: 'Asignación → En curso · servicio → En curso · auditoría' },
            { de: 'k', a: 'f', texto: '"Reportar novedad" + descripción' },
            { de: 'a', a: 'd', texto: 'Asignación → Con novedad · INSERT novedad_asignacion\n· notificar(coordinadores)' },
            { de: 'o', a: 'f', texto: '"Atender novedad" + respuesta' },
            { de: 'f', a: 'a', texto: 'PATCH { accion: resolver_novedad, motivo }' },
            { de: 'a', a: 'd', texto: 'UPDATE novedad (atendida_por, atendida_en, respuesta)\n· asignación → En curso · notificar(conductor)' },
            { de: 'k', a: 'f', texto: '"Finalizar" → PATCH { accion: finalizar }' },
            { de: 'a', a: 'd', texto: 'Asignación → Finalizada · servicio → Realizado · auditoría' },
            { de: 'o', a: 'f', texto: '"Historial"' },
            { de: 'f', a: 'a', texto: 'GET /api/asignaciones/:id/historial' },
            { de: 'a', a: 'd', texto: 'SELECT evento_auditoria + novedad_asignacion' },
            { de: 'a', a: 'f', texto: '200 { eventos, novedades }', tipo: 'ret' },
            { nota: 'El conductor no puede cancelar, cambiar recursos ni operar asignaciones ajenas (403/404). El coordinador no puede confirmar por el conductor (403).\nUna asignación Rechazada, Finalizada o Cancelada no ocupa el vehículo ni el conductor y permite una asignación nueva.', desde: 'k', hasta: 'd' }
        ]
    });

    // =================================================================
    // 9. SECUENCIA: CANCELACIÓN, VENCIMIENTO Y DEVOLUCIÓN
    // =================================================================
    d['09-secuencia-cancelacion-devolucion'] = diagramaSecuencia({
        titulo: 'Diagrama de secuencia — Cancelación, vencimiento automático y devolución (migración 004)',
        separacion: 225,
        participantes: [
            { id: 't', nombre: 'Turista', tipo: 'actor' },
            { id: 'e', nombre: 'Empresa\n(vendedor / administrador)', tipo: 'actor' },
            { id: 'r', nombre: 'reservasController\neliminarReserva' },
            { id: 'p', nombre: 'utils/procesos.js\nvencerReservas' },
            { id: 'v', nombre: 'finanzasEmpresaController\ndevoluciones' },
            { id: 'd', nombre: 'MySQL', tipo: 'bd' }
        ],
        pasos: [
            { separador: '1. El turista cancela su reserva' },
            { de: 't', a: 'r', texto: 'DELETE /api/reservas/:id { motivo? }' },
            { de: 'r', a: 'd', texto: 'BEGIN · reserva FOR UPDATE · política de la empresa\n· minutos hasta el inicio' },
            { frag: 'alt', cond: 'dentro de horas_minimas_cancelacion', desde: 't', hasta: 'd' },
            { de: 'r', a: 't', texto: 'ROLLBACK · 409 FUERA_DE_PLAZO', tipo: 'ret' },
            { sino: 'en plazo' },
            { de: 'r', a: 'd', texto: 'Libera cupos · estado Cancelada, cancelado_por, cancelado_en,\nmotivo · evento_auditoria · notificación a la empresa' },
            { de: 'r', a: 't', texto: 'COMMIT · 200 (aviso si hay pagos: la devolución no es automática)', tipo: 'ret' },
            { fin: true },
            { separador: '2. Vencimiento automático (temporizador, POST /api/procesos/ejecutar o npm run procesos)' },
            { de: 'p', a: 'd', texto: 'Pendientes con vence_en ≤ NOW() y SIN pagos vigentes' },
            { frag: 'loop', cond: 'por cada reserva candidata', desde: 'p', hasta: 'd' },
            { de: 'p', a: 'd', texto: 'BEGIN · se revalida FOR UPDATE · libera cupos · estado Vencida\n· evento (usuario: sistema) · notificación al turista · COMMIT' },
            { fin: true },
            { separador: '3. Devolución de un pago (no modifica el pago original)' },
            { de: 'e', a: 'v', texto: 'POST /api/devoluciones { id_pago, monto, motivo }' },
            { de: 'v', a: 'd', texto: 'pago FOR UPDATE · suma de devoluciones no rechazadas' },
            { frag: 'alt', cond: 'pago anulado o monto mayor que lo disponible', desde: 'e', hasta: 'd' },
            { de: 'v', a: 'e', texto: '409 PAGO_NO_VIGENTE / MONTO_SUPERA_PAGO', tipo: 'ret' },
            { sino: 'válida' },
            { de: 'v', a: 'd', texto: 'INSERT devolucion (Solicitada) · auditoría · notificar(administrador)' },
            { de: 'v', a: 'e', texto: '201 { devolucion }', tipo: 'ret' },
            { fin: true },
            { de: 'e', a: 'v', texto: 'PATCH /api/devoluciones/:id { accion: aprobar } (administrador)' },
            { de: 'e', a: 'v', texto: 'PATCH { accion: procesar, referencia } — la empresa ya la realizó' },
            { de: 'v', a: 'd', texto: 'UPDATE devolucion (Procesada, procesado_por, procesado_en)\n· auditoría · notificar(turista)' },
            { nota: 'La plataforma no mueve dinero: "Procesada" registra lo que informa la empresa. El trigger trg_devolucion_no_eliminar impide borrar devoluciones.\nUna reserva con pagos vigentes nunca vence; una reserva vencida no admite pagos.', desde: 't', hasta: 'd' }
        ]
    });

    // =================================================================
    // 10. CLASES AÑADIDAS POR LA MIGRACIÓN 004
    // =================================================================
    {
        const W = 300;
        const clase = (id, x, y, nombre, attrs, estereotipo) => ({ tipo: 'clase', id, x, y, w: W, h: altoClase(attrs, estereotipo), nombre, attrs, estereotipo });
        const existente = (id, x, y, nombre, attrs) => clase(id, x, y, nombre, attrs, 'existente (columnas nuevas)');
        const elementos = [
            existente('usuario', 30, 80, 'Usuario', ['id_usuario «PK»', '(sin cambios de columnas)']),
            existente('agencia', 30, 250, 'Agencia', ['+ rnt_numero: varchar(30)', '+ rnt_vigente_hasta: date', '  (dato declarado, no verificado)']),
            existente('experiencia', 30, 440, 'Experiencia', ['+ punto_encuentro: varchar(255)', '+ incluye, no_incluye: text', '+ restricciones: text']),
            existente('reserva', 400, 440, 'Reserva', ['estado_reserva: … | Vencida', '+ cancelado_por «FK usuario»', '+ cancelado_en: datetime', '+ motivo_cancelacion: varchar', '+ vence_en: datetime', '+ condiciones_cancelacion: text', '+ condiciones_aceptadas_en']),
            existente('asignacion', 1140, 440, 'AsignacionServicio', ['+ estado_asignacion: Asignada | Confirmada |', '   Rechazada | En curso | Finalizada |', '   Con novedad | Cancelada', '+ motivo_estado: varchar(500)', '+ estado_actualizado_en: datetime']),
            existente('servicio', 1140, 250, 'Servicio', ['estado_servicio NOT NULL:', '   Programado | En curso |', '   Realizado | Cancelado (CHECK)']),
            existente('pago', 770, 640, 'Pago', ['id_pago «PK» (sin cambios)']),
            clase('evento', 400, 80, 'EventoAuditoria', ['id_evento: bigint «PK»', 'fecha: datetime(3)', 'id_usuario, id_agencia', 'entidad, id_entidad, accion', 'valor_anterior, valor_nuevo: json', 'motivo: varchar(500)', '{sin UPDATE ni DELETE: triggers}']),
            clase('notif', 770, 80, 'Notificacion', ['id_notificacion: bigint «PK»', 'tipo, titulo, mensaje', 'entidad, id_entidad', 'creada_en, leida_en', 'envio_correo: No aplica | Pendiente |', '   Enviado | Fallido']),
            clase('autoriz', 1140, 80, 'AutorizacionTitular', ['tipo: tratamiento_datos | terminos_uso |', '   comunicaciones', 'version, aceptada, canal', 'registrada_en, revocada_en']),
            clase('solic', 1500, 80, 'SolicitudTitular', ['tipo: consulta | actualizacion |', '   rectificacion | supresion |', '   revocacion | reclamo', 'descripcion, respuesta', 'estado: Recibida | En trámite |', '   Resuelta | Rechazada']),
            clase('token', 1500, 650, 'TokenRecuperacion', ['token_hash: char(64) «único»', 'expira_en, usado_en, creado_en', '{solo el SHA-256 del token}']),
            clase('politica', 400, 250, 'PoliticaCancelacion', ['id_agencia «PK, FK»', 'horas_minimas_cancelacion', 'admite_devolucion, porcentaje_devolucion', 'horas_vencimiento_pendiente', 'texto_condiciones, vigente_desde']),
            clase('devol', 770, 440, 'Devolucion', ['monto > 0, motivo', 'estado: Solicitada | Aprobada |', '   Procesada | Rechazada', 'referencia, observaciones', 'solicitado/resuelto/procesado_por, _en', '{sin DELETE: trigger}']),
            clase('novedad', 1500, 500, 'NovedadAsignacion', ['descripcion, fecha', 'atendida_por, atendida_en', 'respuesta'])
        ];
        const lineas = [
            { de: 'usuario', a: 'evento', m1: '0..1', m2: '0..*', etiqueta: 'actor' },
            { de: 'agencia', a: 'politica', m1: '1', m2: '0..1' },
            { de: 'reserva', a: 'devol', m1: '1', m2: '0..*' },
            { de: 'pago', a: 'devol', m1: '1', m2: '0..*', etiqueta: 'sin modificar el pago' },
            { de: 'asignacion', a: 'novedad', m1: '1', m2: '0..*' },
            { de: 'usuario', a: 'notif', m1: '1', m2: '0..*', via: [[180, 60], [920, 60]] },
            { de: 'usuario', a: 'autoriz', m1: '1', m2: '0..*', via: [[180, 50], [1290, 50]] },
            { de: 'usuario', a: 'solic', m1: '1', m2: '0..*', via: [[180, 40], [1650, 40]] },
            { de: 'usuario', a: 'token', m1: '1', m2: '0..*', via: [[15, 160], [15, 775], [1650, 775]] },
            { de: 'servicio', a: 'asignacion', m1: '1', m2: '0..*' },
            { de: 'agencia', a: 'experiencia', m1: '1', m2: '0..*' }
        ];
        d['10-clases-migracion-004'] = diagramaCajas({ titulo: 'Diagrama de clases — tablas y columnas añadidas por la migración 004 (turisgo_entrega_prueba)', w: 1800, h: 800, elementos, lineas });
    }

    return d;
};
