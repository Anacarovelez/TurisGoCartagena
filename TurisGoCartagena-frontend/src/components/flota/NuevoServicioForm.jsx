import { useEffect, useState } from 'react';
import PanelFormulario from '../ui/PanelFormulario';
import Campo from '../ui/Campo';
import { api } from '../../services/api';
import { fechaLocalHoy } from '../../utils/formato';

const VACIO = { fecha_servicio: '', hora_servicio: '', origen_ruta: '', destino_ruta: '', cantidad_pasajeros: '', valor_total: '', id_cliente: '', id_tipo_servicio: '', observaciones: '' };

// Registrar un servicio de transporte de la agencia (para luego asignarle vehículo y conductor).
export default function NuevoServicioForm({ onCreado, onCancelar }) {
  const [f, setF] = useState(VACIO);
  const [opciones, setOpciones] = useState(null);
  const [errores, setErrores] = useState([]);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    let vigente = true;
    Promise.all([api('/api/clientes?por_pagina=200'), api('/api/tipos-servicio')])
      .then(([c, t]) => { if (vigente) setOpciones({ clientes: c.clientes, tipos: t }); })
      .catch((err) => { if (vigente) setErrores([err.message]); });
    return () => { vigente = false; };
  }, []);

  const cambiar = (campo) => (e) => setF({ ...f, [campo]: e.target.value });

  const enviar = async (e) => {
    e.preventDefault();
    const locales = [];
    if (!f.fecha_servicio || f.fecha_servicio < fechaLocalHoy()) locales.push('Elige una fecha de hoy en adelante');
    if (!f.hora_servicio) locales.push('Indica la hora');
    if (!f.origen_ruta.trim() || !f.destino_ruta.trim()) locales.push('Escribe el origen y el destino');
    if (!Number.isInteger(Number(f.cantidad_pasajeros)) || Number(f.cantidad_pasajeros) < 1) locales.push('Los pasajeros deben ser un entero mayor que 0');
    if (f.valor_total === '' || Number(f.valor_total) < 0) locales.push('Indica el valor del servicio');
    if (!f.id_cliente || !f.id_tipo_servicio) locales.push('Elige el cliente y el tipo de servicio');
    if (locales.length) { setErrores(locales); return; }
    setEnviando(true);
    try {
      const r = await api('/api/servicios', {
        method: 'POST',
        body: { ...f, origen_ruta: f.origen_ruta.trim(), destino_ruta: f.destino_ruta.trim(), cantidad_pasajeros: Number(f.cantidad_pasajeros), valor_total: Number(f.valor_total), id_cliente: Number(f.id_cliente), id_tipo_servicio: Number(f.id_tipo_servicio), estado_servicio: 'Programado', observaciones: f.observaciones.trim() || null },
      });
      onCreado(`Servicio #${r.id_servicio} registrado. Ahora asígnale vehículo y conductor.`);
    } catch (err) {
      setErrores([err.message]);
      setEnviando(false);
    }
  };

  return (
    <PanelFormulario titulo="Nuevo servicio de transporte" descripcion="Se registra en tu agencia con estado Programado." errores={errores}
      onSubmit={enviar} onCerrar={onCancelar} enviando={enviando} textoBoton="Registrar servicio" nota="Después podrás asignarle vehículo y conductor.">
      {!opciones ? <p className="loading-inline">Cargando clientes y tipos de servicio…</p> : (
        <>
          <div className="form-row">
            <Campo etiqueta="Fecha" ancho="medio"><input type="date" min={fechaLocalHoy()} value={f.fecha_servicio} onChange={cambiar('fecha_servicio')} /></Campo>
            <Campo etiqueta="Hora" ancho="corto"><input type="time" value={f.hora_servicio} onChange={cambiar('hora_servicio')} /></Campo>
            <Campo etiqueta="Pasajeros" ancho="corto"><input type="number" min="1" value={f.cantidad_pasajeros} onChange={cambiar('cantidad_pasajeros')} /></Campo>
            <Campo etiqueta="Valor (COP)" ancho="medio"><input type="number" min="0" step="1000" value={f.valor_total} onChange={cambiar('valor_total')} /></Campo>
          </div>
          <div className="form-row">
            <Campo etiqueta="Origen"><input value={f.origen_ruta} onChange={cambiar('origen_ruta')} maxLength={100} placeholder="Aeropuerto Rafael Núñez" /></Campo>
            <Campo etiqueta="Destino"><input value={f.destino_ruta} onChange={cambiar('destino_ruta')} maxLength={100} placeholder="Hotel en Bocagrande" /></Campo>
          </div>
          <div className="form-row">
            <Campo etiqueta="Cliente"><select value={f.id_cliente} onChange={cambiar('id_cliente')}><option value="">Selecciona…</option>{opciones.clientes.map((c) => <option key={c.id_cliente} value={c.id_cliente}>{c.nombres} {c.apellidos}</option>)}</select></Campo>
            <Campo etiqueta="Tipo de servicio"><select value={f.id_tipo_servicio} onChange={cambiar('id_tipo_servicio')}><option value="">Selecciona…</option>{opciones.tipos.map((t) => <option key={t.id_tipo_servicio} value={t.id_tipo_servicio}>{t.nombre_servicio}</option>)}</select></Campo>
          </div>
          <Campo etiqueta="Observaciones" opcional><input value={f.observaciones} onChange={cambiar('observaciones')} maxLength={2000} /></Campo>
        </>
      )}
    </PanelFormulario>
  );
}
