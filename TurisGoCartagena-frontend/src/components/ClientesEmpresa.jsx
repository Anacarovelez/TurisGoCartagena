import { useEffect, useState } from 'react';
import ClienteDetalle from './ClienteDetalle';
import { api } from '../services/api';

const POR_PAGINA = 25;

// Cartera de clientes de la agencia: los que registró y los que le reservaron
// por el Marketplace. La búsqueda y el aislamiento se resuelven en el backend.
export default function ClientesEmpresa({ version }) {
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState(1);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [seleccionado, setSeleccionado] = useState(null);

  const clave = `${busqueda.trim()}|${pagina}|${version}`;

  useEffect(() => {
    let vigente = true;
    // Espera a que el usuario deje de escribir (300 ms) antes de consultar
    const t = setTimeout(() => {
      const q = new URLSearchParams({ pagina: String(pagina), por_pagina: String(POR_PAGINA) });
      if (busqueda.trim()) q.set('q', busqueda.trim());
      api(`/api/clientes?${q}`)
        .then((r) => { if (vigente) { setResultado({ ...r, clave }); setError(''); } })
        .catch((err) => { if (vigente) setError(err.message); });
    }, 300);
    return () => { vigente = false; clearTimeout(t); };
  }, [busqueda, pagina, version, clave]);

  const buscando = resultado?.clave !== clave;
  const total = resultado?.total ?? 0;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const desde = total ? (pagina - 1) * POR_PAGINA + 1 : 0;
  const hasta = Math.min(pagina * POR_PAGINA, total);

  const abrir = (id) => {
    setSeleccionado(id);
    requestAnimationFrame(() => document.getElementById('cliente-detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <section className="dashboard-section" id="clientes">
      <div className="dashboard-section-heading">
        <div><h2>Clientes</h2><p>Tu cartera: clientes que registró tu equipo y viajeros que te reservaron por el Marketplace.</p></div>
      </div>

      {seleccionado && <ClienteDetalle key={seleccionado} idCliente={seleccionado} onCerrar={() => setSeleccionado(null)} />}

      <div className="barra-busqueda">
        <input
          type="search"
          placeholder="Buscar por nombre, documento, correo o teléfono"
          value={busqueda}
          onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
          aria-label="Buscar clientes"
          maxLength={100}
        />
        <small>{buscando ? 'Buscando…' : `${total} cliente${total === 1 ? '' : 's'}`}</small>
      </div>

      {error && <div className="form-alert" role="alert">{error}</div>}

      {resultado && resultado.clientes.length === 0 ? (
        <div className="empty-state">
          <h3>{busqueda.trim() ? 'Sin resultados' : 'Aún no tienes clientes'}</h3>
          <p>{busqueda.trim() ? `Ningún cliente de tu cartera coincide con "${busqueda.trim()}".` : 'Aparecerán cuando registres una reserva o un viajero te reserve.'}</p>
        </div>
      ) : resultado && (
        <>
          <div className={`table-wrap${buscando ? ' cargando' : ''}`}>
            <table className="data-table tabla-movil">
              <thead><tr><th>Cliente</th><th>Documento</th><th>Contacto</th><th>Origen</th><th>Reservas</th><th aria-label="Acciones" /></tr></thead>
              <tbody>
                {resultado.clientes.map((c) => (
                  <tr key={c.id_cliente} className={seleccionado === c.id_cliente ? 'fila-seleccionada' : ''}>
                    <td data-label="Cliente"><b>{c.nombres} {c.apellidos}</b>{c.nacionalidad && <small>{c.nacionalidad}</small>}</td>
                    <td data-label="Documento">{c.numero_documento ? `${c.tipo_documento || ''} ${c.numero_documento}`.trim() : '—'}</td>
                    <td data-label="Contacto">{c.telefono || '—'}{c.email && <small>{c.email}</small>}</td>
                    <td data-label="Origen">
                      <span className={`canal-badge ${c.registrado_por_agencia ? 'canal-venta-directa' : 'canal-marketplace'}`}>
                        {c.registrado_por_agencia ? 'Tu equipo' : 'Marketplace'}
                      </span>
                    </td>
                    <td data-label="Reservas">{c.reservas_agencia}</td>
                    <td className="cell-actions"><button className="link-accion" onClick={() => abrir(c.id_cliente)}>Ver detalle</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {paginas > 1 && (
            <div className="paginacion">
              <button className="link-accion" disabled={pagina === 1} onClick={() => setPagina(pagina - 1)}>← Anterior</button>
              <small>{desde}–{hasta} de {total}</small>
              <button className="link-accion" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Siguiente →</button>
            </div>
          )}
        </>
      )}
      {!resultado && !error && <p className="loading-inline">Cargando clientes…</p>}
    </section>
  );
}
