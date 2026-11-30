import { Link } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';

// Aviso de privacidad y términos de uso — BORRADOR pendiente de validación profesional.
// Describe lo que la plataforma hace hoy con los datos (según el sistema implementado).
// No afirma cumplimiento legal ni certificaciones. La versión debe coincidir con
// VERSION_AVISO_PRIVACIDAD / VERSION_TERMINOS del backend (src/utils/privacidad.js).
export const VERSION_TEXTOS = '2026-11-borrador-1';

export default function Privacidad() {
  return (
    <div className="public-page">
      <SiteHeader />
      <main className="section-wrap page-section texto-legal">
        <span className="eyebrow">VERSIÓN {VERSION_TEXTOS}</span>
        <h1>Aviso de privacidad y términos de uso</h1>
        <div className="form-alert">Borrador en revisión. Este texto describe el funcionamiento actual de la plataforma y está pendiente de validación por un profesional. Los datos del responsable del tratamiento se completarán con esa validación.</div>

        <h2 id="privacidad">1. Qué datos registramos</h2>
        <ul>
          <li>De tu cuenta: nombres, apellidos, correo, contraseña (guardada solo como hash, nunca en texto plano) y, si los das, teléfono, documento y nacionalidad.</li>
          <li>De tus reservas: experiencia, fecha, horario, número de personas, valores, pagos que registre la empresa operadora, cancelaciones y su motivo.</li>
          <li>De tu actividad: fecha de creación y último acceso, y un registro de cambios importantes (auditoría) que no contiene contraseñas ni tokens.</li>
        </ul>

        <h2>2. Para qué los usamos</h2>
        <ul>
          <li>Crear y mantener tu cuenta y permitirte reservar en el Marketplace.</li>
          <li>Compartir con la empresa operadora de cada experiencia los datos necesarios para atender <b>esa</b> reserva. Otras empresas no ven tus reservas.</li>
          <li>Enviarte avisos dentro de la plataforma sobre tus reservas, pagos y solicitudes.</li>
          <li>Comunicaciones comerciales solo si las autorizas. Puedes retirar esa autorización cuando quieras desde Mi cuenta.</li>
        </ul>

        <h2>3. Tus derechos y cómo ejercerlos</h2>
        <p>Desde <Link to="/mi-cuenta">Mi cuenta</Link> puedes consultar y actualizar tus datos y presentar solicitudes de consulta, actualización, rectificación, supresión, revocación de la autorización o reclamo. Cada solicitud queda registrada con su fecha y su estado (Recibida, En trámite, Resuelta o Rechazada), y te avisamos dentro de la plataforma cuando cambia.</p>

        <h2>4. Seguridad</h2>
        <p>Las contraseñas se guardan cifradas con bcrypt, el acceso se controla por rol y por empresa, y los enlaces de recuperación de contraseña son temporales y de un solo uso. Nunca te enviaremos tu contraseña.</p>

        <h2 id="terminos">5. Términos de uso</h2>
        <ul>
          <li>TurisGo Cartagena es una plataforma donde empresas operadoras publican y gestionan sus experiencias, y donde los viajeros las reservan. Cada experiencia la presta la empresa indicada en su ficha.</li>
          <li>Al reservar aceptas las condiciones de cancelación que publica esa empresa. Si una empresa no ha publicado las suyas, se aplica la regla que se muestra antes de reservar.</li>
          <li>La plataforma no procesa pagos: la empresa registra los pagos que recibe, y es ella quien decide y realiza las devoluciones que correspondan.</li>
          <li>Los datos de registro turístico (RNT) que se muestran son declarados por cada empresa; TurisGo no los verifica.</li>
        </ul>
        <p><Link className="button" to="/registro">Volver al registro</Link></p>
      </main>
    </div>
  );
}
