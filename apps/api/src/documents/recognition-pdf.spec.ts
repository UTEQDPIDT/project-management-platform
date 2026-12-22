import PDFKit from 'pdfkit';
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { RecognitionType, Status } from '@repo/types';
import { renderRecognition, renderCertificationRecognition, RecognitionContent } from './recognition-pdf';
import { renderRecognitionDocx } from './recognition-docx';

describe('recognition PDF', () => {
  const content: RecognitionContent = {
    recognitionType: RecognitionType.CONSTANCIA,
    issuedAt: new Date('2026-11-18T18:00:00Z'),
    folio: '123', year: 2026, userName: 'María Peña',
    userTitle: 'Dra.',
    userTeamMembership: 'Líder de Proyecto',
    projectName: 'Proyecto de investigación', objective: 'Investigar',
    projectStatus: 'En progreso', progress: 33,
    organization: 'UTEQ',
    program: 'Posgrado',
    trlRating: 5,
    impactLevel: 'Local',
    impacts: ['Educación'], sustainability: [], priorities: [],
    lines: [], subcategories: [],
    activeTeamMembers: [],
    team: undefined,
    startDate: new Date('2026-01-01'),
    endDate: new Date('2026-12-31'),
    activities: [
      { name: 'Actividad completada', status: Status.COMPLETED, dueDate: new Date('2026-12-31') },
      { name: 'Actividad en progreso', status: Status.PROGRESS, dueDate: new Date('2026-12-31') },
      { name: 'Actividad pendiente', status: Status.PENDING, dueDate: new Date('2026-12-31') },
    ],
    customHours: 6,
  };

  async function textRuns(pdf: Buffer) {
    const document = await PDFDocument.load(pdf);
    const runs: { text: string; font: string; x: number; y: number; page: number }[] = [];
    for (const [, object] of document.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream) || object.dict.get(PDFName.of('Subtype')) !== PDFName.of('Form')) continue;
      const resources = object.dict.lookup(PDFName.of('Resources'), PDFDict);
      if (!resources.has(PDFName.of('Font'))) continue;
      const fonts = resources.lookup(PDFName.of('Font'), PDFDict);
      const embeddedFonts = new Map<string, { name: string; characters: Map<number, string> }>();
      for (const [key] of fonts.entries()) {
        const font = fonts.lookup(key, PDFDict);
        const name = font.lookup(PDFName.of('BaseFont'), PDFName).decodeText().replace(/^[A-Z]{6}\+/, '');
        if (name !== 'Arimo-Regular' && name !== 'Arimo-Bold') continue;
        const descendant = font.lookup(PDFName.of('DescendantFonts'), PDFArray).lookup(0, PDFDict);
        const descriptor = descendant.lookup(PDFName.of('FontDescriptor'), PDFDict);
        if (!(document.context.lookup(descriptor.get(PDFName.of('FontFile2'))) instanceof PDFRawStream)) {
          throw new Error(`Missing embedded font data for ${name}`);
        }
        const unicode = document.context.lookup(font.get(PDFName.of('ToUnicode')));
        if (!(unicode instanceof PDFRawStream)) throw new Error(`Missing Unicode map for ${name}`);
        const cmap = Buffer.from(decodePDFRawStream(unicode).decode()).toString('latin1');
        const characters = new Map<number, string>();
        for (const range of cmap.matchAll(/<([0-9a-f]{4})>\s+<[0-9a-f]{4}>\s+\[([^\]]+)\]/gi)) {
          let index = parseInt(range[1], 16);
          for (const char of range[2].matchAll(/<([0-9a-f]+)>/gi)) {
            characters.set(index++, Buffer.from(char[1], 'hex').swap16().toString('utf16le'));
          }
        }
        embeddedFonts.set(key.decodeText(), { name, characters });
      }
      if (!embeddedFonts.size) continue;
      const page = runs.length ? Math.max(...runs.map((run) => run.page)) + 1 : 0;
      const stream = Buffer.from(decodePDFRawStream(object).decode()).toString('latin1');
      const pattern = /BT\s+1 0 0 1 ([\d.-]+) ([\d.-]+) Tm\s+\/(F\d+) \d+ Tf\s+\[([^\]]+)\] TJ\s+ET/g;
      for (const match of stream.matchAll(pattern)) {
        const font = embeddedFonts.get(match[3]);
        if (!font) throw new Error(`Unexpected font ${match[3]} in recognition text`);
        const text = Array.from(match[4].matchAll(/<([0-9a-f]+)>/g), (part) =>
          Array.from(part[1].matchAll(/.{4}/g), (glyph) => font.characters.get(parseInt(glyph[0], 16)) ?? '').join(''),
        ).join('');
        runs.push({ text, font: font.name, x: Number(match[1]), y: Number(match[2]), page });
      }
    }
    return runs;
  }

  function fontMetrics() {
    const metrics = new PDFKit({ autoFirstPage: false }).fontSize(10);
    metrics.registerFont('Arimo-Regular', require.resolve('@expo-google-fonts/arimo/400Regular/Arimo_400Regular.ttf'));
    metrics.registerFont('Arimo-Bold', require.resolve('@expo-google-fonts/arimo/700Bold/Arimo_700Bold.ttf'));
    return metrics;
  }

  it('bolds the requested text while preserving subject alignment and paragraph justification', async () => {
    const runs = await textRuns(await renderRecognition({
      ...content,
      userName: 'María Fernanda Pérez Aguilar de la Vega',
    }));
    const subject = runs.find((run) => run.text === 'Asunto');
    const suffix = runs.find((run) => run.text === ': Constancia de investigación');
    expect(subject?.font).toBe('Arimo-Bold');
    expect(suffix?.font).toBe('Arimo-Regular');
    expect(subject?.y).toBe(suffix?.y);

    const metrics = fontMetrics();
    expect(suffix!.x + metrics.font('Arimo-Regular').widthOfString(suffix!.text)).toBeCloseTo(547, 1);
    expect(runs.find((run) => run.text === 'constar')?.font).toBe('Arimo-Bold');
    for (const word of ['María', 'Fernanda', 'Pérez', 'Aguilar', 'Vega', 'Líder', 'Proyecto']) {
      expect(runs.find((run) => run.text === word)?.font).toBe('Arimo-Bold');
    }
    expect(runs.find((run) => run.text === 'que')?.font).toBe('Arimo-Regular');

    const first = runs.find((run) => run.text === 'La')!;
    expect(first.x).toBe(65);
    metrics.end();
  });

  it('keeps long wrapped and unbroken names and statuses inside page margins', async () => {
    const userName = `María ${'W'.repeat(2500)} Peña`;
    const projectStatus = `Estado ${'M'.repeat(180)} final`;
    const pdf = await renderRecognition({ ...content, userName, projectStatus });
    const runs = await textRuns(pdf);
    const start = runs.findIndex((run) => run.text === 'constar');
    const end = runs.findIndex((run, index) => index > start && run.text === 'A');
    const paragraph = runs.slice(start, end);
    const boldText = paragraph.filter((run) => run.font === 'Arimo-Bold').map((run) => run.text).join('');
    expect(boldText).toContain(userName.replace(/\s+/g, '').slice(0, 50));
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(1);

    const metrics = fontMetrics();
    for (const run of paragraph) {
      expect(run.x).toBeGreaterThanOrEqual(65);
      expect(run.x + metrics.font(run.font).widthOfString(run.text)).toBeLessThanOrEqual(547.01);
      expect(run.y).toBeGreaterThanOrEqual(80);
      expect(run.y).toBeLessThanOrEqual(707);
    }
    metrics.end();
  });

  it('embeds both fonts for recommendations and preserves accented text and bullets', async () => {
    const runs = await textRuns(await renderRecognition({
      ...content,
      recognitionType: RecognitionType.RECOMENDACION,
      activeTeamMembers: [{ name: 'María Peña', type: 'Maestra' }],
    }));
    expect(runs.find((run) => run.text === 'María')?.font).toBe('Arimo-Bold');
    expect(runs.some((run) => run.text.includes('• María Peña'))).toBe(true);
    expect(runs.map((run) => run.text).join(' ')).toContain('Miembros desarrolladores');
    expect(runs.find((run) => run.text === '6')?.font).toBe('Arimo-Bold');
    expect(runs.find((run) => run.text === 'horas')?.font).toBe('Arimo-Regular');
  });

  it('renders every page when the activities and project details span multiple pages', async () => {
    const pdf = await renderRecognition({
      ...content,
      objective: 'Un objetivo extenso '.repeat(100),
      activities: Array.from({ length: 60 }, (_, i) => ({
        name: `Actividad ${i + 1}`,
        status: Status.PENDING,
        dueDate: new Date('2026-12-31'),
      })),
    });
    const document = await PDFDocument.load(pdf);
    expect(document.getPageCount()).toBeGreaterThan(1);
    for (const page of document.getPages()) {
      expect(page.getWidth()).toBe(612);
      expect(page.getHeight()).toBe(792);
    }
  });

  it('fails explicitly when the letterhead is unavailable', async () => {
    const previous = process.env.LETTERHEAD_PATH;
    process.env.LETTERHEAD_PATH = 'nonexistent-letterhead.pdf';
    try {
      await expect(renderRecognition(content)).rejects.toThrow();
    } finally {
      if (previous === undefined) delete process.env.LETTERHEAD_PATH;
      else process.env.LETTERHEAD_PATH = previous;
    }
  });

  it('renders certification details and optional student lists in both formats', async () => {
    const certification = {
      issuedAt: content.issuedAt, folio: '123', year: 2026,
      userName: 'María Peña', userTitle: 'Dra.', division: 'Industrial',
      periodLabel: 'Cuatrimestre mayo–agosto 2026', totalStudents: 1,
      completed: 2, requested: 1, includeRequested: true, academies: ['Siemens'],
      breakdown: [{ academy: 'Siemens', issuer: 'Xcelerator', software: 'Tecnomatix', level: '1', students: 1 }],
      students: [{ name: 'Ana López', email: 'ana@example.test' }],
    };
    const pdf = await renderCertificationRecognition(certification);
    const text = (await textRuns(pdf)).map((run) => run.text).join(' ');
    for (const expected of ['asesoría en certificaciones', 'mayo–agosto', 'Siemens', 'Tecnomatix', 'Ana López', 'ana@example.test', '2 / 1']) {
      expect(text).toContain(expected);
    }
    const docx = await renderRecognitionDocx(certification);
    expect(docx.subarray(0, 4).toString('hex')).toBe('504b0304');
    // docx already depends on jszip; use it to inspect the generated document.
    const zip: { loadAsync(data: Buffer): Promise<{ file(name: string): { async(type: 'string'): Promise<string> } | null }> } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require(require.resolve('jszip', { paths: [require.resolve('docx')] }));
    const document = await zip.loadAsync(docx);
    const xml = await document.file('word/document.xml')?.async('string');
    expect(xml).toContain('Asunto: Constancia de asesoría en certificaciones');
    expect(xml).toContain('Ana López (ana@example.test)');
    expect(xml).toContain('Certificaciones concluidas / en proceso');
    expect(xml).toContain('2 / 1');
    const withoutOptional = await renderRecognitionDocx({
      ...certification, includeRequested: false, students: undefined,
    });
    const withoutXml = await (await zip.loadAsync(withoutOptional)).file('word/document.xml')?.async('string');
    expect(withoutXml).not.toContain('Estudiantes asesorados:');
    expect(withoutXml).not.toContain('Certificaciones concluidas / en proceso');
  });

  it('paginates long certification breakdowns and student lists', async () => {
    const pdf = await renderCertificationRecognition({
      issuedAt: content.issuedAt, folio: '123', year: 2026,
      userName: 'María Peña', userTitle: 'Dra.', division: 'Industrial',
      periodLabel: 'Año 2026', totalStudents: 80, completed: 80, requested: 0,
      includeRequested: false, academies: Array.from({ length: 60 }, (_, i) => `Academia ${i}`),
      breakdown: Array.from({ length: 80 }, (_, i) => ({
        academy: `Academia ${i}`, issuer: 'Emisor', software: 'Software', level: '1', students: 1,
      })),
      students: Array.from({ length: 80 }, (_, i) => ({ name: `Estudiante ${i}`, email: `alumno${i}@example.test` })),
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThan(2);
    const text = (await textRuns(pdf)).map((run) => run.text).join(' ');
    expect(text).toContain('alumno79@example.test');
    expect(text).toContain('Dr. Juan Manuel Peña Aguilar');
  });
});

