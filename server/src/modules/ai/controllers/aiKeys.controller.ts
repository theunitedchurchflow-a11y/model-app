import type { Request, RequestHandler, Response } from "express";
import { actorOf, input } from "../../../shared/http/request";
import { ApiResponse } from "../../../shared/response/apiResponse";
import { AiCredentialService, type AiKeyScope } from "../services/aiCredential.service";
import * as s from "../validators/aiKeys.schema";

/** The same handlers for the app's keys and for a person's own. */
export function aiKeysController(scope: AiKeyScope) {
  const keys = AiCredentialService.Instance;
  const handler =
    (message: string, work: (req: Request) => Promise<unknown>, status = 200): RequestHandler =>
    async (req: Request, res: Response) => {
      const data = (await work(req)) ?? null;
      res.status(status).json(status === 201 ? ApiResponse.created(message, data) : ApiResponse.ok(message, data));
    };
  return {
    list: handler("AI keys fetched", (req) => keys.list(actorOf(req), scope)),
    usage: handler("Usage fetched", (req) => keys.keyUsage(actorOf(req), scope, input(req, s.keyUsageSchema).query.since)),
    add: handler("AI key saved", (req) => keys.add(actorOf(req), scope, input(req, s.addKeySchema).body), 201),
    models: handler("Models fetched", (req) => keys.models(actorOf(req), scope, input(req, s.keyModelsSchema).body)),
    update: handler("AI key saved", (req) => {
      const { params, body } = input(req, s.updateKeySchema);
      return keys.update(actorOf(req), scope, params.id, body);
    }),
    savedModels: handler("Models fetched", (req) => {
      const { params, body } = input(req, s.savedKeyModelsSchema);
      return keys.savedModels(actorOf(req), scope, params.id, body);
    }),
    activate: handler("AI key in use", (req) => keys.activate(actorOf(req), scope, input(req, s.keyIdSchema).params.id)),
    remove: handler("AI key removed", (req) => keys.remove(actorOf(req), scope, input(req, s.keyIdSchema).params.id)),
    setModel: handler("Model switched", (req) => {
      const { params, body } = input(req, s.keyModelSchema);
      return keys.setModel(actorOf(req), scope, params.id, body.model);
    }),
    setFavorites: handler("Favourites saved", (req) => {
      const { params, body } = input(req, s.favoriteModelsSchema);
      return keys.setFavoriteModels(actorOf(req), scope, params.id, body.models);
    }),
    pinFeature: handler("Feature model saved", (req) => {
      const { params, body } = input(req, s.featureModelSchema);
      return keys.setFeatureModel(actorOf(req), scope, params.feature, body);
    }),
    unpinFeature: handler("Feature model reset", (req) => keys.setFeatureModel(actorOf(req), scope, input(req, s.featureSchema).params.feature, null)),
  };
}
