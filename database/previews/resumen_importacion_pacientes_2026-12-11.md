# Vista previa de importación de pacientes

Preparada el 11 de diciembre de 2026 a partir de los dos cuadernos adjuntos.

Se extrajeron únicamente el campo combinado de nombre, la fecha de nacimiento y la edad (años/meses/días) para revisión. Se ignoraron sexo, números de historia/asegurado y todas las columnas de consulta, diagnóstico, tratamiento y otros datos clínicos.

La edad queda solo en la vista previa; al guardar se usará la fecha de nacimiento disponible como dato canónico para evitar guardar una edad que envejece. No se asignó sexo ni se inventaron identificadores.

## Resultado por archivo

- **Cuaderno7_20251.xlsx**: 28 filas con nombre; DUPLICADO_EN_EXCEL: 8, LISTO_PARA_CONFIRMACION: 18, NOMBRE_INCOMPLETO: 2
- **Cuaderno1_20251.xlsx**: 37 filas con nombre; DUPLICADO_ENTRE_ARCHIVOS: 4, DUPLICADO_EN_EXCEL: 5, FALTA_ASIGNACION_PROFESIONAL: 26, NOMBRE_INCOMPLETO: 2

## Resumen

- Filas listas para confirmar: 18.
- Coincidencias exactas con pacientes actuales de MySQL: 0.
- Filas repetidas dentro de un cuaderno: 13.
- Identidades repetidas entre los dos cuadernos: 5.
- Nombres incompletos que requieren revisión: 4.
- Coincidencias solo por nombre que requieren revisión: 0.
- Filas sin profesional asignable: 26.

Cuaderno7 indica **Odontología**; la base de datos relaciona esa especialidad con Leonel David Rojas. Cuaderno1 indica consulta externa general y no contiene una correspondencia verificable con otro profesional, por eso queda sin asignar.

No se ha escrito ningún paciente ni asignación a MySQL. La importación queda pendiente de aprobación de esta vista previa y de resolver las filas sin asignación o con datos incompletos.
