-- Migración aditiva 003 para Policlínica Rivera - Cochabamba.
-- Incorpora:
--   1. Relación independiente paciente-profesional (PACIENTE_PROFESIONALES) para aislamiento estricto y atención multiespecialidad.
--   2. Aislamiento por profesional en HISTORIAL_MEDICO (id_profesional).
--   3. Horarios fijos de atención por profesional con duración de consulta y sucursal (HORARIOS_PROFESIONALES).
--   4. Motivo y duración en CITAS.
--   5. Catálogo de tratamientos por especialidad/profesional (CATALOGO_TRATAMIENTOS) y vínculo en CONSULTA_TRATAMIENTOS.
--
-- La aplicación ejecuta estos cambios de forma idempotente al iniciar (backend/services/clinicalMigrationService.js).

CREATE TABLE IF NOT EXISTS PACIENTE_PROFESIONALES (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS HORARIOS_PROFESIONALES (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS CATALOGO_TRATAMIENTOS (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Columnas complementarias aplicadas de forma segura por clinicalMigrationService.js:
-- ALTER TABLE HISTORIAL_MEDICO ADD COLUMN id_profesional INT NULL;
-- ALTER TABLE HISTORIAL_MEDICO ADD KEY idx_historial_profesional (id_profesional);
-- ALTER TABLE HISTORIAL_MEDICO ADD CONSTRAINT fk_historial_profesional FOREIGN KEY (id_profesional) REFERENCES PROFESIONALES(id_profesional) ON DELETE SET NULL;
-- ALTER TABLE CITAS ADD COLUMN duracion_minutos INT NULL;
-- ALTER TABLE CITAS ADD COLUMN motivo VARCHAR(200) NULL;
-- ALTER TABLE CONSULTA_TRATAMIENTOS ADD COLUMN id_catalogo_tratamiento INT NULL;
-- ALTER TABLE CONSULTA_TRATAMIENTOS ADD KEY idx_ct_catalogo (id_catalogo_tratamiento);
-- ALTER TABLE CONSULTA_TRATAMIENTOS ADD CONSTRAINT fk_ct_catalogo_tratamiento FOREIGN KEY (id_catalogo_tratamiento) REFERENCES CATALOGO_TRATAMIENTOS(id_catalogo_tratamiento) ON DELETE RESTRICT;
