const pool = require("../config/db");
const {
  errorHttp,
  esAdministrador,
  minutosDesdeHora,
  formatearMinutos
} = require("../services/isolationService");
const { registrarAuditoria } = require("../services/auditService");

const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

function asegurarSoloAdmin(req) {
  if (!esAdministrador(req.usuario)) {
    throw errorHttp("Solo Administración está autorizada para modificar la configuración pública.", 403);
  }
}

function esObjeto(v) {
  return v && !Array.isArray(v) && typeof v === "object";
}

function limpiarTexto(valor, max) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio ? limpio.slice(0, max) : null;
}

function formatearNombrePropio(texto) {
  return String(texto || "")
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

function contextoHoyBolivia() {
  const ahora = new Date();
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(ahora);

  const mapa = Object.fromEntries(partes.map((p) => [p.type, p.value]));
  const diaMapa = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return {
    fecha: `${mapa.year}-${mapa.month}-${mapa.day}`,
    diaSemana: diaMapa[mapa.weekday] || 1,
    horaActualMin: Number(mapa.hour) * 60 + Number(mapa.minute)
  };
}

function calcularTurnosHoy(bloquesHoy, citasOcupadasSet, horaActualMin) {
  if (!bloquesHoy.length) {
    return { total: 0, disponibles: 0, horarios_disponibles: [] };
  }
  const horariosDisponibles = [];
  let total = 0;

  for (const bloque of bloquesHoy) {
    const ini = minutosDesdeHora(bloque.hora_inicio);
    const fin = minutosDesdeHora(bloque.hora_fin);
    const duracion = Math.max(5, Number(bloque.duracion_minutos || 30));
    for (let m = ini; m + duracion <= fin; m += duracion) {
      total += 1;
      const hhmm = formatearMinutos(m);
      if (m > horaActualMin && !citasOcupadasSet.has(hhmm)) {
        horariosDisponibles.push(hhmm);
      }
    }
  }

  return {
    total,
    disponibles: horariosDisponibles.length,
    horarios_disponibles: horariosDisponibles.slice(0, 12)
  };
}

function resumirHorarioGeneral(horarios) {
  if (!horarios.length) return null;
  const dias = [...new Set(horarios.map((h) => Number(h.dia_semana)).filter((d) => d >= 1 && d <= 7))].sort((a, b) => a - b);
  const horasIni = horarios.map((h) => String(h.hora_inicio).slice(0, 5)).sort();
  const horasFin = horarios.map((h) => String(h.hora_fin).slice(0, 5)).sort();
  const primerDia = DIAS[dias[0] - 1] || "Lunes";
  const ultimoDia = DIAS[dias[dias.length - 1] - 1] || "Sábado";
  const rangoDias = dias.length === 1 ? primerDia : `${primerDia} a ${ultimoDia}`;
  const minIni = horasIni[0];
  const maxFin = horasFin[horasFin.length - 1];
  return `${rangoDias}: ${minIni} - ${maxFin} (según horario de cada profesional)`;
}

async function obtenerResumenPublico(_req, res, next) {
  try {
    const [[configRow]] = await pool.execute(
      `SELECT nombre_institucion, subtitulo, descripcion_portada,
              sobre_nosotros, mision, enfoque_institucional,
              telefono, whatsapp, correo, horario_general,
              facebook, instagram, imagen_portada
         FROM CONFIGURACION_INSTITUCIONAL
        WHERE id_config = 1
        LIMIT 1`
    );

    const [sucursales] = await pool.execute(
      `SELECT id_sucursal, nombre, direccion, telefono
         FROM SUCURSALES
        WHERE LOWER(COALESCE(estado, 'activo')) = 'activo'
        ORDER BY nombre ASC`
    );

    const [especialidades] = await pool.execute(
      `SELECT id_especialidad, nombre, descripcion
         FROM ESPECIALIDADES
        WHERE LOWER(COALESCE(estado, 'activo')) = 'activo'
        ORDER BY nombre ASC`
    );

    const [servicios] = await pool.execute(
      `SELECT s.id_servicio, s.nombre_servicio, s.descripcion, s.id_especialidad
         FROM SERVICIOS s
         INNER JOIN ESPECIALIDADES e ON e.id_especialidad = s.id_especialidad
        WHERE LOWER(COALESCE(s.estado, 'activo')) = 'activo'
          AND LOWER(COALESCE(e.estado, 'activo')) = 'activo'
        ORDER BY s.nombre_servicio ASC`
    );

    const [profesionalesRows] = await pool.execute(
      `SELECT pr.id_profesional,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS nombre_completo,
              pr.cargo,
              pr.id_especialidad,
              e.nombre AS especialidad_principal
         FROM PROFESIONALES pr
         INNER JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
        WHERE LOWER(COALESCE(pr.estado, 'activo')) = 'activo'
          AND LOWER(COALESCE(e.estado, 'activo')) = 'activo'
        ORDER BY e.nombre ASC, pr.nombre ASC, pr.apellido_pa ASC`
    );

    const [profEspecialidades] = await pool.execute(
      `SELECT pe.id_profesional, pe.id_especialidad, e.nombre AS especialidad, pe.es_principal
         FROM PROFESIONAL_ESPECIALIDADES pe
         INNER JOIN ESPECIALIDADES e ON e.id_especialidad = pe.id_especialidad
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = pe.id_profesional
        WHERE pe.activo = 1
          AND LOWER(COALESCE(e.estado, 'activo')) = 'activo'
          AND LOWER(COALESCE(pr.estado, 'activo')) = 'activo'
        ORDER BY pe.es_principal DESC, e.nombre ASC`
    );

    const [horariosRows] = await pool.execute(
      `SELECT h.id_horario, h.id_profesional, h.dia_semana, h.hora_inicio, h.hora_fin,
              h.duracion_minutos, COALESCE(NULLIF(TRIM(h.sucursal), ''), 'Cochabamba - Central') AS sucursal
         FROM HORARIOS_PROFESIONALES h
         INNER JOIN PROFESIONALES pr ON pr.id_profesional = h.id_profesional
        WHERE LOWER(COALESCE(h.estado, 'activo')) = 'activo'
          AND LOWER(COALESCE(pr.estado, 'activo')) = 'activo'
        ORDER BY h.sucursal ASC, h.dia_semana ASC, h.hora_inicio ASC`
    );

    const hoy = contextoHoyBolivia();
    const [citasHoyRows] = await pool.execute(
      `SELECT id_profesional, TIME_FORMAT(hora, '%H:%i') AS hora_hhmm
         FROM CITAS
        WHERE fecha = ?
          AND LOWER(COALESCE(estado, '')) <> 'cancelada'`,
      [hoy.fecha]
    );

    const ocupadasPorProfesional = new Map();
    for (const fila of citasHoyRows) {
      if (!ocupadasPorProfesional.has(fila.id_profesional)) {
        ocupadasPorProfesional.set(fila.id_profesional, new Set());
      }
      ocupadasPorProfesional.get(fila.id_profesional).add(fila.hora_hhmm);
    }

    const especialidadesPorProf = new Map();
    for (const pe of profEspecialidades) {
      if (!especialidadesPorProf.has(pe.id_profesional)) {
        especialidadesPorProf.set(pe.id_profesional, []);
      }
      especialidadesPorProf.get(pe.id_profesional).push({
        id_especialidad: pe.id_especialidad,
        nombre: pe.especialidad,
        es_principal: Boolean(pe.es_principal)
      });
    }

    const horariosPorProf = new Map();
    for (const h of horariosRows) {
      if (!horariosPorProf.has(h.id_profesional)) {
        horariosPorProf.set(h.id_profesional, []);
      }
      horariosPorProf.get(h.id_profesional).push({
        id_horario: h.id_horario,
        dia_semana: Number(h.dia_semana),
        dia_nombre: DIAS[Number(h.dia_semana) - 1] || "",
        hora_inicio: String(h.hora_inicio).slice(0, 5),
        hora_fin: String(h.hora_fin).slice(0, 5),
        duracion_minutos: Number(h.duracion_minutos || 30),
        sucursal: h.sucursal
      });
    }

    const profesionales = profesionalesRows.map((pr) => {
      const listaEsp = especialidadesPorProf.get(pr.id_profesional) || [
        { id_especialidad: pr.id_especialidad, nombre: pr.especialidad_principal, es_principal: true }
      ];
      const bloques = horariosPorProf.get(pr.id_profesional) || [];
      const bloquesHoy = bloques.filter((b) => b.dia_semana === hoy.diaSemana);
      const turnosHoy = calcularTurnosHoy(
        bloquesHoy,
        ocupadasPorProfesional.get(pr.id_profesional) || new Set(),
        hoy.horaActualMin
      );
      const sucursalesProf = [...new Set(bloques.map((b) => b.sucursal))];

      return {
        id_profesional: pr.id_profesional,
        nombre_completo: formatearNombrePropio(pr.nombre_completo),
        cargo: pr.cargo || pr.especialidad_principal,
        id_especialidad: pr.id_especialidad,
        especialidad: pr.especialidad_principal,
        especialidades: listaEsp,
        sucursales: sucursalesProf,
        horarios: bloques,
        turnos_hoy: {
          fecha: hoy.fecha,
          dia_nombre: DIAS[hoy.diaSemana - 1] || "",
          ...turnosHoy
        }
      };
    });

    const especialidadesEnriquecidas = especialidades.map((esp) => {
      const serviciosEsp = servicios.filter((s) => Number(s.id_especialidad) === Number(esp.id_especialidad));
      const profsEsp = profesionales.filter((pr) =>
        pr.especialidades.some((pe) => Number(pe.id_especialidad) === Number(esp.id_especialidad))
      );
      return {
        id_especialidad: esp.id_especialidad,
        nombre: esp.nombre,
        descripcion: esp.descripcion || "",
        servicios: serviciosEsp.map((s) => ({
          id_servicio: s.id_servicio,
          nombre_servicio: s.nombre_servicio,
          descripcion: s.descripcion || ""
        })),
        profesionales: profsEsp.map((pr) => ({
          id_profesional: pr.id_profesional,
          nombre_completo: pr.nombre_completo,
          cargo: pr.cargo,
          sucursales: pr.sucursales
        })),
        total_profesionales: profsEsp.length
      };
    });

    const institucion = configRow || {
      nombre_institucion: "Policlínica Rivera",
      subtitulo: "Centro Médico Integral - Cochabamba",
      descripcion_portada: "Atención médica integral con profesionales capacitados y horarios organizados.",
      sobre_nosotros: "Policlínica Rivera es un centro de salud en Cochabamba orientado al cuidado integral de la salud y bienestar.",
      mision: "Brindar atención médica personalizada, oportuna y profesional.",
      enfoque_institucional: "Trabajo coordinado entre especialidades con trato humano y responsable.",
      telefono: null,
      whatsapp: null,
      correo: null,
      horario_general: null,
      facebook: null,
      instagram: null,
      imagen_portada: "/assets/portada-clinica.jpg"
    };

    const horarioGeneralCalculado = institucion.horario_general || resumirHorarioGeneral(horariosRows);

    return res.json({
      institucion: {
        ...institucion,
        horario_general_efectivo: horarioGeneralCalculado
      },
      sucursales,
      especialidades: especialidadesEnriquecidas,
      profesionales,
      fecha_actualizacion_datos: new Date().toISOString()
    });
  } catch (error) {
    return next(error);
  }
}

async function obtenerConfiguracionPublica(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    const [[item]] = await pool.execute("SELECT * FROM CONFIGURACION_INSTITUCIONAL WHERE id_config = 1 LIMIT 1");
    return res.json({ item: item || null });
  } catch (error) {
    return next(error);
  }
}

function imagenPortadaValida(valor) {
  if (typeof valor !== "string") return "/assets/portada-clinica.jpg";
  const s = valor.trim();
  if (!s) return "/assets/portada-clinica.jpg";
  if (/^\/assets\/[a-zA-Z0-9._-]+$/.test(s) || /^assets\/[a-zA-Z0-9._-]+$/.test(s)) {
    return s.startsWith("/") ? s : `/${s}`;
  }
  throw errorHttp("La imagen de portada debe ser una ruta válida dentro de /assets/ (ej. /assets/portada-clinica.jpg).", 400);
}

async function actualizarConfiguracionPublica(req, res, next) {
  try {
    asegurarSoloAdmin(req);
    if (!esObjeto(req.body)) throw errorHttp("Envíe los datos en formato JSON.", 400);

    const [[actual]] = await pool.execute("SELECT * FROM CONFIGURACION_INSTITUCIONAL WHERE id_config = 1 LIMIT 1");
    if (!actual) throw errorHttp("No se encontró la configuración institucional base.", 404);

    const nombreInstitucion = req.body.nombre_institucion !== undefined
      ? limpiarTexto(req.body.nombre_institucion, 140)
      : actual.nombre_institucion;
    if (!nombreInstitucion) throw errorHttp("El nombre de la institución es obligatorio.", 400);

    const subtitulo = req.body.subtitulo !== undefined ? limpiarTexto(req.body.subtitulo, 180) : actual.subtitulo;
    const descripcionPortada = req.body.descripcion_portada !== undefined
      ? limpiarTexto(req.body.descripcion_portada, 600)
      : actual.descripcion_portada;
    const sobreNosotros = req.body.sobre_nosotros !== undefined
      ? limpiarTexto(req.body.sobre_nosotros, 2000)
      : actual.sobre_nosotros;
    const mision = req.body.mision !== undefined ? limpiarTexto(req.body.mision, 1500) : actual.mision;
    const enfoque = req.body.enfoque_institucional !== undefined
      ? limpiarTexto(req.body.enfoque_institucional, 1500)
      : actual.enfoque_institucional;

    const telefono = req.body.telefono !== undefined ? limpiarTexto(req.body.telefono, 60) : actual.telefono;
    const whatsapp = req.body.whatsapp !== undefined ? limpiarTexto(req.body.whatsapp, 60) : actual.whatsapp;
    const correo = req.body.correo !== undefined ? limpiarTexto(req.body.correo, 140) : actual.correo;
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      throw errorHttp("El correo electrónico institucional no tiene un formato válido.", 400);
    }
    const horarioGeneral = req.body.horario_general !== undefined
      ? limpiarTexto(req.body.horario_general, 220)
      : actual.horario_general;
    const facebook = req.body.facebook !== undefined ? limpiarTexto(req.body.facebook, 180) : actual.facebook;
    const instagram = req.body.instagram !== undefined ? limpiarTexto(req.body.instagram, 180) : actual.instagram;
    const imagenPortada = req.body.imagen_portada !== undefined
      ? imagenPortadaValida(req.body.imagen_portada)
      : actual.imagen_portada;

    await pool.execute(
      `UPDATE CONFIGURACION_INSTITUCIONAL
          SET nombre_institucion = ?,
              subtitulo = ?,
              descripcion_portada = ?,
              sobre_nosotros = ?,
              mision = ?,
              enfoque_institucional = ?,
              telefono = ?,
              whatsapp = ?,
              correo = ?,
              horario_general = ?,
              facebook = ?,
              instagram = ?,
              imagen_portada = ?
        WHERE id_config = 1`,
      [
        nombreInstitucion,
        subtitulo || actual.subtitulo,
        descripcionPortada || actual.descripcion_portada,
        sobreNosotros || actual.sobre_nosotros,
        mision || actual.mision,
        enfoque || actual.enfoque_institucional,
        telefono,
        whatsapp,
        correo,
        horarioGeneral,
        facebook,
        instagram,
        imagenPortada
      ]
    );

    await registrarAuditoria({
      req,
      accion: "ACTUALIZAR_CONFIG_PUBLICA",
      modulo: "configuracion-publica",
      idRegistro: "1",
      descripcion: "Configuración institucional pública actualizada"
    });

    const [[actualizado]] = await pool.execute("SELECT * FROM CONFIGURACION_INSTITUCIONAL WHERE id_config = 1 LIMIT 1");
    return res.json({ mensaje: "Información institucional actualizada correctamente.", item: actualizado });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  obtenerResumenPublico,
  obtenerConfiguracionPublica,
  actualizarConfiguracionPublica
};
