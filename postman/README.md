# Postman — TurisGo Cartagena

| Archivo | Uso |
|---|---|
| `TurisGo Cartagena API.postman_collection.json` | **Colección principal** (carpetas 00–14 más **Pruebas AWS (solo lectura)**). Es la que se ejecuta con Newman |
| `TurisGo Cartagena - Local.postman_environment.json` | Entorno **local** (`baseUrl` = `http://localhost:3000`, `apiUrl` = `http://localhost:3000/api`). Las contraseñas de las cuentas van vacías: se escriben en Postman o se pasan con `--env-var`. La única clave presente, `claveDemo`, es la de las cuentas desechables que crea la carpeta 02 en la base de pruebas |
| `TurisGo Cartagena - AWS.postman_environment.json` | Entorno **TurisGo AWS** (`apiUrl` = `https://d1lucw9l92b9tv.cloudfront.net/api`). Tiene las mismas variables que el local, con las cuentas demo ficticias; sus contraseñas usan `{{claveDemo}}`, que aquí es la contraseña pública de demostración |

## ¿Qué entorno uso?

| Entorno | Qué se ejecuta | Por qué |
|---|---|---|
| **Local** | La **colección completa** (carpetas 00–14) | Crea, modifica y borra datos de prueba (cuentas desechables, reservas, pagos, servicios…). Solo debe correr contra la copia de pruebas en tu equipo |
| **TurisGo AWS** | **Solo** la carpeta **Pruebas AWS (solo lectura)** | Es el sistema desplegado con los datos de la demostración. Correr ahí las demás carpetas llenaría o dañaría esos datos |

> ⚠️ Con el entorno **TurisGo AWS** activo, no uses *Run collection* sobre toda la colección: ejecuta solo la carpeta **Pruebas AWS (solo lectura)**.

## Pruebas AWS (solo lectura)

Seis peticiones seguras para comprobar el sistema desplegado. Ninguna crea, modifica ni borra datos de negocio:

1. **Health:** la API responde y la base está conectada.
2. **Listar experiencias** del Marketplace (público). Guarda la primera en `idExpAws`.
3. **Detalle** de esa experiencia (público).
4. **Horarios reservables** de esa experiencia (público).
5. **Login** con la cuenta demo de turista. Guarda el token en `tokenAws`. El login solo valida las credenciales y actualiza la fecha de último acceso de la cuenta demo.
6. **Perfil** del usuario autenticado, comprobando que es la misma cuenta y que no expone la contraseña.

En Postman: importa la colección y el entorno AWS, elige **TurisGo AWS** arriba a la derecha y ejecuta la carpeta (clic derecho → *Run folder*). Con Newman, desde la raíz del proyecto:

```bash
npx newman run "postman/TurisGo Cartagena API.postman_collection.json" \
  -e "postman/TurisGo Cartagena - AWS.postman_environment.json" \
  --folder "Pruebas AWS (solo lectura)"
```

Resultado del 30-nov-2026: **6 peticiones, 15 comprobaciones, 0 fallos**.

La misma carpeta funciona también con el entorno local, porque los dos entornos tienen `apiUrl`.

## Colección completa con Newman (siempre contra la base de pruebas local)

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
