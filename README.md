# TurisGo Cartagena

Plataforma turística para Cartagena de Indias con dos componentes integrados:

- **Marketplace:** los viajeros exploran experiencias, ven horarios con cupos y reservan.
- **SaaS multiempresa:** cada empresa operadora gestiona, aislada de las demás, su catálogo y horarios, sus reservas (del Marketplace y de sus canales directos), los pagos, los clientes, el equipo y la flota de transporte.

Un **administrador de plataforma** supervisa las empresas, las cuentas y las reservas de todo el sistema.

Proyecto de Aula de Ingeniería de Servicios de Internet (ISIS), 2026-2.

---

## Demo en línea

**https://d1lucw9l92b9tv.cloudfront.net**

La aplicación está desplegada en AWS desde el 29-nov-2026. Usa datos **ficticios** de demostración; todas estas cuentas tienen la contraseña pública **`TurisGoDemo2026`**:

| Rol | Correo | Qué revisar |
|---|---|---|
| Administrador de la plataforma | `admin.demo@example.com` | Panel de plataforma: empresas, cuentas y solicitudes |
| Administrador de empresa | `empresa1.demo@example.com` | Panel completo de «Caribe Experiencias Demo» |
| Vendedor | `vendedor.demo@example.com` | Reservas internas, pagos y clientes |
| Coordinador | `coordinador.demo@example.com` | Catálogo, horarios, flota, asignaciones y reportes |
| Conductor | `conductor.demo@example.com` | Solo sus asignaciones: confirmar, iniciar, finalizar, novedades |
| Administrador de otra empresa | `empresa2.demo@example.com` | «Bahía Azul Tours Demo»: no ve los datos de la primera empresa |
| Turista | `turista.demo@example.com` | Reservar en el Marketplace y ver Mis reservas |

### Arquitectura en AWS (us-east-1)

```
Navegador ──HTTPS──► CloudFront ──/*──────► S3 privado (React compilado, acceso solo por OAC)
                                └─/api/*──► EC2 t4g.micro (Node.js 24 + PM2, API Express) ──TLS──► RDS for MySQL 9.7 (db.t4g.micro)
```

- **CloudFront:** única URL pública, HTTPS, rutas de la SPA y `/api/*` sin caché hacia la EC2.
- **S3:** bucket privado con el frontend; solo CloudFront puede leerlo.
- **EC2:** API Express con PM2; el puerto 3000 solo acepta tráfico de CloudFront; sin SSH (Session Manager); `.env` con `chmod 600` y rol IAM sin claves guardadas.
- **RDS:** base `turisgo_cartagena` (migraciones 000–004), cifrada, sin acceso público, TLS obligatorio y usuario de aplicación con privilegios mínimos.
- **Control de costos:** alerta de AWS Budgets en USD 10 al mes.

Diagramas: [arquitectura en AWS](docs/uml/12-arquitectura-aws-desplegada.png) y [despliegue UML](docs/uml/13-despliegue-aws.png).

---

## Estructura del proyecto

```
PROYECTO ISIS/
├── README.md                       este archivo
├── .gitignore                      excluye .env, privado/, archivo/, respaldos, node_modules y dist
├── TurisGoCartagena-Backend/       API REST (Node.js + Express)
│   ├── src/                        app.js, config/, controllers/, routes/, middlewares/, utils/
│   ├── scripts/                    respaldarBD, migrar, crearAdmin, restablecerPassword,
│   │                               recorridoIntegral, panelPorRol
│   ├── tests/                      18 archivos de pruebas de integración (npm test)
│   ├── probar-db.js                comprobación rápida de la conexión a MySQL
│   ├── .env.example                plantilla de configuración local (el .env real no se versiona)
│   └── .env.production.example     variables de producción para AWS, sin secretos
├── TurisGoCartagena-frontend/      aplicación web (React + Vite)
│   ├── src/                        pages/, components/ (ui/, flota/, admin/), context/, services/, utils/
│   └── public/                     favicon e imágenes locales de Cartagena (images/cartagena/)
├── TurisGoCartagena-database/
│   ├── entrega/                    scripts 00–04 para instalar desde cero la base de entrega
│   │                               (turisgo_entrega_prueba, datos ficticios) y verificar en Workbench
│   ├── migraciones/                000–004 (.sql y .revertir.sql), registros/ y guía
│   ├── respaldos/                  respaldos verificados (.sql + manifiesto); no se versionan
│   └── 01_tabla_usuario.sql        script de la migración 001 (referenciado por la 000)
├── postman/
│   ├── TurisGo Cartagena API.postman_collection.json      colección principal (Newman)
│   └── TurisGo Cartagena - Local.postman_environment.json entorno local
└── docs/
    └── uml/                        12 diagramas (SVG y PNG) y su generador
```

## Documentación en el repositorio

| Documento | Contenido |
|---|---|
| [docs/uml/README.md](docs/uml/README.md) | Diagramas UML y sus fuentes |
| [TurisGoCartagena-database/entrega/README.md](TurisGoCartagena-database/entrega/README.md) | Instalación de la base desde cero y cuentas de ejemplo |
| [TurisGoCartagena-database/migraciones/README.md](TurisGoCartagena-database/migraciones/README.md) | Guía de migraciones y respaldos |
| [postman/README.md](postman/README.md) | Colección de Postman y ejecución con Newman |

## Tecnologías

| Capa | Tecnologías |
|---|---|
| Backend | Node.js 24, Express 5, mysql2 (consultas parametrizadas), jsonwebtoken, bcryptjs, Helmet, CORS, express-rate-limit, dotenv |
| Frontend | React 19, React Router 7, Vite 8, Oxlint |
| Base de datos | MySQL 9.6 en local y Amazon RDS for MySQL 9.7 en producción (InnoDB, transacciones, llaves foráneas, CHECK y triggers) |
| Nube | AWS: CloudFront, S3, EC2 (PM2), RDS, IAM, Systems Manager y Budgets |
| Pruebas | `node:test` (sobre una copia de la base), Postman + Newman, Chrome sin ventana (protocolo DevTools) |

---

## Instalación y ejecución

### Requisitos
- Node.js 20 o superior y npm.
- MySQL 8 o superior (probado con MySQL 9.6). Para trabajar se usa `turisgo_entrega_prueba`; `sistema_turismo_cartagena` es la base original protegida.

### 1. Base de datos

**Instalación desde cero en otro computador (base de entrega con datos ficticios):** ejecuta en MySQL Workbench, en orden, los scripts de `TurisGoCartagena-database/entrega/`: `00_crear_base.sql`, `01_esquema.sql`, `02_datos_base.sql` y `03_datos_ejemplo.sql`. Luego configura `DB_NAME=turisgo_entrega_prueba` en el `.env` del backend. Para verificarla, ejecuta `04_consultas_verificacion_workbench.sql`. Guía completa y cuentas de ejemplo: [TurisGoCartagena-database/entrega/README.md](TurisGoCartagena-database/entrega/README.md).

**Migración 004 (procesos de negocio):** habilita la auditoría, los estados de servicios y asignaciones, la política de cancelación, el vencimiento de reservas, las devoluciones, la privacidad, la recuperación de contraseña, los reportes y las notificaciones. Está **autorizada solo para `turisgo_entrega_prueba`**. Para aplicarla después de los scripts de entrega:

```bash
cd TurisGoCartagena-Backend
npm run migrar -- ../TurisGoCartagena-database/migraciones/004_procesos_negocio.sql --base turisgo_entrega_prueba
# Reversión: 004_procesos_negocio.revertir.sql
```

La migración se niega a ejecutarse sobre `sistema_turismo_cartagena`. Sin la 004, el sistema funciona como antes y las funciones nuevas no aparecen (sus endpoints responden 503).

**Base real del proyecto (`sistema_turismo_cartagena`):** se restaura desde un respaldo de `TurisGoCartagena-database/respaldos/`, que no se entrega porque contiene datos personales. Después se aplican las migraciones pendientes; ver la [guía de migraciones](TurisGoCartagena-database/migraciones/README.md):

```bash
cd TurisGoCartagena-Backend
npm install
npm run respaldo-bd     # respaldo verificado antes de cualquier cambio
npm run migrar -- ../TurisGoCartagena-database/migraciones/000_control_migraciones.sql --base sistema_turismo_cartagena --confirmo-base-real
# … 002 y 003 en orden (cada una tiene su .revertir.sql)
```

### 2. Backend
Crea `TurisGoCartagena-Backend/.env` a partir de `.env.example` y completa los valores. **No lo compartas ni lo subas al repositorio.**

```dotenv
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=<usuario de MySQL>
DB_PASSWORD=<contraseña de MySQL>
DB_NAME=turisgo_entrega_prueba     # base de desarrollo y demostración (nunca la base real)
JWT_SECRET=<mínimo 32 caracteres aleatorios>
JWT_EXPIRES_IN=8h
CORS_ORIGIN=http://localhost:5173
# Opcionales (migración 004)
PROCESOS_INTERVALO_MIN=0          # vencimiento de reservas y recordatorios; 0 los desactiva (recomendado en desarrollo)
FRONTEND_URL=http://localhost:5173 # base de los enlaces de recuperación de contraseña
# CORREO_PROVEEDOR=               # sin proveedor implementado: no se envían correos
```

El backend carga siempre ese `.env` (ruta fija), sin importar desde qué carpeta se ejecute.

```bash
cd TurisGoCartagena-Backend
npm run dev            # http://localhost:3000   (GET /api/health → estado de la API y de la base)
npm run crear-admin    # crea el administrador de plataforma (solo la primera vez)
```

### 3. Frontend
```bash
cd TurisGoCartagena-frontend
npm install
npm run dev            # http://localhost:5173  (proxy /api → http://localhost:3000)
npm run build          # compilación de producción en dist/
```

### Scripts del backend
| Comando | Uso |
|---|---|
| `npm run dev` / `npm start` | Servidor en desarrollo / producción |
| `npm test` | Pruebas de integración (sobre la copia `turisgo_prueba_restauracion`; nunca sobre la base real) |
| `npm run prueba-integral` | Recorrido completo por roles a través del frontend (sobre la copia) |
| `npm run prueba-panel` | Panel de empresa en Chrome real con los 6 perfiles (sobre la copia) |
| `npm run respaldo-bd -- --base <base>` | Respaldo verificado de `turisgo_entrega_prueba` (a `respaldos-entrega/`) o de la base real (a `respaldos/`) |
| `npm run migrar -- <archivo> --base <bd>` | Aplica una migración; exige un respaldo reciente y, para la base real, confirmaciones explícitas (ver `src/config/bases.js`) |
| `npm run restablecer-password` | Restablece la contraseña de una cuenta (interactivo) |
| `npm run procesos` | Ejecuta una vez los procesos automáticos (requiere la 004 en la base del `.env`) |
| `npm run instalar-bd -- --base <base> [--sin-datos-demo]` | Instala desde cero una base nueva (000–004) con datos ficticios de demostración, o sin ellos; rechaza las bases existentes del entorno |

---

## Roles

| Rol | Dónde trabaja | Resumen |
|---|---|---|
| Turista | Marketplace, `/mis-reservas`, `/mi-cuenta` | Reserva experiencias, cancela según la política de la empresa, gestiona sus datos y solicitudes |
| Administrador de empresa | `/empresa` | Todo lo de su empresa: equipo, catálogo, reservas, pagos (anulación y devoluciones), clientes, flota, política de cancelación y reportes |
| Vendedor | `/empresa` | Reservas internas, clientes, registro de pagos y solicitud de devoluciones |
| Coordinador | `/empresa` | Catálogo y horarios, transporte, flota, asignaciones, supervisión de servicios y novedades, reportes |
| Conductor | `/empresa` | Solo sus servicios y asignaciones: confirma o rechaza, inicia, finaliza y reporta novedades |
| Administrador de plataforma | `/admin` | Empresas y sus estados, cuentas, solicitudes de datos personales y supervisión global |

## Estado de las pruebas (26-nov-2026, después de la implementación integral)

| Verificación | Resultado |
|---|---|
| `npm test` (26 archivos, con la migración 004 aplicada a la copia temporal) | 148 correctas, 6 omitidas (suite del paquete de distribución), 0 fallos |
| Paquete de distribución (instalación limpia, 28-nov) | 54 de 54 pruebas; 7 de 7 cuentas demo inician sesión |
| `npm test` después de los ajustes de producción (29-nov) | 148 correctas, 6 omitidas, 0 fallos |
| `TEST_HASTA_MIGRACION=003 npm test` (sin la 004) | 122 correctas, 20 omitidas (requieren la 004), 0 fallos |
| Postman / Newman (colección completa, 15 carpetas) | 300 peticiones, 551 comprobaciones, 0 fallos |
| Recorrido integral y panel por rol (frontend + API) | Todo correcto |
| Lint y build del frontend | Sin advertencias; build correcto |

## Pendiente
- Dominio propio con certificado en el origen (hoy el tramo CloudFront → EC2 usa HTTP dentro de AWS) y alta disponibilidad para un piloto real.
- Aplicar la migración 004 en la base real (requiere una autorización nueva y un respaldo previo).
- Proveedor de correo, MFA, documentos de flota, autorregistro de empresas, pasarela de pagos y facturación electrónica.
- Validación profesional del aviso de privacidad, los términos y la clasificación legal del modelo de negocio.
