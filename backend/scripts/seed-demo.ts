// Creates the public demo account and its sample notes. Safe to run more than once:
// existing notes with the same title are skipped.
//
//   npm run seed:demo
//
// Indexing happens in the background worker (every 15 seconds), so answers are
// ready a minute or so after the script finishes.
import "../src/config/env";
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { Note, User } from "../src/db/models";
import { sequelize } from "../src/db/sequelize";
import { createNote } from "../src/modules/notes/notes.service";
import { DEMO_NOTES, DEMO_USER_EMAIL } from "../src/modules/demo/demo-content";

async function main() {
  await sequelize.authenticate();

  let user = await User.findOne({ where: { email: DEMO_USER_EMAIL } });
  if (!user) {
    // Random password: nobody can sign in as the demo account, only the public demo endpoint reads it.
    const passwordHash = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
    user = await User.create({ email: DEMO_USER_EMAIL, passwordHash });
    console.log(`Created demo user ${user.id}`);
  } else {
    console.log(`Demo user already exists ${user.id}`);
  }

  for (const note of DEMO_NOTES) {
    const existing = await Note.findOne({ where: { userId: user.id, title: note.title } });
    if (existing) {
      console.log(`Skipped (exists): ${note.title}`);
      continue;
    }

    await createNote(user.id, note);
    console.log(`Created: ${note.title}`);
  }

  console.log("Done. Answers become available once the indexing worker finishes these notes.");
}

main()
  .catch((error) => {
    console.error("Seeding the demo failed:", error);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
