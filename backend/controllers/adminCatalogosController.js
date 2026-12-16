const pool = require("../config/db");
const { errorHttp, enteroPositivo } = require("./clinicaController");
const { esAdministrador, esProfesional } = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

function asegurarSoloAdmin(req) {
  if (!esAdministrador(req.usuario)) {
    throw errorHttp("Solo el Administrador está autorizado para realizar esta operación.", 403);
  }
}

function esObjeto(v) {
  return v && !Array.isArray(v) && typeof v === "object";
}

function limpiar(v, max = 200) {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s.slice(0, max) : null;
}

// ============================================================
// AUDITORÍA (SOLO LECTURA PARA ADMINISTRADOR)
// ============================================================
async function listarAuditoria(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    const pagina = enteroPositivo(req.query.page) || 1;
    const limite = Math.min(enteroPositivo(req.query.limit) || 20, 100);
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const usuario = typeof req.query.usuario === "string" ? req.query.usuario.trim().slice(0, 80) : "";
    const rol = typeof req.query.rol === "string" ? req.query.rol.trim().slice(0, 30) : "";
    const modulo = typeof req.query.modulo === "string" ? req.query.modulo.trim().slice(0, 80) : "";
    const accion = typeof req.query.accion === "string" ? req.query.accion.trim().slice(0, 80) : "";
    const desde = typeof req.query.desde === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.desde) ? req.query.desde : "";
    const hasta = typeof req.query.hasta === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.hasta) ? req.query.hasta : "";

    const filtros = [];
    const params = [];
    if (usuario) { filtros.push("nombre_usuario LIKE ?"); params.push(`%${usuario}%`); }
    if (rol) { filtros.push("LOWER(rol) = LOWER(?)"); params.push(rol); }
    if (modulo) { filtros.push("modulo LIKE ?"); params.push(`%${modulo}%`); }
    if (accion) { filtros.push("accion LIKE ?"); params.push(`%${accion}%`); }
    if (desde) { filtros.push("fecha_hora >= ?"); params.push(`${desde} 00:00:00`); }
    if (hasta) { filtros.push("fecha_hora <= ?"); params.push(`${hasta} 23:59:59`); }
    if (q) {
      const p = `%${q}%`;
      filtros.push("(nombre_usuario LIKE ? OR rol LIKE ? OR accion LIKE ? OR modulo LIKE ? OR descripcion LIKE ? OR id_registro LIKE ?)");
      params.push(p, p, p, p, p, p);
    }

    const where = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
    const [[conteo]] = await pool.execute(`SELECT COUNT(*) AS total FROM AUDITORIA_ACCIONES ${where}`, params);
    const total = Number(conteo.total || 0);
    const [items] = await pool.execute(
      `SELECT id_auditoria, nombre_usuario, rol, accion, modulo, id_registro,
              fecha_hora, resultado
         FROM AUDITORIA_ACCIONES ${where}
        ORDER BY fecha_hora DESC, id_auditoria DESC
        LIMIT ? OFFSET ?`,
      [...params, limite, (pagina - 1) * limite]
    );

    return res.json({
      items,
      paginacion: {
        page: pagina,
        limit: limite,
        total,
        totalPages: Math.max(1, Math.ceil(total / limite))
      }
    });
  } catch (error) {
    return next(error);
  }
}

// ============================================================
// SUCURSALES
// ============================================================
async function listarSucursales(req, res, next) {
  try {
    const soloActivos = req.query.soloActivos === "1" || req.query.soloActivos === "true" || !esAdministrador(req.usuario);
    const where = soloActivos ? "WHERE LOWER(COALESCE(estado, 'activo')) = 'activo'" : "";
    const [items] = await pool.execute(
      `SELECT id_sucursal, nombre, direccion, telefono, estado, fecha_creacion
         FROM SUCURSALES ${where}
        ORDER BY nombre ASC`
    );
    return res.json({ items, paginacion: { page: 1, limit: items.length || 50, total: items.length, totalPages: 1 } });
  } catch (error) {
    return next(error);
  }
}

async function obtenerSucursal(req, res, next) {
  try {
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const [[item]] = await pool.execute("SELECT * FROM SUCURSALES WHERE id_sucursal = ? LIMIT 1", [id]);
    if (!item) throw errorHttp("No se encontró la sucursal solicitada.", 404);
    return res.json({ item });
  } catch (error) {
    return next(error);
  }
}

async function crearSucursal(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    if (!esObjeto(req.body)) throw errorHttp("Envíe los datos en formato JSON.", 400);
    const nombre = limpiar(req.body.nombre, 100);
    if (!nombre) throw errorHttp("El nombre de la sucursal es obligatorio.", 400);
    const direccion = limpiar(req.body.direccion, 200);
    const telefono = limpiar(req.body.telefono, 30);
    const estado = String(req.body.estado || "Activo").toLowerCase() === "inactivo" ? "Inactivo" : "Activo";

    const [resInsert] = await pool.execute(
      "INSERT INTO SUCURSALES (nombre, direccion, telefono, estado) VALUES (?, ?, ?, ?)",
      [nombre, direccion, telefono, estado]
    );
    await registrarAuditoria({
      req,
      accion: "CREAR_SUCURSAL",
      modulo: "sucursales",
      idRegistro: resInsert.insertId,
      descripcion: `Sucursal creada: ${nombre}`,
      detalle: { nombre, direccion, telefono, estado }
    });
    return res.status(201).json({ mensaje: "Sucursal registrada correctamente.", id: resInsert.insertId });
  } catch (error) {
    return next(error);
  }
}

async function actualizarSucursal(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    if (!esObjeto(req.body)) throw errorHttp("Envíe los datos en formato JSON.", 400);
    const [[actual]] = await pool.execute("SELECT * FROM SUCURSALES WHERE id_sucursal = ? LIMIT 1", [id]);
    if (!actual) throw errorHttp("No se encontró la sucursal solicitada.", 404);

    const nombre = req.body.nombre !== undefined ? limpiar(req.body.nombre, 100) : actual.nombre;
    if (!nombre) throw errorHttp("El nombre de la sucursal es obligatorio.", 400);
    const direccion = req.body.direccion !== undefined ? limpiar(req.body.direccion, 200) : actual.direccion;
    const telefono = req.body.telefono !== undefined ? limpiar(req.body.telefono, 30) : actual.telefono;
    const estado = req.body.estado !== undefined
      ? (String(req.body.estado).toLowerCase() === "inactivo" ? "Inactivo" : "Activo")
      : actual.estado;

    await pool.execute(
      "UPDATE SUCURSALES SET nombre = ?, direccion = ?, telefono = ?, estado = ? WHERE id_sucursal = ?",
      [nombre, direccion, telefono, estado, id]
    );
    if (nombre !== actual.nombre) {
      await pool.execute("UPDATE HORARIOS_PROFESIONALES SET sucursal = ? WHERE sucursal = ?", [nombre, actual.nombre]);
    }
    await registrarAuditoria({
      req,
      accion: "ACTUALIZAR_SUCURSAL",
      modulo: "sucursales",
      idRegistro: id,
      descripcion: `Sucursal actualizada: ${nombre} (${estado})`,
      detalle: { nombre, direccion, telefono, estado }
    });
    return res.json({ mensaje: "Sucursal actualizada correctamente." });
  } catch (error) {
    return next(error);
  }
}

async function eliminarSucursal(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const [[actual]] = await pool.execute("SELECT * FROM SUCURSALES WHERE id_sucursal = ? LIMIT 1", [id]);
    if (!actual) throw errorHttp("No se encontró la sucursal solicitada.", 404);
    const [[uso]] = await pool.execute(
      "SELECT 1 AS usado FROM HORARIOS_PROFESIONALES WHERE sucursal = ? LIMIT 1",
      [actual.nombre]
    );
    if (uso) {
      throw errorHttp("No se puede eliminar la sucursal porque tiene horarios asociados. Puede desactivarla en su lugar.", 409);
    }
    await pool.execute("DELETE FROM SUCURSALES WHERE id_sucursal = ?", [id]);
    await registrarAuditoria({
      req,
      accion: "ELIMINAR_SUCURSAL",
      modulo: "sucursales",
      idRegistro: id,
      descripcion: `Sucursal eliminada: ${actual.nombre}`
    });
    return res.json({ mensaje: "Sucursal eliminada correctamente." });
  } catch (error) {
    return next(error);
  }
}

// ============================================================
// MÉTODOS DE PAGO CONFIGURABLES
// ============================================================
async function listarMetodosPago(req, res, next) {
  try {
    if (esProfesional(req.usuario)) {
      throw errorHttp("Los profesionales no tienen acceso a la configuración de métodos de cobro.", 403);
    }
    const soloActivos = req.query.soloActivos === "1" || req.query.soloActivos === "true" || !esAdministrador(req.usuario);
    const where = soloActivos ? "WHERE LOWER(COALESCE(estado, 'activo')) = 'activo'" : "";
    const [items] = await pool.execute(
      `SELECT id_metodo_pago, nombre, descripcion, estado, fecha_creacion
         FROM METODOS_PAGO ${where}
        ORDER BY id_metodo_pago ASC`
    );
    return res.json({ items, paginacion: { page: 1, limit: items.length || 50, total: items.length, totalPages: 1 } });
  } catch (error) {
    return next(error);
  }
}

async function obtenerMetodoPago(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const [[item]] = await pool.execute("SELECT * FROM METODOS_PAGO WHERE id_metodo_pago = ? LIMIT 1", [id]);
    if (!item) throw errorHttp("No se encontró el método de pago solicitado.", 404);
    return res.json({ item });
  } catch (error) {
    return next(error);
  }
}

async function crearMetodoPago(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    if (!esObjeto(req.body)) throw errorHttp("Envíe los datos en formato JSON.", 400);
    const nombre = limpiar(req.body.nombre, 40);
    if (!nombre) throw errorHttp("El nombre del método de pago es obligatorio.", 400);
    const descripcion = limpiar(req.body.descripcion, 180);
    const estado = String(req.body.estado || "Activo").toLowerCase() === "inactivo" ? "Inactivo" : "Activo";

    const [resInsert] = await pool.execute(
      "INSERT INTO METODOS_PAGO (nombre, descripcion, estado) VALUES (?, ?, ?)",
      [nombre, descripcion, estado]
    );
    await registrarAuditoria({
      req,
      accion: "CREAR_METODO_PAGO",
      modulo: "metodos-pago",
      idRegistro: resInsert.insertId,
      descripcion: `Método de pago creado: ${nombre}`
    });
    return res.status(201).json({ mensaje: "Método de pago registrado correctamente.", id: resInsert.insertId });
  } catch (error) {
    return next(error);
  }
}

async function actualizarMetodoPago(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    if (!esObjeto(req.body)) throw errorHttp("Envíe los datos en formato JSON.", 400);
    const [[actual]] = await pool.execute("SELECT * FROM METODOS_PAGO WHERE id_metodo_pago = ? LIMIT 1", [id]);
    if (!actual) throw errorHttp("No se encontró el método de pago solicitado.", 404);

    const nombre = req.body.nombre !== undefined ? limpiar(req.body.nombre, 40) : actual.nombre;
    if (!nombre) throw errorHttp("El nombre del método de pago es obligatorio.", 400);
    const descripcion = req.body.descripcion !== undefined ? limpiar(req.body.descripcion, 180) : actual.descripcion;
    const estado = req.body.estado !== undefined
      ? (String(req.body.estado).toLowerCase() === "inactivo" ? "Inactivo" : "Activo")
      : actual.estado;

    await pool.execute(
      "UPDATE METODOS_PAGO SET nombre = ?, descripcion = ?, estado = ? WHERE id_metodo_pago = ?",
      [nombre, descripcion, estado, id]
    );
    await registrarAuditoria({
      req,
      accion: "ACTUALIZAR_METODO_PAGO",
      modulo: "metodos-pago",
      idRegistro: id,
      descripcion: `Método de pago actualizado: ${nombre} (${estado})`
    });
    return res.json({ mensaje: "Método de pago actualizado correctamente." });
  } catch (error) {
    return next(error);
  }
}

async function eliminarMetodoPago(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    const [[actual]] = await pool.execute("SELECT * FROM METODOS_PAGO WHERE id_metodo_pago = ? LIMIT 1", [id]);
    if (!actual) throw errorHttp("No se encontró el método de pago solicitado.", 404);
    const [[uso]] = await pool.execute(
      "SELECT 1 AS usado FROM PAGOS WHERE LOWER(TRIM(metodo_pago)) = LOWER(TRIM(?)) LIMIT 1",
      [actual.nombre]
    );
    if (uso) {
      throw errorHttp("No se puede eliminar este método porque ya fue utilizado en pagos. Puede desactivarlo.", 409);
    }
    await pool.execute("DELETE FROM METODOS_PAGO WHERE id_metodo_pago = ?", [id]);
    await registrarAuditoria({
      req,
      accion: "ELIMINAR_METODO_PAGO",
      modulo: "metodos-pago",
      idRegistro: id,
      descripcion: `Método de pago eliminado: ${actual.nombre}`
    });
    return res.json({ mensaje: "Método de pago eliminado correctamente." });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listarAuditoria,
  listarSucursales,
  obtenerSucursal,
  crearSucursal,
  actualizarSucursal,
  eliminarSucursal,
  listarMetodosPago,
  obtenerMetodoPago,
  crearMetodoPago,
  actualizarMetodoPago,
  eliminarMetodoPago
};
