import sharp from 'sharp';

export async function renderMockScanPage(options: {
  pageNumber: number;
  pageCount: number;
  source: 'flatbed' | 'feeder';
  colorMode: 'color' | 'grayscale' | 'bw';
}): Promise<Buffer> {
  const width = 1275;
  const height = 1650;
  const ink = options.colorMode === 'color' ? '#1b2430' : '#111111';
  const accent = options.colorMode === 'color' ? '#8b1e3f' : '#222222';
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#f7f4ee"/>
  <rect x="48" y="48" width="${width - 96}" height="${height - 96}" fill="#fffdf8" stroke="#cfc6b8" stroke-width="3"/>
  <text x="90" y="130" font-family="Georgia, serif" font-size="28" fill="${accent}">USW Local 65B</text>
  <text x="90" y="180" font-family="Georgia, serif" font-size="42" fill="${ink}">Grievance Scan</text>
  <text x="90" y="230" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${ink}">Mock ${options.source} page ${options.pageNumber} of ${options.pageCount}</text>
  <line x1="90" y1="255" x2="${width - 90}" y2="255" stroke="${accent}" stroke-width="2"/>
  <text x="90" y="310" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${ink}">Grievant: Sample Member</text>
  <text x="90" y="350" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${ink}">Department: Melting and Casting</text>
  <text x="90" y="390" font-family="Helvetica, Arial, sans-serif" font-size="22" fill="${ink}">Article: Overtime equalization</text>
  <text x="90" y="460" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="${ink}">This sample page is generated when a physical scanner is unavailable</text>
  <text x="90" y="495" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="${ink}">so filing, preview, rotate, and save can be tested on any computer.</text>
  <text x="90" y="560" font-family="Helvetica, Arial, sans-serif" font-size="20" fill="${ink}">Please attach this page to the grievance File after review.</text>
  <rect x="90" y="620" width="${width - 180}" height="18" fill="#ece7dc"/>
  <rect x="90" y="660" width="${width - 260}" height="18" fill="#ece7dc"/>
  <rect x="90" y="700" width="${width - 220}" height="18" fill="#ece7dc"/>
  <rect x="90" y="740" width="${width - 300}" height="18" fill="#ece7dc"/>
  <text x="90" y="${height - 90}" font-family="Helvetica, Arial, sans-serif" font-size="18" fill="#666">LOCAL65B MOCK SCAN</text>
</svg>`;

  let image = sharp(Buffer.from(svg)).png();
  if (options.colorMode === 'grayscale') {
    image = sharp(Buffer.from(svg)).grayscale().png();
  } else if (options.colorMode === 'bw') {
    image = sharp(Buffer.from(svg)).grayscale().threshold(180).png();
  }
  return image.toBuffer();
}
