-- Actualiza el perfil de permisos profesionales y la especialidad explícita de
-- Rosa Gutiérrez Soto. La aplicación ejecuta la migración equivalente de forma
-- idempotente al iniciar. Ejecutar manualmente solo después de verificar que la
-- cuenta rosa está vinculada al perfil profesional esperado.

START TRANSACTION;

SET @id_profesional_rosa = (
  SELECT u.id_profesional
    FROM USUARIOS u
   WHERE LOWER(TRIM(u.nombre_usuario)) = 'rosa'
     AND LOWER(TRIM(u.nombre_completo)) = 'rosa gutierrez soto'
     AND LOWER(TRIM(u.rol)) = 'profesional'
   LIMIT 1
);
SET @id_especialidad_manicura = (
  SELECT id_especialidad
    FROM ESPECIALIDADES
   WHERE LOWER(TRIM(nombre)) = 'manicura'
   LIMIT 1
);

UPDATE PROFESIONALES
   SET id_especialidad = @id_especialidad_manicura
 WHERE id_profesional = @id_profesional_rosa
   AND @id_especialidad_manicura IS NOT NULL;

UPDATE PROFESIONAL_ESPECIALIDADES
   SET activo = 0, es_principal = 0
 WHERE id_profesional = @id_profesional_rosa
   AND id_especialidad <> @id_especialidad_manicura
   AND @id_especialidad_manicura IS NOT NULL;

INSERT INTO PROFESIONAL_ESPECIALIDADES (id_profesional, id_especialidad, es_principal, activo)
SELECT @id_profesional_rosa, @id_especialidad_manicura, 1, 1
 WHERE @id_profesional_rosa IS NOT NULL
   AND @id_especialidad_manicura IS NOT NULL
ON DUPLICATE KEY UPDATE es_principal = 1, activo = 1;

DELETE up
  FROM USUARIO_PERMISOS up
  JOIN USUARIOS u ON u.id_usuario = up.id_usuario
 WHERE LOWER(u.rol) = 'profesional';

INSERT IGNORE INTO USUARIO_PERMISOS (id_usuario, id_permiso)
SELECT u.id_usuario, p.id_permiso
  FROM USUARIOS u
  JOIN PERMISOS p ON p.codigo IN (
    'resumen:read', 'pacientes:read', 'pacientes:create', 'pacientes:update',
    'profesionales:read', 'especialidades:read', 'servicios:read', 'horarios:read',
    'citas:read', 'citas:create', 'citas:update', 'citas:delete', 'consultas:read',
    'historial-medico:read', 'historial-medico:create', 'historial-medico:update',
    'tratamientos:read', 'catalogo-tratamientos:read', 'medicamentos:read', 'recetas:read',
    'atenciones:read', 'atenciones:create', 'atenciones:update'
  )
 WHERE LOWER(u.rol) = 'profesional';

INSERT IGNORE INTO MIGRACIONES_APLICACION (version)
VALUES ('2026-12-11-profesionales-alcance-v3');
INSERT IGNORE INTO MIGRACIONES_APLICACION (version)
VALUES ('2026-12-11-rosa-gutierrez-manicura-v1');

COMMIT;
