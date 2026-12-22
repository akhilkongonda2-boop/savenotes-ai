import { RouteDefinition } from "../../utils/register-routes";
import { authenticate } from "../auth/authenticate";
import { ErrorResponseSchema } from "../auth/auth.schema";
import { create, getOne, list, loadStarter, remove, removeBulk, update } from "./notes.controller";
import {
  BulkDeleteNotesBodySchema,
  BulkDeleteNotesResponseSchema,
  CreateNoteBodySchema,
  DeleteNoteResponseSchema,
  ListNotesQuerySchema,
  NoteParamsSchema,
  NoteResponseSchema,
  NotesListResponseSchema,
  StarterNotesResponseSchema,
  UpdateNoteBodySchema
} from "./notes.schema";

export const notesRoutes: Record<string, RouteDefinition> = {
  createNote: {
    method: "POST",
    url: "/notes",
    function: create,
    middlewares: [authenticate],
    schema: {
      body: CreateNoteBodySchema,
      response: {
        201: NoteResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },

  listNotes: {
    method: "GET",
    url: "/notes",
    function: list,
    middlewares: [authenticate],
    schema: {
      querystring: ListNotesQuerySchema,
      response: {
        200: NotesListResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },

  getNote: {
    method: "GET",
    url: "/notes/:id",
    function: getOne,
    middlewares: [authenticate],
    schema: {
      params: NoteParamsSchema,
      response: {
        200: NoteResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  },

  updateNote: {
    method: "PUT",
    url: "/notes/:id",
    function: update,
    middlewares: [authenticate],
    schema: {
      params: NoteParamsSchema,
      body: UpdateNoteBodySchema,
      response: {
        200: NoteResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  },

  deleteNote: {
    method: "DELETE",
    url: "/notes/:id",
    function: remove,
    middlewares: [authenticate],
    schema: {
      params: NoteParamsSchema,
      response: {
        200: DeleteNoteResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  },

  bulkDeleteNotes: {
    method: "POST",
    url: "/notes/bulk-delete",
    function: removeBulk,
    middlewares: [authenticate],
    schema: {
      body: BulkDeleteNotesBodySchema,
      response: {
        200: BulkDeleteNotesResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },

  loadStarterNotes: {
    method: "POST",
    url: "/notes/starter",
    function: loadStarter,
    middlewares: [authenticate],
    schema: {
      response: {
        201: StarterNotesResponseSchema,
        401: ErrorResponseSchema
      }
    }
  }
};
