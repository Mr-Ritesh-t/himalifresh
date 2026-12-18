import { PrismaClient } from '@prisma/client';
import { PrismaNeonHTTP } from '@prisma/adapter-neon';
import { PrismaPg } from '@prisma/adapter-pg';
import { getCloudflareContext } from '@opennextjs/cloudflare';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const requestClients = new WeakMap<object, PrismaClient>();

interface CloudflareEnvWithDb {
  DATABASE_URL?: string;
  HYPERDRIVE?: {
    connectionString?: string;
  };
}

function getRequestContext(): { env?: CloudflareEnvWithDb; ctx?: object } | null {
  try {
    return getCloudflareContext({ async: false }) as {
      env?: CloudflareEnvWithDb;
      ctx?: object;
    };
  } catch {
    return null;
  }
}

function createPrismaClient(connectionStringOverride?: string, isHyperdrive = false): PrismaClient {
  const rawConnectionString = connectionStringOverride ?? process.env.DATABASE_URL;
  const isBuildTime = !rawConnectionString;
  const connectionString =
    rawConnectionString ||
    'postgresql://build_placeholder:build_placeholder@localhost:5432/build_placeholder';

  const adapter = connectionString.includes('.neon.tech')
    ? new PrismaNeonHTTP(connectionString, {})
    : new PrismaPg({
        connectionString,
        max: isHyperdrive || isBuildTime ? 5 : 1,
        idleTimeoutMillis: 1000,
        allowExitOnIdle: true,
        connectionTimeoutMillis: 10000,
        ssl:
          isHyperdrive || isBuildTime || connectionString.includes('localhost')
            ? undefined
            : { rejectUnauthorized: false },
      });

  return new PrismaClient({
    adapter,
    log: isBuildTime ? [] : process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });
}

function getPrismaClient(): PrismaClient {
  const cfContext = getRequestContext();
  if (cfContext?.ctx) {
    const existing = requestClients.get(cfContext.ctx);
    if (existing) {
      return existing;
    }

    const hyperdriveUrl = cfContext.env?.HYPERDRIVE?.connectionString;
    const dbUrl = hyperdriveUrl || cfContext.env?.DATABASE_URL || process.env.DATABASE_URL;
    const client = createPrismaClient(dbUrl, Boolean(hyperdriveUrl));
    requestClients.set(cfContext.ctx, client);
    return client;
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }
  return globalForPrisma.prisma;
}

export async function closeRequestPrisma(ctx: object): Promise<void> {
  const client = requestClients.get(ctx);
  if (!client) return;
  requestClients.delete(ctx);
  await client.$disconnect().catch(() => {});
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
