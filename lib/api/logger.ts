export type ApiLogLevel = "info" | "warn" | "error";

export type ApiLogFields = {
  component: string;
  event: string;
  requestId: string;
  method: string;
  path: string;
  statusCode?: number;
  latencyMs?: number;
  success?: boolean;
  errorCode?: string;
  userId?: string;
  leagueId?: string;
  teamId?: string;
  details?: unknown;
};

const SERVICE_NAME = "fantasy-stacks";

function writeLog(level: ApiLogLevel, fields: ApiLogFields) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: SERVICE_NAME,
    component: fields.component,
    event: fields.event,
    requestId: fields.requestId,
    method: fields.method,
    path: fields.path,
    statusCode: fields.statusCode,
    latencyMs: fields.latencyMs,
    success: fields.success,
    errorCode: fields.errorCode,
    userId: fields.userId,
    leagueId: fields.leagueId,
    teamId: fields.teamId,
    details: fields.details,
  };

  const output = JSON.stringify(payload);
  if (level === "error") {
    console.error(output);
    return;
  }
  if (level === "warn") {
    console.warn(output);
    return;
  }

  console.log(output);
}

export function logApiInfo(fields: ApiLogFields) {
  writeLog("info", fields);
}

export function logApiWarn(fields: ApiLogFields) {
  writeLog("warn", fields);
}

export function logApiError(fields: ApiLogFields) {
  writeLog("error", fields);
}

export function logMetricCounter(fields: Omit<ApiLogFields, "statusCode" | "latencyMs"> & { count?: number }) {
  writeLog("info", {
    ...fields,
    success: true,
    details: {
      ...(typeof fields.details === "object" && fields.details !== null ? fields.details : {}),
      metric: fields.event,
      count: fields.count ?? 1,
    },
  });
}
