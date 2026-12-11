import { config as loadEnv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";

loadEnv({ path: "services/auth-service/.env", quiet: true });
const prisma = new PrismaClient();

async function promote() {
  const email = z.email().parse(process.argv[2]?.trim().toLowerCase());
  await prisma.user.update({ where: { email }, data: { role: "ADMIN" } });
  console.log(
    "Administrator role assigned. Sign in again to obtain updated claims.",
  );
}

void promote()
  .catch(() => {
    console.error(
      "Could not promote account. Supply an existing registration email.",
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
