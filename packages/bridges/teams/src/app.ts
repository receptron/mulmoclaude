// HTTP surface of the Teams bridge: authenticate, then hand the turn to the bot.

import express, { type NextFunction, type Request, type Response } from "express";
import { StatusCodes, type CloudAdapter, type TurnContext } from "@microsoft/agents-hosting";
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

export function createTeamsApp({ adapter, transportId, onTurn }: TeamsAppDeps): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  // `adapter.process` does not authenticate on its own, so both checks must stay in front of it.
  app.post(
    "/api/messages",
    (req: Request, res: Response, next: NextFunction) => adapter.authorizeRequest(req, res, next),
    requireChannelToken,
    async (req: Request, res: Response) => {
      try {
        await adapter.process(req, res, onTurn);
      } catch (err) {
        console.error(`[teams] request failed: ${err instanceof Error ? err.message : String(err)}`);
        if (!res.headersSent) res.sendStatus(StatusCodes.INTERNAL_SERVER_ERROR);
      }
    },
  );

  app.get("/health", (__req: Request, res: Response) => {
    res.json({ status: "ok", transport: transportId });
  });
  return app;
}
