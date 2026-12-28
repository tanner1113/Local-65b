import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError, type ZodTypeAny } from 'zod';
import { AppError } from './errors.js';

export function parseBody<T>(schema: ZodTypeAny, body: unknown): T {
  try {
    return schema.parse(body) as T;
  } catch (error) {
    if (error instanceof ZodError) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request body is invalid', error.flatten());
    }
    throw error;
  }
}

export function parseQuery<T>(schema: ZodTypeAny, query: unknown): T {
  try {
    return schema.parse(query) as T;
  } catch (error) {
    if (error instanceof ZodError) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Query parameters are invalid', error.flatten());
    }
    throw error;
  }
}

export function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      error: error.code,
      message: error.message,
      details: error.details,
    });
  }
  const message = error instanceof Error ? error.message : 'Unexpected server error';
  return reply.status(500).send({
    error: 'INTERNAL_ERROR',
    message,
  });
}

export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function readUpload(request: FastifyRequest): Promise<{ filename: string; bytes: Buffer }> {
  const file = await request.file();
  if (!file) {
    throw new AppError(400, 'MISSING_FILE', 'Attach a PDF file to upload');
  }
  const bytes = await file.toBuffer();
  return { filename: file.filename, bytes };
}
