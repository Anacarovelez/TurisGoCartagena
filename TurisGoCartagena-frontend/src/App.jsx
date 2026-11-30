import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import RutaProtegida from './components/RutaProtegida';
import Home from './pages/Home';
import Experiencia from './pages/Experiencia';
import Login from './pages/Login';
import Registro from './pages/Registro';
import MisReservas from './pages/MisReservas';
import Empresa from './pages/Empresa';
import Admin from './pages/Admin';
import Privacidad from './pages/Privacidad';
import Recuperar from './pages/Recuperar';
import MiCuenta from './pages/MiCuenta';
import './App.css';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Públicas */}
          <Route path="/" element={<Home />} />
          <Route path="/experiencias/:id" element={<Experiencia />} />
          <Route path="/login" element={<Login />} />
          <Route path="/registro" element={<Registro />} />
          <Route path="/privacidad" element={<Privacidad />} />
          <Route path="/recuperar" element={<Recuperar />} />
          <Route path="/restablecer" element={<Recuperar />} />

          {/* Protegidas por rol */}
          <Route path="/mis-reservas" element={<RutaProtegida roles={['turista']}><MisReservas /></RutaProtegida>} />
          <Route path="/empresa" element={<RutaProtegida roles={['empresa']}><Empresa /></RutaProtegida>} />
          <Route path="/admin" element={<RutaProtegida roles={['admin']}><Admin /></RutaProtegida>} />
          <Route path="/mi-cuenta" element={<RutaProtegida roles={['turista', 'empresa', 'admin']}><MiCuenta /></RutaProtegida>} />

          <Route path="*" element={<main className="not-found"><h1>Página no encontrada</h1><a className="button" href="/">Volver al inicio</a></main>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
