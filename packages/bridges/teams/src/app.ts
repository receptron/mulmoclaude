// HTTP surface of the Teams bridge: authenticate, then hand the turn to the bot.

import express, { type ErrorRequestHandler, type NextFunction, type Request, type Response } from "express";
import { StatusCodes, type CloudAdapter, type TurnContext } from "@microsoft/agents-hosting";
import { configureTrustProxy, createWebhookRateLimit } from "@mulmobridge/webhook-runtime";
import { hasNumberProp } from "@mulmoclaude/common";
import { isChannelTokenFor } from "./auth.js";

interface TeamsAppDeps {
  adapter: Pick<CloudAdapter, "authorizeRequest" | "process">;
  transportId: string;
  onTurn: (context: TurnContext) => Promise<void>;
}

// `authorizeRequest` puts the verified claims on `req.user`.
function requireChannelToken(req: Request & { user?: Record<string, unknown> }, res: Response, next: NextFunction): void {
  if (isChannelTokenFor(req.user, req.body)) {
    next();
    return;
  }
  console.warn("[teams] request refused — its token was not issued by the Bot Framework for this service URL");
  res.sendStatus(StatusCodes.UNAUTHORIZED);
}

// Express's own handler puts the stack in the response unless NODE_ENV is "production".
const answerError: ErrorRequestHandler = (err, __req, res, __next) => {
  console.error(`[teams] request failed: ${err instanceof Error ? err.message : String(err)}`);
  if (res.headersSent) {
    res.end();
    return;
  }
  res.sendStatus(hasNumberProp(err, "status") ? err.status : StatusCodes.INTERNAL_SERVER_ERROR);
};

export function createTeamsApp({ adapter, transportId, onTurn }: TeamsAppDeps): express.Express {
  const app = express();
  app.disable("x-powered-by");
  configureTrustProxy(app);
  const webhookRateLimit = createWebhookRateLimit();

  // `adapter.process` does not authenticate on its own, so both checks must stay in front of it.
  app.post(
    "/api/messages",
    webhookRateLimit,
    express.json({ limit: "1mb" }),
    (req: Request, res: Response, next: NextFunction) => adapter.authorizeRequest(req, res, next),
    requireChannelToken,
    (req: Request, res: Response) => adapter.process(req, res, onTurn),
  );
  app.get("/health", (__req: Request, res: Response) => {
    res.json({ status: "ok", transport: transportId });
  });
  app.use(answerError);
  return app;
}
