import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const demoRoot = process.env.GFS_DEMO_ROOT ?? path.resolve('tmp/local65b-demo');
const filingRoot = path.join(demoRoot, 'Local65B-Grievances');
const inboxRoot = path.join(demoRoot, 'Local65B-Scan-Inbox');
const usbRoot = path.join(demoRoot, 'USB-Backup-Drive');
const mirrorRoot = path.join(demoRoot, 'Second-Drive-Mirror');
const configPath = process.env.GFS_CONFIG_PATH ?? path.join(demoRoot, 'config.json');

async function writePdf(filePath, pages) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const page of pages) {
    const sheet = pdf.addPage([612, 792]);
    sheet.drawText(page.title, { x: 54, y: 730, size: 18, font: bold, color: rgb(0.11, 0.21, 0.36) });
    let y = 690;
    for (const line of page.lines) {
      sheet.drawText(line, { x: 54, y, size: 12, font, color: rgb(0.1, 0.12, 0.16) });
      y -= 20;
    }
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, await pdf.save());
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

fs.rmSync(demoRoot, { recursive: true, force: true });
fs.mkdirSync(filingRoot, { recursive: true });
fs.mkdirSync(inboxRoot, { recursive: true });
fs.mkdirSync(usbRoot, { recursive: true });
fs.mkdirSync(mirrorRoot, { recursive: true });

const smithDir = path.join(filingRoot, '2026 Grievances', 'Maintenance', '2026-041 - J. Smith - Overtime Bypass');
const leeDir = path.join(filingRoot, '2026 Grievances', 'Rolling Mill', '2026-018 - A. Lee - Safety Bypass');
const arbitrationDir = path.join(filingRoot, 'Arbitration', 'Maintenance', '2025-112 - R. Patel - Job Bid');

await writePdf(path.join(smithDir, '01-Initial-Grievance.pdf'), [
  {
    title: 'USW Local 65B Initial Grievance',
    lines: [
      'Grievance Number: 2026-041',
      'Grievant: Jordan Smith',
      'Clock Number: 18422',
      'Department: Maintenance',
      'Supervisor: Pat Nguyen',
      'Contract Article: 8 Overtime Distribution',
      'Jordan Smith was bypassed for Saturday overtime on the finishing line.',
      'The Union asks that the overtime be paid and the rotation corrected.',
    ],
  },
  {
    title: 'Statement of Facts',
    lines: [
      'On March 14, 2026 the overtime list showed Jordan Smith next in rotation.',
      'A junior employee was called in instead.',
      'Steward notes: witness statements attached in the packet.',
    ],
  },
]);

await writePdf(path.join(smithDir, '02-Company-Response.pdf'), [
  {
    title: 'Company Step 1 Response',
    lines: [
      'Grievance 2026-041 Jordan Smith overtime bypass.',
      'The Company denies the grievance at Step 1.',
      'Management says the junior employee had the required furnace certification.',
    ],
  },
]);

writeJson(path.join(smithDir, 'grievance.json'), {
  grievanceNumber: '2026-041',
  grievantName: 'Jordan Smith',
  dateFiled: '2026-03-16',
  department: 'Maintenance',
  contractArticle: 'Article 8 - Overtime',
  status: 'Step 1',
  notes: 'Saturday overtime bypass on the finishing line.',
});

await writePdf(path.join(leeDir, '01-Initial-Grievance.pdf'), [
  {
    title: 'USW Local 65B Initial Grievance',
    lines: [
      'Grievance Number: 2026-018',
      'Grievant: Avery Lee',
      'Department: Rolling Mill',
      'Contract Article: 14 Safety and Health',
      'Avery Lee reported a missing guard on the coil conveyor.',
    ],
  },
  {
    title: 'Safety Photos Log',
    lines: [
      'Photo 1: conveyor guard removed during maintenance.',
      'Photo 2: temporary chain in place during the shift.',
    ],
  },
]);

writeJson(path.join(leeDir, 'grievance.json'), {
  grievanceNumber: '2026-018',
  grievantName: 'Avery Lee',
  dateFiled: '2026-02-04',
  department: 'Rolling Mill',
  contractArticle: 'Article 14 - Safety',
  status: 'Open',
  notes: 'Missing conveyor guard.',
});

await writePdf(path.join(arbitrationDir, '01-Arbitration-Brief.pdf'), [
  {
    title: 'Arbitration Brief',
    lines: [
      'Grievance Number: 2025-112',
      'Grievant: Riley Patel',
      'Department: Maintenance',
      'The Union requests that Riley Patel be awarded the posted millwright job.',
    ],
  },
  {
    title: 'Requested Remedy',
    lines: [
      'Award the job, make-whole pay, and correct the posting records.',
    ],
  },
]);

writeJson(path.join(arbitrationDir, 'grievance.json'), {
  grievanceNumber: '2025-112',
  grievantName: 'Riley Patel',
  dateFiled: '2025-11-20',
  department: 'Maintenance',
  contractArticle: 'Article 13 - Seniority',
  status: 'Arbitration',
  notes: 'Job bid dispute headed to arbitration.',
});

await writePdf(path.join(inboxRoot, 'Copier-Scan-Waiting.pdf'), [
  {
    title: 'Copier Inbox Scan',
    lines: [
      'This scan came from the office copier and is waiting to be filed.',
      'Member: Casey Morgan',
      'Subject: Step 2 appeal cover sheet',
    ],
  },
]);

writeJson(configPath, {
  rootPath: filingRoot,
  copierInboxPath: inboxRoot,
  backup: {
    enabled: true,
    usbBackupPath: null,
    secondDriveMirrorPath: null,
    driveMarkerName: '.gfs-backup-drive.json',
  },
  remote: {
    enabled: false,
    allowLanWithoutAuth: true,
    officerPasswordSet: false,
    stewardPasswordSet: false,
    officerPasswordHash: null,
    stewardPasswordHash: null,
    sessionTtlHours: 12,
    tailscaleEnabled: false,
    cloudflareTunnelEnabled: false,
    cloudflareTunnelUrl: null,
  },
});

console.log(JSON.stringify({ demoRoot, filingRoot, inboxRoot, usbRoot, mirrorRoot, configPath }, null, 2));
