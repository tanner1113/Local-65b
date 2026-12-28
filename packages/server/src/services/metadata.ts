import fs from 'node:fs';
import { grievanceMetadataSchema, type GrievanceMetadata } from '@gfs/shared';
import { AppError } from '../errors.js';

export function readGrievanceMetadata(sidecarFile: string): GrievanceMetadata {
  if (!fs.existsSync(sidecarFile)) {
    return {};
  }
  try {
    const raw = JSON.parse(fs.readFileSync(sidecarFile, 'utf8')) as unknown;
    const parsed = grievanceMetadataSchema.safeParse(raw);
    if (!parsed.success) {
      return {};
    }
    return stripEmpty(parsed.data);
  } catch {
    return {};
  }
}

export function writeGrievanceMetadata(sidecarFile: string, metadata: GrievanceMetadata): GrievanceMetadata {
  const parsed = grievanceMetadataSchema.safeParse(metadata);
  if (!parsed.success) {
    throw new AppError(400, 'INVALID_METADATA', 'Grievance details are invalid', parsed.error.flatten());
  }
  const cleaned = stripEmpty(parsed.data);
  fs.writeFileSync(sidecarFile, `${JSON.stringify(cleaned, null, 2)}\n`, 'utf8');
  return cleaned;
}

export function metadataSearchText(metadata: GrievanceMetadata): string {
  return [
    metadata.grievanceNumber,
    metadata.grievantName,
    metadata.dateFiled,
    metadata.department,
    metadata.contractArticle,
    metadata.status,
    metadata.notes,
  ]
    .filter((value): value is string => Boolean(value && value.trim()))
    .join(' ');
}

function stripEmpty(metadata: GrievanceMetadata): GrievanceMetadata {
  const next: GrievanceMetadata = {};
  if (metadata.grievanceNumber) next.grievanceNumber = metadata.grievanceNumber;
  if (metadata.grievantName) next.grievantName = metadata.grievantName;
  if (metadata.dateFiled) next.dateFiled = metadata.dateFiled;
  if (metadata.department) next.department = metadata.department;
  if (metadata.contractArticle) next.contractArticle = metadata.contractArticle;
  if (metadata.status) next.status = metadata.status;
  if (metadata.notes) next.notes = metadata.notes;
  return next;
}
