-- Migración clínica aditiva para Policlínica Rivera.
--
-- La aplicación ejecuta esta misma migración de forma idempotente al iniciar
-- (backend/services/clinicalMigrationService.js). Este archivo documenta el
-- esquema que se incorpora en instalaciones existentes. No ejecute los ALTER
-- de abajo si el servidor ya inició correctamente, porque ya fueron aplicados.

-- Campos compatibles con tablas existentes:
ALTER TABLE PACIENTES ADD COLUMN fecha_registro DATETIME NULL;
ALTER TABLE PACIENTES ADD KEY idx_pacientes_fecha_registro (fecha_registro);

ALTER TABLE USUARIOS ADD COLUMN id_profesional INT NULL;
ALTER TABLE USUARIOS ADD UNIQUE KEY uq_usuarios_profesional (id_profesional);
ALTER TABLE USUARIOS ADD CONSTRAINT fk_usuarios_profesional
  FOREIGN KEY (id_profesional) REFERENCES PROFESIONALES(id_profesional) ON DELETE SET NULL;

ALTER TABLE RECETAS ADD COLUMN id_consulta INT NULL;
ALTER TABLE RECETAS ADD KEY idx_recetas_consulta (id_consulta);
ALTER TABLE RECETAS ADD CONSTRAINT fk_recetas_consulta
  FOREIGN KEY (id_consulta) REFERENCES CONSULTAS(id_consulta) ON DELETE SET NULL;

ALTER TABLE PAGOS ADD COLUMN id_consulta INT NULL;
ALTER TABLE PAGOS ADD KEY idx_pagos_consulta (id_consulta);
ALTER TABLE PAGOS ADD CONSTRAINT fk_pagos_consulta
  FOREIGN KEY (id_consulta) REFERENCES CONSULTAS(id_consulta) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS ATENCION_FLUJOS (
  id_consulta INT NOT NULL PRIMARY KEY,
  etapa_consulta VARCHAR(20) NOT NULL DEFAULT 'COMPLETADA',
  etapa_indicaciones VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
  sin_indicaciones TINYINT(1) NOT NULL DEFAULT 0,
  justificacion_sin_indicaciones VARCHAR(500) NULL,
  etapa_pago VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
  fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_atencion_flujos_consulta FOREIGN KEY (id_consulta)
    REFERENCES CONSULTAS(id_consulta)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS CONSULTA_MEDICAMENTOS (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS CONSULTA_TRATAMIENTOS (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS CUENTAS_ATENCION (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Se ejecuta de forma segura desde la aplicación: no duplica especialidades.
INSERT INTO ESPECIALIDADES (nombre, descripcion)
SELECT 'Odontología', 'Atención odontológica'
WHERE NOT EXISTS (SELECT 1 FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) = LOWER('Odontología'));
INSERT INTO ESPECIALIDADES (nombre, descripcion)
SELECT 'Sueroterapia', 'Atención de sueroterapia'
WHERE NOT EXISTS (SELECT 1 FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) = LOWER('Sueroterapia'));
INSERT INTO ESPECIALIDADES (nombre, descripcion)
SELECT 'Manicura', 'Atención de manicura'
WHERE NOT EXISTS (SELECT 1 FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) = LOWER('Manicura'));
INSERT INTO ESPECIALIDADES (nombre, descripcion)
SELECT 'Fisioterapia', 'Atención fisioterapéutica'
WHERE NOT EXISTS (SELECT 1 FROM ESPECIALIDADES WHERE LOWER(TRIM(nombre)) = LOWER('Fisioterapia'));
