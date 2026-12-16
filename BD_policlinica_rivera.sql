CREATE TABLE AREAS
(
    id_area INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    descripcion VARCHAR(100)
);

CREATE TABLE PACIENTES
(
    id_paciente INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    apellido_pa VARCHAR(50) NOT NULL,
    apellido_ma VARCHAR(50) NOT NULL,
    ci VARCHAR(20) UNIQUE,
    telefono VARCHAR(20),
    fecha_nacimiento DATE,
    direccion VARCHAR(100),
    sexo VARCHAR(20),
    -- Las filas existentes se conservan con NULL al aplicar la migración;
    -- para una base nueva se registra la fecha de alta automáticamente.
    fecha_registro DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_pacientes_fecha_registro (fecha_registro)
);

CREATE TABLE ESPECIALIDADES
(
    id_especialidad INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    descripcion VARCHAR(150)
);

CREATE TABLE PROFESIONALES
(
    id_profesional INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    apellido_pa VARCHAR(50) NOT NULL,
    apellido_ma VARCHAR(50) NOT NULL,
    telefono VARCHAR(20),
    cargo VARCHAR(50),
    id_area INT,
    id_especialidad INT,
    FOREIGN KEY (id_area)
        REFERENCES AREAS(id_area),
    FOREIGN KEY (id_especialidad)
        REFERENCES ESPECIALIDADES(id_especialidad)
);

CREATE TABLE SERVICIOS
(
    id_servicio INT AUTO_INCREMENT PRIMARY KEY,
    nombre_servicio VARCHAR(100),
    descripcion VARCHAR(150),
    precio DECIMAL(10,2),
    id_area INT,
    FOREIGN KEY (id_area)
        REFERENCES AREAS(id_area)
);

CREATE TABLE CITAS
(
    id_cita INT AUTO_INCREMENT PRIMARY KEY,
    id_paciente INT NOT NULL,
    id_profesional INT NOT NULL,
    id_servicio INT NOT NULL,
    fecha DATE NOT NULL,
    hora TIME NOT NULL,
    estado VARCHAR(20),
    FOREIGN KEY (id_paciente)
        REFERENCES PACIENTES(id_paciente),
    FOREIGN KEY (id_profesional)
        REFERENCES PROFESIONALES(id_profesional),
    FOREIGN KEY (id_servicio)
        REFERENCES SERVICIOS(id_servicio)
);

CREATE TABLE CONSULTAS
(
    id_consulta INT AUTO_INCREMENT PRIMARY KEY,
    fecha_consulta DATE,
    motivo VARCHAR(150),
    diagnostico VARCHAR(150),
    observacion VARCHAR(200),
    id_cita INT,
    FOREIGN KEY (id_cita)
        REFERENCES CITAS(id_cita)
);

CREATE TABLE HISTORIAL_MEDICO
(
    id_historial INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE,
    antecedentes VARCHAR(200),
    alergias VARCHAR(150),
    observaciones VARCHAR(200),
    id_paciente INT NOT NULL,
    FOREIGN KEY (id_paciente)
        REFERENCES PACIENTES(id_paciente)
);

CREATE TABLE TRATAMIENTOS
(
    id_tratamiento INT AUTO_INCREMENT PRIMARY KEY,
    nombre_tratamiento VARCHAR(100),
    descripcion VARCHAR(200),
    fecha_inicio DATE,
    fecha_fin DATE,
    estado VARCHAR(30),
    id_paciente INT NOT NULL,
    id_profesional INT NOT NULL,
    FOREIGN KEY (id_paciente)
        REFERENCES PACIENTES(id_paciente),
    FOREIGN KEY (id_profesional)
        REFERENCES PROFESIONALES(id_profesional)
);

CREATE TABLE MEDICAMENTOS
(
    id_medicamento INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL,
    tipo VARCHAR(50),
    descripcion VARCHAR(150),
    cantidad INT,
    precio DECIMAL(10,2)
);

CREATE TABLE RECETAS
(
    id_receta INT AUTO_INCREMENT PRIMARY KEY,
    fecha DATE,
    indicaciones VARCHAR(250),
    id_paciente INT NOT NULL,
    id_profesional INT NOT NULL,
    id_consulta INT NULL,
    FOREIGN KEY (id_paciente)
        REFERENCES PACIENTES(id_paciente),
    FOREIGN KEY (id_profesional)
        REFERENCES PROFESIONALES(id_profesional),
    FOREIGN KEY (id_consulta)
        REFERENCES CONSULTAS(id_consulta)
);

CREATE TABLE PAGOS
(
    id_pago INT AUTO_INCREMENT PRIMARY KEY,
    fecha_pago DATE,
    monto DECIMAL(10,2),
    metodo_pago VARCHAR(30),
    estado VARCHAR(20),
    id_paciente INT NOT NULL,
    id_cita INT NOT NULL,
    id_consulta INT NULL,
    FOREIGN KEY (id_paciente)
        REFERENCES PACIENTES(id_paciente),
    FOREIGN KEY (id_cita)
        REFERENCES CITAS(id_cita),
    FOREIGN KEY (id_consulta)
        REFERENCES CONSULTAS(id_consulta)
);

-- Flujo secuencial de atención. Estas tablas complementan el modelo clínico
-- original y no reemplazan ni eliminan sus registros existentes.
CREATE TABLE ATENCION_FLUJOS
(
    id_consulta INT PRIMARY KEY,
    etapa_consulta VARCHAR(20) NOT NULL DEFAULT 'COMPLETADA',
    etapa_indicaciones VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    sin_indicaciones TINYINT(1) NOT NULL DEFAULT 0,
    justificacion_sin_indicaciones VARCHAR(500),
    etapa_pago VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_consulta)
        REFERENCES CONSULTAS(id_consulta)
);

CREATE TABLE CONSULTA_MEDICAMENTOS
(
    id_consulta_medicamento INT AUTO_INCREMENT PRIMARY KEY,
    id_consulta INT NOT NULL,
    id_medicamento INT NOT NULL,
    cantidad INT NOT NULL,
    dosis VARCHAR(120),
    frecuencia VARCHAR(120),
    duracion VARCHAR(120),
    indicaciones VARCHAR(500),
    observaciones VARCHAR(500),
    precio_unitario DECIMAL(10,2) NOT NULL DEFAULT 0,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_consulta_medicamentos_consulta (id_consulta),
    INDEX idx_consulta_medicamentos_medicamento (id_medicamento),
    FOREIGN KEY (id_consulta)
        REFERENCES CONSULTAS(id_consulta),
    FOREIGN KEY (id_medicamento)
        REFERENCES MEDICAMENTOS(id_medicamento)
);

CREATE TABLE CONSULTA_TRATAMIENTOS
(
    id_consulta_tratamiento INT AUTO_INCREMENT PRIMARY KEY,
    id_consulta INT NOT NULL,
    nombre_tratamiento VARCHAR(120) NOT NULL,
    descripcion VARCHAR(500),
    duracion VARCHAR(120),
    sesiones INT,
    observaciones VARCHAR(500),
    costo DECIMAL(10,2) NOT NULL DEFAULT 0,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_consulta_tratamientos_consulta (id_consulta),
    FOREIGN KEY (id_consulta)
        REFERENCES CONSULTAS(id_consulta)
);

CREATE TABLE CUENTAS_ATENCION
(
    id_consulta INT PRIMARY KEY,
    costo_consulta DECIMAL(10,2) NOT NULL DEFAULT 0,
    costo_medicamentos DECIMAL(10,2) NOT NULL DEFAULT 0,
    costo_tratamientos DECIMAL(10,2) NOT NULL DEFAULT 0,
    total DECIMAL(10,2) NOT NULL DEFAULT 0,
    monto_pagado DECIMAL(10,2) NOT NULL DEFAULT 0,
    estado VARCHAR(20) NOT NULL DEFAULT 'Pendiente',
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_consulta)
        REFERENCES CONSULTAS(id_consulta)
);
