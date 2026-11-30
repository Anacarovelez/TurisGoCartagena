// Diagramas 12 y 13: arquitectura DESPLEGADA en AWS (29-nov-2026). Lo usa generar-diagramas.js.
// Fuente: recursos creados con la AWS CLI en us-east-1 (CloudFront, S3 con OAC, EC2, RDS, IAM, Budgets).
module.exports = function diagramaAwsDesplegado({ diagramaCajas }) {
    const comp = (id, x, y, w, h, nombre, items, estereotipo) => ({ tipo: 'componente', id, x, y, w, h, nombre, items, estereotipo });
    const nodo = (id, x, y, w, h, nombre, items, estereotipo) => ({ tipo: 'nodo', id, x, y, w, h, nombre, items, estereotipo });
    const f = (de, a, etiqueta, extra = {}) => ({ de, a, tipo: 'flujo', etiqueta, ...extra });

    // 12 · Vista de arquitectura (estilo diapositiva): navegador → CloudFront → S3 / EC2 → RDS
    const arquitectura = diagramaCajas({
        titulo: 'Arquitectura cloud desplegada de TurisGo Cartagena en AWS (us-east-1)',
        w: 1700, h: 820,
        elementos: [
            { tipo: 'nota', x: 20, y: 50, w: 1660, h: 46, texto: 'DESPLEGADA el 29-nov-2026 · URL pública: https://d1lucw9l92b9tv.cloudfront.net · Arquitectura híbrida: EC2 (IaaS) + servicios administrados (RDS, S3, CloudFront).\nSimplificación actual: el tramo CloudFront → EC2 viaja por HTTP al puerto 3000 (sin dominio propio); el navegador siempre usa HTTPS.' },
            { tipo: 'actor', id: 'usuario', x: 40, y: 380, w: 120, nombre: 'Usuario\n(navegador)' },
            { tipo: 'paquete', x: 210, y: 120, w: 1470, h: 680, nombre: 'Cuenta de AWS · región us-east-1' },
            comp('cdn', 240, 330, 300, 200, 'Amazon CloudFront', ['https://d1lucw9l92b9tv', '   .cloudfront.net (única URL)', '/*      → S3 (frontend)', '/api/* → EC2 (sin caché)', 'HTTP → HTTPS · rutas SPA'], 'CDN · HTTPS'),
            comp('s3', 620, 160, 330, 140, 'Amazon S3 (privado)', ['React compilado (Vite dist/)', 'Origin Access Control:', 'solo CloudFront puede leerlo'], 'frontend'),
            comp('s3d', 1010, 160, 320, 140, 'Amazon S3 (privado)', ['Paquete del backend', 'para instalar en la EC2', '(nunca expuesto por CloudFront)'], 'despliegue'),
            { tipo: 'paquete', x: 600, y: 380, w: 800, h: 390, nombre: 'VPC por defecto' },
            nodo('ec2', 710, 430, 310, 310, 'EC2 t4g.micro · Amazon Linux 2023', ['Node.js 24 + PM2 (reinicio automático)', 'API Express 5 · puerto 3000', 'JWT · Helmet · CORS · límites', 'Grupo de seguridad: 3000 solo', '   desde CloudFront', 'Sin SSH: Session Manager', '.env con chmod 600', 'Rol IAM (sin claves guardadas)'], 'backend · IaaS'),
            { tipo: 'bd', id: 'rds', x: 1120, y: 430, w: 265, h: 320, nombre: 'Amazon RDS for MySQL', estereotipo: 'administrado', items: ['MySQL 9.7.4 · db.t4g.micro · 20 GB', 'Base turisgo_cartagena:', '   24 tablas, migraciones 000–004', 'TLS obligatorio · cifrada', 'Sin acceso público', 'Respaldo automático diario', 'Hora America/Bogota', 'Usuario turisgo_api: solo', '   SELECT/INSERT/UPDATE/DELETE'] },
            comp('iam', 240, 600, 300, 140, 'AWS IAM', ['turisgo-ec2-role: Session', 'Manager + lectura del bucket', 'de despliegue', 'Usuario turisgo-cli (no raíz)'], 'identidad'),
            comp('budget', 1400, 160, 260, 140, 'AWS Budgets', ['Alerta por correo:', 'USD 10 al mes'], 'control de costos')
        ],
        lineas: [
            f('usuario', 'cdn', 'HTTPS'),
            f('cdn', 's3', '/*  (OAC)'),
            f('cdn', 'ec2', '/api/*  HTTP :3000'),
            f('ec2', 'rds', 'MySQL 3306 + TLS'),
            f('ec2', 's3d', 'descarga el paquete', { dy: -10 }),
            { de: 'iam', a: 'ec2', tipo: 'dep', etiqueta: 'rol de la instancia' }
        ]
    });

    // 13 · Diagrama de despliegue UML (nodos, entornos de ejecución y artefactos) en producción
    const despliegue = diagramaCajas({
        titulo: 'Diagrama de despliegue — producción en AWS (29-nov-2026)',
        w: 1560, h: 630,
        elementos: [
            nodo('disp', 30, 220, 300, 200, 'Dispositivo del usuario', ['«entorno de ejecución»', 'Navegador web', '', 'SPA React (descargada', '   desde CloudFront)', 'Token JWT en localStorage'], 'device'),
            nodo('cf', 400, 220, 300, 200, 'Amazon CloudFront', ['Ubicaciones de borde', 'Certificado *.cloudfront.net', '', 'Comportamientos:', '   /*      → origen S3', '   /api/* → origen EC2'], 'servicio de borde'),
            nodo('s3', 790, 60, 340, 140, 'Amazon S3 · bucket privado', ['«artefacto» index.html', '«artefacto» assets/*.js, *.css', '(salida de npm run build)'], 'almacenamiento'),
            nodo('ec2', 790, 300, 340, 300, 'EC2 t4g.micro (arm64)', ['Amazon Linux 2023', '', '«entorno de ejecución» Node.js 24', '   PM2 · proceso turisgo-api', '', '«artefacto» backend', '   /opt/turisgo/src/app.js', '«artefacto» .env (chmod 600)', '', 'Zona horaria America/Bogota'], 'device'),
            { tipo: 'bd', id: 'rds', x: 1270, y: 300, w: 270, h: 300, nombre: 'Amazon RDS', estereotipo: 'servidor de base de datos', items: ['MySQL 9.7.4 · db.t4g.micro', '', '«esquema» turisgo_cartagena', '   24 tablas · 000–004', '', 'Grupo de parámetros:', '   time_zone, TLS obligatorio', 'Subred privada (sin IP pública)'] }
        ],
        lineas: [
            f('disp', 'cf', 'HTTPS'),
            f('cf', 's3', 'HTTPS (OAC)'),
            f('cf', 'ec2', 'HTTP :3000'),
            f('ec2', 'rds', 'TCP 3306 · TLS')
        ]
    });

    return { '12-arquitectura-aws-desplegada': arquitectura, '13-despliegue-aws': despliegue };
};
