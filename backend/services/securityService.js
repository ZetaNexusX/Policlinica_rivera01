const crypto = require("crypto");
const { promisify } = require("util");
const pool = require("../config/db");

const scrypt = promisify(crypto.scrypt);
const SCRYPT_OPTIONS = {
  N: 16384,
  r: 8,
  p: 1,
  maxmem: 64 * 1024 * 1024
};
const HASH_LENGTH = 64;
const ROLES_PERMITIDOS = new Set(["administrador", "profesional", "recepcionista", "empleado"]);

let secretoTemporal;
let inicializacionEnCurso;

const permisosBase = [
  ["resumen:read", "Consultar el resumen operativo."],
  ["areas:read", "Consultar áreas."],
  ["areas:create", "Crear áreas."],
  ["areas:update", "Modificar áreas."],
  ["areas:delete", "Eliminar áreas."],
  ["especialidades:read", "Consultar especialidades."],
  ["especialidades:create", "Crear especialidades."],
  ["especialidades:update", "Modificar especialidades."],
  ["especialidades:delete", "Eliminar especialidades."],
  ["pacientes:read", "Consultar pacientes."],
  ["pacientes:create", "Crear pacientes."],
  ["pacientes:update", "Modificar pacientes."],
  ["pacientes:delete", "Eliminar pacientes."],
  ["profesionales:read", "Consultar profesionales."],
  ["profesionales:create", "Crear profesionales."],
  ["profesionales:update", "Modificar profesionales."],
  ["profesionales:delete", "Eliminar profesionales."],
  ["servicios:read", "Consultar servicios."],
  ["servicios:create", "Crear servicios."],
  ["servicios:update", "Modificar servicios."],
  ["servicios:delete", "Eliminar servicios."],
  ["citas:read", "Consultar citas."],
  ["citas:create", "Crear citas."],
  ["citas:update", "Modificar citas."],
  ["citas:delete", "Eliminar citas."],
  ["consultas:read", "Consultar consultas."],
  ["consultas:create", "Crear consultas."],
  ["consultas:update", "Modificar consultas."],
  ["consultas:delete", "Eliminar consultas."],
  ["historial-medico:read", "Consultar historiales clínicos."],
  ["historial-medico:create", "Crear historiales clínicos."],
  ["historial-medico:update", "Modificar historiales clínicos."],
  ["historial-medico:delete", "Eliminar historiales clínicos."],
  ["tratamientos:read", "Consultar tratamientos."],
  ["tratamientos:create", "Crear tratamientos."],
  ["tratamientos:update", "Modificar tratamientos."],
  ["tratamientos:delete", "Eliminar tratamientos."],
  ["catalogo-tratamientos:read", "Consultar catálogo de tratamientos por especialidad."],
  ["catalogo-tratamientos:create", "Crear tratamientos en el catálogo."],
  ["catalogo-tratamientos:update", "Modificar tratamientos del catálogo."],
  ["catalogo-tratamientos:delete", "Eliminar tratamientos del catálogo."],
  ["asignaciones:read", "Consultar asignaciones de pacientes a profesionales."],
  ["asignaciones:create", "Asignar pacientes a profesionales."],
  ["asignaciones:update", "Cambiar profesional responsable de pacientes."],
  ["asignaciones:delete", "Desactivar asignaciones de pacientes."],
  ["medicamentos:read", "Consultar medicamentos."],
  ["medicamentos:create", "Crear medicamentos."],
  ["medicamentos:update", "Modificar medicamentos."],
  ["medicamentos:delete", "Eliminar medicamentos."],
  ["recetas:read", "Consultar recetas."],
  ["recetas:create", "Crear recetas."],
  ["recetas:update", "Modificar recetas."],
  ["recetas:delete", "Eliminar recetas."],
  ["pagos:read", "Consultar pagos y cuentas pendientes."],
  ["pagos:create", "Procesar y registrar cobros."],
  ["pagos:update", "Actualizar pagos autorizados."],
  ["pagos:delete", "Eliminar pagos."],
  ["pagos:anular", "Anular pagos mediante procedimiento autorizado."],
  ["atenciones:read", "Consultar atenciones médicas."],
  ["atenciones:create", "Registrar consultas y generar importes de atención."],
  ["atenciones:update", "Modificar atenciones antes de su finalización."],
  ["atenciones:pay", "Procesar cobros de atenciones pendientes."],
  ["horarios:read", "Consultar horarios de atención de profesionales."],
  ["horarios:create", "Crear horarios de atención."],
  ["horarios:update", "Modificar horarios de atención."],
  ["horarios:delete", "Eliminar horarios de atención."],
  ["sucursales:read", "Consultar sucursales."],
  ["sucursales:create", "Crear sucursales."],
  ["sucursales:update", "Modificar sucursales."],
  ["sucursales:delete", "Eliminar sucursales."],
  ["metodos-pago:read", "Consultar métodos de pago."],
  ["metodos-pago:create", "Crear métodos de pago."],
  ["metodos-pago:update", "Modificar métodos de pago."],
  ["metodos-pago:delete", "Eliminar métodos de pago."],
  ["reportes:read", "Consultar reportes y estadísticas."],
  ["reportes:export", "Exportar reportes a PDF o Excel."],
  ["auditoria:read", "Consultar registros de auditoría del sistema."],
  ["usuarios:read", "Consultar usuarios."],
  ["usuarios:create", "Crear usuarios."],
  ["usuarios:update", "Modificar usuarios."],
  ["usuarios:delete", "Desactivar usuarios."],
  ["usuarios:password", "Restablecer contraseñas."],
  ["usuarios:permissions", "Asignar permisos."],
  ["permisos:read", "Consultar permisos disponibles."]
];

// El recepcionista (empleado) se encarga de la atención administrativa,
// agenda de citas y cobros, sin acceso a información médica confidencial.
const permisosEmpleadoIniciales = [
  "resumen:read",
  "pacientes:read",
  "pacientes:create",
  "pacientes:update",
  "profesionales:read",
  "especialidades:read",
  "areas:read",
  "servicios:read",
  "horarios:read",
  "citas:read",
  "citas:create",
  "citas:update",
  "pagos:read",
  "pagos:create",
  "pagos:update",
  "atenciones:pay",
  "metodos-pago:read",
  "sucursales:read"
];
const permisosRecepcionistaIniciales = permisosEmpleadoIniciales;

// El profesional recibe privilegios mínimos aislados a sus pacientes,
// citas, atenciones, horarios y servicios/tratamientos de su especialidad.
// No puede procesar cobros ni realizar acciones administrativas.
const permisosProfesionalIniciales = [
  "resumen:read",
  "pacientes:read",
  "pacientes:create",
  "pacientes:update",
  "profesionales:read",
  "especialidades:read",
  "servicios:read",
  "horarios:read",
  "citas:read",
  "citas:create",
  "citas:update",
  "citas:delete",
  "consultas:read",
  "historial-medico:read",
  "historial-medico:create",
  "historial-medico:update",
  "tratamientos:read",
  "catalogo-tratamientos:read",
  "medicamentos:read",
  "recetas:read",
  "atenciones:read",
  "atenciones:create",
  "atenciones:update"
];

function obtenerSecretoToken() {
  const secretoConfigurado = process.env.AUTH_TOKEN_SECRET;

  if (secretoConfigurado && secretoConfigurado.length >= 32) {
    return secretoConfigurado;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_TOKEN_SECRET debe configurarse con al menos 32 caracteres en producción.");
  }

  if (!secretoTemporal) {
    secretoTemporal = crypto.randomBytes(48).toString("base64url");
    console.warn(
      "AUTH_TOKEN_SECRET no está configurado. Se usará una clave temporal y las sesiones vencerán al reiniciar."
    );
  }

  return secretoTemporal;
}

function obtenerHorasSesion() {
  const horas = Number.parseInt(process.env.AUTH_TOKEN_TTL_HOURS || "8", 10);
  return Number.isInteger(horas) && horas >= 1 && horas <= 168 ? horas : 8;
}

function validarContrasena(contrasena) {
  return typeof contrasena === "string" && contrasena.length >= 3 && contrasena.length <= 200;
}

async function crearHashContrasena(contrasena) {
  if (!validarContrasena(contrasena)) {
    throw new Error("La contraseña debe tener entre 3 y 200 caracteres.");
  }

  const sal = crypto.randomBytes(16).toString("hex");
  const derivada = await scrypt(contrasena, sal, HASH_LENGTH, SCRYPT_OPTIONS);
  return `scrypt$${sal}$${derivada.toString("hex")}`;
}

async function verificarContrasena(contrasena, hashGuardado) {
  if (!validarContrasena(contrasena) || typeof hashGuardado !== "string") {
    return false;
  }

  const [algoritmo, sal, hashHexadecimal] = hashGuardado.split("$");
  if (algoritmo !== "scrypt" || !sal || !hashHexadecimal) {
    return false;
  }

  try {
    const esperada = Buffer.from(hashHexadecimal, "hex");
    const calculada = await scrypt(contrasena, sal, esperada.length, SCRYPT_OPTIONS);
    return esperada.length === calculada.length && crypto.timingSafeEqual(esperada, calculada);
  } catch (_error) {
    return false;
  }
}

function codificarBase64Url(valor) {
  return Buffer.from(valor).toString("base64url");
}

function firmarTexto(texto) {
  return crypto.createHmac("sha256", obtenerSecretoToken()).update(texto).digest("base64url");
}

function crearTokenSesion(idSesion, idUsuario, fechaExpiracion) {
  const carga = codificarBase64Url(
    JSON.stringify({ sid: idSesion, sub: idUsuario, exp: Math.floor(fechaExpiracion.getTime() / 1000) })
  );
  return `${carga}.${firmarTexto(carga)}`;
}

function verificarTokenSesion(token) {
  if (typeof token !== "string") {
    return null;
  }

  const partes = token.split(".");
  if (partes.length !== 2 || !partes[0] || !partes[1]) {
    return null;
  }

  try {
    const firmaEsperada = Buffer.from(firmarTexto(partes[0]), "base64url");
    const firmaRecibida = Buffer.from(partes[1], "base64url");
    if (
      firmaEsperada.length !== firmaRecibida.length ||
      !crypto.timingSafeEqual(firmaEsperada, firmaRecibida)
    ) {
      return null;
    }

    const carga = JSON.parse(Buffer.from(partes[0], "base64url").toString("utf8"));
    if (
      !carga ||
      typeof carga.sid !== "string" ||
      !Number.isInteger(carga.sub) ||
      !Number.isFinite(carga.exp) ||
      carga.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return carga;
  } catch (_error) {
    return null;
  }
}

function construirUsuario(fila, especialidadesExtra = []) {
  const permisos = fila.permisos
    ? [...new Set(String(fila.permisos).split(",").filter(Boolean))]
    : [];

  const listaEsp = Array.isArray(especialidadesExtra) && especialidadesExtra.length
    ? especialidadesExtra
    : (fila.id_especialidad
      ? [{ id_especialidad: Number(fila.id_especialidad), nombre: fila.especialidad || "", es_principal: true }]
      : []);

  const especialidadesIds = [...new Set(listaEsp.map((e) => Number(e.id_especialidad)).filter(Boolean))];
  const nombreEspecialidades = listaEsp.map((e) => e.nombre).filter(Boolean).join(", ") || fila.especialidad || null;

  return {
    id_usuario: fila.id_usuario,
    nombre_usuario: fila.nombre_usuario,
    nombre_completo: fila.nombre_completo,
    rol: fila.rol,
    activo: Boolean(fila.activo),
    id_profesional: fila.id_profesional || null,
    id_especialidad: fila.id_especialidad || especialidadesIds[0] || null,
    especialidades_ids: especialidadesIds,
    especialidades: listaEsp,
    profesional: fila.profesional || null,
    especialidad: nombreEspecialidades,
    permisos: fila.rol === "administrador" ? ["*"] : permisos
  };
}

async function obtenerUsuarioConPermisos(idUsuario, conexion = pool) {
  const [filas] = await conexion.execute(
    `SELECT u.id_usuario, u.nombre_usuario, u.nombre_completo, u.rol, u.activo, u.id_profesional,
            pr.id_especialidad,
            CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
            e.nombre AS especialidad,
            GROUP_CONCAT(DISTINCT p.codigo ORDER BY p.codigo SEPARATOR ',') AS permisos
       FROM USUARIOS u
       LEFT JOIN PROFESIONALES pr ON pr.id_profesional = u.id_profesional
       LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
       LEFT JOIN USUARIO_PERMISOS up ON up.id_usuario = u.id_usuario
       LEFT JOIN PERMISOS p ON p.id_permiso = up.id_permiso
      WHERE u.id_usuario = ?
      GROUP BY u.id_usuario, u.nombre_usuario, u.nombre_completo, u.rol, u.activo,
               u.id_profesional, pr.id_especialidad, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre`,
    [idUsuario]
  );

  if (!filas.length) return null;
  const fila = filas[0];
  let especialidadesExtra = [];
  if (fila.id_profesional) {
    try {
      const [esps] = await conexion.execute(
        `SELECT pe.id_especialidad, e.nombre, pe.es_principal
           FROM PROFESIONAL_ESPECIALIDADES pe
           INNER JOIN ESPECIALIDADES e ON e.id_especialidad = pe.id_especialidad
          WHERE pe.id_profesional = ?
            AND pe.activo = 1
            AND LOWER(COALESCE(e.estado, 'activo')) = 'activo'
          ORDER BY pe.es_principal DESC, e.nombre ASC`,
        [fila.id_profesional]
      );
      especialidadesExtra = esps.map((r) => ({
        id_especialidad: Number(r.id_especialidad),
        nombre: r.nombre,
        es_principal: Boolean(r.es_principal)
      }));
    } catch (_) {
      especialidadesExtra = [];
    }
  }

  return construirUsuario(fila, especialidadesExtra);
}

async function obtenerUsuarioParaInicio(nombreUsuario) {
  const [filas] = await pool.execute(
    `SELECT id_usuario, nombre_usuario, nombre_completo, password_hash, rol, activo
       FROM USUARIOS
      WHERE nombre_usuario = ?
      LIMIT 1`,
    [nombreUsuario]
  );
  return filas[0] || null;
}

async function crearSesion(idUsuario) {
  const idSesion = crypto.randomUUID();
  const horas = obtenerHorasSesion();
  const fechaExpiracion = new Date(Date.now() + horas * 60 * 60 * 1000);

  await pool.execute(
    `INSERT INTO SESIONES_AUTENTICACION
      (id_sesion, id_usuario, fecha_creacion, fecha_expiracion)
     VALUES (?, ?, NOW(), DATE_ADD(NOW(), INTERVAL ? HOUR))`,
    [idSesion, idUsuario, horas]
  );

  return {
    token: crearTokenSesion(idSesion, idUsuario, fechaExpiracion),
    expira_en: fechaExpiracion.toISOString()
  };
}

async function obtenerSesionActiva(idSesion, idUsuario) {
  const [filas] = await pool.execute(
    `SELECT s.id_sesion
       FROM SESIONES_AUTENTICACION s
       INNER JOIN USUARIOS u ON u.id_usuario = s.id_usuario
      WHERE s.id_sesion = ?
        AND s.id_usuario = ?
        AND s.revocada_en IS NULL
        AND s.fecha_expiracion > NOW()
        AND u.activo = 1
      LIMIT 1`,
    [idSesion, idUsuario]
  );
  return filas[0] || null;
}

async function revocarSesion(idSesion) {
  await pool.execute(
    "UPDATE SESIONES_AUTENTICACION SET revocada_en = COALESCE(revocada_en, NOW()) WHERE id_sesion = ?",
    [idSesion]
  );
}

async function revocarSesionesUsuario(idUsuario) {
  await pool.execute(
    "UPDATE SESIONES_AUTENTICACION SET revocada_en = NOW() WHERE id_usuario = ? AND revocada_en IS NULL",
    [idUsuario]
  );
}

function tienePermiso(usuario, permiso) {
  if (!usuario || !Array.isArray(usuario.permisos)) {
    return false;
  }

  const [modulo] = permiso.split(":");
  return (
    usuario.permisos.includes("*") ||
    usuario.permisos.includes(permiso) ||
    usuario.permisos.includes(`${modulo}:*`)
  );
}

async function insertarPermisosIniciales(conexion) {
  for (const [codigo, descripcion] of permisosBase) {
    await conexion.execute(
      `INSERT INTO PERMISOS (codigo, descripcion)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE descripcion = VALUES(descripcion)`,
      [codigo, descripcion]
    );
  }
}

async function crearUsuarioInicial(conexion, datos, permisos, actualizarExistente) {
  const [existentes] = await conexion.execute(
    "SELECT id_usuario FROM USUARIOS WHERE nombre_usuario = ? LIMIT 1",
    [datos.nombre_usuario]
  );

  let idUsuario;
  if (existentes.length) {
    idUsuario = existentes[0].id_usuario;
    if (actualizarExistente) {
      const hash = await crearHashContrasena(datos.contrasena);
      await conexion.execute(
        `UPDATE USUARIOS
            SET nombre_completo = ?, password_hash = ?, rol = ?, activo = 1
          WHERE id_usuario = ?`,
        [datos.nombre_completo, hash, datos.rol, idUsuario]
      );
      await conexion.execute("DELETE FROM USUARIO_PERMISOS WHERE id_usuario = ?", [idUsuario]);
    }
  } else {
    const hash = await crearHashContrasena(datos.contrasena);
    const [resultado] = await conexion.execute(
      `INSERT INTO USUARIOS (nombre_usuario, nombre_completo, password_hash, rol, activo)
       VALUES (?, ?, ?, ?, 1)`,
      [datos.nombre_usuario, datos.nombre_completo, hash, datos.rol]
    );
    idUsuario = resultado.insertId;
  }

  for (const codigo of permisos) {
    await conexion.execute(
      `INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
       SELECT ?, id_permiso FROM PERMISOS WHERE codigo = ?`,
      [idUsuario, codigo]
    );
  }
}

async function semillaInicialYaAplicada(conexion) {
  const [filas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    ["2026-10-16-auth-cuentas-iniciales-v2"]
  );
  return filas.length > 0;
}

async function registrarSemillaInicial(conexion) {
  await conexion.execute(
    "INSERT INTO MIGRACIONES_APLICACION (version) VALUES (?)",
    ["2026-10-16-auth-cuentas-iniciales-v2"]
  );
}

async function permisosDeRolActualizados(conexion) {
  const version = "2026-11-25-rbac-tres-accesos-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const perfiles = [
    ["empleado", permisosEmpleadoIniciales],
    ["profesional", permisosProfesionalIniciales]
  ];
  // Se agregan los nuevos permisos base sin borrar permisos personalizados
  // que Administración pudiera haber asignado a una cuenta existente.
  for (const [rol, permisos] of perfiles) {
    for (const codigo of permisos) {
      await conexion.execute(
        `INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
         SELECT u.id_usuario, p.id_permiso
           FROM USUARIOS u
           INNER JOIN PERMISOS p ON p.codigo = ?
          WHERE u.rol = ?`,
        [codigo, rol]
      );
    }
  }
  await conexion.execute("INSERT INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function actualizarPermisosAislamiento(conexion) {
  const version = "2026-12-11-rbac-aislamiento-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const adicionalesProfesional = [
    "resumen:read",
    "pacientes:read",
    "pacientes:create",
    "pacientes:update",
    "profesionales:read",
    "servicios:read",
    "horarios:read",
    "citas:read",
    "citas:create",
    "citas:update",
    "consultas:read",
    "historial-medico:read",
    "historial-medico:create",
    "historial-medico:update",
    "tratamientos:read",
    "catalogo-tratamientos:read",
    "medicamentos:read",
    "recetas:read",
    "atenciones:read",
    "atenciones:create",
    "atenciones:update",
    "reportes:read"
  ];
  for (const codigo of adicionalesProfesional) {
    await conexion.execute(
      `INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
       SELECT u.id_usuario, p.id_permiso
         FROM USUARIOS u
         INNER JOIN PERMISOS p ON p.codigo = ?
        WHERE u.rol = 'profesional'`,
      [codigo]
    );
  }
  for (const codigo of ["horarios:read", "catalogo-tratamientos:read"]) {
    await conexion.execute(
      `INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
       SELECT u.id_usuario, p.id_permiso
         FROM USUARIOS u
         INNER JOIN PERMISOS p ON p.codigo = ?
        WHERE u.rol = 'empleado'`,
      [codigo]
    );
  }
  await conexion.execute("INSERT INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function aplicarPrivilegiosMinimosV2(conexion) {
  const version = "2026-12-11-rbac-privilegios-minimos-v2";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  // Reemplaza los permisos de cuentas existentes no administradoras para eliminar
  // privilegios excesivos heredados (ej. profesionales con pagos, servicios o usuarios).
  const perfiles = [
    ["profesional", permisosProfesionalIniciales],
    ["empleado", permisosEmpleadoIniciales],
    ["recepcionista", permisosRecepcionistaIniciales]
  ];

  for (const [rol, listaPermisos] of perfiles) {
    await conexion.execute(
      `DELETE up FROM USUARIO_PERMISOS up
       INNER JOIN USUARIOS u ON u.id_usuario = up.id_usuario
       WHERE LOWER(u.rol) = ?`,
      [rol]
    );
    for (const codigo of listaPermisos) {
      await conexion.execute(
        `INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
         SELECT u.id_usuario, p.id_permiso
           FROM USUARIOS u
           INNER JOIN PERMISOS p ON p.codigo = ?
          WHERE LOWER(u.rol) = ?`,
        [codigo, rol]
      );
    }
  }

  await conexion.execute("INSERT INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function actualizarPermisosProfesionalesV3(conexion) {
  const version = "2026-12-11-profesionales-alcance-v3";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  // Reaplica el perfil profesional de mínimo privilegio a todas las cuentas,
  // incluidas las creadas después de la migración RBAC anterior.
  await conexion.execute(
    `DELETE up FROM USUARIO_PERMISOS up
     INNER JOIN USUARIOS u ON u.id_usuario = up.id_usuario
     WHERE LOWER(u.rol) = 'profesional'`
  );
  for (const codigo of permisosProfesionalIniciales) {
    await conexion.execute(
      `INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
       SELECT u.id_usuario, p.id_permiso
         FROM USUARIOS u
         INNER JOIN PERMISOS p ON p.codigo = ?
        WHERE LOWER(u.rol) = 'profesional'`,
      [codigo]
    );
  }
  await conexion.execute("INSERT INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function aplicarCuentasIniciales(conexion) {
  if (await semillaInicialYaAplicada(conexion)) {
    return;
  }

  // Esta actualización se ejecuta una sola vez. Así se corrige con seguridad una
  // instalación anterior que haya creado a jesus como "profesional" con la clave
  // antigua, pero no se restablecen contraseñas en cada reinicio del servidor.
  await crearUsuarioInicial(
    conexion,
    {
      nombre_usuario: "oscar",
      nombre_completo: "Oscar (Administrador)",
      contrasena: process.env.INITIAL_ADMIN_PASSWORD || "NOC13576546",
      rol: "administrador"
    },
    [],
    true
  );

  await crearUsuarioInicial(
    conexion,
    {
      nombre_usuario: "jesus",
      nombre_completo: "Jesús (Empleado)",
      contrasena: process.env.INITIAL_EMPLOYEE_PASSWORD || "12345",
      rol: "empleado"
    },
    permisosEmpleadoIniciales,
    true
  );

  await registrarSemillaInicial(conexion);
}

async function ejecutarMigracionSeguridad() {
  const conexion = await pool.getConnection();

  try {
    await conexion.query(`CREATE TABLE IF NOT EXISTS USUARIOS (
      id_usuario INT AUTO_INCREMENT PRIMARY KEY,
      nombre_usuario VARCHAR(80) NOT NULL,
      nombre_completo VARCHAR(150) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      rol VARCHAR(30) NOT NULL DEFAULT 'empleado',
      activo TINYINT(1) NOT NULL DEFAULT 1,
      fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_usuarios_nombre_usuario (nombre_usuario),
      KEY idx_usuarios_activo (activo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conexion.query(`CREATE TABLE IF NOT EXISTS PERMISOS (
      id_permiso INT AUTO_INCREMENT PRIMARY KEY,
      codigo VARCHAR(100) NOT NULL,
      descripcion VARCHAR(180) NULL,
      UNIQUE KEY uq_permisos_codigo (codigo)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conexion.query(`CREATE TABLE IF NOT EXISTS USUARIO_PERMISOS (
      id_usuario INT NOT NULL,
      id_permiso INT NOT NULL,
      PRIMARY KEY (id_usuario, id_permiso),
      CONSTRAINT fk_usuario_permisos_usuario FOREIGN KEY (id_usuario)
        REFERENCES USUARIOS(id_usuario) ON DELETE CASCADE,
      CONSTRAINT fk_usuario_permisos_permiso FOREIGN KEY (id_permiso)
        REFERENCES PERMISOS(id_permiso) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conexion.query(`CREATE TABLE IF NOT EXISTS SESIONES_AUTENTICACION (
      id_sesion CHAR(36) PRIMARY KEY,
      id_usuario INT NOT NULL,
      fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      fecha_expiracion DATETIME NOT NULL,
      revocada_en DATETIME NULL,
      KEY idx_sesiones_usuario (id_usuario),
      KEY idx_sesiones_expiracion (fecha_expiracion),
      CONSTRAINT fk_sesiones_usuario FOREIGN KEY (id_usuario)
        REFERENCES USUARIOS(id_usuario) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conexion.query(`CREATE TABLE IF NOT EXISTS MIGRACIONES_APLICACION (
      version VARCHAR(100) PRIMARY KEY,
      aplicada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conexion.beginTransaction();
    await insertarPermisosIniciales(conexion);
    await aplicarCuentasIniciales(conexion);
    await permisosDeRolActualizados(conexion);
    await actualizarPermisosAislamiento(conexion);
    await aplicarPrivilegiosMinimosV2(conexion);
    await actualizarPermisosProfesionalesV3(conexion);

    await conexion.commit();
  } catch (error) {
    await conexion.rollback();
    throw error;
  } finally {
    conexion.release();
  }
}

function inicializarSeguridad() {
  if (!inicializacionEnCurso) {
    inicializacionEnCurso = ejecutarMigracionSeguridad().catch((error) => {
      inicializacionEnCurso = null;
      throw error;
    });
  }

  return inicializacionEnCurso;
}

module.exports = {
  ROLES_PERMITIDOS,
  permisosBase,
  permisosEmpleadoIniciales,
  permisosRecepcionistaIniciales,
  permisosProfesionalIniciales,
  validarContrasena,
  crearHashContrasena,
  verificarContrasena,
  crearTokenSesion,
  verificarTokenSesion,
  obtenerUsuarioConPermisos,
  obtenerUsuarioParaInicio,
  crearSesion,
  obtenerSesionActiva,
  revocarSesion,
  revocarSesionesUsuario,
  tienePermiso,
  inicializarSeguridad
};
