import { prisma, connectDatabase, disconnectDatabase } from "./config/database";

import { config } from "./config";

const start = async () => {
  try {
    await connectDatabase();

    console.log("PostgreSQL connected successfully");

    const users = await prisma.user.count();

    console.log("Total users:", users);
    console.log("Configured port:", config.PORT);
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
};

start();
