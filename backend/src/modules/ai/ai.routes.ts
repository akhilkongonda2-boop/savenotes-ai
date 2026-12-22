import { RouteDefinition } from "../../utils/register-routes";
import { authenticate } from "../auth/authenticate";
import { ErrorResponseSchema } from "../auth/auth.schema";
import {
  ask,
  createChat,
  getChat,
  listChats,
  postChatExpand,
  postChatMessage,
  removeChat,
  renameChat,
  search
} from "./ai.controller";
import {
  AskBodySchema,
  AskResponseSchema,
  ChatParamsSchema,
  ChatResponseSchema,
  CreateChatBodySchema,
  DeleteChatResponseSchema,
  ExpandChatBodySchema,
  ExpandChatResponseSchema,
  GetChatResponseSchema,
  ListChatsResponseSchema,
  RenameChatBodySchema,
  SearchNotesBodySchema,
  SearchNotesResponseSchema,
  SendChatMessageResponseSchema
} from "./ai.schema";

export const aiRoutes: Record<string, RouteDefinition> = {
  ask: {
    method: "POST",
    url: "/ai/ask",
    function: ask,
    middlewares: [authenticate],
    schema: {
      body: AskBodySchema,
      response: {
        200: AskResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },
  searchNotes: {
    method: "POST",
    url: "/ai/search",
    function: search,
    middlewares: [authenticate],
    schema: {
      body: SearchNotesBodySchema,
      response: {
        200: SearchNotesResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },
  listChats: {
    method: "GET",
    url: "/ai/chats",
    function: listChats,
    middlewares: [authenticate],
    schema: {
      response: {
        200: ListChatsResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },
  createChat: {
    method: "POST",
    url: "/ai/chats",
    function: createChat,
    middlewares: [authenticate],
    schema: {
      body: CreateChatBodySchema,
      response: {
        201: ChatResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema
      }
    }
  },
  getChat: {
    method: "GET",
    url: "/ai/chats/:id",
    function: getChat,
    middlewares: [authenticate],
    schema: {
      params: ChatParamsSchema,
      response: {
        200: GetChatResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  },
  renameChat: {
    method: "PATCH",
    url: "/ai/chats/:id",
    function: renameChat,
    middlewares: [authenticate],
    schema: {
      params: ChatParamsSchema,
      body: RenameChatBodySchema,
      response: {
        200: ChatResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  },
  removeChat: {
    method: "DELETE",
    url: "/ai/chats/:id",
    function: removeChat,
    middlewares: [authenticate],
    schema: {
      params: ChatParamsSchema,
      response: {
        200: DeleteChatResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  },
  postChatMessage: {
    method: "POST",
    url: "/ai/chats/:id/messages",
    function: postChatMessage,
    middlewares: [authenticate],
    schema: {
      params: ChatParamsSchema,
      body: AskBodySchema,
      response: {
        200: SendChatMessageResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  },
  postChatExpand: {
    method: "POST",
    url: "/ai/chats/:id/expand",
    function: postChatExpand,
    middlewares: [authenticate],
    schema: {
      params: ChatParamsSchema,
      body: ExpandChatBodySchema,
      response: {
        200: ExpandChatResponseSchema,
        400: ErrorResponseSchema,
        401: ErrorResponseSchema,
        404: ErrorResponseSchema
      }
    }
  }
};
