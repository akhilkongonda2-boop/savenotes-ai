import { RouteDefinition } from "../../utils/register-routes";
import { authenticate } from "../auth/authenticate";
import { ErrorResponseSchema } from "../auth/auth.schema";
import { completeUpload, downloadDocument, presignUpload, previewDocument } from "./storage.controller";
import {
  CompleteUploadBodySchema,
  CompleteUploadResponseSchema,
  DocumentParamsSchema,
  DownloadUrlResponseSchema,
  PresignUploadBodySchema,
  PresignUploadResponseSchema
} from "./storage.schema";

export const storageRoutes: Record<string, RouteDefinition> = {
  presignDocumentUpload: {
    method: "POST",
    url: "/documents/presign",
    function: presignUpload,
    middlewares: [authenticate],
    schema: {
      body: PresignUploadBodySchema,
      response: {
        200: PresignUploadResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema,
        503: ErrorResponseSchema
      }
    }
  },

  completeDocumentUpload: {
    method: "POST",
    url: "/documents/complete",
    function: completeUpload,
    middlewares: [authenticate],
    schema: {
      body: CompleteUploadBodySchema,
      response: {
        201: CompleteUploadResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema,
        403: ErrorResponseSchema,
        404: ErrorResponseSchema,
        503: ErrorResponseSchema
      }
    }
  },

  downloadDocument: {
    method: "GET",
    url: "/documents/:id/download",
    function: downloadDocument,
    middlewares: [authenticate],
    schema: {
      params: DocumentParamsSchema,
      response: {
        200: DownloadUrlResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema,
        503: ErrorResponseSchema
      }
    }
  },

  previewDocument: {
    method: "GET",
    url: "/documents/:id/preview",
    function: previewDocument,
    middlewares: [authenticate],
    schema: {
      params: DocumentParamsSchema,
      response: {
        200: DownloadUrlResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema,
        503: ErrorResponseSchema
      }
    }
  }
};
