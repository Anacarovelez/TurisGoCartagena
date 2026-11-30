// Envío de correo: punto único de integración, PREPARADO pero sin proveedor.
// Hoy no se envía ningún correo. Para habilitarlo hay que implementar aquí la llamada al
// proveedor elegido (p. ej. Amazon SES) y configurar CORREO_PROVEEDOR y sus credenciales en el
// entorno. Mientras tanto la función responde { enviado: false, motivo: 'SIN_PROVEEDOR' } y
// nadie debe registrar un correo como "Enviado".
// Nunca se envían contraseñas por correo: solo enlaces con tokens temporales de un solo uso.

function proveedorConfigurado() {
    return Boolean(process.env.CORREO_PROVEEDOR);
}

async function enviarCorreo({ para, asunto }) {
    if (!proveedorConfigurado()) return { enviado: false, motivo: 'SIN_PROVEEDOR' };
    // Proveedor declarado pero sin implementación: no se finge el envío
    console.warn(`Correo no enviado (proveedor "${process.env.CORREO_PROVEEDOR}" sin implementar): "${asunto}" a ${para ? 'un destinatario' : 'nadie'}`);
    return { enviado: false, motivo: 'PROVEEDOR_SIN_IMPLEMENTAR' };
}

module.exports = { proveedorConfigurado, enviarCorreo };
