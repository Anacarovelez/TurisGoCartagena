# Postman — TurisGo Cartagena

| Archivo | Uso |
|---|---|
| `TurisGo Cartagena API.postman_collection.json` | **Colección principal** (268 peticiones, 473 comprobaciones). Es la que se ejecuta con Newman |
| `TurisGo Cartagena - Local.postman_environment.json` | Entorno local (`baseUrl` = `http://localhost:3000`). Las contraseñas de las cuentas van vacías: se escriben en Postman o se pasan con `--env-var`. La única clave presente, `claveDemo`, es la de las cuentas desechables que crea la carpeta 02 en la base de pruebas |

## Ejecutar con Newman (siempre contra la base de pruebas)

1. Levanta el backend apuntando a la copia de prueba, no a la base real:
   ```bash
   cd TurisGoCartagena-Backend
   DB_NAME=turisgo_prueba_restauracion npm start
   ```
2. En otra terminal, desde la raíz del proyecto:
   ```bash
   npx newman run "postman/TurisGo Cartagena API.postman_collection.json" \
     -e "postman/TurisGo Cartagena - Local.postman_environment.json" \
     --env-var adminEmail=<correo admin de la copia> --env-var adminPassword=<contraseña>
   ```

La carpeta **02 Preparación** crea, solo en la base de pruebas, cuentas desechables de cada rol con un sufijo único por ejecución, usando la variable `{{claveDemo}}`. Las demás contraseñas escritas en algunas peticiones son incorrectas o débiles a propósito, para probar los rechazos. No corresponden a cuentas reales.

Esta es la única versión vigente de la colección: incluye todas las rutas de las versiones anteriores.
