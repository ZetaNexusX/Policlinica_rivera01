const pool = require("../config/db");
const {
  errorHttp,
  enteroPositivo,
  esAdministrador,
  esProfesional,
  obtenerIdProfesionalPropio,
  obtenerEspecialidadesProfesional,
  obtenerEspecialidadesDeProfesionalPorId
} = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

const LIMITE_PREDETERMINADO = 20;
const LIMITE_MAXIMO = 100;

function esObjeto(valor) {
  return valor && !Array.isArray(valor) && typeof valor === "object";
}

function textoLimpio(valor, etiqueta, { requerido = false, maximo = 500 } = {}) {
  if (valor === undefined || valor === null) {
    if (requerido) throw errorHttp(`Complete el campo obligatorio: ${etiqueta}.`, 400);
    return null;
  }
  if (typeof valor !== "string") throw errorHttp(`El campo ${etiqueta} no es válido.`, 400);
  const limpio = valor.trim();
  if (requerido && !limpio) throw errorHttp(`Complete el campo obligatorio: ${etiqueta}.`, 400);
  if (!limpio) return null;
  if (limpio.length > maximo) throw errorHttp(`El campo ${etiqueta} supera el límite permitido.`, 400);
  return limpio;
}

function estadoValido(valor) {
  if (typeof valor !== "string" || !["activo", "inactivo"].includes(valor.trim().toLowerCase())) {
    throw errorHttp("El estado del tratamiento debe ser Activo o Inactivo.", 400);
  }
  return valor.trim().toLowerCase() === "activo" ? "Activo" : "Inactivo";
}

function precioValido(valor) {
  if (valor === undefined || valor === null || valor === "") return 0;
  const num = Number(valor);
  if (!Number.isFinite(num) || num < 0 || num > 99999999.99) {
    throw errorHttp("El precio debe ser un monto numérico no negativo.", 400);
  }
  return Number(num.toFixed(2));
}

function asegurarAdminCatalogo(req) {
  if (!esAdministrador(req.usuario)) {
    throw errorHttp("Solo Administración puede crear, modificar o eliminar tratamientos del catálogo.", 403);
  }
}

async function listar(req, res, next) {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const soloActivos = req.query.soloActivos === "1" || req.query.soloActivos === "true";
    const pagina = enteroPositivo(req.query.page) || 1;
    const limite = Math.min(enteroPositivo(req.query.limit) || LIMITE_PREDETERMINADO, LIMITE_MAXIMO);

    const filtros = [];
    const parametros = [];

    if (esProfesional(req.usuario)) {
      const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
      const idsEspPropias = await obtenerEspecialidadesProfesional(req.usuario);

      if (req.query.id_especialidad) {
        const espSolicitada = enteroPositivo(req.query.id_especialidad);
        if (!espSolicitada || !idsEspPropias.includes(espSolicitada)) {
          throw errorHttp("No tiene autorización para consultar tratamientos de otra especialidad.", 403);
        }
        filtros.push("ct.id_especialidad = ?");
        parametros.push(espSolicitada);
      } else {
        filtros.push(`ct.id_especialidad IN (${idsEspPropias.map(() => "?").join(", ")})`);
        parametros.push(...idsEspPropias);
      }
      if (req.query.id_profesional) {
        const profSolicitado = enteroPositivo(req.query.id_profesional);
        if (!profSolicitado || profSolicitado !== idProfPropio) {
          throw errorHttp("No tiene autorización para consultar tratamientos de otro profesional.", 403);
        }
      }

      filtros.push("(ct.id_profesional IS NULL OR ct.id_profesional = ?)");
      parametros.push(idProfPropio);
      filtros.push("LOWER(COALESCE(ct.estado, 'activo')) = 'activo'");
    } else {
      if (req.query.id_especialidad) {
        const idEsp = enteroPositivo(req.query.id_especialidad);
        if (!idEsp) throw errorHttp("La especialidad indicada no es válida.", 400);
        filtros.push("ct.id_especialidad = ?");
        parametros.push(idEsp);
      }
      if (req.query.id_profesional) {
        const idProf = enteroPositivo(req.query.id_profesional);
        if (!idProf) throw errorHttp("El profesional indicado no es válido.", 400);
        filtros.push("(ct.id_profesional IS NULL OR ct.id_profesional = ?)");
        parametros.push(idProf);
      }
      if (req.query.estado) {
        filtros.push("LOWER(COALESCE(ct.estado, 'activo')) = LOWER(?)");
        parametros.push(estadoValido(req.query.estado));
      } else if (soloActivos) {
        filtros.push("LOWER(COALESCE(ct.estado, 'activo')) = 'activo'");
      }
    }

    if (q) {
      const patron = `%${q}%`;
      filtros.push("(ct.nombre LIKE ? OR ct.descripcion LIKE ? OR e.nombre LIKE ?)");
      parametros.push(patron, patron, patron);
    }

    const donde = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
    const desde = `FROM CATALOGO_TRATAMIENTOS ct
      INNER JOIN ESPECIALIDADES e ON e.id_especialidad = ct.id_especialidad
      LEFT JOIN PROFESIONALES pr ON pr.id_profesional = ct.id_profesional`;

    const [[conteo]] = await pool.execute(`SELECT COUNT(*) AS total ${desde} ${donde}`, parametros);
    const total = Number(conteo.total || 0);
    const [items] = await pool.execute(
      `SELECT ct.id_catalogo_tratamiento, ct.nombre, ct.descripcion, ct.id_especialidad, ct.id_profesional,
              ct.precio, ct.estado, ct.fecha_creacion, ct.fecha_actualizacion,
              e.nombre AS especialidad,
              COALESCE(NULLIF(CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma), ''), 'Toda la especialidad') AS profesional
         ${desde} ${donde}
        ORDER BY e.nombre ASC, ct.nombre ASC, ct.id_catalogo_tratamiento ASC
        LIMIT ? OFFSET ?`,
      [...parametros, limite, (pagina - 1) * limite]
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

async function obtenerUno(req, res, next) {
  try {
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);

    const [filas] = await pool.execute(
      `SELECT ct.id_catalogo_tratamiento, ct.nombre, ct.descripcion, ct.id_especialidad, ct.id_profesional,
              ct.precio, ct.estado, ct.fecha_creacion, ct.fecha_actualizacion,
              e.nombre AS especialidad,
              COALESCE(NULLIF(CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma), ''), 'Toda la especialidad') AS profesional
         FROM CATALOGO_TRATAMIENTOS ct
         INNER JOIN ESPECIALIDADES e ON e.id_especialidad = ct.id_especialidad
         LEFT JOIN PROFESIONALES pr ON pr.id_profesional = ct.id_profesional
        WHERE ct.id_catalogo_tratamiento = ? LIMIT 1`,
      [id]
    );
    if (!filas.length) throw errorHttp("No se encontró el tratamiento solicitado.", 404);
    const item = filas[0];

    if (esProfesional(req.usuario)) {
      const idProfPropio = obtenerIdProfesionalPropio(req.usuario);
      const idsEspPropias = await obtenerEspecialidadesProfesional(req.usuario);
      if (
        !idsEspPropias.includes(Number(item.id_especialidad)) ||
        (item.id_profesional !== null && Number(item.id_profesional) !== Number(idProfPropio)) ||
        String(item.estado || "").toLowerCase() !== "activo"
      ) {
        throw errorHttp("No tiene autorización para consultar este tratamiento.", 403);
      }
    }

    return res.json({ item });
  } catch (error) {
    return next(error);
  }
}

async function validarDatosCatalogo(body, esNuevo, conexion) {
  if (!esObjeto(body)) throw errorHttp("Envíe los datos en formato JSON.", 400);
  const permitidos = ["nombre", "descripcion", "id_especialidad", "id_profesional", "precio", "estado"];
  const invalidos = Object.keys(body).filter((c) => !permitidos.includes(c));
  if (invalidos.length) throw errorHttp(`Campo no permitido: ${invalidos.join(", ")}.`, 400);

  const datos = {};
  if (Object.prototype.hasOwnProperty.call(body, "nombre")) {
    datos.nombre = textoLimpio(body.nombre, "nombre del tratamiento", { requerido: true, maximo: 120 });
  } else if (esNuevo) {
    throw errorHttp("El nombre del tratamiento es obligatorio.", 400);
  }

  if (Object.prototype.hasOwnProperty.call(body, "descripcion")) {
    datos.descripcion = textoLimpio(body.descripcion, "descripción", { maximo: 500 });
  } else if (esNuevo) {
    datos.descripcion = null;
  }

  if (Object.prototype.hasOwnProperty.call(body, "id_especialidad")) {
    datos.id_especialidad = enteroPositivo(body.id_especialidad);
    if (!datos.id_especialidad) throw errorHttp("Seleccione una especialidad válida.", 400);
  } else if (esNuevo) {
    throw errorHttp("Seleccione una especialidad.", 400);
  }

  if (Object.prototype.hasOwnProperty.call(body, "id_profesional")) {
    if (body.id_profesional === null || body.id_profesional === "") {
      datos.id_profesional = null;
    } else {
      datos.id_profesional = enteroPositivo(body.id_profesional);
      if (!datos.id_profesional) throw errorHttp("El profesional seleccionado no es válido.", 400);
    }
  } else if (esNuevo) {
    datos.id_profesional = null;
  }

  if (Object.prototype.hasOwnProperty.call(body, "precio")) {
    datos.precio = precioValido(body.precio);
  } else if (esNuevo) {
    datos.precio = 0;
  }

  if (Object.prototype.hasOwnProperty.call(body, "estado")) {
    datos.estado = estadoValido(body.estado);
  } else if (esNuevo) {
    datos.estado = "Activo";
  }

  if (!Object.keys(datos).length) throw errorHttp("Ingrese al menos un dato para guardar.", 400);

  if (datos.id_especialidad !== undefined) {
    const [[esp]] = await conexion.execute(
      "SELECT id_especialidad FROM ESPECIALIDADES WHERE id_especialidad = ? LIMIT 1",
      [datos.id_especialidad]
    );
    if (!esp) throw errorHttp("La especialidad seleccionada no existe.", 400);
  }

  return datos;
}

async function validarConsistenciaTratamiento(datos, idExcluir, conexion) {
  if (datos.id_profesional) {
    const [[prof]] = await conexion.execute(
      "SELECT id_profesional, id_especialidad FROM PROFESIONALES WHERE id_profesional = ? LIMIT 1",
      [datos.id_profesional]
    );
    if (!prof) throw errorHttp("El profesional seleccionado no existe.", 400);
    const espsProf = await obtenerEspecialidadesDeProfesionalPorId(datos.id_profesional, conexion);
    if (!espsProf.includes(Number(datos.id_especialidad))) {
      throw errorHttp("El profesional seleccionado no pertenece a la especialidad del tratamiento.", 400);
    }
  }

  const [duplicados] = await conexion.execute(
    `SELECT id_catalogo_tratamiento FROM CATALOGO_TRATAMIENTOS
      WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?))
        AND id_especialidad = ?
        AND COALESCE(id_profesional, 0) = COALESCE(?, 0)
        AND id_catalogo_tratamiento <> ?
      LIMIT 1`,
    [datos.nombre, datos.id_especialidad, datos.id_profesional || null, idExcluir || 0]
  );
  if (duplicados.length) {
    throw errorHttp("Ya existe un tratamiento con ese nombre para esa especialidad.", 409);
  }
}

async function crear(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarAdminCatalogo(req);
    await conexion.beginTransaction();
    const datos = await validarDatosCatalogo(req.body, true, conexion);
    await validarConsistenciaTratamiento(datos, null, conexion);

    const [resultado] = await conexion.execute(
      `INSERT INTO CATALOGO_TRATAMIENTOS (nombre, descripcion, id_especialidad, id_profesional, precio, estado)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [datos.nombre, datos.descripcion, datos.id_especialidad, datos.id_profesional, datos.precio, datos.estado]
    );
    await registrarAuditoria({
      req,
      accion: "CREAR_TRATAMIENTO_CATALOGO",
      modulo: "catalogo-tratamientos",
      idRegistro: resultado.insertId,
      descripcion: `Tratamiento creado en catálogo: ${datos.nombre} (especialidad #${datos.id_especialidad}, ${datos.precio} Bs)`,
      detalle: datos
    }, conexion);
    await conexion.commit();
    return res.status(201).json({ mensaje: "Tratamiento registrado en el catálogo.", id: resultado.insertId });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function actualizar(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarAdminCatalogo(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);

    await conexion.beginTransaction();
    const [[actual]] = await conexion.execute(
      `SELECT id_catalogo_tratamiento, nombre, descripcion, id_especialidad, id_profesional, precio, estado
         FROM CATALOGO_TRATAMIENTOS WHERE id_catalogo_tratamiento = ? LIMIT 1 FOR UPDATE`,
      [id]
    );
    if (!actual) throw errorHttp("No se encontró el tratamiento solicitado.", 404);

    const cambios = await validarDatosCatalogo(req.body, false, conexion);
    const combinados = { ...actual, ...cambios };
    await validarConsistenciaTratamiento(combinados, id, conexion);

    const campos = Object.keys(cambios);
    await conexion.execute(
      `UPDATE CATALOGO_TRATAMIENTOS SET ${campos.map((c) => `\`${c}\` = ?`).join(", ")} WHERE id_catalogo_tratamiento = ?`,
      [...campos.map((c) => combinados[c]), id]
    );
    await registrarAuditoria({
      req,
      accion: "MODIFICAR_TRATAMIENTO_CATALOGO",
      modulo: "catalogo-tratamientos",
      idRegistro: id,
      descripcion: `Tratamiento #${id} actualizado: ${combinados.nombre}`,
      detalle: cambios
    }, conexion);
    await conexion.commit();
    return res.json({ mensaje: "Tratamiento actualizado correctamente." });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function cambiarEstado(req, res, next) {
  try {
    asegurarAdminCatalogo(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);
    if (!esObjeto(req.body)) throw errorHttp("Envíe el estado en formato JSON.", 400);
    const estado = estadoValido(req.body.estado);

    const [resultado] = await pool.execute(
      "UPDATE CATALOGO_TRATAMIENTOS SET estado = ? WHERE id_catalogo_tratamiento = ?",
      [estado, id]
    );
    if (!resultado.affectedRows) throw errorHttp("No se encontró el tratamiento solicitado.", 404);
    await registrarAuditoria({
      req,
      accion: "CAMBIAR_ESTADO_TRATAMIENTO_CATALOGO",
      modulo: "catalogo-tratamientos",
      idRegistro: id,
      descripcion: `Tratamiento #${id} cambiado a estado ${estado}`
    });
    return res.json({ mensaje: `Tratamiento ${estado === "Activo" ? "activado" : "desactivado"} correctamente.` });
  } catch (error) {
    return next(error);
  }
}

async function eliminar(req, res, next) {
  try {
    asegurarAdminCatalogo(req);
    const id = enteroPositivo(req.params.id);
    if (!id) throw errorHttp("Identificador inválido.", 400);

    const [[actual]] = await pool.execute(
      "SELECT id_catalogo_tratamiento, nombre, id_especialidad FROM CATALOGO_TRATAMIENTOS WHERE id_catalogo_tratamiento = ? LIMIT 1",
      [id]
    );
    if (!actual) throw errorHttp("No se encontró el tratamiento solicitado.", 404);

    const [[usoConsulta]] = await pool.execute(
      "SELECT 1 AS usado FROM CONSULTA_TRATAMIENTOS WHERE id_catalogo_tratamiento = ? LIMIT 1",
      [id]
    );
    const [[usoHistorico]] = await pool.execute(
      `SELECT 1 AS usado
         FROM TRATAMIENTOS t
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = t.id_profesional
        WHERE LOWER(TRIM(t.nombre_tratamiento)) = LOWER(TRIM(?))
          AND pr.id_especialidad = ?
        LIMIT 1`,
      [actual.nombre, actual.id_especialidad]
    );
    if (usoConsulta || usoHistorico) {
      throw errorHttp(
        "No se puede eliminar este tratamiento porque ya está asociado a historiales médicos o consultas. Puede desactivarlo en su lugar.",
        409
      );
    }

    await pool.execute("DELETE FROM CATALOGO_TRATAMIENTOS WHERE id_catalogo_tratamiento = ?", [id]);
    await registrarAuditoria({
      req,
      accion: "ELIMINAR_TRATAMIENTO_CATALOGO",
      modulo: "catalogo-tratamientos",
      idRegistro: id,
      descripcion: `Tratamiento eliminado del catálogo: ${actual.nombre}`
    });
    return res.json({ mensaje: "Tratamiento eliminado correctamente." });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listar,
  obtenerUno,
  crear,
  actualizar,
  cambiarEstado,
  eliminar
};
