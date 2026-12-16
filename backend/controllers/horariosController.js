const pool = require("../config/db");
const {
  errorHttp,
  enteroPositivo,
  minutosDesdeHora,
  formatearMinutos
} = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const ESTADOS_VALIDOS = new Set(["activo", "inactivo"]);

function esObjeto(valor) {
  return valor && !Array.isArray(valor) && typeof valor === "object";
}

function esAdministrador(req) {
  return String(req.usuario?.rol || "").toLowerCase() === "administrador";
}

function esProfesional(req) {
  return String(req.usuario?.rol || "").toLowerCase() === "profesional";
}

function idProfesionalPropio(req) {
  const id = enteroPositivo(req.usuario?.id_profesional);
  if (!id) {
    throw errorHttp("Su cuenta Profesional debe estar vinculada a un profesional antes de consultar horarios.", 403);
  }
  return id;
}

function asegurarAccesoProfesional(req, idProfesional) {
  if (esProfesional(req) && idProfesionalPropio(req) !== Number(idProfesional)) {
    throw errorHttp("Solo puede consultar su propio horario de atención.", 403);
  }
}

function asegurarAdministrador(req) {
  if (!esAdministrador(req)) {
    throw errorHttp("Solo Administración puede modificar los horarios de atención.", 403);
  }
}

function duracionValida(valor) {
  const dur = Number(valor);
  if (!Number.isInteger(dur) || dur < 5 || dur > 240) {
    throw errorHttp("La duración de cada consulta debe estar entre 5 y 240 minutos.", 400);
  }
  return dur;
}

function sucursalValida(valor) {
  if (valor === undefined || valor === null || String(valor).trim() === "") {
    return "Cochabamba - Central";
  }
  if (typeof valor !== "string" || valor.trim().length > 100) {
    throw errorHttp("La sucursal no es válida (máximo 100 caracteres).", 400);
  }
  return valor.trim();
}

function horaValida(valor, etiqueta) {
  if (typeof valor !== "string" || !/^\d{2}:\d{2}(:\d{2})?$/.test(valor)) {
    throw errorHttp(`La ${etiqueta} no es válida.`, 400);
  }
  const [horas, minutos, segundos = "00"] = valor.split(":").map(Number);
  if (horas > 23 || minutos > 59 || segundos > 59) {
    throw errorHttp(`La ${etiqueta} no es válida.`, 400);
  }
  return `${String(horas).padStart(2, "0")}:${String(minutos).padStart(2, "0")}:${String(segundos).padStart(2, "0")}`;
}

function diaValido(valor) {
  const dia = Number(valor);
  if (!Number.isInteger(dia) || dia < 1 || dia > 7) {
    throw errorHttp("El día de la semana no es válido.", 400);
  }
  return dia;
}

function estadoValido(valor) {
  if (typeof valor !== "string" || !ESTADOS_VALIDOS.has(valor.trim().toLowerCase())) {
    throw errorHttp("El estado del horario debe ser Activo o Inactivo.", 400);
  }
  return valor.trim().toLowerCase() === "activo" ? "Activo" : "Inactivo";
}

function fechaValida(valor) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    throw errorHttp("La fecha consultada no es válida.", 400);
  }
  const fecha = new Date(`${valor}T12:00:00Z`);
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor) {
    throw errorHttp("La fecha consultada no es válida.", 400);
  }
  return valor;
}

function datosHorario(datos, esNuevo) {
  if (!esObjeto(datos)) throw errorHttp("Envíe los datos del horario en formato JSON.", 400);
  const permitidos = ["id_profesional", "dia_semana", "hora_inicio", "hora_fin", "duracion_minutos", "sucursal", "estado"];
  const invalidos = Object.keys(datos).filter((campo) => !permitidos.includes(campo));
  if (invalidos.length) throw errorHttp(`Campo no permitido: ${invalidos.join(", ")}.`, 400);

  const resultado = {};
  if (Object.prototype.hasOwnProperty.call(datos, "id_profesional")) {
    resultado.id_profesional = enteroPositivo(datos.id_profesional);
    if (!resultado.id_profesional) throw errorHttp("El profesional seleccionado no es válido.", 400);
  } else if (esNuevo) {
    throw errorHttp("Seleccione un profesional.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "dia_semana")) {
    resultado.dia_semana = diaValido(datos.dia_semana);
  } else if (esNuevo) {
    throw errorHttp("Seleccione un día de la semana.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "hora_inicio")) {
    resultado.hora_inicio = horaValida(datos.hora_inicio, "hora de inicio");
  } else if (esNuevo) {
    throw errorHttp("Ingrese la hora de inicio.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "hora_fin")) {
    resultado.hora_fin = horaValida(datos.hora_fin, "hora de fin");
  } else if (esNuevo) {
    throw errorHttp("Ingrese la hora de fin.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(datos, "duracion_minutos")) {
    resultado.duracion_minutos = duracionValida(datos.duracion_minutos);
  } else if (esNuevo) {
    resultado.duracion_minutos = 30;
  }
  if (Object.prototype.hasOwnProperty.call(datos, "sucursal")) {
    resultado.sucursal = sucursalValida(datos.sucursal);
  } else if (esNuevo) {
    resultado.sucursal = "Cochabamba - Central";
  }
  if (Object.prototype.hasOwnProperty.call(datos, "estado")) {
    resultado.estado = estadoValido(datos.estado);
  } else if (esNuevo) {
    resultado.estado = "Activo";
  }
  if (!Object.keys(resultado).length) throw errorHttp("Ingrese al menos un dato para guardar.", 400);
  return resultado;
}

async function validarProfesional(idProfesional, conexion) {
  const [filas] = await conexion.execute(
    `SELECT pr.id_profesional, CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
            e.nombre AS especialidad
       FROM PROFESIONALES pr
       LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
      WHERE pr.id_profesional = ? LIMIT 1`,
    [idProfesional]
  );
  if (!filas.length) throw errorHttp("El profesional seleccionado no existe.", 404);
  return filas[0];
}

async function validarBloque(datos, idExcluir, conexion) {
  if (datos.hora_inicio >= datos.hora_fin) {
    throw errorHttp("La hora de fin debe ser posterior a la hora de inicio.", 400);
  }
  const [solapados] = await conexion.execute(
    `SELECT id_horario FROM HORARIOS_PROFESIONALES
      WHERE id_profesional = ? AND dia_semana = ? AND id_horario <> ?
        AND hora_inicio < ? AND hora_fin > ?
      LIMIT 1 FOR UPDATE`,
    [datos.id_profesional, datos.dia_semana, idExcluir || 0, datos.hora_fin, datos.hora_inicio]
  );
  if (solapados.length) {
    throw errorHttp("El bloque horario se superpone con otro horario del profesional.", 409);
  }
}

function datosAhoraBolivia() {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/La_Paz",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());
  const valor = (tipo) => partes.find((parte) => parte.type === tipo)?.value || "";
  const dias = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return {
    dia_semana: dias[valor("weekday")] || 0,
    hora: `${valor("hour")}:${valor("minute")}:${valor("second")}`
  };
}

function normalizarHorario(fila) {
  return {
    ...fila,
    dia_nombre: DIAS[Number(fila.dia_semana) - 1] || "—",
    activo: String(fila.estado || "").toLowerCase() === "activo"
  };
}

function disponibleAhora(horarios) {
  const ahora = datosAhoraBolivia();
  return horarios.some((horario) => {
    const inicio = String(horario.hora_inicio || "").slice(0, 8);
    const fin = String(horario.hora_fin || "").slice(0, 8);
    return horario.activo && Number(horario.dia_semana) === ahora.dia_semana && inicio <= ahora.hora && ahora.hora < fin;
  });
}

async function listarTodos(req, res, next) {
  try {
    const filtros = [];
    const parametros = [];

    if (esProfesional(req)) {
      const propio = idProfesionalPropio(req);
      if (req.query.id_profesional && Number(req.query.id_profesional) !== propio) {
        throw errorHttp("Solo puede consultar su propio horario de atención.", 403);
      }
      filtros.push("h.id_profesional = ?");
      parametros.push(propio);
    } else if (req.query.id_profesional) {
      const idProf = enteroPositivo(req.query.id_profesional);
      if (!idProf) throw errorHttp("El profesional indicado no es válido.", 400);
      filtros.push("h.id_profesional = ?");
      parametros.push(idProf);
    }

    if (req.query.dia_semana) {
      filtros.push("h.dia_semana = ?");
      parametros.push(diaValido(req.query.dia_semana));
    }
    if (req.query.estado) {
      filtros.push("LOWER(COALESCE(h.estado, 'activo')) = LOWER(?)");
      parametros.push(estadoValido(req.query.estado));
    }
    if (typeof req.query.q === "string" && req.query.q.trim()) {
      const patron = `%${req.query.q.trim().slice(0, 100)}%`;
      filtros.push("(pr.nombre LIKE ? OR pr.apellido_pa LIKE ? OR pr.apellido_ma LIKE ? OR e.nombre LIKE ? OR h.sucursal LIKE ?)");
      parametros.push(patron, patron, patron, patron, patron);
    }

    const donde = filtros.length ? `WHERE ${filtros.join(" AND ")}` : "";
    const [filas] = await pool.execute(
      `SELECT h.id_horario, h.id_profesional, h.dia_semana, h.hora_inicio, h.hora_fin,
              COALESCE(h.duracion_minutos, 30) AS duracion_minutos,
              COALESCE(NULLIF(TRIM(h.sucursal), ''), 'Cochabamba - Central') AS sucursal,
              h.estado,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              e.nombre AS especialidad
         FROM HORARIOS_PROFESIONALES h
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = h.id_profesional
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         ${donde}
        ORDER BY pr.nombre, pr.apellido_pa, h.dia_semana, h.hora_inicio, h.id_horario`,
      parametros
    );
    const items = filas.map(normalizarHorario);
    return res.json({ items, disponible_ahora: esProfesional(req) ? disponibleAhora(items) : null });
  } catch (error) {
    return next(error);
  }
}

async function listarPorProfesional(req, res, next) {
  try {
    const idProfesional = enteroPositivo(req.params.id);
    if (!idProfesional) throw errorHttp("Identificador de profesional inválido.", 400);
    asegurarAccesoProfesional(req, idProfesional);
    const profesional = await validarProfesional(idProfesional, pool);
    const [filas] = await pool.execute(
      `SELECT id_horario, id_profesional, dia_semana, hora_inicio, hora_fin,
              COALESCE(duracion_minutos, 30) AS duracion_minutos,
              COALESCE(NULLIF(TRIM(sucursal), ''), 'Cochabamba - Central') AS sucursal,
              estado
         FROM HORARIOS_PROFESIONALES
        WHERE id_profesional = ?
        ORDER BY dia_semana, hora_inicio, id_horario`,
      [idProfesional]
    );
    const items = filas.map(normalizarHorario);
    return res.json({ profesional, items, disponible_ahora: disponibleAhora(items) });
  } catch (error) {
    return next(error);
  }
}

async function miHorario(req, res, next) {
  try {
    const idProfesional = idProfesionalPropio(req);
    req.params.id = String(idProfesional);
    return listarPorProfesional(req, res, next);
  } catch (error) {
    return next(error);
  }
}

async function obtenerDisponibilidad(req, res, next) {
  try {
    const idProfesional = enteroPositivo(req.query.id_profesional);
    if (!idProfesional) throw errorHttp("Seleccione un profesional válido.", 400);
    const fecha = fechaValida(req.query.fecha);
    const idCita = req.query.id_cita ? enteroPositivo(req.query.id_cita) : 0;
    if (req.query.id_cita && !idCita) throw errorHttp("La cita a excluir no es válida.", 400);
    asegurarAccesoProfesional(req, idProfesional);
    const profesional = await validarProfesional(idProfesional, pool);
    const [horarios, citas] = await Promise.all([
      pool.execute(
        `SELECT id_horario, dia_semana, hora_inicio, hora_fin,
                COALESCE(duracion_minutos, 30) AS duracion_minutos,
                COALESCE(NULLIF(TRIM(sucursal), ''), 'Cochabamba - Central') AS sucursal,
                estado
           FROM HORARIOS_PROFESIONALES
          WHERE id_profesional = ? AND dia_semana = WEEKDAY(?) + 1
            AND LOWER(COALESCE(estado, 'activo')) = 'activo'
          ORDER BY hora_inicio, id_horario`,
        [idProfesional, fecha]
      ),
      pool.execute(
        `SELECT id_cita, hora, COALESCE(duracion_minutos, 30) AS duracion_minutos
           FROM CITAS
          WHERE id_profesional = ? AND fecha = ? AND id_cita <> ?
            AND LOWER(COALESCE(estado, 'pendiente')) <> 'cancelada'
          ORDER BY hora`,
        [idProfesional, fecha, idCita]
      )
    ]);
    const bloques = horarios[0].map(normalizarHorario);
    const citasActivas = citas[0].map((c) => {
      const inicio = minutosDesdeHora(c.hora);
      const duracion = Math.max(5, Number(c.duracion_minutos || 30));
      return {
        id_cita: c.id_cita,
        hora: String(c.hora).slice(0, 5),
        inicio,
        fin: inicio === null ? null : inicio + duracion
      };
    }).filter((c) => c.inicio !== null);

    const slots = [];
    for (const bloque of bloques) {
      const inicioMin = minutosDesdeHora(bloque.hora_inicio);
      const finMin = minutosDesdeHora(bloque.hora_fin);
      const duracion = Math.max(5, Number(bloque.duracion_minutos || 30));
      if (inicioMin === null || finMin === null) continue;
      for (let cursor = inicioMin; cursor + duracion <= finMin; cursor += duracion) {
        const slotFin = cursor + duracion;
        const ocupado = citasActivas.some((c) => c.inicio < slotFin && c.fin > cursor);
        slots.push({
          hora: formatearMinutos(cursor),
          hora_fin: formatearMinutos(slotFin),
          duracion_minutos: duracion,
          sucursal: bloque.sucursal,
          disponible: !ocupado
        });
      }
    }

    return res.json({
      fecha,
      profesional,
      bloques,
      slots,
      slots_disponibles: slots.filter((s) => s.disponible).map((s) => s.hora),
      horas_ocupadas: citasActivas.map((c) => c.hora)
    });
  } catch (error) {
    return next(error);
  }
}

async function crear(req, res, next) {
  const conexion = await pool.getConnection();
  try {
    asegurarAdministrador(req);
    const datos = datosHorario(req.body, true);
    await conexion.beginTransaction();
    await validarProfesional(datos.id_profesional, conexion);
    await validarBloque(datos, null, conexion);
    const [resultado] = await conexion.execute(
      `INSERT INTO HORARIOS_PROFESIONALES
        (id_profesional, dia_semana, hora_inicio, hora_fin, duracion_minutos, sucursal, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [datos.id_profesional, datos.dia_semana, datos.hora_inicio, datos.hora_fin, datos.duracion_minutos, datos.sucursal, datos.estado]
    );
    await registrarAuditoria({
      req,
      accion: "CREAR_HORARIO",
      modulo: "horarios",
      idRegistro: resultado.insertId,
      descripcion: `Horario creado para profesional #${datos.id_profesional} (día ${datos.dia_semana} ${datos.hora_inicio}-${datos.hora_fin})`
    }, conexion);
    await conexion.commit();
    return res.status(201).json({ mensaje: "Horario registrado correctamente.", id: resultado.insertId });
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
    asegurarAdministrador(req);
    const idHorario = enteroPositivo(req.params.id);
    if (!idHorario) throw errorHttp("Identificador de horario inválido.", 400);
    const cambios = datosHorario(req.body, false);
    await conexion.beginTransaction();
    const [existentes] = await conexion.execute(
      `SELECT id_horario, id_profesional, dia_semana, hora_inicio, hora_fin, duracion_minutos, sucursal, estado
         FROM HORARIOS_PROFESIONALES WHERE id_horario = ? LIMIT 1 FOR UPDATE`,
      [idHorario]
    );
    if (!existentes.length) throw errorHttp("No se encontró el horario solicitado.", 404);
    const datos = { ...existentes[0], ...cambios };
    await validarProfesional(datos.id_profesional, conexion);
    await validarBloque(datos, idHorario, conexion);
    const campos = Object.keys(cambios);
    await conexion.execute(
      `UPDATE HORARIOS_PROFESIONALES
          SET ${campos.map((campo) => `\`${campo}\` = ?`).join(", ")}
        WHERE id_horario = ?`,
      [...campos.map((campo) => datos[campo]), idHorario]
    );
    await registrarAuditoria({
      req,
      accion: "MODIFICAR_HORARIO",
      modulo: "horarios",
      idRegistro: idHorario,
      descripcion: `Horario #${idHorario} actualizado`
    }, conexion);
    await conexion.commit();
    return res.json({ mensaje: "Horario actualizado correctamente." });
  } catch (error) {
    await conexion.rollback();
    return next(error);
  } finally {
    conexion.release();
  }
}

async function eliminar(req, res, next) {
  try {
    asegurarAdministrador(req);
    const idHorario = enteroPositivo(req.params.id);
    if (!idHorario) throw errorHttp("Identificador de horario inválido.", 400);
    const [resultado] = await pool.execute("DELETE FROM HORARIOS_PROFESIONALES WHERE id_horario = ?", [idHorario]);
    if (!resultado.affectedRows) throw errorHttp("No se encontró el horario solicitado.", 404);
    await registrarAuditoria({
      req,
      accion: "ELIMINAR_HORARIO",
      modulo: "horarios",
      idRegistro: idHorario,
      descripcion: `Horario #${idHorario} eliminado`
    });
    return res.json({ mensaje: "Horario eliminado correctamente." });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listarTodos,
  listarPorProfesional,
  miHorario,
  obtenerDisponibilidad,
  crear,
  actualizar,
  eliminar
};
