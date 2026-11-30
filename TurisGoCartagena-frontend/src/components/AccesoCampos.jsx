import { DESCRIPCION_ROL, NOMBRE_ROL_EMPRESA, ROLES_EMPRESA } from '../utils/permisos';

// Campos para crear el acceso de un empleado: correo, contraseña y rol dentro de la empresa.
// Solo ofrece los 4 roles de empresa; el backend vuelve a validarlo.
export default function AccesoCampos({ valores, onCambio }) {
  const cambiar = (campo) => (e) => onCambio({ ...valores, [campo]: e.target.value });
  return (
    <>
      <div className="form-row">
        <label className="form-field">
          <span>Correo para iniciar sesión</span>
          <input type="email" value={valores.email} onChange={cambiar('email')} maxLength={100} autoComplete="off" placeholder="nombre@empresa.com" />
        </label>
        <label className="form-field">
          <span>Contraseña inicial <small>(mín. 8, con letras y números)</small></span>
          <input type="password" value={valores.password} onChange={cambiar('password')} maxLength={72} autoComplete="new-password" />
        </label>
        <label className="form-field form-field-medio">
          <span>Rol</span>
          <select value={valores.rol_empresa} onChange={cambiar('rol_empresa')}>
            <option value="">Selecciona…</option>
            {ROLES_EMPRESA.map((r) => <option key={r} value={r}>{NOMBRE_ROL_EMPRESA[r]}</option>)}
          </select>
        </label>
      </div>
      {valores.rol_empresa && <p className="rol-ayuda"><b>{NOMBRE_ROL_EMPRESA[valores.rol_empresa]}:</b> {DESCRIPCION_ROL[valores.rol_empresa]}</p>}
    </>
  );
}
