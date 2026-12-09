# Panel de consulta: rediseño — diseño aprobado

Aprobado por el Dr. Miguel Ojeda Rios el 2026-12-09. Referencia visual: `2026-12-09-panel-consulta-maqueta.html` (abrir en navegador; `#estudios` muestra la solicitud de estudios) y las capturas `2026-12-09-*.png` de esta carpeta.

## Por qué

El panel está organizado por campos, y la consulta gira en torno a un paciente y su tratamiento. Consecuencias medidas en los datos (respaldo 2026-12-09): 49 personas con 2 a 7 expedientes cada una, porque cada consulta genera un expediente nuevo; expedientes que se pueden sobrescribir porque el número no lleva año y se guarda con `upsert`. El documento impreso no se parece a la vista previa (dos implementaciones), sale en A4 y le faltan datos del art. 29 del Reglamento de Insumos para la Salud (domicilio). El QR apunta a un dominio inexistente. No hay orden de estudios propia.

## Metas

1. La consulta empieza buscando al paciente (nombre o expediente). Elegir uno existente reutiliza su expediente; nunca se crea un duplicado ni se sobrescribe otro paciente.
2. Ficha del paciente con edad, nacimiento, expediente, última consulta, "Repetir esta receta" e historial accesible sin salir de la consulta.
3. Cuatro tipos de documento: Receta, Nota médica, Plan nutricional, Solicitud de estudios.
4. Tratamiento en una sola tabla (medicamentos/remedios y suplementos del catálogo), columnas Dosis, Duración, Indicaciones; la marca del suplemento como etiqueta.
5. Solicitud de estudios: motivo / diagnóstico presuntivo; agregado rápido agrupado Laboratorio / Gabinete; nota por estudio; texto libre; preparación.
6. Vista previa = PDF: mismo diseño, tamaño carta (215.9 × 279.4 mm).
7. Secciones ocasionales (SOAP, nota para el paciente) solo cuando se piden. Barra de guardar siempre visible.

## No metas

- Unir los expedientes duplicados existentes (proyecto aparte; el doctor decide caso por caso).
- Cambiar el esquema de la base. Todo cabe en las columnas actuales (ver Datos).
- Migrar Tailwind de CDN a build (pendiente aparte).
- Cerrar RLS (pendiente aparte, ya preparado en `database/migrations/`).

## Anti-metas

- Que un paciente quede con datos de otro (fallo grave aunque "funcione").
- Que la receta impresa omita un dato legal.
- Perder una receta a medio guardar sin que el doctor se entere.

## Decisiones de diseño (aprobadas)

- Sin QR. Se elimina `api/verificar.js` y la dependencia `qrcode`. El folio va en la fila de datos.
- Membrete: logo ISNN a la izquierda; nombre del doctor en peso regular (no negrita, "muy intenso" fue rechazado); debajo "UABJO, ISNN" y "Cédula profesional 4098976". Domicilio y teléfono en una franja al pie.
- ℞ discreto: pequeño y gris (#8A9693), solo en Receta.
- Paleta: tinta #1D3330, secundario #4E615D, fondo #F2F4F0, superficie #FFFFFF, línea #D8DED7, acento #2A7466. Contraste AA.
- Tipografía: Source Sans 3 (panel), Source Serif 4 (documento). Cifras tabulares en fechas y dosis.
- Indicación redactada como frase: "5 glóbulos durante 21 días, en ayunas, bajo la lengua."
- Copy: "3 elementos" (no "3 indicaciones").

## Datos (sin cambio de esquema)

- Expediente nuevo: `AAAA-INI-NNNN` (año, 2–3 iniciales, consecutivo anual de 4 dígitos), calculado consultando los existentes del año. Pacientes nuevos se insertan (`insert`), nunca `upsert`. Los expedientes existentes no cambian.
- Tipo de documento: en el prefijo del folio. `RX-` receta, `NM-` nota médica, `PN-` plan nutricional, `EST-` solicitud de estudios. Folios históricos sin prefijo reconocible se tratan como receta.
- Solicitud de estudios: se guarda en `prescriptions.study_requests` como texto legible con un formato estable que el panel sabe volver a leer (motivo, estudios por grupo con nota, preparación).
- Química sanguínea en el agregado rápido: "Química sanguínea de 6 elementos" sin desglose inventado (el doctor no confirmó el desglose; puede editar la nota).

## Enfoques considerados

1. **Rediseño sobre la app actual (elegido).** Reutiliza Supabase, el catálogo, SOAP e historial; reescribe layout, hoja y PDF. Menor riesgo para los datos.
2. PDF por captura de pantalla de la vista previa (html2canvas): idéntico, pero borroso y sin texto seleccionable. Descartado.
3. Imprimir con el navegador (`window.print`): fiel, pero no descarga ni guarda automáticamente. Descartado.

## Queda al constructor

Estructura de componentes, manejo de estado, estilos exactos dentro de la paleta y la maqueta, y textos de error siguiendo el tono de la maqueta.
