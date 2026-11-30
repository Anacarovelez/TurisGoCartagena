import { useEffect, useState } from 'react';
import AsignacionesFlota from './AsignacionesFlota';
import ConductoresFlota from './ConductoresFlota';
import VehiculosFlota from './VehiculosFlota';
import { api } from '../../services/api';
import { puede } from '../../utils/permisos';
import { cantidad } from '../../utils/formato';
import { servicioProximo } from '../../utils/flota';

// Flota de la agencia (T19): vehículos, conductores y asignaciones a servicios.
// Las reglas (capacidad, cruces de horario, licencia, aislamiento) las aplica el backend;
// aquí solo se filtran opciones y se muestran sus mensajes.
export default function FlotaEmpresa({ usuario }) {
  const verAsignaciones = puede(usuario, 'asignaciones.ver');
  const permisos = {
    flota: puede(usuario, 'flota.gestionar'),
    asignaciones: puede(usuario, 'asignaciones.gestionar'),
    servicios: puede(usuario, 'servicios.gestionar'),
    // El conductor opera sus propias asignaciones (el backend verifica la pertenencia)
    operar: usuario?.rol === 'empresa' && usuario.rol_empresa === 'conductor',
  };
  const [pestana, setPestana] = useState('vehiculos');
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    Promise.all([
      api('/api/vehiculos'),
      api('/api/conductores'),
      verAsignaciones ? api('/api/asignaciones') : Promise.resolve([]),
      verAsignaciones ? api('/api/servicios') : Promise.resolve({ servicios: [] }),
    ])
      .then(([vehiculos, conductores, asignaciones, servicios]) => {
        if (vigente) { setDatos({ vehiculos, conductores, asignaciones, servicios: servicios.servicios || [] }); setError(''); }
      })
      .catch((err) => { if (vigente) setError(err.message); });
    return () => { vigente = false; };
  }, [version, verAsignaciones]);

  const recargar = () => setVersion((v) => v + 1);
  const pestanas = [['vehiculos', 'Vehículos'], ['conductores', 'Conductores'], ...(verAsignaciones ? [['asignaciones', 'Asignaciones']] : [])];
  // C3: la pestaña Asignaciones cuenta lo mismo que muestra su tabla principal (servicios próximos);
  // el historial se consulta aparte, dentro de la pestaña.
  const conteo = datos && {
    vehiculos: { n: datos.vehiculos.length, titulo: cantidad(datos.vehiculos.length, 'vehículo', 'vehículos') },
    conductores: { n: datos.conductores.length, titulo: cantidad(datos.conductores.length, 'conductor', 'conductores') },
    asignaciones: (() => { const n = datos.servicios.filter(servicioProximo).length; return { n, titulo: `${cantidad(n, 'servicio próximo', 'servicios próximos')} (sin contar el historial)` }; })(),
  };

  return (
    <section className="dashboard-section" id="flota">
      <div className="dashboard-section-heading">
        <div><h2>Flota</h2><p>Vehículos, conductores y su asignación a los servicios de transporte.</p></div>
      </div>
      <div className="segmentado pestanas-flota" role="tablist">
        {pestanas.map(([clave, texto]) => (
          <button key={clave} type="button" role="tab" aria-selected={pestana === clave} className={pestana === clave ? 'activo' : ''} onClick={() => setPestana(clave)}>
            {texto}{conteo && <small title={conteo[clave].titulo} aria-label={conteo[clave].titulo}> {conteo[clave].n}</small>}
          </button>
        ))}
      </div>

      {error && <div className="form-alert" role="alert">{error}</div>}
      {!datos && !error && <p className="loading-inline">Cargando flota…</p>}
      {datos && pestana === 'vehiculos' && <VehiculosFlota vehiculos={datos.vehiculos} puedeGestionar={permisos.flota} onCambio={recargar} />}
      {datos && pestana === 'conductores' && <ConductoresFlota conductores={datos.conductores} puedeGestionar={permisos.flota} onCambio={recargar} />}
      {datos && pestana === 'asignaciones' && <AsignacionesFlota datos={datos} permisos={permisos} onCambio={recargar} />}
    </section>
  );
}
