import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, BorderStyle, AlignmentType, UnderlineType, VerticalAlign, convertInchesToTwip } from 'docx';
import { RecognitionContent } from './recognition-pdf';
import { Status, RecognitionType } from '@repo/types';

const date = (value?: Date) =>
  value
    ? new Intl.DateTimeFormat('es-MX', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City',
      }).format(new Date(value))
    : 'No especificada';

const arialRun = (text: string, options?: { bold?: boolean; italic?: boolean }) =>
  new TextRun({ text, font: 'Arial', ...options });

export async function renderRecognitionDocx(content: RecognitionContent): Promise<Buffer> {
  const docContent: (Paragraph | Table)[] = [];

  // Add header with date and folio
  docContent.push(
    new Paragraph({
      children: [
        arialRun(`Querétaro, Qro., ${date(content.issuedAt)}`),
      ],
      alignment: AlignmentType.RIGHT,
    }),
  );

  docContent.push(
    new Paragraph({
      children: [arialRun(`UTEQ/DPIDT/INV/${content.folio || 'No especificado'}/${content.year || 'No especificado'}`),],
      alignment: AlignmentType.RIGHT,
    }),
  );

  if (content.recognitionType == RecognitionType.CONSTANCIA) {
    docContent.push(
      new Paragraph({
        children: [
          arialRun(`Asunto: `, { bold: true }),
          arialRun(`Constancia de investigación`),],
        alignment: AlignmentType.RIGHT,
        spacing: { after: 300 },
      }),
    );
  }

  if (content.recognitionType == RecognitionType.RECOMENDACION) {
    docContent.push(
      new Paragraph({
        children: [
          arialRun(`Asunto: `, { bold: true }),
          arialRun(`Recomendación de horas`),],
        alignment: AlignmentType.RIGHT,
        spacing: { after: 300 },
      }),
    );
  }

  // Add title
  docContent.push(
    new Paragraph({
      children: [arialRun('A QUIEN CORRESPONDA', { bold: true })],
      alignment: AlignmentType.LEFT,
      spacing: { after: 200 },
    }),
  );

  // Add main content
  const userName = content.userName || 'No especificado';
  const projectName = content.projectName || 'No especificado';
  
  docContent.push(
    new Paragraph({
      children: [
        arialRun('La Dirección de Posgrado, Investigación y Desarrollo Tecnológico, por medio de la presente, hace '),
        arialRun('constar', { bold: true }),
        arialRun(` que el/la ${content.userTitle || ''} ${content.userName} se encuentra registrado(a) como `),
        arialRun(content.userTeamMembership || 'Líder de Proyecto', { bold: true }),
        arialRun(' en la Plataforma de Registro de Eventos y Proyectos (PREP) de la Universidad Tecnológica de Querétaro, desarrollando el proyecto titulado: '),
      ],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 200 },
    }),
  );

  // Project name
  docContent.push(
    new Paragraph({
      children: [arialRun(projectName, { bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
  );

  // Project details intro
  docContent.push(
    new Paragraph({
      children: [arialRun('A continuación, se detallan las características generales del proyecto registrado en la Plataforma:')],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 200 },
    }),
  );

  // Project table
  const tableRows = [
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Campo', { bold: true })] })], verticalAlign: VerticalAlign.CENTER }),
        new TableCell({ children: [new Paragraph({ children: [arialRun('Especificación', { bold: true })] })], verticalAlign: VerticalAlign.CENTER }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Organización')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(content.organization || '-')] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Programa')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(content.program || '-')] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Periodo de Ejecución')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(`${date(content.startDate)} - ${date(content.endDate)}`)] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Estatus y Avance')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(`${content.projectStatus || '-'} (Avance registrado del ${content.progress}%)`)] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Nivel de TRL')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(`Nivel ${content.trlRating || 0}`)] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Nivel de Impacto')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(content.impactLevel || '-')] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Área del Conocimiento')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(content.lines?.join(', ') || 'No especificadas')] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('LIIADTs Asociadas')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(content.subcategories?.join(', ') || 'No especificadas')] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Grupo de investigación')] })] }),
        new TableCell({ children: [new Paragraph({ children: [arialRun(content.team || '-')] })] }),
      ],
    }),
    new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [arialRun('Miembros del Grupo de Investigación que participan en el proyecto')] })] }),
        new TableCell({
          children: content.activeTeamMembers?.length && content.activeTeamMembers.length > 0
            ? content.activeTeamMembers.map(m => new Paragraph({ children: [arialRun(`• ${m.name} (${m.type})`)] }))
            : [new Paragraph({ children: [arialRun('-')] })],
        }),
      ],
    }),
  ];

  docContent.push(
    new Table({
      rows: tableRows,
      width: { size: 100, type: 'pct' },
    }),
  );

  docContent.push(new Paragraph({ children: [arialRun('')], spacing: { after: 200 } }));

  // Project objective
  docContent.push(
    new Paragraph({
      children: [arialRun('Objetivo del proyecto:', { bold: true })],
      spacing: { after: 100 },
    }),
  );

  docContent.push(
    new Paragraph({
      children: [arialRun(content.objective || '')],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 200 },
    }),
  );

  // Activities
  docContent.push(
    new Paragraph({
      children: [arialRun('Cronograma de actividades registradas:', { bold: true })],
      spacing: { after: 100 },
    }),
  );

  const completedActivities = content.activities.filter(a => a.status === Status.COMPLETED);
  const inProgressActivities = content.activities.filter(a => a.status === Status.PROGRESS);
  const pendingActivities = content.activities.filter(a => a.status === Status.PENDING);

  if (completedActivities.length > 0) {
    docContent.push(
      new Paragraph({
        children: [arialRun('Completadas:', { bold: true })],
        spacing: { before: 100, after: 100 },
      }),
    );
    completedActivities.forEach(activity => {
      docContent.push(
        new Paragraph({
          children: [arialRun(`• ${activity.name} (Fecha de vencimiento: ${date(activity.dueDate)})`)],
          spacing: { after: 50 },
        }),
      );
    });
  }

  if (inProgressActivities.length > 0) {
    docContent.push(
      new Paragraph({
        children: [arialRun('En Progreso:', { bold: true })],
        spacing: { before: 100, after: 100 },
      }),
    );
    inProgressActivities.forEach(activity => {
      docContent.push(
        new Paragraph({
          children: [arialRun(`• ${activity.name} (Fecha de vencimiento: ${date(activity.dueDate)})`)],
          spacing: { after: 50 },
        }),
      );
    });
  }

  if (pendingActivities.length > 0) {
    docContent.push(
      new Paragraph({
        children: [arialRun('Pendientes:', { bold: true })],
        spacing: { before: 100, after: 100 },
      }),
    );
    pendingActivities.forEach(activity => {
      docContent.push(
        new Paragraph({
          children: [arialRun(`• ${activity.name} (Fecha de vencimiento: ${date(activity.dueDate)})`)],
          spacing: { after: 50 },
        }),
      );
    });
  }

  docContent.push(new Paragraph({ children: [arialRun('')], spacing: { after: 200 } }));

  // Final paragraph - depends on recognition type
  if (content.recognitionType === RecognitionType.RECOMENDACION) {
    const hours = content.customHours;
    docContent.push(
      new Paragraph({
        children: [
          arialRun('Con base en lo anterior, la recomendación de la Dirección de Posgrado, Investigación y Desarrollo Tecnológico para la División Académica de adscripción del/la maestro(a), es otorgar un total de '),
          arialRun(`${hours}`, { bold: true }),
          arialRun(' horas a la semana para el desarrollo del proyecto.'),
        ],
        alignment: AlignmentType.JUSTIFIED,
        spacing: { after: 200 },
      }),
    );
  }

  docContent.push(
    new Paragraph({
      children: [arialRun('Se extiende la presente constancia a petición del/la interesado(a) y para los fines académicos o administrativos a los que haya lugar.')],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 300 },
    }),
  );

  // Signature section
  docContent.push(
    new Paragraph({
      children: [arialRun('ATENTAMENTE', { bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
  );

  docContent.push(new Paragraph({ children: [arialRun('')], spacing: { after: 200 } }));
  docContent.push(new Paragraph({ children: [arialRun('')], spacing: { after: 200 } }));

  docContent.push(
    new Paragraph({
      children: [arialRun('Dr. Juan Manuel Peña Aguilar', { bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
    }),
  );

  docContent.push(
    new Paragraph({
      children: [arialRun('Director de Posgrado, Investigación y Desarrollo Tecnológico')],
      alignment: AlignmentType.CENTER,
    }),
  );

  const doc = new Document({
    sections: [
      {
        children: docContent,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}
