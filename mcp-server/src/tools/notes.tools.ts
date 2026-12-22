import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { saveNotesClient } from "../services/savenotes.client.js";

const contentTypeEnum = z.enum(["text", "markdown", "code_snippet", "document"]);

function getAuthHeader(extra: {
  requestInfo?: { headers?: Record<string, string | string[] | undefined> };
}): string | undefined {
  const value = extra.requestInfo?.headers?.["authorization"];
  return Array.isArray(value) ? value[0] : value;
}

export function registerNotesTools(server: McpServer): void {
  server.tool(
    "list_notes",
    "List the user's notes with pagination.",
    {
      page: z.number().int().min(1).default(1).describe("Page number (1-based)"),
      limit: z.number().int().min(1).max(100).default(20).describe("Notes per page")
    },
    async ({ page, limit }, extra) => {
      const data = await saveNotesClient.listNotes(page, limit, getAuthHeader(extra));
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.tool(
    "get_note",
    "Fetch a single note by its UUID.",
    {
      id: z.string().uuid().describe("Note UUID")
    },
    async ({ id }, extra) => {
      const data = await saveNotesClient.getNote(id, getAuthHeader(extra));
      return {
        content: [{ type: "text", text: JSON.stringify(data.note, null, 2) }]
      };
    }
  );

  server.tool(
    "create_note",
    "Create a new note and queue it for AI indexing.",
    {
      title: z.string().min(1).max(255).describe("Note title"),
      content: z.string().describe("Note body"),
      contentType: contentTypeEnum.optional().describe("Content format"),
      tags: z.array(z.string().min(1)).optional().describe("Optional tags")
    },
    async ({ title, content, contentType, tags }, extra) => {
      const data = await saveNotesClient.createNote(
        { title, content, contentType, tags },
        getAuthHeader(extra)
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data.note, null, 2) }]
      };
    }
  );

  server.tool(
    "update_note",
    "Update an existing note by UUID.",
    {
      id: z.string().uuid().describe("Note UUID"),
      title: z.string().min(1).max(255).optional().describe("Updated title"),
      content: z.string().optional().describe("Updated body"),
      contentType: contentTypeEnum.optional().describe("Updated content format"),
      tags: z.array(z.string().min(1)).optional().describe("Updated tags")
    },
    async ({ id, title, content, contentType, tags }, extra) => {
      const data = await saveNotesClient.updateNote(
        id,
        { title, content, contentType, tags },
        getAuthHeader(extra)
      );
      return {
        content: [{ type: "text", text: JSON.stringify(data.note, null, 2) }]
      };
    }
  );

  server.tool(
    "delete_note",
    "Permanently delete a note and its AI embeddings.",
    {
      id: z.string().uuid().describe("Note UUID")
    },
    async ({ id }, extra) => {
      const data = await saveNotesClient.deleteNote(id, getAuthHeader(extra));
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.tool(
    "search_notes",
    "Search indexed note chunks by meaning and keywords. Returns ranked passages with note and page references; use get_note for the full note.",
    {
      query: z.string().min(1).max(2000).describe("Search query"),
      noteId: z.string().uuid().optional().describe("Restrict search to one note UUID"),
      limit: z.number().int().min(1).max(8).default(5).describe("Maximum passages to return")
    },
    async ({ query, noteId, limit }, extra) => {
      const data = await saveNotesClient.searchNotes(query, getAuthHeader(extra), {
        noteId,
        limit
      });
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );

  server.tool(
    "ask_notes",
    "Ask a question answered strictly from the user's indexed notes with citations.",
    {
      query: z.string().min(1).max(2000).describe("Question to ask your notes")
    },
    async ({ query }, extra) => {
      const data = await saveNotesClient.askNotes(query, getAuthHeader(extra));
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }
  );
}
