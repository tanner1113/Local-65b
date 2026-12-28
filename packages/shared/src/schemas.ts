import { z } from 'zod';
import { GRIEVANCE_STATUSES, REMOTE_ROLES, TRASH_ITEM_TYPES } from './constants.js';

export const grievanceStatusSchema = z.enum(GRIEVANCE_STATUSES);
export const trashItemTypeSchema = z.enum(TRASH_ITEM_TYPES);
export const remoteRoleSchema = z.enum(REMOTE_ROLES);

export const grievanceMetadataSchema = z
  .object({
    grievanceNumber: z.string().trim().max(120).optional(),
    grievantName: z.string().trim().max(200).optional(),
    dateFiled: z.string().trim().max(40).optional(),
    department: z.string().trim().max(200).optional(),
    contractArticle: z.string().trim().max(200).optional(),
    status: grievanceStatusSchema.optional(),
    notes: z.string().max(20_000).optional(),
  })
  .strict();

export const nameBodySchema = z.object({
  name: z.string().trim().min(1).max(200),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(500),
  cabinet: z.string().trim().min(1).max(200).optional(),
  drawer: z.string().trim().min(1).max(200).optional(),
  status: grievanceStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

export const backupSettingsSchema = z.object({
  enabled: z.boolean(),
  usbBackupPath: z.string().nullable(),
  secondDriveMirrorPath: z.string().nullable(),
  driveMarkerName: z.string().min(1).max(120),
});

export const remoteAuthSettingsSchema = z.object({
  enabled: z.boolean(),
  allowLanWithoutAuth: z.boolean(),
  officerPasswordSet: z.boolean(),
  stewardPasswordSet: z.boolean(),
  sessionTtlHours: z.number().int().min(1).max(24 * 30),
  tailscaleEnabled: z.boolean(),
  cloudflareTunnelEnabled: z.boolean(),
  cloudflareTunnelUrl: z.string().nullable(),
});

export const appSettingsSchema = z.object({
  rootPath: z.string().nullable(),
  copierInboxPath: z.string().nullable(),
  backup: backupSettingsSchema,
  remote: remoteAuthSettingsSchema,
});

export const appSettingsUpdateSchema = z.object({
  rootPath: z.string().nullable().optional(),
  copierInboxPath: z.string().nullable().optional(),
  backup: backupSettingsSchema.partial().optional(),
  remote: z
    .object({
      enabled: z.boolean().optional(),
      allowLanWithoutAuth: z.boolean().optional(),
      officerPassword: z.string().nullable().optional(),
      stewardPassword: z.string().nullable().optional(),
      sessionTtlHours: z.number().int().min(1).max(24 * 30).optional(),
      tailscaleEnabled: z.boolean().optional(),
      cloudflareTunnelEnabled: z.boolean().optional(),
      cloudflareTunnelUrl: z.string().nullable().optional(),
    })
    .optional(),
});

export const safeTrashItemSchema = z.object({
  id: z.string().min(1),
  itemType: trashItemTypeSchema,
  name: z.string().min(1),
  originalRelativePath: z.string().min(1),
  deletedAt: z.string().min(1),
});
