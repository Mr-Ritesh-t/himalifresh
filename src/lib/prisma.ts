import { PrismaClient } from '@prisma/client';
import { PrismaNeonHTTP } from '@prisma/adapter-neon';
import { PrismaPg } from '@prisma/adapter-pg';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

function createPrismaClient(): PrismaClient {
  const isBuildTime = !process.env.DATABASE_URL;
  const connectionString =
    process.env.DATABASE_URL ||
    'postgresql://build_placeholder:build_placeholder@localhost:5432/build_placeholder';

  const adapter = connectionString.includes('.neon.tech')
    ? new PrismaNeonHTTP(connectionString, {})
    : new PrismaPg({
        connectionString,
        max: 5,
        maxUses: 1,
        idleTimeoutMillis: 1,
        allowExitOnIdle: true,
        connectionTimeoutMillis: 10000,
        ssl:
          isBuildTime || connectionString.includes('localhost')
            ? undefined
            : { rejectUnauthorized: false },
      });

  return new PrismaClient({
    adapter,
    log: isBuildTime ? [] : (process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error']),
  });
}

export const prisma = globalForPrisma.prisma || createPrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
