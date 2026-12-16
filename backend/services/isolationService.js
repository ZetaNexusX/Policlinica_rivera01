const pool = require("../config/db");

function errorHttp(mensaje, estado) {
  const error = new Error(mensaje);
  error.status = estado;
  return error;
}

function enteroPositivo(valor) {
  const numero = Number.parseInt(String(valor), 10);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
}

function esAdministrador(usuario) {
  return String(usuario?.rol || "").toLowerCase() === "administrador";
}

function esProfesional(usuario) {
  return String(usuario?.rol || "").toLowerCase() === "profesional";
}

function esEmpleado(usuario) {
  const rol = String(usuario?.rol || "").toLowerCase();
  return rol === "empleado" || rol === "recepcionista";
}

function esRecepcionista(usuario) {
  return esEmpleado(usuario);
}

function asegurarAdministrador(usuario, mensaje = "Solo el Administrador tiene permiso para realizar esta operación.") {
  if (!esAdministrador(usuario)) {
    throw errorHttp(mensaje, 403);
  }
}

function bloquearCobroProfesional(usuario) {
  if (esProfesional(usuario)) {
    throw errorHttp(
      "Los profesionales médicos no pueden procesar cobros ni modificar pagos. Envíe la cuenta pendiente a Recepción.",
      403
    );
  }
}

function obtenerIdProfesionalPropio(usuario, mensaje = "Su cuenta Profesional debe estar vinculada a un profesional con especialidad para acceder a este módulo.") {
  if (!esProfesional(usuario)) return null;
  const id = enteroPositivo(usuario?.id_profesional);
  if (!id) throw errorHttp(mensaje, 403);
  return id;
}

async function obtenerEspecialidadesDeProfesionalPorId(idProfesional, conexion = pool) {
  const id = enteroPositivo(idProfesional);
  if (!id) return [];

  const [asignadas] = await conexion.execute(
    `SELECT pe.id_especialidad
       FROM PROFESIONAL_ESPECIALIDADES pe
       INNER JOIN ESPECIALIDADES e ON e.id_especialidad = pe.id_especialidad
      WHERE pe.id_profesional = ?
        AND pe.activo = 1
        AND LOWER(COALESCE(e.estado, 'activo')) = 'activo'
      ORDER BY pe.es_principal DESC, pe.id_especialidad ASC`,
    [id]
  );

  const ids = asignadas.map((r) => enteroPositivo(r.id_especialidad)).filter(Boolean);
  if (ids.length) return [...new Set(ids)];

  const [base] = await conexion.execute(
    "SELECT id_especialidad FROM PROFESIONALES WHERE id_profesional = ? LIMIT 1",
    [id]
  );
  const idBase = base.length ? enteroPositivo(base[0].id_especialidad) : null;
  return idBase ? [idBase] : [];
}

async function obtenerEspecialidadesProfesional(usuario, conexion = pool) {
  const idProf = obtenerIdProfesionalPropio(usuario);
  if (!idProf) return [];

  if (Array.isArray(usuario?.especialidades_ids) && usuario.especialidades_ids.length) {
    const validas = usuario.especialidades_ids.map(enteroPositivo).filter(Boolean);
    if (validas.length) return [...new Set(validas)];
  }

  const ids = await obtenerEspecialidadesDeProfesionalPorId(idProf, conexion);
  if (!ids.length) {
    throw errorHttp("Su perfil profesional no tiene una especialidad asignada.", 403);
  }
  return ids;
}

async function obtenerIdEspecialidadPropia(usuario, conexion = pool) {
  const ids = await obtenerEspecialidadesProfesional(usuario, conexion);
  return ids.length ? ids[0] : null;
}

async function asegurarPacienteDeProfesional(idPaciente, idProfesional, conexion = pool) {
  if (!idProfesional) return true;
  const [filas] = await conexion.execute(
    `SELECT 1 FROM PACIENTE_PROFESIONALES
      WHERE id_paciente = ? AND id_profesional = ? AND activo = 1
      LIMIT 1`,
    [idPaciente, idProfesional]
  );
  if (!filas.length) {
    throw errorHttp("No tiene autorización para acceder o modificar información de este paciente.", 403);
  }
  return true;
}

function minutosDesdeHora(horaTexto) {
  const partes = String(horaTexto || "").trim().split(":");
  if (partes.length < 2) return null;
  const h = Number(partes[0]);
  const m = Number(partes[1]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function formatearMinutos(minutos) {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

async function validarCitaContraHorario({ id_profesional, fecha, hora, id_cita_excluir = 0, estado = "Pendiente" }, conexion = pool) {
  if (String(estado || "").toLowerCase() === "cancelada") {
    return { duracion_minutos: null, sucursal: null };
  }

  const minutosCita = minutosDesdeHora(hora);
  if (minutosCita === null) {
    throw errorHttp("La hora de la cita no es válida.", 400);
  }

  const [bloques] = await conexion.execute(
    `SELECT id_horario, hora_inicio, hora_fin, COALESCE(duracion_minutos, 30) AS duracion_minutos, sucursal
       FROM HORARIOS_PROFESIONALES
      WHERE id_profesional = ?
        AND dia_semana = WEEKDAY(?) + 1
        AND LOWER(COALESCE(estado, 'activo')) = 'activo'
      ORDER BY hora_inicio`,
    [id_profesional, fecha]
  );

  if (!bloques.length) {
    throw errorHttp("El profesional no tiene horario de atención activo para la fecha seleccionada.", 409);
  }

  const bloqueValido = bloques.find((bloque) => {
    const inicio = minutosDesdeHora(bloque.hora_inicio);
    const fin = minutosDesdeHora(bloque.hora_fin);
    const duracion = Math.max(5, Number(bloque.duracion_minutos || 30));
    if (inicio === null || fin === null) return false;
    if (minutosCita < inicio || minutosCita + duracion > fin) return false;
    return (minutosCita - inicio) % duracion === 0;
  });

  if (!bloqueValido) {
    throw errorHttp(
      "La hora seleccionada está fuera del horario de atención o no coincide con la duración de consulta del profesional.",
      409
    );
  }

  const duracionNueva = Math.max(5, Number(bloqueValido.duracion_minutos || 30));
  const finNueva = minutosCita + duracionNueva;

  const [citasExistentes] = await conexion.execute(
    `SELECT id_cita, hora, COALESCE(duracion_minutos, ?) AS duracion_minutos
       FROM CITAS
      WHERE id_profesional = ?
        AND fecha = ?
        AND id_cita <> ?
        AND LOWER(COALESCE(estado, 'pendiente')) <> 'cancelada'
      FOR UPDATE`,
    [duracionNueva, id_profesional, fecha, id_cita_excluir || 0]
  );

  for (const cita of citasExistentes) {
    const inicioExistente = minutosDesdeHora(cita.hora);
    if (inicioExistente === null) continue;
    const duracionExistente = Math.max(5, Number(cita.duracion_minutos || duracionNueva));
    const finExistente = inicioExistente + duracionExistente;
    if (inicioExistente < finNueva && finExistente > minutosCita) {
      throw errorHttp("El profesional ya tiene una cita registrada en ese horario.", 409);
    }
  }

  return {
    duracion_minutos: duracionNueva,
    sucursal: bloqueValido.sucursal || "Cochabamba - Central"
  };
}

module.exports = {
  errorHttp,
  enteroPositivo,
  esAdministrador,
  esProfesional,
  esEmpleado,
  esRecepcionista,
  asegurarAdministrador,
  bloquearCobroProfesional,
  obtenerIdProfesionalPropio,
  obtenerIdEspecialidadPropia,
  obtenerEspecialidadesProfesional,
  obtenerEspecialidadesDeProfesionalPorId,
  asegurarPacienteDeProfesional,
  minutosDesdeHora,
  formatearMinutos,
  validarCitaContraHorario
};
