-- Migración aditiva 004 para Policlínica Rivera - Cochabamba.
-- Incorpora:
--   1. Auditoría de acciones críticas (AUDITORIA_ACCIONES).
--   2. Estado Activo/Inactivo en ESPECIALIDADES y PROFESIONALES.
--   3. Soporte multiespecialidad para profesionales (PROFESIONAL_ESPECIALIDADES).
--   4. Catálogos configurables de SUCURSALES y METODOS_PAGO.
--   5. Trazabilidad completa de generación de importes y cobros en CUENTAS_ATENCION y PAGOS.
--
-- La aplicación ejecuta estos cambios de forma idempotente al iniciar.

CREATE TABLE IF NOT EXISTS AUDITORIA_ACCIONES (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS PROFESIONAL_ESPECIALIDADES (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS SUCURSALES (
  id_sucursal INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  direccion VARCHAR(200) NULL,
  telefono VARCHAR(30) NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'Activo',
  fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_sucursal_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS METODOS_PAGO (
  id_metodo_pago INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(40) NOT NULL,
  descripcion VARCHAR(180) NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'Activo',
  fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_metodo_pago_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
