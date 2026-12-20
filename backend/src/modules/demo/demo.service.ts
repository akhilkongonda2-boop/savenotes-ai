import { User } from "../../db/models";
import { httpError } from "../../utils/http-error";
import { AskResponse } from "../ai/ai.schema";
import { askNotes } from "../ai/ai.service";
import { DEMO_USER_EMAIL } from "./demo-content";

let cachedDemoUserId: string | null = null;

async function getDemoUserId(): Promise<string> {
  if (cachedDemoUserId) {
    return cachedDemoUserId;
  }

  const user = await User.findOne({ where: { email: DEMO_USER_EMAIL }, attributes: ["id"] });
  if (!user) {
    throw httpError("The live demo is not set up yet", 503);
  }

  cachedDemoUserId = user.id;
  return user.id;
}

// Runs the normal Ask search, scoped to the demo account only.
export async function askDemo(query: string): Promise<AskResponse> {
  const userId = await getDemoUserId();
  return askNotes(userId, query);
}
