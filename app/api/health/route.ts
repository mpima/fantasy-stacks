import { prisma } from '@/lib/db/client';
import { runApiRoute } from '@/lib/api/response';

export async function GET(request: Request) {
  return runApiRoute({
    request,
    component: 'health-route',
    event: 'health_check',
    handler: async () => {
      const started = Date.now();
      let dbOk = false;

      try {
        await prisma.$queryRaw`SELECT 1`;
        dbOk = true;
      } catch {
        dbOk = false;
      }

      return {
        status: dbOk ? 200 : 503,
        data: {
          status: dbOk ? 'ok' : 'degraded',
          db: dbOk ? 'ok' : 'error',
          uptimeMs: process.uptime() * 1000,
          latencyMs: Date.now() - started,
          timestamp: new Date().toISOString(),
        },
      };
    },
  });
}
