import type { PrismaClient } from "@prisma/client";
import { Role } from "@prisma/client";

export async function isActiveAdmin(prisma: PrismaClient, userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  return !!user && user.active && user.role === Role.ADMIN;
}
