const pool = require("../config/db");
const { generarDatosDemostrativos } = require("./demoDataService");

// Las migraciones clínicas son exclusivamente aditivas. Se consultan los
// metadatos antes de alterar una tabla para que el inicio sea idempotente en
// instalaciones que ya hayan aplicado total o parcialmente la actualización.
async function existeTabla(conexion, tabla) {
  const [filas] = await conexion.execute(
    `SELECT 1 FROM information_schema.tables
      WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1`,
    [tabla]
  );
  return filas.length > 0;
}

async function existeColumna(conexion, tabla, columna) {
  const [filas] = await conexion.execute(
    `SELECT 1 FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1`,
    [tabla, columna]
  );
  return filas.length > 0;
}

async function existeIndice(conexion, tabla, indice) {
  const [filas] = await conexion.execute(
    `SELECT 1 FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1`,
    [tabla, indice]
  );
  return filas.length > 0;
}

async function existeClaveForanea(conexion, tabla, columna) {
  const [filas] = await conexion.execute(
    `SELECT 1 FROM information_schema.key_column_usage
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
        AND referenced_table_name IS NOT NULL LIMIT 1`,
    [tabla, columna]
  );
  return filas.length > 0;
}

async function agregarColumnaSiFalta(conexion, tabla, columna, definicion) {
  if (!await existeColumna(conexion, tabla, columna)) {
    await conexion.query(`ALTER TABLE \`${tabla}\` ADD COLUMN \`${columna}\` ${definicion}`);
  }
}

async function agregarIndiceSiFalta(conexion, tabla, indice, definicion) {
  if (!await existeIndice(conexion, tabla, indice)) {
    await conexion.query(`ALTER TABLE \`${tabla}\` ADD ${definicion}`);
  }
}

async function agregarClaveForaneaSiFalta(conexion, tabla, columna, nombre, definicion) {
  if (!await existeClaveForanea(conexion, tabla, columna)) {
    await conexion.query(`ALTER TABLE \`${tabla}\` ADD CONSTRAINT \`${nombre}\` ${definicion}`);
  }
}

async function esColumnaNullable(conexion, tabla, columna) {
  const [filas] = await conexion.execute(
    `SELECT IS_NULLABLE FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1`,
    [tabla, columna]
  );
  return filas.length > 0 && filas[0].IS_NULLABLE === "YES";
}

async function verificarEsquemaBase(conexion) {
  const requeridas = [
    "PACIENTES", "PROFESIONALES", "ESPECIALIDADES", "SERVICIOS", "CITAS",
    "CONSULTAS", "MEDICAMENTOS", "RECETAS", "PAGOS", "USUARIOS"
  ];
  for (const tabla of requeridas) {
    if (!await existeTabla(conexion, tabla)) {
      throw new Error(`No existe la tabla clínica requerida ${tabla}. Importe primero el esquema BD_policlinica_rivera.sql.`);
    }
  }
}

async function crearTablasFlujo(conexion) {
  await conexion.query(`CREATE TABLE IF NOT EXISTS ATENCION_FLUJOS (
    id_consulta INT NOT NULL PRIMARY KEY,
    etapa_consulta VARCHAR(20) NOT NULL DEFAULT 'COMPLETADA',
    etapa_indicaciones VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    sin_indicaciones TINYINT(1) NOT NULL DEFAULT 0,
    justificacion_sin_indicaciones VARCHAR(500) NULL,
    etapa_pago VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    estado_atencion VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE',
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_atencion_flujos_consulta FOREIGN KEY (id_consulta)
      REFERENCES CONSULTAS(id_consulta)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.query(`CREATE TABLE IF NOT EXISTS CONSULTA_MEDICAMENTOS (
    id_consulta_medicamento INT AUTO_INCREMENT PRIMARY KEY,
    id_consulta INT NOT NULL,
    id_medicamento INT NOT NULL,
    cantidad INT NOT NULL,
    dosis VARCHAR(120) NULL,
    frecuencia VARCHAR(120) NULL,
    duracion VARCHAR(120) NULL,
    indicaciones VARCHAR(500) NULL,
    observaciones VARCHAR(500) NULL,
    precio_unitario DECIMAL(10,2) NOT NULL DEFAULT 0,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_consulta_medicamentos_consulta (id_consulta),
    KEY idx_consulta_medicamentos_medicamento (id_medicamento),
    CONSTRAINT fk_consulta_medicamentos_consulta FOREIGN KEY (id_consulta)
      REFERENCES CONSULTAS(id_consulta),
    CONSTRAINT fk_consulta_medicamentos_medicamento FOREIGN KEY (id_medicamento)
      REFERENCES MEDICAMENTOS(id_medicamento)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.query(`CREATE TABLE IF NOT EXISTS CONSULTA_TRATAMIENTOS (
    id_consulta_tratamiento INT AUTO_INCREMENT PRIMARY KEY,
    id_consulta INT NOT NULL,
    nombre_tratamiento VARCHAR(120) NOT NULL,
    descripcion VARCHAR(500) NULL,
    duracion VARCHAR(120) NULL,
    sesiones INT NULL,
    observaciones VARCHAR(500) NULL,
    costo DECIMAL(10,2) NOT NULL DEFAULT 0,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_consulta_tratamientos_consulta (id_consulta),
    CONSTRAINT fk_consulta_tratamientos_consulta FOREIGN KEY (id_consulta)
      REFERENCES CONSULTAS(id_consulta)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.query(`CREATE TABLE IF NOT EXISTS CUENTAS_ATENCION (
    id_consulta INT NOT NULL PRIMARY KEY,
    costo_consulta DECIMAL(10,2) NOT NULL DEFAULT 0,
    costo_medicamentos DECIMAL(10,2) NOT NULL DEFAULT 0,
    costo_tratamientos DECIMAL(10,2) NOT NULL DEFAULT 0,
    total DECIMAL(10,2) NOT NULL DEFAULT 0,
    monto_pagado DECIMAL(10,2) NOT NULL DEFAULT 0,
    estado VARCHAR(20) NOT NULL DEFAULT 'Pendiente',
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_cuentas_atencion_consulta FOREIGN KEY (id_consulta)
      REFERENCES CONSULTAS(id_consulta)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function crearTablaHorarios(conexion) {
  await conexion.query(`CREATE TABLE IF NOT EXISTS HORARIOS_PROFESIONALES (
    id_horario INT AUTO_INCREMENT PRIMARY KEY,
    id_profesional INT NOT NULL,
    dia_semana TINYINT UNSIGNED NOT NULL,
    hora_inicio TIME NOT NULL,
    hora_fin TIME NOT NULL,
    duracion_minutos INT NOT NULL DEFAULT 30,
    sucursal VARCHAR(100) NULL DEFAULT 'Cochabamba - Central',
    estado VARCHAR(20) NOT NULL DEFAULT 'Activo',
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_horarios_profesional_dia (id_profesional, dia_semana, hora_inicio),
    CONSTRAINT fk_horarios_profesionales_profesional FOREIGN KEY (id_profesional)
      REFERENCES PROFESIONALES(id_profesional) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await agregarColumnaSiFalta(conexion, "HORARIOS_PROFESIONALES", "duracion_minutos", "INT NOT NULL DEFAULT 30");
  await agregarColumnaSiFalta(conexion, "HORARIOS_PROFESIONALES", "sucursal", "VARCHAR(100) NULL DEFAULT 'Cochabamba - Central'");
}

async function crearTablasAislamientoYCatalogo(conexion) {
  await conexion.query(`CREATE TABLE IF NOT EXISTS PACIENTE_PROFESIONALES (
    id_asignacion INT AUTO_INCREMENT PRIMARY KEY,
    id_paciente INT NOT NULL,
    id_profesional INT NOT NULL,
    es_principal TINYINT(1) NOT NULL DEFAULT 1,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    observaciones VARCHAR(250) NULL,
    fecha_asignacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_pp_paciente_profesional (id_paciente, id_profesional),
    KEY idx_pp_profesional (id_profesional, activo),
    KEY idx_pp_paciente (id_paciente, activo),
    CONSTRAINT fk_pp_paciente FOREIGN KEY (id_paciente)
      REFERENCES PACIENTES(id_paciente) ON DELETE CASCADE,
    CONSTRAINT fk_pp_profesional FOREIGN KEY (id_profesional)
      REFERENCES PROFESIONALES(id_profesional) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.query(`CREATE TABLE IF NOT EXISTS CATALOGO_TRATAMIENTOS (
    id_catalogo_tratamiento INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    descripcion VARCHAR(500) NULL,
    id_especialidad INT NOT NULL,
    id_profesional INT NULL,
    precio DECIMAL(10,2) NOT NULL DEFAULT 0,
    estado VARCHAR(20) NOT NULL DEFAULT 'Activo',
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_catalogo_trat_esp (id_especialidad, estado),
    KEY idx_catalogo_trat_prof (id_profesional, estado),
    CONSTRAINT fk_cat_trat_especialidad FOREIGN KEY (id_especialidad)
      REFERENCES ESPECIALIDADES(id_especialidad) ON DELETE RESTRICT,
    CONSTRAINT fk_cat_trat_profesional FOREIGN KEY (id_profesional)
      REFERENCES PROFESIONALES(id_profesional) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function adaptarTablasExistentes(conexion) {
  await agregarColumnaSiFalta(conexion, "USUARIOS", "id_profesional", "INT NULL");
  await agregarIndiceSiFalta(conexion, "USUARIOS", "uq_usuarios_profesional", "UNIQUE KEY `uq_usuarios_profesional` (`id_profesional`)");
  await agregarClaveForaneaSiFalta(conexion, "USUARIOS", "id_profesional", "fk_usuarios_profesional", "FOREIGN KEY (`id_profesional`) REFERENCES `PROFESIONALES` (`id_profesional`) ON DELETE SET NULL");

  // Las filas antiguas no tienen una fecha histórica verificable y se dejan en NULL.
  await agregarColumnaSiFalta(conexion, "PACIENTES", "fecha_registro", "DATETIME NULL");
  await agregarIndiceSiFalta(conexion, "PACIENTES", "idx_pacientes_fecha_registro", "KEY `idx_pacientes_fecha_registro` (`fecha_registro`)");

  // Las tarifas pueden asociarse a un área y, cuando corresponde, a una
  // especialidad. El estado permite desactivar una tarifa sin perder el
  // historial de citas y pagos que ya la utilizaron.
  await agregarColumnaSiFalta(conexion, "SERVICIOS", "id_especialidad", "INT NULL");
  await agregarIndiceSiFalta(conexion, "SERVICIOS", "idx_servicios_especialidad", "KEY `idx_servicios_especialidad` (`id_especialidad`)");
  await agregarClaveForaneaSiFalta(conexion, "SERVICIOS", "id_especialidad", "fk_servicios_especialidad", "FOREIGN KEY (`id_especialidad`) REFERENCES `ESPECIALIDADES` (`id_especialidad`) ON DELETE SET NULL");
  await agregarColumnaSiFalta(conexion, "SERVICIOS", "estado", "VARCHAR(20) NOT NULL DEFAULT 'Activo'");
  await agregarIndiceSiFalta(conexion, "SERVICIOS", "idx_servicios_estado", "KEY `idx_servicios_estado` (`estado`)");

  await agregarColumnaSiFalta(conexion, "RECETAS", "id_consulta", "INT NULL");
  await agregarIndiceSiFalta(conexion, "RECETAS", "idx_recetas_consulta", "KEY `idx_recetas_consulta` (`id_consulta`)");
  await agregarClaveForaneaSiFalta(conexion, "RECETAS", "id_consulta", "fk_recetas_consulta", "FOREIGN KEY (`id_consulta`) REFERENCES `CONSULTAS` (`id_consulta`) ON DELETE SET NULL");

  await agregarColumnaSiFalta(conexion, "PAGOS", "id_consulta", "INT NULL");
  await agregarIndiceSiFalta(conexion, "PAGOS", "idx_pagos_consulta", "KEY `idx_pagos_consulta` (`id_consulta`)");
  await agregarClaveForaneaSiFalta(conexion, "PAGOS", "id_consulta", "fk_pagos_consulta", "FOREIGN KEY (`id_consulta`) REFERENCES `CONSULTAS` (`id_consulta`) ON DELETE SET NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "id_servicio", "INT NULL");
  await agregarIndiceSiFalta(conexion, "PAGOS", "idx_pagos_servicio", "KEY `idx_pagos_servicio` (`id_servicio`)");
  await agregarClaveForaneaSiFalta(conexion, "PAGOS", "id_servicio", "fk_pagos_servicio", "FOREIGN KEY (`id_servicio`) REFERENCES `SERVICIOS` (`id_servicio`) ON DELETE SET NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "concepto", "VARCHAR(180) NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "fecha_hora_pago", "DATETIME NULL");
  await agregarIndiceSiFalta(conexion, "PAGOS", "idx_pagos_fecha_hora", "KEY `idx_pagos_fecha_hora` (`fecha_hora_pago`)");

  // Permite pagos directos de un paciente por un servicio sin obligar a crear
  // una cita ficticia, conservando intactas todas las relaciones existentes.
  if (!await esColumnaNullable(conexion, "PAGOS", "id_cita")) {
    await conexion.query("ALTER TABLE `PAGOS` MODIFY COLUMN `id_cita` INT NULL");
  }

  await agregarColumnaSiFalta(conexion, "HISTORIAL_MEDICO", "id_profesional", "INT NULL");
  await agregarIndiceSiFalta(conexion, "HISTORIAL_MEDICO", "idx_historial_profesional", "KEY `idx_historial_profesional` (`id_profesional`)");
  await agregarClaveForaneaSiFalta(conexion, "HISTORIAL_MEDICO", "id_profesional", "fk_historial_profesional", "FOREIGN KEY (`id_profesional`) REFERENCES `PROFESIONALES` (`id_profesional`) ON DELETE SET NULL");

  await agregarColumnaSiFalta(conexion, "CITAS", "duracion_minutos", "INT NULL");
  await agregarColumnaSiFalta(conexion, "CITAS", "motivo", "VARCHAR(200) NULL");

  await agregarColumnaSiFalta(conexion, "CONSULTA_TRATAMIENTOS", "id_catalogo_tratamiento", "INT NULL");
  await agregarIndiceSiFalta(conexion, "CONSULTA_TRATAMIENTOS", "idx_ct_catalogo", "KEY `idx_ct_catalogo` (`id_catalogo_tratamiento`)");
  await agregarClaveForaneaSiFalta(conexion, "CONSULTA_TRATAMIENTOS", "id_catalogo_tratamiento", "fk_ct_catalogo_tratamiento", "FOREIGN KEY (`id_catalogo_tratamiento`) REFERENCES `CATALOGO_TRATAMIENTOS` (`id_catalogo_tratamiento`) ON DELETE RESTRICT");

  await agregarColumnaSiFalta(conexion, "ESPECIALIDADES", "estado", "VARCHAR(20) NOT NULL DEFAULT 'Activo'");
  await agregarIndiceSiFalta(conexion, "ESPECIALIDADES", "idx_especialidades_estado", "KEY `idx_especialidades_estado` (`estado`)");

  await agregarColumnaSiFalta(conexion, "PROFESIONALES", "estado", "VARCHAR(20) NOT NULL DEFAULT 'Activo'");
  await agregarIndiceSiFalta(conexion, "PROFESIONALES", "idx_profesionales_estado", "KEY `idx_profesionales_estado` (`estado`)");

  await agregarColumnaSiFalta(conexion, "CUENTAS_ATENCION", "id_usuario_genera", "INT NULL");
  await agregarColumnaSiFalta(conexion, "CUENTAS_ATENCION", "fecha_generacion", "DATETIME NULL");
  await agregarColumnaSiFalta(conexion, "CUENTAS_ATENCION", "observacion_importe", "VARCHAR(300) NULL");

  await agregarColumnaSiFalta(conexion, "PAGOS", "id_usuario_cobra", "INT NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "importe_original", "DECIMAL(10,2) NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "monto_recibido", "DECIMAL(10,2) NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "saldo_pendiente_despues", "DECIMAL(10,2) NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "numero_comprobante", "VARCHAR(40) NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "id_usuario_anula", "INT NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "motivo_anulacion", "VARCHAR(300) NULL");
  await agregarColumnaSiFalta(conexion, "PAGOS", "fecha_anulacion", "DATETIME NULL");
}

async function crearTablasAuditoriaYCatalogos(conexion) {
  await conexion.query(`CREATE TABLE IF NOT EXISTS AUDITORIA_ACCIONES (
    id_auditoria BIGINT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NULL,
    nombre_usuario VARCHAR(80) NULL,
    rol VARCHAR(30) NULL,
    accion VARCHAR(80) NOT NULL,
    modulo VARCHAR(80) NOT NULL,
    id_registro VARCHAR(60) NULL,
    descripcion VARCHAR(500) NOT NULL,
    detalle_json TEXT NULL,
    resultado VARCHAR(20) NOT NULL DEFAULT 'EXITOSO',
    ip_origen VARCHAR(64) NULL,
    fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_auditoria_fecha (fecha_hora),
    KEY idx_auditoria_modulo (modulo, accion),
    KEY idx_auditoria_usuario (id_usuario),
    CONSTRAINT fk_auditoria_usuario FOREIGN KEY (id_usuario)
      REFERENCES USUARIOS(id_usuario) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.query(`CREATE TABLE IF NOT EXISTS PROFESIONAL_ESPECIALIDADES (
    id_prof_esp INT AUTO_INCREMENT PRIMARY KEY,
    id_profesional INT NOT NULL,
    id_especialidad INT NOT NULL,
    es_principal TINYINT(1) NOT NULL DEFAULT 0,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    fecha_asignacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_prof_esp (id_profesional, id_especialidad),
    KEY idx_prof_esp_esp (id_especialidad, activo),
    CONSTRAINT fk_pe_profesional FOREIGN KEY (id_profesional)
      REFERENCES PROFESIONALES(id_profesional) ON DELETE CASCADE,
    CONSTRAINT fk_pe_especialidad FOREIGN KEY (id_especialidad)
      REFERENCES ESPECIALIDADES(id_especialidad) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.query(`CREATE TABLE IF NOT EXISTS SUCURSALES (
    id_sucursal INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    direccion VARCHAR(200) NULL,
    telefono VARCHAR(30) NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'Activo',
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_sucursal_nombre (nombre)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.query(`CREATE TABLE IF NOT EXISTS METODOS_PAGO (
    id_metodo_pago INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(40) NOT NULL,
    descripcion VARCHAR(180) NULL,
    estado VARCHAR(20) NOT NULL DEFAULT 'Activo',
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_metodo_pago_nombre (nombre)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.execute(
    `INSERT IGNORE INTO SUCURSALES (nombre, direccion, telefono, estado)
     VALUES ('Cochabamba - Central', 'Av. Principal Cochabamba', NULL, 'Activo')`
  );

  const metodosIniciales = [
    ["Efectivo", "Pago en efectivo en caja"],
    ["Transferencia bancaria", "Transferencia o depósito bancario"],
    ["Transferencia", "Transferencia bancaria"],
    ["Tarjeta", "Tarjeta de débito o crédito"],
    ["QR", "Pago mediante código QR"],
    ["Otro", "Otro método autorizado"],
    ["Sin cargo", "Atención sin costo o exonerada"]
  ];
  for (const [nombre, descripcion] of metodosIniciales) {
    await conexion.execute(
      `INSERT IGNORE INTO METODOS_PAGO (nombre, descripcion, estado)
       VALUES (?, ?, 'Activo')`,
      [nombre, descripcion]
    );
  }

  await conexion.execute(
    `INSERT IGNORE INTO PROFESIONAL_ESPECIALIDADES (id_profesional, id_especialidad, es_principal, activo)
     SELECT id_profesional, id_especialidad, 1, 1
       FROM PROFESIONALES
      WHERE id_especialidad IS NOT NULL`
  );
}

async function respaldarDatosPagosYConsultas(conexion) {
  await conexion.execute(
    `UPDATE PAGOS pa
       INNER JOIN CITAS c ON c.id_cita = pa.id_cita
        SET pa.id_servicio = c.id_servicio
      WHERE pa.id_servicio IS NULL AND pa.id_cita IS NOT NULL`
  );
  await conexion.execute(
    `UPDATE PAGOS pa
       LEFT JOIN CITAS c ON c.id_cita = pa.id_cita
       LEFT JOIN SERVICIOS s ON s.id_servicio = COALESCE(pa.id_servicio, c.id_servicio)
        SET pa.concepto = COALESCE(s.nombre_servicio, 'Pago de servicio médico')
      WHERE pa.concepto IS NULL OR TRIM(pa.concepto) = ''`
  );

  // Asegura que consultas anteriores a las tablas de flujo puedan consultarse,
  // editarse y continuar su atención sin perder sus pagos históricos.
  const [consultasSinFlujo] = await conexion.execute(
    `SELECT co.id_consulta, co.id_cita, COALESCE(s.precio, 0) AS precio_servicio
       FROM CONSULTAS co
       LEFT JOIN CITAS c ON c.id_cita = co.id_cita
       LEFT JOIN SERVICIOS s ON s.id_servicio = c.id_servicio
       LEFT JOIN ATENCION_FLUJOS af ON af.id_consulta = co.id_consulta
       LEFT JOIN CUENTAS_ATENCION ca ON ca.id_consulta = co.id_consulta
      WHERE af.id_consulta IS NULL OR ca.id_consulta IS NULL`
  );

  for (const consulta of consultasSinFlujo) {
    const [[meds]] = await conexion.execute(
      "SELECT COALESCE(SUM(cantidad * precio_unitario), 0) AS total FROM CONSULTA_MEDICAMENTOS WHERE id_consulta = ?",
      [consulta.id_consulta]
    );
    const [[trats]] = await conexion.execute(
      "SELECT COALESCE(SUM(costo), 0) AS total FROM CONSULTA_TRATAMIENTOS WHERE id_consulta = ?",
      [consulta.id_consulta]
    );
    const [[pagos]] = await conexion.execute(
      `SELECT COALESCE(SUM(CASE WHEN LOWER(COALESCE(estado, '')) IN ('anulado', 'cancelado') THEN 0 ELSE monto END), 0) AS total
         FROM PAGOS
        WHERE id_consulta = ? OR (id_consulta IS NULL AND ? IS NOT NULL AND id_cita = ?)`,
      [consulta.id_consulta, consulta.id_cita, consulta.id_cita]
    );

    const costoConsulta = Number(consulta.precio_servicio || 0);
    const costoMeds = Number(meds.total || 0);
    const costoTrats = Number(trats.total || 0);
    const total = Number((costoConsulta + costoMeds + costoTrats).toFixed(2));
    const pagado = Number(Number(pagos.total || 0).toFixed(2));
    const pendiente = Math.max(0, total - pagado);
    const estadoCuenta = pendiente < 0.005 ? "Completado" : (pagado > 0 ? "Parcial" : "Pendiente");
    const etapaPago = estadoCuenta === "Completado" ? "COMPLETADA" : (pagado > 0 ? "EN_PROCESO" : "PENDIENTE");

    await conexion.execute(
      `INSERT IGNORE INTO ATENCION_FLUJOS
        (id_consulta, etapa_consulta, etapa_indicaciones, sin_indicaciones, etapa_pago, estado_atencion)
       VALUES (?, 'COMPLETADA', 'PENDIENTE', 0, ?, ?)`,
      [consulta.id_consulta, etapaPago, etapaPago === "COMPLETADA" ? "PAGADA" : "EN_CONSULTA"]
    );
    await conexion.execute(
      `INSERT IGNORE INTO CUENTAS_ATENCION
        (id_consulta, costo_consulta, costo_medicamentos, costo_tratamientos, total, monto_pagado, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [consulta.id_consulta, costoConsulta, costoMeds, costoTrats, total, pagado, estadoCuenta]
    );
  }
}

async function adaptarTablasFlujo(conexion) {
  await agregarColumnaSiFalta(conexion, "ATENCION_FLUJOS", "estado_atencion", "VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE'");
  await conexion.execute(
    `UPDATE ATENCION_FLUJOS
        SET estado_atencion = CASE
          WHEN LOWER(COALESCE(etapa_pago, '')) = 'completada' THEN 'PAGADA'
          WHEN LOWER(COALESCE(etapa_indicaciones, '')) = 'completada' THEN 'FINALIZADA'
          WHEN LOWER(COALESCE(etapa_consulta, '')) = 'completada' THEN 'EN_CONSULTA'
          ELSE 'PENDIENTE'
        END
      WHERE estado_atencion IS NULL OR estado_atencion = '' OR estado_atencion = 'PENDIENTE'`
  );
}

async function sembrarEspecialidades(conexion) {
  const [pediatriaExistente] = await conexion.execute(
    "SELECT id_especialidad FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) IN ('pediatría', 'pediatria') LIMIT 1"
  );
  if (!pediatriaExistente.length) {
    await conexion.execute(
      `UPDATE ESPECIALIDADES
          SET nombre = 'Pediatría'
        WHERE LOWER(TRIM(nombre)) = 'pediatra'`
    );
  }

  const especialidades = [
    ["Odontología", "Atención odontológica"],
    ["Sueroterapia", "Atención de sueroterapia"],
    ["Manicura", "Atención de manicura"],
    ["Fisioterapia", "Atención fisioterapéutica"],
    ["Pediatría", "Atención médica infantil y pediátrica"]
  ];
  for (const [nombre, descripcion] of especialidades) {
    await conexion.execute(
      `INSERT INTO ESPECIALIDADES (nombre, descripcion)
       SELECT ?, ? WHERE NOT EXISTS (
         SELECT 1 FROM ESPECIALIDADES existentes
          WHERE LOWER(TRIM(existentes.nombre)) = LOWER(TRIM(?))
       )`,
      [nombre, descripcion, nombre]
    );
  }
}

async function respaldarAsignacionesYHistorial(conexion) {
  const version = "2026-12-11-asignaciones-backfill-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  await conexion.execute(
    `INSERT IGNORE INTO PACIENTE_PROFESIONALES (id_paciente, id_profesional, es_principal, activo, observaciones)
     SELECT pares.id_paciente, pares.id_profesional, 1, 1, 'Migración desde registros clínicos previos'
       FROM (
         SELECT DISTINCT id_paciente, id_profesional FROM CITAS
         UNION
         SELECT DISTINCT id_paciente, id_profesional FROM TRATAMIENTOS
         UNION
         SELECT DISTINCT id_paciente, id_profesional FROM RECETAS
       ) pares`
  );

  await conexion.execute(
    `UPDATE HISTORIAL_MEDICO hm
        SET hm.id_profesional = COALESCE(
          (SELECT c.id_profesional FROM CITAS c WHERE c.id_paciente = hm.id_paciente ORDER BY c.fecha ASC, c.id_cita ASC LIMIT 1),
          (SELECT t.id_profesional FROM TRATAMIENTOS t WHERE t.id_paciente = hm.id_paciente ORDER BY t.id_tratamiento ASC LIMIT 1),
          (SELECT r.id_profesional FROM RECETAS r WHERE r.id_paciente = hm.id_paciente ORDER BY r.id_receta ASC LIMIT 1)
        )
      WHERE hm.id_profesional IS NULL`
  );

  await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function sembrarServiciosPorEspecialidad(conexion) {
  const version = "2026-12-11-servicios-especialidad-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const idOdontologia = await buscarIdEspecialidad(conexion, "odontolog%");
  const idPediatria = await buscarIdEspecialidad(conexion, "pediatr%");
  const idFisio = await buscarIdEspecialidad(conexion, "fisioterap%");
  const idSuero = await buscarIdEspecialidad(conexion, "sueroterap%");
  const idManicura = await buscarIdEspecialidad(conexion, "manicur%");
  const idMedFam = await buscarIdEspecialidad(conexion, "medicina%");

  if (idOdontologia) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND (LOWER(nombre_servicio) LIKE '%dental%' OR LOWER(nombre_servicio) LIKE '%odont%')`,
      [idOdontologia]
    );
  }
  if (idPediatria) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND LOWER(nombre_servicio) LIKE '%control medico%'`,
      [idPediatria]
    );
  }
  if (idMedFam) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND LOWER(nombre_servicio) LIKE '%consulta general%'`,
      [idMedFam]
    );
  }

  const serviciosPorEspecialidad = [
    [idOdontologia, "Consulta odontológica", "Evaluación y diagnóstico dental", 100.00],
    [idPediatria, "Consulta pediátrica", "Atención médica integral infantil", 120.00],
    [idFisio, "Sesión de fisioterapia", "Evaluación y terapia física funcional", 110.00],
    [idSuero, "Sesión de sueroterapia", "Evaluación y administración intravenosa indicada", 150.00],
    [idManicura, "Servicio de manicura", "Atención estética y cuidado de uñas", 60.00],
    [idMedFam, "Consulta de medicina familiar", "Atención integral de medicina familiar", 100.00]
  ];

  for (const [idEsp, nombre, descripcion, precio] of serviciosPorEspecialidad) {
    if (!idEsp) continue;
    const [existe] = await conexion.execute(
      `SELECT id_servicio FROM SERVICIOS
        WHERE id_especialidad = ? AND LOWER(COALESCE(estado, 'activo')) = 'activo'
        LIMIT 1`,
      [idEsp]
    );
    if (!existe.length) {
      await conexion.execute(
        `INSERT INTO SERVICIOS (nombre_servicio, descripcion, precio, id_especialidad, estado)
         VALUES (?, ?, ?, ?, 'Activo')`,
        [nombre, descripcion, precio, idEsp]
      );
    }
  }

  // Asegurar que Odontología también tenga Consulta odontológica si solo tenía Limpieza dental
  if (idOdontologia) {
    const [consOdont] = await conexion.execute(
      "SELECT id_servicio FROM SERVICIOS WHERE id_especialidad = ? AND LOWER(nombre_servicio) LIKE '%consulta%' LIMIT 1",
      [idOdontologia]
    );
    if (!consOdont.length) {
      await conexion.execute(
        "INSERT INTO SERVICIOS (nombre_servicio, descripcion, precio, id_especialidad, estado) VALUES ('Consulta odontológica', 'Evaluación y diagnóstico dental', 100.00, ?, 'Activo')",
        [idOdontologia]
      );
    }
  }

  // Asegurar tratamientos base para Medicina familiar si no tiene ninguno
  if (idMedFam) {
    const [trMed] = await conexion.execute(
      "SELECT id_catalogo_tratamiento FROM CATALOGO_TRATAMIENTOS WHERE id_especialidad = ? LIMIT 1",
      [idMedFam]
    );
    if (!trMed.length) {
      const listaMed = [
        ["Evaluación clínica integral", "Valoración médica general y seguimiento de salud familiar.", 80.00],
        ["Control médico preventivo", "Chequeo preventivo y orientación clínica periódica.", 70.00],
        ["Seguimiento ambulatorio", "Control evolutivo de tratamiento médico en curso.", 60.00]
      ];
      for (const [nom, desc, pr] of listaMed) {
        await conexion.execute(
          `INSERT INTO CATALOGO_TRATAMIENTOS (nombre, descripcion, id_especialidad, id_profesional, precio, estado)
           VALUES (?, ?, ?, NULL, ?, 'Activo')`,
          [nom, desc, idMedFam, pr]
        );
      }
    }
  }

  await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function buscarIdEspecialidad(conexion, patron) {
  const [filas] = await conexion.execute(
    "SELECT id_especialidad FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) LIKE ? ORDER BY id_especialidad ASC LIMIT 1",
    [patron]
  );
  return filas.length ? filas[0].id_especialidad : null;
}

async function sembrarCatalogoTratamientos(conexion) {
  const version = "2026-12-11-catalogo-tratamientos-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const porEspecialidad = [
    ["odontolog%", [
      ["Extracción de muela del juicio", "Procedimiento quirúrgico odontológico para retiro de tercer molar.", 350.00],
      ["Limpieza dental", "Profilaxis dental y remoción de placa y cálculo dental.", 120.00],
      ["Restauración dental", "Reconstrucción de pieza dental con resina o material restaurador.", 180.00],
      ["Endodoncia", "Tratamiento de conducto radicular para conservar pieza dental.", 420.00],
      ["Extracción dental", "Exodoncia simple de pieza dental previa evaluación clínica.", 150.00],
      ["Tratamiento de caries", "Eliminación de tejido cariado y sellado dental terapéutico.", 160.00],
      ["Evaluación odontológica", "Diagnóstico integral de salud bucal y plan de tratamiento.", 80.00],
      ["Blanqueamiento dental", "Tratamiento estético aclarador dental bajo supervisión odontológica.", 300.00]
    ]],
    ["fisioterap%", [
      ["Rehabilitación muscular", "Programa fisioterapéutico para recuperación de fuerza y tono muscular.", 110.00],
      ["Terapia para dolor lumbar", "Manejo físico terapéutico para alivio de lumbalgia y postura.", 120.00],
      ["Rehabilitación de lesiones deportivas", "Recuperación funcional dirigida tras lesiones musculares o articulares.", 140.00],
      ["Terapia de movilidad articular", "Ejercicios y movilización progresiva para restaurar rango articular.", 100.00],
      ["Masoterapia", "Terapia manual descontracturante y relajación miofascial.", 90.00],
      ["Ejercicios de fortalecimiento", "Rutina terapéutica guiada de fortalecimiento muscular progresivo.", 95.00],
      ["Rehabilitación postoperatoria", "Seguimiento físico terapéutico posterior a intervención quirúrgica.", 150.00],
      ["Terapia de recuperación muscular", "Protocolo de recuperación funcional ante fatiga o sobrecarga muscular.", 110.00]
    ]],
    ["pediatr%", [
      ["Control de crecimiento y desarrollo", "Seguimiento de peso, talla e hitos del desarrollo infantil.", 90.00],
      ["Evaluación pediátrica", "Consulta clínica integral para valoración médica infantil.", 100.00],
      ["Control nutricional infantil", "Valoración del estado nutricional y orientación alimentaria pediátrica.", 95.00],
      ["Seguimiento de desarrollo", "Control periódico de desarrollo psicomotor y neuroevolutivo.", 90.00],
      ["Atención de enfermedades infantiles", "Evaluación y manejo clínico de patologías agudas en la infancia.", 110.00],
      ["Control preventivo infantil", "Revisión médica preventiva de salud integral infantil.", 85.00]
    ]],
    ["sueroterap%", [
      ["Evaluación previa al procedimiento", "Valoración clínica inicial previa a la administración de suero.", 60.00],
      ["Administración de suero según indicación profesional", "Infusión intravenosa controlada sujeta a indicación y valoración profesional.", 180.00],
      ["Hidratación intravenosa cuando esté clínicamente indicada", "Reposición hidroelectrolítica intravenosa bajo supervisión clínica competente.", 150.00],
      ["Seguimiento posterior al procedimiento", "Control clínico y monitoreo posterior a la sesión de sueroterapia.", 50.00]
    ]],
    ["manicur%", [
      ["Manicura básica", "Limpieza, limado, cuidado de cutículas y esmaltado tradicional.", 50.00],
      ["Manicura semipermanente", "Preparación estética de uñas con esmaltado semipermanente.", 90.00],
      ["Retiro de esmalte semipermanente", "Remoción cuidadosa de esmalte semipermanente sin dañar la uña.", 35.00],
      ["Tratamiento de cuidado de uñas", "Hidratación y fortalecimiento de uñas y cutículas.", 65.00],
      ["Reparación de uñas", "Reconstrucción puntual y refuerzo de uñas dañadas.", 70.00]
    ]]
  ];

  for (const [patron, lista] of porEspecialidad) {
    const idEspecialidad = await buscarIdEspecialidad(conexion, patron);
    if (!idEspecialidad) continue;
    for (const [nombre, descripcion, precio] of lista) {
      const [existe] = await conexion.execute(
        `SELECT id_catalogo_tratamiento FROM CATALOGO_TRATAMIENTOS
          WHERE LOWER(TRIM(nombre)) = LOWER(TRIM(?)) AND id_especialidad = ? AND id_profesional IS NULL
          LIMIT 1`,
        [nombre, idEspecialidad]
      );
      if (!existe.length) {
        await conexion.execute(
          `INSERT INTO CATALOGO_TRATAMIENTOS (nombre, descripcion, id_especialidad, id_profesional, precio, estado)
           VALUES (?, ?, ?, NULL, ?, 'Activo')`,
          [nombre, descripcion, idEspecialidad, precio]
        );
      }
    }
  }

  await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function sembrarServiciosPorEspecialidad(conexion) {
  const version = "2026-12-11-servicios-especialidad-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const idOdontologia = await buscarIdEspecialidad(conexion, "odontolog%");
  const idPediatria = await buscarIdEspecialidad(conexion, "pediatr%");
  const idFisio = await buscarIdEspecialidad(conexion, "fisioterap%");
  const idSuero = await buscarIdEspecialidad(conexion, "sueroterap%");
  const idManicura = await buscarIdEspecialidad(conexion, "manicur%");
  const idMedFam = await buscarIdEspecialidad(conexion, "medicina%");

  if (idOdontologia) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND (LOWER(nombre_servicio) LIKE '%dental%' OR LOWER(nombre_servicio) LIKE '%odont%')`,
      [idOdontologia]
    );
  }
  if (idPediatria) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND LOWER(nombre_servicio) LIKE '%control medico%'`,
      [idPediatria]
    );
  }
  if (idMedFam) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND LOWER(nombre_servicio) LIKE '%consulta general%'`,
      [idMedFam]
    );
  }

  const serviciosPorEspecialidad = [
    [idOdontologia, "Consulta odontológica", "Evaluación y diagnóstico dental", 100.00],
    [idPediatria, "Consulta pediátrica", "Atención médica integral infantil", 120.00],
    [idFisio, "Sesión de fisioterapia", "Evaluación y terapia física funcional", 110.00],
    [idSuero, "Sesión de sueroterapia", "Evaluación y administración intravenosa indicada", 150.00],
    [idManicura, "Servicio de manicura", "Atención estética y cuidado de uñas", 60.00],
    [idMedFam, "Consulta de medicina familiar", "Atención integral de medicina familiar", 100.00]
  ];

  for (const [idEsp, nombre, descripcion, precio] of serviciosPorEspecialidad) {
    if (!idEsp) continue;
    const [existe] = await conexion.execute(
      `SELECT id_servicio FROM SERVICIOS
        WHERE id_especialidad = ? AND LOWER(COALESCE(estado, 'activo')) = 'activo'
        LIMIT 1`,
      [idEsp]
    );
    if (!existe.length) {
      await conexion.execute(
        `INSERT INTO SERVICIOS (nombre_servicio, descripcion, precio, id_especialidad, estado)
         VALUES (?, ?, ?, ?, 'Activo')`,
        [nombre, descripcion, precio, idEsp]
      );
    }
  }

  // Asegurar que Odontología también tenga Consulta odontológica si solo tenía Limpieza dental
  if (idOdontologia) {
    const [consOdont] = await conexion.execute(
      "SELECT id_servicio FROM SERVICIOS WHERE id_especialidad = ? AND LOWER(nombre_servicio) LIKE '%consulta%' LIMIT 1",
      [idOdontologia]
    );
    if (!consOdont.length) {
      await conexion.execute(
        "INSERT INTO SERVICIOS (nombre_servicio, descripcion, precio, id_especialidad, estado) VALUES ('Consulta odontológica', 'Evaluación y diagnóstico dental', 100.00, ?, 'Activo')",
        [idOdontologia]
      );
    }
  }

  // Asegurar tratamientos base para Medicina familiar si no tiene ninguno
  if (idMedFam) {
    const [trMed] = await conexion.execute(
      "SELECT id_catalogo_tratamiento FROM CATALOGO_TRATAMIENTOS WHERE id_especialidad = ? LIMIT 1",
      [idMedFam]
    );
    if (!trMed.length) {
      const listaMed = [
        ["Evaluación clínica integral", "Valoración médica general y seguimiento de salud familiar.", 80.00],
        ["Control médico preventivo", "Chequeo preventivo y orientación clínica periódica.", 70.00],
        ["Seguimiento ambulatorio", "Control evolutivo de tratamiento médico en curso.", 60.00]
      ];
      for (const [nom, desc, pr] of listaMed) {
        await conexion.execute(
          `INSERT INTO CATALOGO_TRATAMIENTOS (nombre, descripcion, id_especialidad, id_profesional, precio, estado)
           VALUES (?, ?, ?, NULL, ?, 'Activo')`,
          [nom, desc, idMedFam, pr]
        );
      }
    }
  }

  await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function sembrarHorariosIniciales(conexion) {
  const version = "2026-12-11-horarios-iniciales-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const [[conteo]] = await conexion.execute("SELECT COUNT(*) AS total FROM HORARIOS_PROFESIONALES");
  if (Number(conteo.total) === 0) {
    const [profesionales] = await conexion.execute(
      `SELECT pr.id_profesional, LOWER(COALESCE(e.nombre, '')) AS especialidad
         FROM PROFESIONALES pr
         LEFT JOIN ESPECIALIDADES e ON e.id_especialidad = pr.id_especialidad`
    );
    for (const prof of profesionales) {
      let bloques;
      if (prof.especialidad.includes("odont")) {
        bloques = [1, 2, 3, 4, 5].flatMap((dia) => [
          [dia, "08:00:00", "12:00:00", 30],
          [dia, "14:00:00", "18:00:00", 30]
        ]);
      } else if (prof.especialidad.includes("fisio")) {
        bloques = [1, 2, 3, 4, 5].flatMap((dia) => [
          [dia, "09:00:00", "13:00:00", 45],
          [dia, "15:00:00", "19:00:00", 45]
        ]);
      } else if (prof.especialidad.includes("pediatr")) {
        bloques = [1, 2, 3, 4, 5, 6].map((dia) => [dia, "08:00:00", "14:00:00", 30]);
      } else {
        bloques = [1, 2, 3, 4, 5].map((dia) => [dia, "08:30:00", "12:30:00", 30]);
      }
      for (const [dia, inicio, fin, duracion] of bloques) {
        await conexion.execute(
          `INSERT INTO HORARIOS_PROFESIONALES
            (id_profesional, dia_semana, hora_inicio, hora_fin, duracion_minutos, sucursal, estado)
           VALUES (?, ?, ?, ?, ?, 'Cochabamba - Central', 'Activo')`,
          [prof.id_profesional, dia, inicio, fin, duracion]
        );
      }
    }
  }

  await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function sembrarServiciosPorEspecialidad(conexion) {
  const version = "2026-12-11-servicios-especialidad-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const idOdontologia = await buscarIdEspecialidad(conexion, "odontolog%");
  const idPediatria = await buscarIdEspecialidad(conexion, "pediatr%");
  const idFisio = await buscarIdEspecialidad(conexion, "fisioterap%");
  const idSuero = await buscarIdEspecialidad(conexion, "sueroterap%");
  const idManicura = await buscarIdEspecialidad(conexion, "manicur%");
  const idMedFam = await buscarIdEspecialidad(conexion, "medicina%");

  if (idOdontologia) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND (LOWER(nombre_servicio) LIKE '%dental%' OR LOWER(nombre_servicio) LIKE '%odont%')`,
      [idOdontologia]
    );
  }
  if (idPediatria) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND LOWER(nombre_servicio) LIKE '%control medico%'`,
      [idPediatria]
    );
  }
  if (idMedFam) {
    await conexion.execute(
      `UPDATE SERVICIOS
          SET id_especialidad = ?
        WHERE id_especialidad IS NULL
          AND LOWER(nombre_servicio) LIKE '%consulta general%'`,
      [idMedFam]
    );
  }

  const serviciosPorEspecialidad = [
    [idOdontologia, "Consulta odontológica", "Evaluación y diagnóstico dental", 100.00],
    [idPediatria, "Consulta pediátrica", "Atención médica integral infantil", 120.00],
    [idFisio, "Sesión de fisioterapia", "Evaluación y terapia física funcional", 110.00],
    [idSuero, "Sesión de sueroterapia", "Evaluación y administración intravenosa indicada", 150.00],
    [idManicura, "Servicio de manicura", "Atención estética y cuidado de uñas", 60.00],
    [idMedFam, "Consulta de medicina familiar", "Atención integral de medicina familiar", 100.00]
  ];

  for (const [idEsp, nombre, descripcion, precio] of serviciosPorEspecialidad) {
    if (!idEsp) continue;
    const [existe] = await conexion.execute(
      `SELECT id_servicio FROM SERVICIOS
        WHERE id_especialidad = ? AND LOWER(COALESCE(estado, 'activo')) = 'activo'
        LIMIT 1`,
      [idEsp]
    );
    if (!existe.length) {
      await conexion.execute(
        `INSERT INTO SERVICIOS (nombre_servicio, descripcion, precio, id_especialidad, estado)
         VALUES (?, ?, ?, ?, 'Activo')`,
        [nombre, descripcion, precio, idEsp]
      );
    }
  }

  // Asegurar que Odontología también tenga Consulta odontológica si solo tenía Limpieza dental
  if (idOdontologia) {
    const [consOdont] = await conexion.execute(
      "SELECT id_servicio FROM SERVICIOS WHERE id_especialidad = ? AND LOWER(nombre_servicio) LIKE '%consulta%' LIMIT 1",
      [idOdontologia]
    );
    if (!consOdont.length) {
      await conexion.execute(
        "INSERT INTO SERVICIOS (nombre_servicio, descripcion, precio, id_especialidad, estado) VALUES ('Consulta odontológica', 'Evaluación y diagnóstico dental', 100.00, ?, 'Activo')",
        [idOdontologia]
      );
    }
  }

  // Asegurar tratamientos base para Medicina familiar si no tiene ninguno
  if (idMedFam) {
    const [trMed] = await conexion.execute(
      "SELECT id_catalogo_tratamiento FROM CATALOGO_TRATAMIENTOS WHERE id_especialidad = ? LIMIT 1",
      [idMedFam]
    );
    if (!trMed.length) {
      const listaMed = [
        ["Evaluación clínica integral", "Valoración médica general y seguimiento de salud familiar.", 80.00],
        ["Control médico preventivo", "Chequeo preventivo y orientación clínica periódica.", 70.00],
        ["Seguimiento ambulatorio", "Control evolutivo de tratamiento médico en curso.", 60.00]
      ];
      for (const [nom, desc, pr] of listaMed) {
        await conexion.execute(
          `INSERT INTO CATALOGO_TRATAMIENTOS (nombre, descripcion, id_especialidad, id_profesional, precio, estado)
           VALUES (?, ?, ?, NULL, ?, 'Activo')`,
          [nom, desc, idMedFam, pr]
        );
      }
    }
  }

  await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
}

async function crearTablaConfiguracionInstitucional(conexion) {
  await conexion.query(`CREATE TABLE IF NOT EXISTS CONFIGURACION_INSTITUCIONAL (
    id_config TINYINT NOT NULL PRIMARY KEY,
    nombre_institucion VARCHAR(140) NOT NULL DEFAULT 'Policlínica Rivera',
    subtitulo VARCHAR(180) NOT NULL DEFAULT 'Centro Médico Integral - Cochabamba',
    descripcion_portada VARCHAR(600) NOT NULL,
    sobre_nosotros TEXT NOT NULL,
    mision TEXT NOT NULL,
    enfoque_institucional TEXT NOT NULL,
    telefono VARCHAR(60) NULL,
    whatsapp VARCHAR(60) NULL,
    correo VARCHAR(140) NULL,
    horario_general VARCHAR(220) NULL,
    facebook VARCHAR(180) NULL,
    instagram VARCHAR(180) NULL,
    imagen_portada VARCHAR(260) NOT NULL DEFAULT '/assets/portada-clinica.jpg',
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await conexion.execute(
    `INSERT IGNORE INTO CONFIGURACION_INSTITUCIONAL (
      id_config, nombre_institucion, subtitulo, descripcion_portada,
      sobre_nosotros, mision, enfoque_institucional,
      telefono, whatsapp, correo, horario_general, facebook, instagram, imagen_portada
    ) VALUES (
      1,
      'Policlínica Rivera',
      'Centro Médico Integral - Cochabamba',
      'Atención médica integral con profesionales capacitados, horarios organizados y un trato cercano orientado a su salud y bienestar.',
      'Policlínica Rivera es un centro de salud en Cochabamba dedicado a brindar atención médica integral y estética profesional en diversas especialidades, en un entorno seguro, ordenado y humano.',
      'Brindar atención médica y asistencial personalizada, responsable y oportuna, acompañando el cuidado preventivo y terapéutico de cada paciente y su familia.',
      'Trabajamos con profesionales en constante coordinación entre áreas clínicas, priorizando el respeto, la claridad en la atención y el bienestar integral de quienes nos visitan.',
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      '/assets/portada-clinica.jpg'
    )`
  );
}

async function migrarEspecialidadRosaManicura(conexion) {
  const version = "2026-12-11-rosa-gutierrez-manicura-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  const [cuentas] = await conexion.execute(
    `SELECT u.id_usuario, u.id_profesional, pr.id_especialidad
       FROM USUARIOS u
       INNER JOIN PROFESIONALES pr ON pr.id_profesional = u.id_profesional
      WHERE LOWER(TRIM(u.rol)) = 'profesional'
        AND LOWER(TRIM(u.nombre_completo)) = 'rosa gutierrez soto'`
  );
  if (cuentas.length !== 1) return;

  const [especialidades] = await conexion.execute(
    "SELECT id_especialidad FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) = 'manicura' LIMIT 1"
  );
  if (especialidades.length !== 1) return;

  const cuenta = cuentas[0];
  const idEspecialidad = Number(especialidades[0].id_especialidad);
  const conexionMigracion = conexion;
  await conexionMigracion.beginTransaction();
  try {
    await conexionMigracion.execute(
      "UPDATE PROFESIONALES SET id_especialidad = ? WHERE id_profesional = ?",
      [idEspecialidad, cuenta.id_profesional]
    );
    await conexionMigracion.execute(
      `UPDATE PROFESIONAL_ESPECIALIDADES
          SET activo = 0, es_principal = 0
        WHERE id_profesional = ? AND id_especialidad <> ?`,
      [cuenta.id_profesional, idEspecialidad]
    );
    await conexionMigracion.execute(
      `INSERT INTO PROFESIONAL_ESPECIALIDADES
        (id_profesional, id_especialidad, es_principal, activo)
       VALUES (?, ?, 1, 1)
       ON DUPLICATE KEY UPDATE es_principal = 1, activo = 1`,
      [cuenta.id_profesional, idEspecialidad]
    );
    await conexionMigracion.execute(
      `INSERT INTO AUDITORIA_ACCIONES
        (id_usuario, nombre_usuario, rol, accion, modulo, id_registro, descripcion, resultado)
       VALUES (?, 'system', 'sistema', 'ACTUALIZAR_ESPECIALIDAD_PROFESIONAL', 'profesionales', ?,
               'Especialidad profesional actualizada a Manicura según la configuración solicitada.', 'EXITOSO')`,
      [cuenta.id_usuario, String(cuenta.id_profesional)]
    );
    await conexionMigracion.execute(
      "INSERT INTO MIGRACIONES_APLICACION (version) VALUES (?)",
      [version]
    );
    await conexionMigracion.commit();
  } catch (error) {
    await conexionMigracion.rollback();
    throw error;
  }
}

async function sembrarDatosDemostrativos(conexion) {
  const version = "2026-12-11-datos-demostrativos-v3";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  await conexion.beginTransaction();
  try {
    await generarDatosDemostrativos({ conexionExterna: conexion });
    await conexion.execute("INSERT INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
    await conexion.commit();
  } catch (error) {
    await conexion.rollback();
    throw error;
  }
}

async function aplicarLimpiezaDemoYMedicoFamiliar(conexion) {
  const version = "2026-12-11-limpieza-demo-medfam-v1";
  const [aplicadas] = await conexion.execute(
    "SELECT version FROM MIGRACIONES_APLICACION WHERE version = ? LIMIT 1",
    [version]
  );
  if (aplicadas.length) return;

  await conexion.beginTransaction();
  try {
    await conexion.execute(
      `UPDATE PROFESIONALES
          SET telefono = CASE WHEN telefono IS NULL OR TRIM(telefono) IN ('', '1236549') THEN '70000017' ELSE telefono END,
              cargo = 'Médico Familiar',
              id_area = 4,
              id_especialidad = 3,
              estado = 'Activo'
        WHERE id_profesional = 17`
    );
    await conexion.execute(
      `INSERT INTO PROFESIONAL_ESPECIALIDADES (id_profesional, id_especialidad, es_principal, activo)
       VALUES (17, 3, 1, 1)
       ON DUPLICATE KEY UPDATE es_principal = 1, activo = 1`
    );
    await conexion.execute("UPDATE SERVICIOS SET id_area = 3 WHERE id_servicio = 2 AND id_especialidad = 1");
    await conexion.execute("UPDATE SERVICIOS SET id_area = 4 WHERE id_servicio IN (1, 3)");

    const [servMf] = await conexion.execute(
      "SELECT id_servicio FROM SERVICIOS WHERE id_especialidad = 3 AND LOWER(TRIM(nombre_servicio)) = 'consulta de medicina familiar' LIMIT 1"
    );
    if (!servMf.length) {
      await conexion.execute(
        `INSERT INTO SERVICIOS (nombre_servicio, descripcion, precio, id_area, id_especialidad, estado)
         VALUES ('Consulta de medicina familiar', 'Evaluación médica integral para el paciente y su familia', 100.00, 4, 3, 'Activo')`
      );
    }

    const [horMf] = await conexion.execute(
      "SELECT id_horario FROM HORARIOS_PROFESIONALES WHERE id_profesional = 17 LIMIT 1"
    );
    if (!horMf.length) {
      for (const dia of [1, 2, 3, 4, 5]) {
        await conexion.execute(
          `INSERT INTO HORARIOS_PROFESIONALES (id_profesional, dia_semana, hora_inicio, hora_fin, duracion_minutos, sucursal, estado)
           VALUES (17, ?, '08:30:00', '12:30:00', 30, 'Cochabamba - Central', 'Activo')`,
          [dia]
        );
        await conexion.execute(
          `INSERT INTO HORARIOS_PROFESIONALES (id_profesional, dia_semana, hora_inicio, hora_fin, duracion_minutos, sucursal, estado)
           VALUES (17, ?, '14:30:00', '18:30:00', 30, 'Cochabamba - Central', 'Activo')`,
          [dia]
        );
      }
    }

    await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", [version]);
    await conexion.commit();
  } catch (error) {
    await conexion.rollback();
    throw error;
  }
}

let inicializacionEnCurso;

async function ejecutarMigracionClinica() {
  const conexion = await pool.getConnection();
  try {
    await verificarEsquemaBase(conexion);
    await sembrarEspecialidades(conexion);
    await crearTablaHorarios(conexion);
    await crearTablasAislamientoYCatalogo(conexion);
    await adaptarTablasExistentes(conexion);
    await crearTablasAuditoriaYCatalogos(conexion);
    await crearTablasFlujo(conexion);
    await adaptarTablasFlujo(conexion);
    await respaldarDatosPagosYConsultas(conexion);
    await respaldarAsignacionesYHistorial(conexion);
    await sembrarCatalogoTratamientos(conexion);
    await sembrarServiciosPorEspecialidad(conexion);
    await sembrarHorariosIniciales(conexion);
    await crearTablaConfiguracionInstitucional(conexion);
    await migrarEspecialidadRosaManicura(conexion);
    await sembrarDatosDemostrativos(conexion);
    await aplicarLimpiezaDemoYMedicoFamiliar(conexion);
    await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", ["2026-11-25-pagos-consultas-v2"]);
    await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", ["2026-12-11-actualizacion-integral-v3"]);
    await conexion.execute("INSERT IGNORE INTO MIGRACIONES_APLICACION (version) VALUES (?)", ["2026-12-11-integral-v4"]);
  } finally {
    conexion.release();
  }
}

function inicializarDatosClinicos() {
  if (!inicializacionEnCurso) {
    inicializacionEnCurso = ejecutarMigracionClinica().catch((error) => {
      inicializacionEnCurso = null;
      throw error;
    });
  }
  return inicializacionEnCurso;
}

module.exports = { inicializarDatosClinicos };
