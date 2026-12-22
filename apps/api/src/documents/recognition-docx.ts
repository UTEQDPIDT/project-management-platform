import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, AlignmentType,
  VerticalAlign, LevelFormat, Header, ImageRun,
  HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom,
} from 'docx';
import { RecognitionContent } from './recognition-pdf';
import { Status, RecognitionType } from '@repo/types';
import { CertificationRecognitionContent } from './certification-recognition';

const date = (value?: Date) =>
  value
    ? new Intl.DateTimeFormat('es-MX', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City',
      }).format(new Date(value))
    : 'No especificada';

const arialRun = (text: string, options?: { bold?: boolean; italic?: boolean }) =>
  new TextRun({ text, font: 'Arial', size: 20, ...options }); // 10pt, same as the PDF

const BULLETS = 'recognition-bullets';
const bullet = (text: string) =>
  new Paragraph({
    children: [arialRun(text)],
    numbering: { reference: BULLETS, level: 0 },
    spacing: { after: 50 },
  });

// Letter size, same margins as the PDF (pt * 20 = twips)
const PAGE = { width: 12240, height: 15840 };
const MARGINS = { top: 1700, bottom: 1600, left: 1300, right: 1300, header: 0, footer: 0 };

async function buildLetterheadHeader(): Promise<Header | undefined> {
  const path = process.env.LETTERHEAD_DOCX_PATH ||
    resolve(__dirname, '../../../web/app/letterhead.png');
  let data: Buffer;
  try {
    data = await readFile(path);
  } catch {
    return undefined; // no letterhead available: still generate the document
  }
  return new Header({
    children: [
      new Paragraph({
        children: [
          new ImageRun({
            type: 'png', // remove this line if you're on docx v8
            data,
            transformation: { width: 816, height: 1056 }, // 8.5x11in at 96dpi, full page
            floating: {
              horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
              verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
              behindDocument: true,
              allowOverlap: true,
            },
          }),
        ],
      }),
    ],
  });
}

function activitySection(title: string, items: RecognitionContent['activities']): Paragraph[] {
  if (!items.length) return [];
  return [
    new Paragraph({
      children: [arialRun(title, { bold: true })],
      spacing: { before: 100, after: 100 },
    }),
    ...items.map((a) => bullet(`${a.name} (Fecha de vencimiento: ${date(a.dueDate)})`)),
  ];
}

export async function renderRecognitionDocx(content: RecognitionContent | CertificationRecognitionContent): Promise<Buffer> {
  if ('periodLabel' in content) return renderCertificationRecognitionDocxBody(content);
  const docContent: (Paragraph | Table)[] = [];
  const isRecommendation = content.recognitionType === RecognitionType.RECOMENDACION;

  docContent.push(
    new Paragraph({
      children: [arialRun(`Querétaro, Qro., ${date(content.issuedAt)}`)],
      alignment: AlignmentType.RIGHT,
    }),
    new Paragraph({
      children: [arialRun(`UTEQ/DPIDT/INV/${content.folio || 'No especificado'}/${content.year || 'No especificado'}`)],
      alignment: AlignmentType.RIGHT,
    }),
    new Paragraph({
      children: [
        arialRun('Asunto: ', { bold: true }),
        arialRun(isRecommendation ? 'Recomendación de horas' : 'Constancia de investigación'),
      ],
      alignment: AlignmentType.RIGHT,
      spacing: { after: 300 },
    }),
    new Paragraph({
      children: [arialRun('A QUIEN CORRESPONDA', { bold: true })],
      spacing: { after: 200 },
    }),
    new Paragraph({
      children: [
        arialRun('La Dirección de Posgrado, Investigación y Desarrollo Tecnológico, por medio de la presente, hace '),
        arialRun('constar', { bold: true }),
        arialRun(' que el/la '),
        arialRun(`${content.userTitle || ''} ${content.userName || ''}`.trim(), { bold: true }),
        arialRun(' se encuentra registrado(a) como '),
        arialRun(content.userTeamMembership || 'Líder de Proyecto', { bold: true }),
        arialRun(' en la Plataforma de Registro de Eventos y Proyectos (PREP) de la Universidad Tecnológica de Querétaro, desarrollando el proyecto titulado: '),
      ],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 200 },
    }),
    new Paragraph({
      children: [arialRun(content.projectName || 'No especificado', { bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
    new Paragraph({
      children: [arialRun('A continuación, se detallan las características generales del proyecto registrado en la Plataforma:')],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 200 },
    }),
  );

  const cell = (children: Paragraph[], header = false) =>
  new TableCell({
    children,
    verticalAlign: header ? VerticalAlign.CENTER : undefined,
    margins: {
      top: 120,    // ~6pt space above content (20 twips = 1pt)
      bottom: 120, // ~6pt space below content
      left: 100,   // optional: keeps text from touching left border
      right: 100,  // optional: keeps text from touching right border
    },
  });

  const row = (label: string, value: string | Paragraph[], header = false) =>
  new TableRow({
    children: [
      cell([new Paragraph({ children: [arialRun(label, { bold: header })] })], header),
      cell(
        typeof value === 'string'
          ? [new Paragraph({ children: [arialRun(value, { bold: header })] })]
          : value,
        header,
      ),
    ],
  });

  const members = content.activeTeamMembers?.length
    ? content.activeTeamMembers.map((m) => bullet(`${m.name} (${m.type})`))
    : [new Paragraph({ children: [arialRun('-')] })];

  

  docContent.push(
    new Table({
      width: { size: 100, type: 'pct' },
      rows: [
        row('Campo', 'Especificación', true),
        row('Organización', content.organization || '-'),
        row('Programa', content.program || '-'),
        row('Periodo de Ejecución', `${date(content.startDate)} - ${date(content.endDate)}`),
        row('Estatus y Avance', `${content.projectStatus || '-'} (Avance registrado del ${content.progress}%)`),
        row('Nivel de TRL', `Nivel ${content.trlRating || 0}`),
        row('Nivel de Impacto', content.impactLevel || '-'),
        row('Área del Conocimiento', content.lines?.join(', ') || 'No especificadas'),
        row('LIIADTs Asociadas', content.subcategories?.join(', ') || 'No especificadas'),
        row('Grupo de investigación', content.team || '-'),
        row('Miembros desarrolladores', members),
      ],
    }),
    new Paragraph({ children: [arialRun('')], spacing: { after: 100 } }),
    new Paragraph({
      children: [arialRun('Objetivo del proyecto:', { bold: true })],
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [arialRun(content.objective || '')],
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 200 },
    }),
    new Paragraph({
      children: [arialRun('Cronograma de actividades registradas:', { bold: true })],
      spacing: { after: 100 },
    }),
    ...activitySection('Completadas:', content.activities.filter((a) => a.status === Status.COMPLETED)),
    ...activitySection('En Progreso:', content.activities.filter((a) => a.status === Status.PROGRESS)),
    ...activitySection('Pendientes:', content.activities.filter((a) => a.status === Status.PENDING)),
    new Paragraph({ children: [arialRun('')], spacing: { after: 200 } }),
  );

  if (isRecommendation) {
    docContent.push(
      new Paragraph({
        children: [
          arialRun('Con base en lo anterior, la recomendación de la Dirección de Posgrado, Investigación y Desarrollo Tecnológico para la División Académica de adscripción del/la maestro(a), es otorgar un total de '),
          arialRun(`${content.customHours ?? 0}`, { bold: true }),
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
    new Paragraph({
      children: [arialRun('ATENTAMENTE', { bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
    }),
    new Paragraph({ children: [arialRun('')], spacing: { after: 200 } }),
    new Paragraph({ children: [arialRun('')], spacing: { after: 200 } }),
    new Paragraph({
      children: [arialRun('Dr. Juan Manuel Peña Aguilar', { bold: true })],
      alignment: AlignmentType.CENTER,
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [arialRun('Director de Posgrado, Investigación y Desarrollo Tecnológico')],
      alignment: AlignmentType.CENTER,
    }),
  );
  const header = await buildLetterheadHeader();
  const doc = new Document({
    numbering: {
      config: [{
        reference: BULLETS,
        levels: [{
          level: 0,
          format: LevelFormat.BULLET,
          text: '•',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 567, hanging: 283 } } },
        }],
      }],
    },
    sections: [{
      properties: { page: { size: PAGE, margin: MARGINS } },
      headers: header ? { default: header } : undefined,
      children: docContent,
    }],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}

async function renderCertificationRecognitionDocxBody(content: CertificationRecognitionContent): Promise<Buffer> {
    const paragraph = (text: string, options?: { bold?: boolean; alignment?: typeof AlignmentType[keyof typeof AlignmentType] }) =>
      new Paragraph({
        children: [arialRun(text, { bold: options?.bold })],
        alignment: options?.alignment,
        spacing: { after: 160 },
      });
    const table = (rows: string[][]) => new Table({
      width: { size: 100, type: 'pct' },
      rows: rows.map((columns, index) => new TableRow({
        children: columns.map((value) => new TableCell({
          margins: { top: 100, bottom: 100, left: 100, right: 100 },
          children: [paragraph(value, { bold: index === 0 })],
        })),
      })),
    });
    const rows = [
      ['Campo', 'Especificación'],
      ['Periodo', content.periodLabel],
      ['Total de estudiantes asesorados', String(content.totalStudents)],
      [content.includeRequested ? 'Certificaciones concluidas / en proceso' : 'Certificaciones concluidas',
        content.includeRequested ? `${content.completed} / ${content.requested}` : String(content.completed)],
      ['Academias', content.academies.join(', ') || '—'],
      ['División', content.division || 'No especificada'],
    ];
    const children: (Paragraph | Table)[] = [
      paragraph(`Querétaro, Qro., ${date(content.issuedAt)}`, { alignment: AlignmentType.RIGHT }),
      paragraph(`UTEQ/DPIDT/INV/${content.folio}/${content.year}`, { alignment: AlignmentType.RIGHT }),
      paragraph('Asunto: Constancia de asesoría en certificaciones', { bold: true, alignment: AlignmentType.RIGHT }),
      paragraph('A QUIEN CORRESPONDA', { bold: true }),
      paragraph(`La Dirección de Posgrado, Investigación y Desarrollo Tecnológico, por medio de la presente, hace constar que el/la ${[content.userTitle, content.userName].filter(Boolean).join(' ')} se encuentra registrado(a) en la Plataforma de Registro de Eventos y Proyectos (PREP) de la Universidad Tecnológica de Querétaro como asesor(a) de estudiantes en procesos de certificación tecnológica durante el ${content.periodLabel}, con las siguientes características:`, { alignment: AlignmentType.JUSTIFIED }),
      table(rows),
      paragraph('Desglose de certificaciones asesoradas:', { bold: true }),
      table([
        ['Academia', 'Emisor', 'Software', 'Nivel', 'Estudiantes'],
        ...content.breakdown.map((row) => [row.academy, row.issuer, row.software, row.level, String(row.students)]),
      ]),
    ];
    if (content.students) {
      children.push(paragraph('Estudiantes asesorados:', { bold: true }));
      children.push(...content.students.map((student) => paragraph(`${student.name} (${student.email})`)));
    }
    children.push(
      paragraph('Se extiende la presente constancia a petición del/la interesado(a) y para los fines académicos o administrativos a los que haya lugar.', { alignment: AlignmentType.JUSTIFIED }),
      paragraph('ATENTAMENTE', { bold: true, alignment: AlignmentType.CENTER }),
      new Paragraph({ text: '', spacing: { after: 600 } }),
      paragraph('Dr. Juan Manuel Peña Aguilar', { bold: true, alignment: AlignmentType.CENTER }),
      paragraph('Director de Posgrado, Investigación y Desarrollo Tecnológico', { alignment: AlignmentType.CENTER }),
    );
    const header = await buildLetterheadHeader();
    const doc = new Document({
      sections: [{
        properties: { page: { size: PAGE, margin: MARGINS } },
        headers: header ? { default: header } : undefined,
        children,
      }],
    });
    return Buffer.from(await Packer.toBuffer(doc));
}