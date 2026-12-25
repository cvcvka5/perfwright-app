// A PDF of A4 pages, each one a JPEG picture with one link on it and its words laid over it unseen, so that they can be
// selected and searched. Enough for a datasheet, with no library.
const W = 595.28,
  H = 841.89;

// pages: [{ jpeg: Uint8Array, width, height, link: { url, box: [x0, y0, x1, y1] in mm from the top left },
//   texts: [{ x, y, size, end, words }] in mm }]
export function writePdf(pages) {
  const enc = new TextEncoder(),
    chunks = [],
    offsets = [];
  let length = 0;
  const push = data => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (n, head, stream) => {
    offsets[n] = length;
    push(`${n} 0 obj\n${head}`);
    if (stream) {
      push('\nstream\n');
      push(stream);
      push('\nendstream');
    }
    push('\nendobj\n');
  };
  push('%PDF-1.4\n');
  // 1 catalog, 2 page tree, 3 to 5 the font for the unseen words, then four objects for every page
  const first = i => 6 + i * 4,
    pt = mm => ((mm * 72) / 25.4).toFixed(2);
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(' ')}] >>`);
  // no font file: the words are never drawn. Each character is its own code, and the map gives it back as itself.
  const ranges = Array.from({ length: 256 }, (_, h) => {
      const hex = h.toString(16).padStart(2, '0');
      return `<${hex}00> <${hex}ff> <${hex}00>`;
    }),
    cmap = enc.encode(
      `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /U def 1 begincodespacerange <0000> <ffff> endcodespacerange ${[
        0, 100, 200,
      ]
        .map(at => ranges.slice(at, at + 100))
        .map(r => `${r.length} beginbfrange ${r.join(' ')} endbfrange`)
        .join(' ')} endcmap CMapName currentdict /CMap defineresource pop end end`,
    );
  object(
    3,
    '<< /Type /Font /Subtype /Type0 /BaseFont /Helvetica /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 5 0 R >>',
  );
  object(
    4,
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Helvetica /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 500 >>',
  );
  object(5, `<< /Length ${cmap.length} >>`, cmap);
  const code = words =>
    Array.from({ length: words.length }, (_, k) => words.charCodeAt(k).toString(16).padStart(4, '0')).join('');
  pages.forEach(({ jpeg, width, height, link, texts = [] }, i) => {
    const n = first(i),
      [x0, y0, x1, y1] = link.box,
      said = texts.map(({ x, y, size, end, words }) => {
        const s = (size * 72) / 25.4,
          left = pt(x) - (end ? words.length * s * 0.5 : 0);
        return `/F ${s.toFixed(2)} Tf 1 0 0 1 ${left.toFixed(2)} ${(H - pt(y)).toFixed(2)} Tm <${code(words)}> Tj`;
      }),
      draw = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /P Do Q BT 3 Tr ${said.join(' ')} ET`);
    object(
      n,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${n + 2} 0 R >> /Font << /F 3 0 R >> >> /Contents ${n + 1} 0 R /Annots [${n + 3} 0 R] >>`,
    );
    object(n + 1, `<< /Length ${draw.length} >>`, draw);
    object(
      n + 2,
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
      jpeg,
    );
    object(
      n + 3,
      `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${pt(x0)} ${(H - pt(y1)).toFixed(2)} ${pt(x1)} ${(H - pt(y0)).toFixed(2)}] /A << /S /URI /URI (${link.url}) >> >>`,
    );
  });
  const table = length,
    count = 6 + pages.length * 4;
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
