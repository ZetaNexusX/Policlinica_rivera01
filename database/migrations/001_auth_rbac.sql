-- Migración aditiva para Policlínica Rivera.
-- No elimina ni altera las tablas clínicas existentes.
-- La aplicación ejecuta este mismo esquema de forma idempotente al iniciar y
-- crea las cuentas iniciales usando hash scrypt en el servidor, nunca texto plano.

CREATE TABLE IF NOT EXISTS USUARIOS (
  id_usuario INT AUTO_INCREMENT PRIMARY KEY,
  nombre_usuario VARCHAR(80) NOT NULL,
  nombre_completo VARCHAR(150) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  rol VARCHAR(30) NOT NULL DEFAULT 'empleado',
  activo TINYINT(1) NOT NULL DEFAULT 1,
  fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_usuarios_nombre_usuario (nombre_usuario),
  KEY idx_usuarios_activo (activo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS PERMISOS (
  id_permiso INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(100) NOT NULL,
  descripcion VARCHAR(180) NULL,
  UNIQUE KEY uq_permisos_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS USUARIO_PERMISOS (
  id_usuario INT NOT NULL,
  id_permiso INT NOT NULL,
  PRIMARY KEY (id_usuario, id_permiso),
  CONSTRAINT fk_usuario_permisos_usuario FOREIGN KEY (id_usuario)
    REFERENCES USUARIOS(id_usuario) ON DELETE CASCADE,
  CONSTRAINT fk_usuario_permisos_permiso FOREIGN KEY (id_permiso)
    REFERENCES PERMISOS(id_permiso) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS SESIONES_AUTENTICACION (
  id_sesion CHAR(36) PRIMARY KEY,
  id_usuario INT NOT NULL,
  fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_expiracion DATETIME NOT NULL,
  revocada_en DATETIME NULL,
  KEY idx_sesiones_usuario (id_usuario),
  KEY idx_sesiones_expiracion (fecha_expiracion),
  CONSTRAINT fk_sesiones_usuario FOREIGN KEY (id_usuario)
    REFERENCES USUARIOS(id_usuario) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS MIGRACIONES_APLICACION (
  version VARCHAR(100) PRIMARY KEY,
  aplicada_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Inicie la aplicación después de ejecutar este script. El inicializador del
-- servidor inserta los permisos y crea una sola vez oscar y jesus con hashes scrypt.
