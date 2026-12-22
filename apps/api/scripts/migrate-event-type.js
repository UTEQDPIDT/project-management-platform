const DRY_RUN = true;
const FIELD = 'eventType'; // change if your schema uses another name

const MAP = [
  ['Ciencia Con Voz de Mujer', 'Otro'],
  ['Firma de Convenio con la Asociación Mexicana de Software Embebido (AMESE)', 'Firma de convenio'],
  ['Día de la Tierra', 'Congreso'],
  ['Primer Concurso Universitario de Divulgación Científica', 'Concurso'],
  ['Firma de Convenio con la International University (INTI) de Malasia', 'Firma de convenio'],
  ['Firma de Convenio con la Empresa CHECK POINT y arranque de la SECURE ACADEMY', 'Firma de convenio'],
  ['Feria de Ciencias en los Municipios', 'Feria de ciencias'],
  ['Experiencia UTEQ 2026 "Alumnos de Alto Desempeño"', 'Otro'],
  ['3° Encuentro Nacional de Niñas STEM', 'Otro'],
  ['Conferencias de Cadenas Verdes Productivas', 'Conferencia'],
  ['Feria de Ciencias en el municipio de Querétaro 2026', 'Feria de ciencias'],
  ['Conferencia Situación actual del tratamiento de aguas residuales en las zonas rurales de México', 'Conferencia'],
  ['Ciclo de conferencias COBAQ 13', 'Conferencia'],
  ['Coloquio internacional Tendencias Emergentes en Transferencia del Conocimiento y Tecnología', 'Coloquio'],
  ['Foro “Hacia la resiliencia de los sectores productivos de Querétaro”', 'Foro'],
  ['Visita a la Vivienda Rural Sustentable en la comunidad La Carbonera', 'Otro'],
  ['Feria de Ciencias en el municipio de Pinal de Amoles 2026', 'Feria de ciencias'],
  ['Sensibilización de sustentabilidad', 'Otro'],
  ['Feria de Ciencias en el municipio de Tolimán 2026', 'Feria de ciencias'],
  ['Experiencias académicas internacionales y aprendizaje comparado en Economía Circular. Educar, Compartir y Regenerar Nuestro Futuro', 'Otro'],
  ['Feria de Ciencias en el municipio de Huimilpan 2026', 'Feria de ciencias'],
  ['Bienvenida al Taller de Ciencia para Jóvenes y Taller de Ciencia para profesores', 'Taller'],
  ['Taller de Ciencia para Profesores TCP 2026', 'Taller'],
  ['Taller de Ciencia para Jóvenes TCJ 2026', 'Taller'],
  ['NUEVOS TALENTOS CIENTIFICOS Y TECNOLOGICOS 2026', 'Otro'],
  ['Firma de Convenio con la Universidad Anáhuac campus Queretaro', 'Firma de convenio'],
  ['FIRMA DE CONVENIO CON LA EMPRESA PREFABRICADOS SBT', 'Firma de convenio'],
  ['Firma de Convenio con el ITESM campus Queretaro', 'Firma de convenio'],
];

const byName = n => ({ $expr: { $eq: [{ $trim: { input: '$name' } }, n.trim()] } });

const problems = [];
const ops = [];
for (const [name, type] of MAP) {
  const matches = db.events.find(byName(name), { _id: 1 }).toArray();
  if (matches.length !== 1) {
    problems.push(`${matches.length} matches for: ${name}`);
    continue;
  }
  ops.push({ updateOne: { filter: { _id: matches[0]._id }, update: { $set: { [FIELD]: type } } } });
}

print('operations:', ops.length, '| problems:', problems.length);
problems.forEach(p => print('PROBLEM', p));

const unmapped = db.events.countDocuments({ [FIELD]: { $exists: false } }) ;
print('events currently without', FIELD + ':', unmapped, '| total events:', db.events.countDocuments());

if (problems.length === 0 && !DRY_RUN) {
  const res = db.events.bulkWrite(ops);
  print('matched:', res.matchedCount, '| modified:', res.modifiedCount);
} else if (DRY_RUN) {
  print('DRY RUN: nothing written.');
}