import { FastifyReply, FastifyRequest } from "fastify";
import { CompleteUploadBody, DocumentParams, PresignUploadBody } from "./storage.schema";
import {
  completeDocumentUpload,
  generateUploadUrl,
  getDocumentDownloadUrl
} from "./storage.service";

export async function presignUpload(request: FastifyRequest, reply: FastifyReply) {
  const { fileName, mimeType, fileSize } = request.body as PresignUploadBody;
  const result = await generateUploadUrl(request.user.userId, fileName, mimeType, fileSize);
  return reply.send(result);
}

export async function completeUpload(request: FastifyRequest, reply: FastifyReply) {
  const body = request.body as CompleteUploadBody;
  const result = await completeDocumentUpload(request.user.userId, body);
  return reply.status(201).send(result);
}

export async function downloadDocument(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as DocumentParams;
  const result = await getDocumentDownloadUrl(request.user.userId, id, "attachment");
  return reply.send(result);
}

export async function previewDocument(request: FastifyRequest, reply: FastifyReply) {
  const { id } = request.params as DocumentParams;
  const result = await getDocumentDownloadUrl(request.user.userId, id, "inline");
  return reply.send(result);
}
