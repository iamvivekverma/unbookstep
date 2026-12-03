import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { seedDatabase } from "../config/seed.js";

async function main() {
  await connectDatabase();
  await seedDatabase();
  await disconnectDatabase();
  console.log("Seeding complete!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
