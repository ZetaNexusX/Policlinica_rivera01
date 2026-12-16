# Policlínica Rivera

Sistema web de gestión para la Policlínica Rivera, construido con Node.js, Express y MySQL.

## Inicio rápido

1. Copie `.env.example` a `.env` y configure únicamente las credenciales de MySQL.
2. Importe primero su esquema clínico existente `BD_policlinica_rivera.sql` si todavía no existe la base de datos.
3. Instale las dependencias y ejecute el servidor:

```powershell
npm install
npm start
```

4. Abra `http://localhost:3000`.

Al arrancar, el servidor crea de forma idempotente las tablas de seguridad, permisos y sesiones. No borra tablas ni datos clínicos. También aplica una única migración de cuentas iniciales con contraseñas hash scrypt.

## Cuentas iniciales

| Usuario | Contraseña inicial | Rol | Alcance |
| --- | --- | --- | --- |
| `oscar` | `NOC13576546` | Administrador | Administración de usuarios, profesionales y todos los módulos. |
| `jesus` | `12345` | Empleado | Consulta, alta y edición de citas y consultas; lectura auxiliar de pacientes, profesionales y servicios. |

Cambie las contraseñas iniciales después del primer acceso. Las contraseñas nunca se guardan en texto plano.

## Seguridad y base de datos

- Los tokens son firmados, tienen vencimiento y se pueden revocar al cerrar sesión, desactivar un usuario o cambiar su contraseña.
- Todos los endpoints clínicos exigen autenticación y permisos del backend.
- Las consultas usan parámetros; las listas requieren búsqueda o la acción explícita **Ver registros** y se devuelven paginadas.
- Las tablas de consulta usan `JOIN` para mostrar nombres de pacientes, profesionales, áreas, especialidades y servicios.
- La migración manual equivalente está en `database/migrations/001_auth_rbac.sql`; normalmente no hace falta ejecutarla porque el servidor la aplica al iniciar.
