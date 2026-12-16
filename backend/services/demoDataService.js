const pool = require("../config/db");
const { crearHashContrasena, permisosProfesionalIniciales } = require("./securityService");

const PREFIJO_DEMO = "DATOS DEMOSTRATIVOS - NO CORRESPONDEN A ATENCIONES REALES.";
const MARCA_DEMO = "[DEMO]";
const PREFIJO_CI_DEMO = "DEMO-P";
const PREFIJO_COMPROBANTE_DEMO = "DEMO-CMP-";

function recortar(texto, max) {
  const s = String(texto || "").trim();
  return s.length > max ? s.slice(0, max) : s;
}

function formatearFechaISO(fecha) {
  return fecha.toISOString().slice(0, 10);
}

function calcularFechaNacimientoPorEdad(edadAnios, indice) {
  const hoy = new Date();
  const anio = hoy.getUTCFullYear() - edadAnios;
  // Mes y día anteriores al mes actual (o enero-noviembre) para que la edad cumplida sea exacta.
  const mes = (indice * 2) % 10; // enero (0) .. octubre (9)
  const dia = 5 + ((indice * 7) % 20); // 5 .. 24
  const fecha = new Date(Date.UTC(anio, mes, dia));
  return formatearFechaISO(fecha);
}

function minutosDesdeHora(horaTexto) {
  const [h, m] = String(horaTexto || "00:00").split(":").map(Number);
  return h * 60 + m;
}

function formatearMinutos(minutos) {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}

function diaSemanaISO(fechaTexto) {
  const d = new Date(`${fechaTexto}T12:00:00Z`);
  const day = d.getUTCDay(); // 0=Dom .. 6=Sab
  return day === 0 ? 7 : day; // 1=Lun .. 7=Dom (igual a MySQL WEEKDAY()+1)
}

function clasificarEspecialidad(nombreEsp) {
  const n = String(nombreEsp || "").toLowerCase();
  if (n.includes("odont")) return "odontologia";
  if (n.includes("fisio")) return "fisioterapia";
  if (n.includes("manicur")) return "manicura";
  if (n.includes("pediatr")) return "pediatria";
  if (n.includes("suero")) return "sueroterapia";
  return "general";
}

const NOMBRES_ADULTOS = [
  { nombre: "Mateo", apellido_pa: "Quispe", apellido_ma: "Vargas", sexo: "Masculino" },
  { nombre: "Valentina", apellido_pa: "Rojas", apellido_ma: "Mendoza", sexo: "Femenino" },
  { nombre: "Sebastián", apellido_pa: "Torrico", apellido_ma: "Salazar", sexo: "Masculino" },
  { nombre: "Camila", apellido_pa: "Flores", apellido_ma: "Gutiérrez", sexo: "Femenino" },
  { nombre: "Thiago", apellido_pa: "Mamani", apellido_ma: "Guzmán", sexo: "Masculino" },
  { nombre: "Sofía", apellido_pa: "Aranibar", apellido_ma: "Céspedes", sexo: "Femenino" },
  { nombre: "Luciano", apellido_pa: "Mercado", apellido_ma: "Pinto", sexo: "Masculino" },
  { nombre: "Isabella", apellido_pa: "Claros", apellido_ma: "Camacho", sexo: "Femenino" },
  { nombre: "Gabriel", apellido_pa: "Montaño", apellido_ma: "Fernández", sexo: "Masculino" },
  { nombre: "Mariana", apellido_pa: "Cabrera", apellido_ma: "Paredes", sexo: "Femenino" },
  { nombre: "Diego", apellido_pa: "Velasco", apellido_ma: "Siles", sexo: "Masculino" },
  { nombre: "Luciana", apellido_pa: "Gómez", apellido_ma: "Zeballos", sexo: "Femenino" },
  { nombre: "Andrés", apellido_pa: "Herbas", apellido_ma: "Linares", sexo: "Masculino" },
  { nombre: "Paula", apellido_pa: "Borda", apellido_ma: "Villarroel", sexo: "Femenino" },
  { nombre: "Joaquín", apellido_pa: "Sejas", apellido_ma: "Quiroga", sexo: "Masculino" },
  { nombre: "Daniela", apellido_pa: "Orellana", apellido_ma: "Balderrama", sexo: "Femenino" },
  { nombre: "Nicolás", apellido_pa: "Cuéllar", apellido_ma: "Ríos", sexo: "Masculino" },
  { nombre: "Fernanda", apellido_pa: "Paz", apellido_ma: "Alarcón", sexo: "Femenino" },
  { nombre: "Rodrigo", apellido_pa: "Navarro", apellido_ma: "Terrazas", sexo: "Masculino" },
  { nombre: "Valeria", apellido_pa: "Suárez", apellido_ma: "Medrano", sexo: "Femenino" },
  { nombre: "Alejandro", apellido_pa: "Soliz", apellido_ma: "Peredo", sexo: "Masculino" },
  { nombre: "Natalia", apellido_pa: "Cárdenas", apellido_ma: "Rivera", sexo: "Femenino" },
  { nombre: "Mauricio", apellido_pa: "Zambrana", apellido_ma: "Vega", sexo: "Masculino" },
  { nombre: "Andrea", apellido_pa: "Castellanos", apellido_ma: "Morales", sexo: "Femenino" },
  { nombre: "Ignacio", apellido_pa: "Ayala", apellido_ma: "Ibarra", sexo: "Masculino" },
  { nombre: "Carolina", apellido_pa: "Sandoval", apellido_ma: "Peña", sexo: "Femenino" },
  { nombre: "Sergio", apellido_pa: "Córdova", apellido_ma: "Bustos", sexo: "Masculino" },
  { nombre: "Adriana", apellido_pa: "Miranda", apellido_ma: "Luján", sexo: "Femenino" }
];

const NOMBRES_PEDIATRICOS = [
  { nombre: "Gael", apellido_pa: "Choque", apellido_ma: "Morales", sexo: "Masculino" },
  { nombre: "Renata", apellido_pa: "Vargas", apellido_ma: "Arce", sexo: "Femenino" },
  { nombre: "Emiliano", apellido_pa: "Salazar", apellido_ma: "López", sexo: "Masculino" },
  { nombre: "Antonella", apellido_pa: "Mendoza", apellido_ma: "Torrez", sexo: "Femenino" },
  { nombre: "Dylan", apellido_pa: "Paredes", apellido_ma: "Calderón", sexo: "Masculino" },
  { nombre: "Martina", apellido_pa: "Guzmán", apellido_ma: "Serrano", sexo: "Femenino" },
  { nombre: "Liam", apellido_pa: "Fernández", apellido_ma: "Cáceres", sexo: "Masculino" },
  { nombre: "Emma", apellido_pa: "Villarroel", apellido_ma: "Ríos", sexo: "Femenino" },
  { nombre: "Bruno", apellido_pa: "Quiroga", apellido_ma: "Pinto", sexo: "Masculino" },
  { nombre: "Mía", apellido_pa: "Terrazas", apellido_ma: "Delgado", sexo: "Femenino" },
  { nombre: "Noah", apellido_pa: "Cabrera", apellido_ma: "Medina", sexo: "Masculino" },
  { nombre: "Zoe", apellido_pa: "Orellana", apellido_ma: "Vega", sexo: "Femenino" },
  { nombre: "Matías", apellido_pa: "Peredo", apellido_ma: "Castro", sexo: "Masculino" },
  { nombre: "Abril", apellido_pa: "Balderrama", apellido_ma: "Ortiz", sexo: "Femenino" }
];

const ESCENARIOS_POR_ESPECIALIDAD = {
  odontologia: {
    edades: [22, 29, 36, 44, 52, 61, 68],
    cantidadDefault: 7,
    usaReceta: true,
    motivos: [
      "Control odontológico preventivo (caso ficticio)",
      "Sensibilidad dental en molar inferior (caso ficticio)",
      "Limpieza dental semestral de demostración",
      "Evaluación por caries dental ficticia",
      "Revisión de pieza restaurada (demo)",
      "Molestia gingival leve demostrativa",
      "Valoración de tercer molar (caso ficticio)"
    ],
    diagnosticos: [
      "Salud bucal estable (diagnóstico ficticio)",
      "Caries dental incipiente de demostración",
      "Gingivitis leve simulada para demostración",
      "Desgaste oclusal leve (caso ficticio)",
      "Control post-profilaxis demostrativo"
    ],
    antecedentes: [
      "Higiene oral regular, último control hace 6 meses (dato ficticio)",
      "Restauración dental previa sin complicaciones (dato ficticio)",
      "Sin antecedentes odontológicos relevantes (dato ficticio)"
    ],
    indicacionesReceta: [
      "Analgésico ficticio vía oral cada 8h por 3 días según tolerancia.",
      "Antiinflamatorio demostrativo después de alimentos por 3 días."
    ]
  },
  fisioterapia: {
    edades: [24, 31, 39, 47, 55, 64, 72],
    cantidadDefault: 7,
    usaReceta: true,
    motivos: [
      "Sobrecarga muscular cervical demostrativa",
      "Lumbalgia mecánica simulada (caso ficticio)",
      "Recuperación funcional de rodilla (demo)",
      "Control de movilidad de hombro (caso ficticio)",
      "Fatiga muscular deportiva demostrativa",
      "Rehabilitación postural de demostración",
      "Seguimiento fisioterapéutico ficticio"
    ],
    diagnosticos: [
      "Contractura muscular leve simulada (demo)",
      "Lumbalgia inespecífica de demostración",
      "Tendinopatía leve ficticia en recuperación",
      "Limitación articular funcional demostrativa"
    ],
    antecedentes: [
      "Actividad laboral sedentaria prolongada (dato ficticio)",
      "Práctica deportiva recreativa ocasional (dato ficticio)",
      "Esguince antiguo resuelto sin secuelas (dato ficticio)"
    ],
    indicacionesReceta: [
      "Antiinflamatorio de demostración cada 12h por 4 días y reposo relativo.",
      "Analgésico ficticio en caso de molestia muscular post-sesión."
    ]
  },
  manicura: {
    edades: [20, 26, 33, 41, 49, 57],
    cantidadDefault: 6,
    usaReceta: false,
    motivos: [
      "Manicura básica estética de demostración",
      "Cuidado e hidratación de cutículas (demo)",
      "Retiro de esmalte semipermanente (ficticio)",
      "Aplicación de esmalte semipermanente (demo)",
      "Reparación estética de uña quebradiza (demo)",
      "Mantenimiento estético de manos (ficticio)"
    ],
    diagnosticos: [
      "Uñas en buen estado general (registro ficticio)",
      "Resequedad leve de cutículas (caso demo)",
      "Fragilidad ungueal leve demostrativa",
      "Atención estética completada sin novedades (demo)"
    ],
    antecedentes: [
      "Sin antecedentes dermatológicos en manos (dato ficticio)",
      "Uso previo de esmalte semipermanente (dato ficticio)"
    ],
    indicacionesReceta: []
  },
  pediatria: {
    edades: [2, 4, 6, 8, 10, 12],
    cantidadDefault: 6,
    usaReceta: true,
    motivos: [
      "Control de niño sano y crecimiento (demo)",
      "Control nutricional infantil demostrativo",
      "Evaluación pediátrica preventiva (ficticio)",
      "Control de desarrollo psicomotor (demo)",
      "Resfrío común leve simulado (caso ficticio)",
      "Chequeo escolar preventivo demostrativo"
    ],
    diagnosticos: [
      "Crecimiento y desarrollo adecuados (demo)",
      "Estado nutricional acorde a edad (ficticio)",
      "Rinofaringitis viral leve simulada (demo)",
      "Control pediátrico preventivo sin hallazgos"
    ],
    antecedentes: [
      "Esquema preventivo completo para la edad (dato ficticio)",
      "Nacimiento a término sin complicaciones (dato ficticio)"
    ],
    indicacionesReceta: [
      "Antipirético pediátrico ficticio según peso solo si presenta fiebre.",
      "Antihistamínico demostrativo en dosis infantil por 3 días."
    ]
  },
  sueroterapia: {
    edades: [25, 33, 42, 50, 59, 67],
    cantidadDefault: 6,
    usaReceta: true,
    motivos: [
      "Evaluación previa para sueroterapia (demo)",
      "Sesión de hidratación intravenosa (ficticio)",
      "Control posterior a sueroterapia (demo)",
      "Valoración por fatiga general demostrativa",
      "Reposición hidroelectrolítica simulada (demo)",
      "Seguimiento de bienestar intravenoso (ficticio)"
    ],
    diagnosticos: [
      "Apto para hidratación intravenosa simulada (demo)",
      "Deshidratación leve ficticia en recuperación",
      "Evolución favorable post-procedimiento (demo)",
      "Control clínico estable para demostración"
    ],
    antecedentes: [
      "Signos vitales estables en registro previo (dato ficticio)",
      "Sin reacciones adversas previas a infusión (dato ficticio)"
    ],
    indicacionesReceta: [
      "Hidratación oral complementaria y analgésico ficticio si precisa.",
      "Suplementación oral demostrativa durante 5 días."
    ]
  },
  general: {
    edades: [23, 34, 43, 52, 60, 68],
    cantidadDefault: 6,
    usaReceta: true,
    motivos: ["Consulta clínica preventiva de demostración"],
    diagnosticos: ["Evaluación clínica ficticia estable (demo)"],
    antecedentes: ["Sin antecedentes relevantes (dato ficticio)"],
    indicacionesReceta: ["Analgésico demostrativo condicional por 3 días."]
  }
};

/**
 * Asegura que la especialidad Sueroterapia cuente con al menos un profesional
 * activo, horario de atención y cuenta de usuario para que las 5 especialidades
 * clínicas tengan cobertura operativa real.
 */
async function asegurarProfesionalSueroterapia(conexion) {
  const [[espSuero]] = await conexion.execute(
    "SELECT id_especialidad, nombre FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) LIKE 'sueroterap%' ORDER BY id_especialidad ASC LIMIT 1"
  );
  if (!espSuero) return null;

  const [existentes] = await conexion.execute(
    `SELECT pr.id_profesional
       FROM PROFESIONALES pr
       LEFT JOIN PROFESIONAL_ESPECIALIDADES pe ON pe.id_profesional = pr.id_profesional AND pe.activo = 1
      WHERE (pr.id_especialidad = ? OR pe.id_especialidad = ?)
        AND LOWER(COALESCE(pr.estado, 'activo')) = 'activo'
      LIMIT 1`,
    [espSuero.id_especialidad, espSuero.id_especialidad]
  );
  if (existentes.length) return existentes[0].id_profesional;

  const [[areaSuero]] = await conexion.execute(
    "SELECT id_area FROM AREAS WHERE LOWER(TRIM(nombre)) LIKE 'sueroterap%' ORDER BY id_area ASC LIMIT 1"
  );

  const [resProf] = await conexion.execute(
    `INSERT INTO PROFESIONALES (nombre, apellido_pa, apellido_ma, telefono, cargo, id_area, id_especialidad, estado)
     VALUES ('Lucia', 'Fernandez', 'Rojas', '70120003', 'Enfermera - Sueroterapia', ?, ?, 'Activo')`,
    [areaSuero ? areaSuero.id_area : null, espSuero.id_especialidad]
  );
  const idProfesional = Number(resProf.insertId);

  await conexion.execute(
    `INSERT IGNORE INTO PROFESIONAL_ESPECIALIDADES (id_profesional, id_especialidad, es_principal, activo)
     VALUES (?, ?, 1, 1)`,
    [idProfesional, espSuero.id_especialidad]
  );

  const bloques = [1, 2, 3, 4, 5].flatMap((dia) => [
    [dia, "08:30:00", "12:30:00", 30],
    [dia, "14:30:00", "18:30:00", 30]
  ]);
  for (const [dia, ini, fin, dur] of bloques) {
    await conexion.execute(
      `INSERT INTO HORARIOS_PROFESIONALES
        (id_profesional, dia_semana, hora_inicio, hora_fin, duracion_minutos, sucursal, estado)
       VALUES (?, ?, ?, ?, ?, 'Cochabamba - Central', 'Activo')`,
      [idProfesional, dia, ini, fin, dur]
    );
  }

  const [[usuarioExistente]] = await conexion.execute(
    "SELECT id_usuario FROM USUARIOS WHERE nombre_usuario = 'lucia' LIMIT 1"
  );
  if (!usuarioExistente) {
    const hash = await crearHashContrasena(process.env.DEMO_SUERO_PASSWORD || "12345");
    const [resUser] = await conexion.execute(
      `INSERT INTO USUARIOS (nombre_usuario, nombre_completo, password_hash, rol, activo, id_profesional)
       VALUES ('lucia', 'Lucia Fernandez Rojas', ?, 'profesional', 1, ?)`,
      [hash, idProfesional]
    );
    const idUsuario = Number(resUser.insertId);
    for (const codigo of permisosProfesionalIniciales) {
      await conexion.execute(
        `INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
         SELECT ?, id_permiso FROM PERMISOS WHERE codigo = ?`,
        [idUsuario, codigo]
      );
    }
  }

  await conexion.execute(
    `INSERT INTO AUDITORIA_ACCIONES
      (nombre_usuario, rol, accion, modulo, id_registro, descripcion, resultado)
     VALUES ('system', 'sistema', 'CONFIGURAR_PROFESIONAL_SUEROTERAPIA', 'profesionales', ?,
             'Se configuró profesional y horario de Sueroterapia para cobertura completa de especialidades.', 'EXITOSO')`,
    [String(idProfesional)]
  );

  return idProfesional;
}

function construirListaFechasCandidatas(desdeTexto, hastaTexto) {
  const fechas = [];
  const cursor = new Date(`${desdeTexto}T12:00:00Z`);
  const limite = new Date(`${hastaTexto}T12:00:00Z`);
  while (cursor <= limite) {
    fechas.push(formatearFechaISO(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return fechas;
}

function seleccionarSlotDisponible(bloquesHorario, ocupadasSet, fechasCandidatas, preferenciaIdx = 0) {
  if (!bloquesHorario.length) return null;
  for (let offset = 0; offset < fechasCandidatas.length; offset += 1) {
    const fecha = fechasCandidatas[(preferenciaIdx + offset) % fechasCandidatas.length];
    const dia = diaSemanaISO(fecha);
    const bloquesDia = bloquesHorario.filter((b) => Number(b.dia_semana) === dia);
    for (const bloque of bloquesDia) {
      const ini = minutosDesdeHora(bloque.hora_inicio);
      const fin = minutosDesdeHora(bloque.hora_fin);
      const dur = Math.max(5, Number(bloque.duracion_minutos || 30));
      for (let m = ini; m + dur <= fin; m += dur) {
        const hora = formatearMinutos(m);
        const clave = `${fecha}|${hora}`;
        if (!ocupadasSet.has(clave)) {
          ocupadasSet.add(clave);
          return { fecha, hora, duracion_minutos: dur };
        }
      }
    }
  }
  return null;
}

async function obtenerIdsDemo(conexion) {
  const [pacRows] = await conexion.execute(
    `SELECT id_paciente
       FROM PACIENTES
      WHERE ci LIKE ?
         OR (nombre = 'DEMO' AND apellido_ma = 'NO REAL')`,
    [`${PREFIJO_CI_DEMO}%`]
  );
  const pacIds = pacRows.map((r) => Number(r.id_paciente));
  if (!pacIds.length) {
    return { pacIds: [], citaIds: [], consultaIds: [], pagoIds: [] };
  }

  const mPac = pacIds.map(() => "?").join(", ");
  const [citaRows] = await conexion.execute(
    `SELECT id_cita FROM CITAS WHERE id_paciente IN (${mPac})`,
    pacIds
  );
  const citaIds = citaRows.map((r) => Number(r.id_cita));

  let consultaIds = [];
  if (citaIds.length) {
    const mCita = citaIds.map(() => "?").join(", ");
    const [consRows] = await conexion.execute(
      `SELECT id_consulta FROM CONSULTAS WHERE id_cita IN (${mCita})`,
      citaIds
    );
    consultaIds = consRows.map((r) => Number(r.id_consulta));
  }

  const [pagoRows] = await conexion.execute(
    `SELECT id_pago FROM PAGOS WHERE id_paciente IN (${mPac}) OR numero_comprobante LIKE ?`,
    [...pacIds, `${PREFIJO_COMPROBANTE_DEMO}%`]
  );
  const pagoIds = pagoRows.map((r) => Number(r.id_pago));

  return { pacIds, citaIds, consultaIds, pagoIds };
}

/**
 * Elimina únicamente los registros demostrativos respetando el orden estricto de
 * claves foráneas, dejando intactos todos los pacientes y atenciones reales.
 */
async function limpiarDatosDemostrativos({ conexionExterna = null, actor = null, registrarAuditoria = true } = {}) {
  const conexion = conexionExterna || await pool.getConnection();
  const manejaTransaccion = !conexionExterna;

  try {
    if (manejaTransaccion) await conexion.beginTransaction();

    const { pacIds, citaIds, consultaIds, pagoIds } = await obtenerIdsDemo(conexion);
    const eliminados = {
      pacientes: pacIds.length,
      citas: citaIds.length,
      consultas: consultaIds.length,
      pagos: pagoIds.length,
      tratamientos_consulta: 0,
      tratamientos_historicos: 0,
      recetas: 0,
      medicamentos_consulta: 0,
      historiales: 0
    };

    if (pacIds.length) {
      const mPac = pacIds.map(() => "?").join(", ");

      if (pagoIds.length) {
        const mPago = pagoIds.map(() => "?").join(", ");
        await conexion.execute(`DELETE FROM PAGOS WHERE id_pago IN (${mPago})`, pagoIds);
        await conexion.execute(`DELETE FROM HISTORIAL_PAGOS_ELIMINADOS WHERE id_pago IN (${mPago})`, pagoIds);
      }

      const [resRec] = await conexion.execute(`DELETE FROM RECETAS WHERE id_paciente IN (${mPac})`, pacIds);
      eliminados.recetas = Number(resRec.affectedRows || 0);

      if (consultaIds.length) {
        const mCons = consultaIds.map(() => "?").join(", ");
        const [resMed] = await conexion.execute(`DELETE FROM CONSULTA_MEDICAMENTOS WHERE id_consulta IN (${mCons})`, consultaIds);
        eliminados.medicamentos_consulta = Number(resMed.affectedRows || 0);

        const [resTratC] = await conexion.execute(`DELETE FROM CONSULTA_TRATAMIENTOS WHERE id_consulta IN (${mCons})`, consultaIds);
        eliminados.tratamientos_consulta = Number(resTratC.affectedRows || 0);

        await conexion.execute(`DELETE FROM ATENCION_FLUJOS WHERE id_consulta IN (${mCons})`, consultaIds);
        await conexion.execute(`DELETE FROM CUENTAS_ATENCION WHERE id_consulta IN (${mCons})`, consultaIds);
        await conexion.execute(`DELETE FROM CONSULTAS WHERE id_consulta IN (${mCons})`, consultaIds);
      }

      const [resTratH] = await conexion.execute(`DELETE FROM TRATAMIENTOS WHERE id_paciente IN (${mPac})`, pacIds);
      eliminados.tratamientos_historicos = Number(resTratH.affectedRows || 0);

      const [resHist] = await conexion.execute(`DELETE FROM HISTORIAL_MEDICO WHERE id_paciente IN (${mPac})`, pacIds);
      eliminados.historiales = Number(resHist.affectedRows || 0);

      if (citaIds.length) {
        const mCita = citaIds.map(() => "?").join(", ");
        await conexion.execute(`DELETE FROM HISTORIAL_ESTADOS_CITAS WHERE id_cita IN (${mCita})`, citaIds);
        await conexion.execute(`DELETE FROM CITAS WHERE id_cita IN (${mCita})`, citaIds);
      }

      await conexion.execute(`DELETE FROM PACIENTE_PROFESIONALES WHERE id_paciente IN (${mPac})`, pacIds);
      await conexion.execute(`DELETE FROM PACIENTES WHERE id_paciente IN (${mPac})`, pacIds);
    }

    await conexion.execute(
      `DELETE FROM AUDITORIA_ACCIONES
        WHERE modulo = 'demostracion' AND accion <> 'LIMPIAR_DATOS_DEMOSTRATIVOS'`
    );

    if (registrarAuditoria) {
      await conexion.execute(
        `INSERT INTO AUDITORIA_ACCIONES
          (id_usuario, nombre_usuario, rol, accion, modulo, descripcion, detalle_json, resultado)
         VALUES (?, ?, ?, 'LIMPIAR_DATOS_DEMOSTRATIVOS', 'demostracion', ?, ?, 'EXITOSO')`,
        [
          actor?.id_usuario || null,
          actor?.nombre_usuario || "system",
          actor?.rol || "sistema",
          `${MARCA_DEMO} Limpieza controlada de datos demostrativos completada (${eliminados.pacientes} pacientes ficticios eliminados; registros reales intactos).`,
          JSON.stringify(eliminados)
        ]
      );
    }

    if (manejaTransaccion) await conexion.commit();
    return eliminados;
  } catch (error) {
    if (manejaTransaccion) await conexion.rollback();
    throw error;
  } finally {
    if (manejaTransaccion) conexion.release();
  }
}

/**
 * Genera de forma idempotente entre 5 y 10 pacientes ficticios por profesional
 * activo junto con sus citas, consultas, historiales, tratamientos, recetas,
 * medicamentos, cuentas de atención, pagos y registros de auditoría.
 */
async function generarDatosDemostrativos({
  conexionExterna = null,
  pacientesPorProfesional = null,
  actor = null
} = {}) {
  const conexion = conexionExterna || await pool.getConnection();
  const manejaTransaccion = !conexionExterna;

  try {
    if (manejaTransaccion) await conexion.beginTransaction();

    await asegurarProfesionalSueroterapia(conexion);

    // Si existen registros demostrativos del esquema antiguo ("DEMO ... NO REAL"),
    // se reemplazan de forma segura sin afectar ningún paciente real.
    const [[legacyDemo]] = await conexion.execute(
      "SELECT COUNT(*) AS total FROM PACIENTES WHERE nombre = 'DEMO' AND apellido_ma = 'NO REAL'"
    );
    if (Number(legacyDemo.total || 0) > 0) {
      await limpiarDatosDemostrativos({ conexionExterna: conexion, actor, registrarAuditoria: false });
    }

    const [profesionales] = await conexion.execute(
      `SELECT pr.id_profesional,
              CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
              pr.id_especialidad,
              e.nombre AS especialidad,
              u.id_usuario AS id_usuario_prof
         FROM PROFESIONALES pr
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
         LEFT JOIN USUARIOS u ON u.id_profesional = pr.id_profesional
        WHERE LOWER(COALESCE(pr.estado, 'activo')) = 'activo'
        ORDER BY pr.id_profesional ASC`
    );

    const [medicamentosCat] = await conexion.execute(
      "SELECT id_medicamento, nombre, precio FROM MEDICAMENTOS ORDER BY id_medicamento ASC"
    );
    const [metodosPagoRows] = await conexion.execute(
      "SELECT nombre FROM METODOS_PAGO WHERE LOWER(COALESCE(estado, 'activo')) = 'activo' AND LOWER(nombre) <> 'sin cargo' ORDER BY id_metodo_pago ASC"
    );
    const metodosPago = metodosPagoRows.map((m) => m.nombre);
    if (!metodosPago.length) metodosPago.push("Efectivo");

    const [[cajeroRow]] = await conexion.execute(
      `SELECT id_usuario FROM USUARIOS
        WHERE LOWER(rol) IN ('empleado', 'recepcionista', 'administrador') AND activo = 1
        ORDER BY (LOWER(rol) IN ('empleado', 'recepcionista')) DESC, id_usuario ASC
        LIMIT 1`
    );
    const idCajero = cajeroRow ? Number(cajeroRow.id_usuario) : null;

    const fechasPasadas = construirListaFechasCandidatas("2026-11-02", "2026-12-09");
    const fechasFuturas = construirListaFechasCandidatas("2026-12-14", "2026-12-23");

    const resumen = {
      profesionales_procesados: 0,
      pacientes_creados: 0,
      pacientes_existentes: 0,
      citas_creadas: 0,
      consultas_creadas: 0,
      tratamientos_consulta_creados: 0,
      tratamientos_historicos_creados: 0,
      historiales_creados: 0,
      medicamentos_consulta_creados: 0,
      recetas_creadas: 0,
      pagos_creados: 0,
      cuentas_creadas: 0
    };

    let indiceNombreAdulto = 0;
    let indiceNombrePed = 0;

    for (const prof of profesionales) {
      resumen.profesionales_procesados += 1;
      const idProf = Number(prof.id_profesional);
      const idEsp = Number(prof.id_especialidad);
      const tipoEsp = clasificarEspecialidad(prof.especialidad);
      const escenario = ESCENARIOS_POR_ESPECIALIDAD[tipoEsp] || ESCENARIOS_POR_ESPECIALIDAD.general;

      const cantidadObjetivo = pacientesPorProfesional !== null
        ? Math.min(10, Math.max(5, Number(pacientesPorProfesional)))
        : escenario.cantidadDefault;

      const [[servicio]] = await conexion.execute(
        `SELECT id_servicio, nombre_servicio, COALESCE(precio, 0) AS precio
           FROM SERVICIOS
          WHERE id_especialidad = ? AND LOWER(COALESCE(estado, 'activo')) = 'activo'
          ORDER BY (LOWER(nombre_servicio) LIKE '%consulta%') DESC,
                   (LOWER(nombre_servicio) LIKE '%sesión%') DESC,
                   id_servicio ASC
          LIMIT 1`,
        [idEsp]
      );
      if (!servicio) continue;

      const [catalogoTrat] = await conexion.execute(
        `SELECT id_catalogo_tratamiento, nombre, descripcion, precio
           FROM CATALOGO_TRATAMIENTOS
          WHERE id_especialidad = ?
            AND (id_profesional IS NULL OR id_profesional = ?)
            AND LOWER(COALESCE(estado, 'activo')) = 'activo'
          ORDER BY id_catalogo_tratamiento ASC`,
        [idEsp, idProf]
      );
      if (!catalogoTrat.length) continue;

      const [horariosProf] = await conexion.execute(
        `SELECT dia_semana, hora_inicio, hora_fin, COALESCE(duracion_minutos, 30) AS duracion_minutos
           FROM HORARIOS_PROFESIONALES
          WHERE id_profesional = ? AND LOWER(COALESCE(estado, 'activo')) = 'activo'
          ORDER BY dia_semana ASC, hora_inicio ASC`,
        [idProf]
      );

      const [citasOcupadasRows] = await conexion.execute(
        `SELECT DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha_txt, TIME_FORMAT(hora, '%H:%i:00') AS hora_txt
           FROM CITAS
          WHERE id_profesional = ? AND LOWER(COALESCE(estado, 'pendiente')) <> 'cancelada'`,
        [idProf]
      );
      const ocupadasSet = new Set(citasOcupadasRows.map((c) => `${c.fecha_txt}|${c.hora_txt}`));

      for (let i = 0; i < cantidadObjetivo; i += 1) {
        const codigoPac = `${PREFIJO_CI_DEMO}${String(idProf).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;
        const [[pacExistente]] = await conexion.execute(
          "SELECT id_paciente FROM PACIENTES WHERE ci = ? LIMIT 1",
          [codigoPac]
        );

        let idPaciente;
        if (pacExistente) {
          idPaciente = Number(pacExistente.id_paciente);
          resumen.pacientes_existentes += 1;
        } else {
          const persona = tipoEsp === "pediatria"
            ? NOMBRES_PEDIATRICOS[indiceNombrePed++ % NOMBRES_PEDIATRICOS.length]
            : NOMBRES_ADULTOS[indiceNombreAdulto++ % NOMBRES_ADULTOS.length];
          const edad = escenario.edades[i % escenario.edades.length];
          const fechaNac = calcularFechaNacimientoPorEdad(edad, i + idProf);
          const diaReg = 1 + ((i * 4 + idProf) % 27);
          const mesReg = (i % 2 === 0) ? 10 : 11; // Nov o Dic 2026
          const fechaReg = `2026-${String(mesReg + 1).padStart(2, "0")}-${String(diaReg).padStart(2, "0")} 09:30:00`;

          const [resPac] = await conexion.execute(
            `INSERT INTO PACIENTES
              (nombre, apellido_pa, apellido_ma, ci, telefono, fecha_nacimiento, direccion, sexo, fecha_registro)
             VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
            [
              persona.nombre,
              persona.apellido_pa,
              persona.apellido_ma,
              codigoPac,
              fechaNac,
              recortar(`${MARCA_DEMO} ${PREFIJO_DEMO}`, 100),
              persona.sexo,
              fechaReg
            ]
          );
          idPaciente = Number(resPac.insertId);
          resumen.pacientes_creados += 1;
        }

        await conexion.execute(
          `INSERT INTO PACIENTE_PROFESIONALES
            (id_paciente, id_profesional, es_principal, activo, observaciones)
           VALUES (?, ?, 1, 1, ?)
           ON DUPLICATE KEY UPDATE activo = 1, es_principal = 1, observaciones = VALUES(observaciones)`,
          [idPaciente, idProf, recortar(`${MARCA_DEMO} ${PREFIJO_DEMO} Asignación ${codigoPac}`, 250)]
        );

        // Verificar si ya tiene cita demostrativa atendida para mantener idempotencia.
        const [[citaDemoExistente]] = await conexion.execute(
          `SELECT id_cita FROM CITAS
            WHERE id_paciente = ? AND id_profesional = ? AND LOWER(COALESCE(estado, '')) = 'atendida'
            LIMIT 1`,
          [idPaciente, idProf]
        );
        if (citaDemoExistente) {
          continue;
        }

        const slotAtendida = seleccionarSlotDisponible(horariosProf, ocupadasSet, fechasPasadas, i * 2) || {
          fecha: `2026-11-${String(10 + i).padStart(2, "0")}`,
          hora: "10:00:00",
          duracion_minutos: 30
        };
        const motivoTexto = escenario.motivos[i % escenario.motivos.length];
        const diagnosticoTexto = escenario.diagnosticos[i % escenario.diagnosticos.length];
        const antecedenteTexto = escenario.antecedentes[i % escenario.antecedentes.length];
        const tratCatalogo = catalogoTrat[i % catalogoTrat.length];

        const [resCita] = await conexion.execute(
          `INSERT INTO CITAS
            (id_paciente, id_profesional, id_servicio, fecha, hora, estado, duracion_minutos, motivo)
           VALUES (?, ?, ?, ?, ?, 'Atendida', ?, ?)`,
          [
            idPaciente,
            idProf,
            Number(servicio.id_servicio),
            slotAtendida.fecha,
            slotAtendida.hora,
            slotAtendida.duracion_minutos,
            recortar(`${MARCA_DEMO} ${motivoTexto}`, 200)
          ]
        );
        const idCita = Number(resCita.insertId);
        resumen.citas_creadas += 1;

        // Cita futura de seguimiento (~40% de pacientes)
        if (i % 3 === 0) {
          const slotFutura = seleccionarSlotDisponible(horariosProf, ocupadasSet, fechasFuturas, i);
          if (slotFutura) {
            const estadoFuturo = i % 2 === 0 ? "Confirmada" : "Pendiente";
            await conexion.execute(
              `INSERT INTO CITAS
                (id_paciente, id_profesional, id_servicio, fecha, hora, estado, duracion_minutos, motivo)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                idPaciente,
                idProf,
                Number(servicio.id_servicio),
                slotFutura.fecha,
                slotFutura.hora,
                estadoFuturo,
                slotFutura.duracion_minutos,
                recortar(`${MARCA_DEMO} Control de seguimiento ficticio (${codigoPac})`, 200)
              ]
            );
            resumen.citas_creadas += 1;
          }
        }

        const [resCons] = await conexion.execute(
          `INSERT INTO CONSULTAS (fecha_consulta, motivo, diagnostico, observacion, id_cita)
           VALUES (?, ?, ?, ?, ?)`,
          [
            slotAtendida.fecha,
            recortar(`${MARCA_DEMO} ${motivoTexto}`, 150),
            recortar(`${MARCA_DEMO} ${diagnosticoTexto}`, 150),
            recortar(`${MARCA_DEMO} ${PREFIJO_DEMO} (${codigoPac})`, 200),
            idCita
          ]
        );
        const idConsulta = Number(resCons.insertId);
        resumen.consultas_creadas += 1;

        // Historial médico del paciente con este profesional
        await conexion.execute(
          `INSERT INTO HISTORIAL_MEDICO
            (fecha, antecedentes, alergias, observaciones, id_paciente, id_profesional)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            slotAtendida.fecha,
            recortar(`${MARCA_DEMO} ${antecedenteTexto}`, 200),
            recortar(`${MARCA_DEMO} Sin alergias conocidas (dato ficticio)`, 150),
            recortar(`${MARCA_DEMO} ${PREFIJO_DEMO} (${codigoPac})`, 200),
            idPaciente,
            idProf
          ]
        );
        resumen.historiales_creados += 1;

        // Tratamiento en la consulta (desde catálogo de su especialidad)
        const sesiones = tipoEsp === "fisioterapia" ? 3 : 1;
        const costoTratamiento = Number(Number(tratCatalogo.precio || 0).toFixed(2));
        await conexion.execute(
          `INSERT INTO CONSULTA_TRATAMIENTOS
            (id_consulta, id_catalogo_tratamiento, nombre_tratamiento, descripcion, duracion, sesiones, observaciones, costo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            idConsulta,
            Number(tratCatalogo.id_catalogo_tratamiento),
            tratCatalogo.nombre,
            tratCatalogo.descripcion || `${MARCA_DEMO} Tratamiento de demostración`,
            sesiones > 1 ? "3 sesiones" : "1 sesión",
            sesiones,
            recortar(`${MARCA_DEMO} ${PREFIJO_DEMO} (${codigoPac})`, 500),
            costoTratamiento
          ]
        );
        resumen.tratamientos_consulta_creados += 1;

        // Tratamiento histórico/en curso para el módulo de tratamientos históricos
        if (i % 2 === 0) {
          const fechaFinObj = new Date(`${slotAtendida.fecha}T12:00:00Z`);
          fechaFinObj.setUTCDate(fechaFinObj.getUTCDate() + 14);
          await conexion.execute(
            `INSERT INTO TRATAMIENTOS
              (nombre_tratamiento, descripcion, fecha_inicio, fecha_fin, estado, id_paciente, id_profesional)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              recortar(tratCatalogo.nombre, 100),
              recortar(`${MARCA_DEMO} Plan demostrativo (${codigoPac})`, 200),
              slotAtendida.fecha,
              formatearFechaISO(fechaFinObj),
              i % 4 === 0 ? "Completado" : "En curso",
              idPaciente,
              idProf
            ]
          );
          resumen.tratamientos_historicos_creados += 1;
        }

        // Medicamentos y receta cuando corresponda según especialidad
        let costoMedicamentos = 0;
        if (escenario.usaReceta && medicamentosCat.length && i % 3 !== 2) {
          const med = medicamentosCat[(i + idProf) % medicamentosCat.length];
          const cantMed = 4 + (i % 3) * 2; // 4, 6, 8
          const precioMed = Number(Number(med.precio || 0).toFixed(2));
          costoMedicamentos = Number((cantMed * precioMed).toFixed(2));

          await conexion.execute(
            `INSERT INTO CONSULTA_MEDICAMENTOS
              (id_consulta, id_medicamento, cantidad, dosis, frecuencia, duracion, indicaciones, observaciones, precio_unitario)
             VALUES (?, ?, ?, ?, 'Cada 8 horas', '3 días', ?, ?, ?)`,
            [
              idConsulta,
              Number(med.id_medicamento),
              cantMed,
              "1 tableta",
              recortar(`${MARCA_DEMO} Tomar después de alimentos (demo)`, 500),
              recortar(`${MARCA_DEMO} ${PREFIJO_DEMO} (${codigoPac})`, 500),
              precioMed
            ]
          );
          resumen.medicamentos_consulta_creados += 1;

          const indReceta = escenario.indicacionesReceta[i % escenario.indicacionesReceta.length];
          await conexion.execute(
            `INSERT INTO RECETAS (fecha, indicaciones, id_paciente, id_profesional, id_consulta)
             VALUES (?, ?, ?, ?, ?)`,
            [
              slotAtendida.fecha,
              recortar(`${MARCA_DEMO} ${indReceta} (${med.nombre} x${cantMed})`, 250),
              idPaciente,
              idProf,
              idConsulta
            ]
          );
          resumen.recetas_creadas += 1;
        }

        const costoConsulta = Number(Number(servicio.precio || 0).toFixed(2));
        const total = Number((costoConsulta + costoMedicamentos + costoTratamiento).toFixed(2));

        // Variedad de estados de pago: ~50% Pagado, ~25% Parcial, ~25% Pendiente
        let montoPagado = 0;
        let estadoPagoCuenta = "Pendiente";
        let etapaPago = "PENDIENTE";
        let estadoAtencion = "FINALIZADA";

        if (i % 4 === 0 || i % 4 === 1) {
          montoPagado = total;
          estadoPagoCuenta = "Pagado";
          etapaPago = "COMPLETADA";
          estadoAtencion = "PAGADA";
        } else if (i % 4 === 2 && total > 10) {
          montoPagado = Number((total / 2).toFixed(2));
          estadoPagoCuenta = "Parcialmente pagado";
          etapaPago = "EN_PROCESO";
          estadoAtencion = "FINALIZADA";
        }

        await conexion.execute(
          `INSERT INTO ATENCION_FLUJOS
            (id_consulta, etapa_consulta, etapa_indicaciones, sin_indicaciones, justificacion_sin_indicaciones, etapa_pago, estado_atencion)
           VALUES (?, 'COMPLETADA', 'COMPLETADA', 0, NULL, ?, ?)`,
          [idConsulta, etapaPago, estadoAtencion]
        );

        await conexion.execute(
          `INSERT INTO CUENTAS_ATENCION
            (id_consulta, costo_consulta, costo_medicamentos, costo_tratamientos, total, monto_pagado, estado, id_usuario_genera, fecha_generacion, observacion_importe)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            idConsulta,
            costoConsulta,
            costoMedicamentos,
            costoTratamiento,
            total,
            montoPagado,
            estadoPagoCuenta,
            prof.id_usuario_prof ? Number(prof.id_usuario_prof) : (actor?.id_usuario || 1),
            `${slotAtendida.fecha} 11:00:00`,
            recortar(`${MARCA_DEMO} ${PREFIJO_DEMO} (${codigoPac})`, 300)
          ]
        );
        resumen.cuentas_creadas += 1;

        if (montoPagado > 0) {
          const metodo = metodosPago[(i + idProf) % metodosPago.length];
          const saldoDespues = Math.max(0, Number((total - montoPagado).toFixed(2)));
          const comprobante = `${PREFIJO_COMPROBANTE_DEMO}P${String(idProf).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`;

          await conexion.execute(
            `INSERT INTO PAGOS
              (fecha_pago, monto, metodo_pago, estado, id_paciente, id_cita, id_consulta, fecha_hora_pago, id_servicio, concepto, id_usuario_cobra, importe_original, monto_recibido, saldo_pendiente_despues, numero_comprobante)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              slotAtendida.fecha,
              montoPagado,
              metodo,
              estadoPagoCuenta,
              idPaciente,
              idCita,
              idConsulta,
              `${slotAtendida.fecha} 11:15:00`,
              Number(servicio.id_servicio),
              recortar(`${MARCA_DEMO} ${servicio.nombre_servicio} (${codigoPac})`, 180),
              idCajero,
              total,
              montoPagado,
              saldoDespues,
              comprobante
            ]
          );
          resumen.pagos_creados += 1;
        }
      }
    }

    // Registros de auditoría representativos en el módulo demostración
    if (resumen.pacientes_creados > 0) {
      await conexion.execute(
        `INSERT INTO AUDITORIA_ACCIONES
          (id_usuario, nombre_usuario, rol, accion, modulo, descripcion, detalle_json, resultado)
         VALUES (?, ?, ?, 'CREAR_DATOS_DEMOSTRATIVOS', 'demostracion', ?, ?, 'EXITOSO')`,
        [
          actor?.id_usuario || null,
          actor?.nombre_usuario || "system",
          actor?.rol || "sistema",
          `${MARCA_DEMO} ${PREFIJO_DEMO} Generación automática: ${resumen.pacientes_creados} pacientes ficticios, ${resumen.citas_creadas} citas, ${resumen.consultas_creadas} consultas, ${resumen.pagos_creados} pagos.`,
          JSON.stringify(resumen)
        ]
      );
    }

    if (manejaTransaccion) await conexion.commit();
    return resumen;
  } catch (error) {
    if (manejaTransaccion) await conexion.rollback();
    throw error;
  } finally {
    if (manejaTransaccion) conexion.release();
  }
}

async function obtenerResumenDatosDemostrativos() {
  const [[demoPac]] = await pool.execute(
    "SELECT COUNT(*) AS total FROM PACIENTES WHERE ci LIKE ? OR (nombre = 'DEMO' AND apellido_ma = 'NO REAL')",
    [`${PREFIJO_CI_DEMO}%`]
  );
  const [[realPac]] = await pool.execute(
    "SELECT COUNT(*) AS total FROM PACIENTES WHERE (ci IS NULL OR ci NOT LIKE ?) AND NOT (nombre = 'DEMO' AND apellido_ma = 'NO REAL')",
    [`${PREFIJO_CI_DEMO}%`]
  );
  const [porProfesional] = await pool.execute(
    `SELECT pr.id_profesional,
            CONCAT_WS(' ', pr.nombre, pr.apellido_pa, pr.apellido_ma) AS profesional,
            e.nombre AS especialidad,
            SUM(CASE WHEN p.ci LIKE ? OR (p.nombre = 'DEMO' AND p.apellido_ma = 'NO REAL') THEN 1 ELSE 0 END) AS pacientes_demo,
            SUM(CASE WHEN p.id_paciente IS NOT NULL AND (p.ci IS NULL OR p.ci NOT LIKE ?) AND NOT (p.nombre = 'DEMO' AND p.apellido_ma = 'NO REAL') THEN 1 ELSE 0 END) AS pacientes_reales
       FROM PROFESIONALES pr
       LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad
       LEFT JOIN PACIENTE_PROFESIONALES pp ON pp.id_profesional = pr.id_profesional AND pp.activo = 1
       LEFT JOIN PACIENTES p ON p.id_paciente = pp.id_paciente
      WHERE LOWER(COALESCE(pr.estado, 'activo')) = 'activo'
      GROUP BY pr.id_profesional, pr.nombre, pr.apellido_pa, pr.apellido_ma, e.nombre
      ORDER BY pr.id_profesional ASC`,
    [`${PREFIJO_CI_DEMO}%`, `${PREFIJO_CI_DEMO}%`]
  );

  const [[conteosDemo]] = await pool.execute(
    `SELECT
      (SELECT COUNT(*) FROM CITAS c INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente WHERE p.ci LIKE ?) AS citas,
      (SELECT COUNT(*) FROM CONSULTAS co INNER JOIN CITAS c ON c.id_cita = co.id_cita INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente WHERE p.ci LIKE ?) AS consultas,
      (SELECT COUNT(*) FROM CONSULTA_TRATAMIENTOS ct INNER JOIN CONSULTAS co ON co.id_consulta = ct.id_consulta INNER JOIN CITAS c ON c.id_cita = co.id_cita INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente WHERE p.ci LIKE ?) AS tratamientos_consulta,
      (SELECT COUNT(*) FROM TRATAMIENTOS t INNER JOIN PACIENTES p ON p.id_paciente = t.id_paciente WHERE p.ci LIKE ?) AS tratamientos_historicos,
      (SELECT COUNT(*) FROM HISTORIAL_MEDICO h INNER JOIN PACIENTES p ON p.id_paciente = h.id_paciente WHERE p.ci LIKE ?) AS historiales,
      (SELECT COUNT(*) FROM CONSULTA_MEDICAMENTOS cm INNER JOIN CONSULTAS co ON co.id_consulta = cm.id_consulta INNER JOIN CITAS c ON c.id_cita = co.id_cita INNER JOIN PACIENTES p ON p.id_paciente = c.id_paciente WHERE p.ci LIKE ?) AS medicamentos_consulta,
      (SELECT COUNT(*) FROM RECETAS r INNER JOIN PACIENTES p ON p.id_paciente = r.id_paciente WHERE p.ci LIKE ?) AS recetas,
      (SELECT COUNT(*) FROM PAGOS pa INNER JOIN PACIENTES p ON p.id_paciente = pa.id_paciente WHERE p.ci LIKE ?) AS pagos`,
    Array(8).fill(`${PREFIJO_CI_DEMO}%`)
  );

  return {
    pacientes_demo: Number(demoPac.total || 0),
    pacientes_reales: Number(realPac.total || 0),
    conteos_demo: Object.fromEntries(Object.entries(conteosDemo).map(([k, v]) => [k, Number(v || 0)])),
    por_profesional: porProfesional.map((r) => ({
      ...r,
      pacientes_demo: Number(r.pacientes_demo || 0),
      pacientes_reales: Number(r.pacientes_reales || 0)
    }))
  };
}

module.exports = {
  PREFIJO_DEMO,
  MARCA_DEMO,
  PREFIJO_CI_DEMO,
  asegurarProfesionalSueroterapia,
  generarDatosDemostrativos,
  limpiarDatosDemostrativos,
  obtenerResumenDatosDemostrativos
};
