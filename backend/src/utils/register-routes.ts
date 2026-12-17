import { FastifyInstance, RouteOptions } from "fastify";

export interface RouteDefinition {
  method: RouteOptions["method"];
  url: string;
  function: RouteOptions["handler"];
  middlewares?: RouteOptions["preHandler"];
  schema?: RouteOptions["schema"];
}

export function registerRoutes(app: FastifyInstance, routes: Record<string, RouteDefinition>) {
  for (const route of Object.values(routes)) {
    app.route({
      method: route.method,
      url: route.url,
      handler: route.function,
      preHandler: route.middlewares,
      schema: route.schema
    });
  }
}
