const pool = require("../config/db");
const {
  ROLES_PERMITIDOS,
  permisosEmpleadoIniciales,
  permisosProfesionalIniciales,
  validarContrasena,
  crearHashContrasena,
  obtenerUsuarioConPermisos,
  revocarSesionesUsuario,
  tienePermiso
} = require("../services/securityService");
const { errorHttp, enteroPositivo } = require("./clinicaController");
const { esAdministrador } = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

const LIMITE_PREDETERMINADO = 10;
const LIMITE_MAXIMO = 50;

function limpiarTexto(valor) {
  return typeof valor === "string" ? valor.trim() : "";
}

function pagina(query) {
  const numero = enteroPositivo(query.page) || 1;
  const limite = Math.min(enteroPositivo(query.limit) || LIMITE_PREDETERMINADO, LIMITE_MAXIMO);
  return { numero, limite };
}

function validarDatosUsuario(datos, esNuevo) {
  if (!datos || Array.isArray(datos) || typeof datos !== "object") {
    throw errorHttp("Envíe los datos del usuario en formato JSON.", 400);
  }
  const permitidos = ["nombre_usuario", "nombre_completo", "rol", "activo", "permisos", "contrasena", "id_profesional"];
  const invalidos = Object.keys(datos).filter((campo) => !permitidos.includes(campo));
  if (invalidos.length) throw errorHttp(`Campo no permitido: ${invalidos.join(", ")}.`, 400);

  const resultado = {};
  if (Object.prototype.hasOwnProperty.call(datos, "nombre_usuario")) {
    resultado.nombre_usuario = limpiarTexto(datos.nombre_usuario);
    if (!/^[a-zA-Z0-9._-]{3,80}$/.test(resultado.nombre_usuario)) {
      throw errorHttp("El nombre de usuario debe tener entre 3 y 80 caracteres válidos.", 400);
    }
  } else if (esNuevo) {
    throw errorHttp("El nombre de usuario es obligatorio.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "nombre_completo")) {
    resultado.nombre_completo = limpiarTexto(datos.nombre_completo);
    if (!resultado.nombre_completo || resultado.nombre_completo.length > 150) {
      throw errorHttp("El nombre completo es obligatorio y no puede superar 150 caracteres.", 400);
    }
  } else if (esNuevo) {
    throw errorHttp("El nombre completo es obligatorio.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "rol")) {
    resultado.rol = limpiarTexto(datos.rol).toLowerCase();
    if (!ROLES_PERMITIDOS.has(resultado.rol)) throw errorHttp("El rol indicado no es válido.", 400);
  } else if (esNuevo) {
    throw errorHttp("El rol es obligatorio.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "activo")) {
    if (typeof datos.activo !== "boolean" && datos.activo !== 0 && datos.activo !== 1) {
      throw errorHttp("El estado de la cuenta no es válido.", 400);
    }
    resultado.activo = datos.activo ? 1 : 0;
  } else if (esNuevo) {
    resultado.activo = 1;
  }
  if (Object.prototype.hasOwnProperty.call(datos, "id_profesional")) {
    if (datos.id_profesional === null || datos.id_profesional === "") {
      resultado.id_profesional = null;
    } else {
      resultado.id_profesional = enteroPositivo(datos.id_profesional);
      if (!resultado.id_profesional) throw errorHttp("El profesional asignado no es válido.", 400);
    }
  }
  if (Object.prototype.hasOwnProperty.call(datos, "contrasena")) {
    if (!validarContrasena(datos.contrasena)) throw errorHttp("La contraseña debe tener entre 3 y 200 caracteres.", 400);
    resultado.contrasena = datos.contrasena;
  } else if (esNuevo) {
    throw errorHttp("La contraseña inicial es obligatoria.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "permisos")) {
    if (!Array.isArray(datos.permisos) || datos.permisos.some((permiso) => typeof permiso !== "string" || permiso.length > 100)) {
      throw errorHttp("Los permisos no son válidos.", 400);
    }
    resultado.permisos = [...new Set(datos.permisos)];
  }
  return resultado;
}

async function validarVinculoProfesional(rol, idProfesional, conexion, idUsuarioActual) {
  if (rol !== "profesional") {
    if (idProfesional) throw errorHttp("Solo las cuentas con rol Profesional pueden vincularse a un profesional.", 400);
    return null;
  }
  if (!idProfesional) {
    throw errorHttp("Seleccione el profesional y su especialidad para la cuenta Profesional.", 400);
  }

  const [profesionales] = await conexion.execute(
    `SELECT pr.id_profesional, e.nombre AS especialidad
       FROM PROFESIONALES pr
       LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
      WHERE pr.id_profesional = ? LIMIT 1`,
    [idProfesional]
  );
  if (!profesionales.length || !profesionales[0].especialidad) {
    throw errorHttp("El profesional seleccionado debe existir y tener una especialidad asignada.", 400);
  }

  const [vinculado] = await conexion.execute(
    "SELECT id_usuario FROM USUARIOS WHERE id_profesional = ? AND id_usuario <> ? LIMIT 1",
    [idProfesional, idUsuarioActual || 0]
  );
  if (vinculado.length) throw errorHttp("Ese profesional ya está vinculado a otra cuenta de usuario.", 409);
  return profesionales[0];
}

async function validarPermisos(codigos, conexion) {
  if (!codigos || !codigos.length) return [];
  const marcas = codigos.map(() => "?").join(", ");
  const [filas] = await conexion.execute(`SELECT codigo FROM PERMISOS WHERE codigo IN (${marcas})`, codigos);
  if (filas.length !== codigos.length) throw errorHttp("Se intentó asignar un permiso inexistente.", 400);
  return codigos;
}

async function reemplazarPermisos(idUsuario, codigos, conexion) {
  await conexion.execute("DELETE FROM USUARIO_PERMISOS WHERE id_usuario = ?", [idUsuario]);
  for (const codigo of codigos) {
    await conexion.execute(
      `INSERT INTO USUARIO_PERMISOS (id_usuario, id_permiso)
       SELECT ?, id_permiso FROM PERMISOS WHERE codigo = ?`,
      [idUsuario, codigo]
    );
  }
}

async function listarUsuarios(req, res, next) {
  try {
    const consulta = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const { numero, limite } = pagina(req.query);
    const filtro = consulta ? "WHERE u.nombre_usuario LIKE ? OR u.nombre_completo LIKE ? OR u.rol LIKE ?" : "";
    const parametros = consulta ? [`%${consulta}%`, `%${consulta}%`, `%${consulta}%`] : [];
    const [[conteo]] = await pool.execute(`SELECT COUNT(*) AS total FROM USUARIOS u ${filtro}`, parametros);
    const [items] = await pool.execute(
      `SELECT u.id_usuario, u.nombre_usuario, u.nombre_completo, u.rol, u.activo, u.id_profesional, u.fecha_creacion,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad,
              GROUP_CONCAT(DISTINCT p.codigo ORDER BY p.codigo SEPARATOR ',') AS permisos_texto
         FROM USUARIOS u
         LEFT JOIN PROFESIONALES pr ON pr.id_profesional = u.id_profesional
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         LEFT JOIN USUARIO_PERMISOS up ON up.id_usuario = u.id_usuario
         LEFT JOIN PERMISOS p ON p.id_permiso = up.id_permiso
         ${filtro}
        GROUP BY u.id_usuario, u.nombre_usuario, u.nombre_completo, u.rol, u.activo, u.id_profesional,
                 u.fecha_creacion, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre
        ORDER BY u.nombre_usuario
        LIMIT ? OFFSET ?`,
      [...parametros, limite, (numero - 1) * limite]
    );
    const registros = items.map((fila) => ({
      ...fila,
      activo: Boolean(fila.activo),
      permisos: fila.rol === "administrador" ? ["*"] : (fila.permisos_texto ? fila.permisos_texto.split(",") : [])
    }));
    const total = Number(conteo.total);
    return res.json({ items: registros, paginacion: { page: numero, limit: limite, total, totalPages: Math.max(1, Math.ceil(total / limite)) } });
  } catch (error) {
    return next(error);
  }
}

async function obtenerUsuario(req, res, next) {
  try {
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const usuario = await obtenerUsuarioConPermisos(id);
    if (!usuario) throw errorHttp("No se encontró el usuario solicitado.", 404);
    return res.json({ usuario });
  } catch (error) {
    return next(error);
  }
}

async function crearUsuario(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    if (!esAdministrador(req.usuario)) {
      throw errorHttp("Solo Administración puede crear cuentas de usuario.", 403);
    }
    const datos = validarDatosUsuario(req.body, true);
    if (!tienePermiso(req.usuario, "usuarios:permissions")) {
      throw errorHttp("No tiene permisos para asignar roles o permisos a usuarios.", 403);
    }
    const permisos = datos.permisos === undefined
      ? ((datos.rol === "empleado" || datos.rol === "recepcionista")
        ? permisosEmpleadoIniciales
        : (datos.rol === "profesional" ? permisosProfesionalIniciales : []))
      : datos.permisos;
    await conexion.beginTransaction();
    await validarPermisos(permisos, conexion);
    await validarVinculoProfesional(datos.rol, datos.id_profesional, conexion, null);
    const hash = await crearHashContrasena(datos.contrasena);
    const [resultado] = await conexion.execute(
      `INSERT INTO USUARIOS (nombre_usuario, nombre_completo, password_hash, rol, activo, id_profesional)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [datos.nombre_usuario, datos.nombre_completo, hash, datos.rol, datos.activo, datos.id_profesional || null]
    );
    await reemplazarPermisos(resultado.insertId, datos.rol === "administrador" ? [] : permisos, conexion);
    await registrarAuditoria({
      req,
      accion: "CREAR_USUARIO",
      modulo: "usuarios",
      idRegistro: resultado.insertId,
      descripcion: `Usuario creado: ${datos.nombre_usuario} (rol: ${datos.rol})`,
      detalle: { nombre_usuario: datos.nombre_usuario, rol: datos.rol, id_profesional: datos.id_profesional || null, permisos }
    }, conexion);
    await conexion.commit();
    return res.status(201).json({ mensaje: "Usuario creado correctamente.", id: resultado.insertId });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function actualizarUsuario(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    if (!esAdministrador(req.usuario)) {
      throw errorHttp("Solo Administración puede modificar cuentas de usuario o permisos.", 403);
    }
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const datos = validarDatosUsuario(req.body, false);
    if (datos.contrasena !== undefined) throw errorHttp("Use el restablecimiento de contraseña para cambiar la clave.", 400);
    if ((datos.rol !== undefined || datos.permisos !== undefined || datos.id_profesional !== undefined) && !tienePermiso(req.usuario, "usuarios:permissions")) {
      throw errorHttp("No tiene permisos para modificar roles o permisos.", 403);
    }
    await conexion.beginTransaction();
    const [existentes] = await conexion.execute("SELECT id_usuario, nombre_usuario, rol, id_profesional FROM USUARIOS WHERE id_usuario = ? FOR UPDATE", [id]);
    if (!existentes.length) throw errorHttp("No se encontró el usuario solicitado.", 404);
    const rolFinal = datos.rol === undefined ? existentes[0].rol : datos.rol;
    // Al retirar el rol Profesional se elimina también el vínculo, para no
    // dejar una cuenta administrativa o de empleado ligada a un profesional.
    if (rolFinal !== "profesional" && datos.id_profesional === undefined) datos.id_profesional = null;
    const profesionalFinal = datos.id_profesional === undefined ? existentes[0].id_profesional : datos.id_profesional;
    await validarVinculoProfesional(rolFinal, profesionalFinal, conexion, id);
    const campos = ["nombre_usuario", "nombre_completo", "rol", "activo", "id_profesional"].filter((campo) => Object.prototype.hasOwnProperty.call(datos, campo));
    if (campos.length) {
      await conexion.execute(
        `UPDATE USUARIOS SET ${campos.map((campo) => `\`${campo}\` = ?`).join(", ")} WHERE id_usuario = ?`,
        [...campos.map((campo) => datos[campo]), id]
      );
    }
    if (datos.permisos !== undefined) {
      await validarPermisos(datos.permisos, conexion);
      await reemplazarPermisos(id, rolFinal === "administrador" ? [] : datos.permisos, conexion);
    }
    await registrarAuditoria({
      req,
      accion: datos.permisos !== undefined || datos.rol !== undefined ? "MODIFICAR_PERMISOS_USUARIO" : "ACTUALIZAR_USUARIO",
      modulo: "usuarios",
      idRegistro: id,
      descripcion: `Usuario actualizado: ${datos.nombre_usuario || existentes[0].nombre_usuario} (rol: ${rolFinal})`,
      detalle: { rol: rolFinal, id_profesional: profesionalFinal, permisos_actualizados: datos.permisos !== undefined }
    }, conexion);
    await conexion.commit();
    await revocarSesionesUsuario(id);
    return res.json({ mensaje: "Usuario actualizado correctamente." });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function cambiarEstado(req, res, next) {
  try {
    if (!esAdministrador(req.usuario)) {
      throw errorHttp("Solo Administración puede activar o desactivar cuentas.", 403);
    }
    const id = enteroPositivo(req.params.id);
    if (!id || !req.body || typeof req.body.activo !== "boolean") throw errorHttp("Estado de cuenta inválido.", 400);
    if (Number(req.usuario.id_usuario) === id && !req.body.activo) throw errorHttp("No puede desactivar su propia cuenta.", 400);
    const [resultado] = await pool.execute("UPDATE USUARIOS SET activo = ? WHERE id_usuario = ?", [req.body.activo ? 1 : 0, id]);
    if (!resultado.affectedRows) throw errorHttp("No se encontró el usuario solicitado.", 404);
    await revocarSesionesUsuario(id);
    await registrarAuditoria({
      req,
      accion: req.body.activo ? "ACTIVAR_USUARIO" : "DESACTIVAR_USUARIO",
      modulo: "usuarios",
      idRegistro: id,
      descripcion: `Cuenta de usuario #${id} ${req.body.activo ? "activada" : "desactivada"}`
    });
    return res.json({ mensaje: req.body.activo ? "Cuenta activada correctamente." : "Cuenta desactivada correctamente." });
  } catch (error) {
    return next(error);
  }
}

async function restablecerContrasena(req, res, next) {
  try {
    if (!esAdministrador(req.usuario)) {
      throw errorHttp("Solo Administración puede restablecer contraseñas.", 403);
    }
    const id = enteroPositivo(req.params.id);
    if (!id || !req.body || !validarContrasena(req.body.contrasena)) throw errorHttp("La contraseña debe tener entre 3 y 200 caracteres.", 400);
    const hash = await crearHashContrasena(req.body.contrasena);
    const [resultado] = await pool.execute("UPDATE USUARIOS SET password_hash = ? WHERE id_usuario = ?", [hash, id]);
    if (!resultado.affectedRows) throw errorHttp("No se encontró el usuario solicitado.", 404);
    await revocarSesionesUsuario(id);
    await registrarAuditoria({
      req,
      accion: "RESTABLECER_CONTRASENA",
      modulo: "usuarios",
      idRegistro: id,
      descripcion: `Contraseña restablecida para el usuario #${id}`
    });
    return res.json({ mensaje: "Contraseña restablecida correctamente." });
  } catch (error) {
    return next(error);
  }
}

async function listarPermisos(req, res, next) {
  try {
    const [permisos] = await pool.execute("SELECT id_permiso, codigo, descripcion FROM PERMISOS ORDER BY codigo");
    return res.json({ items: permisos });
  } catch (error) {
    return next(error);
  }
}

module.exports = { listarUsuarios, obtenerUsuario, crearUsuario, actualizarUsuario, cambiarEstado, restablecerContrasena, listarPermisos };
