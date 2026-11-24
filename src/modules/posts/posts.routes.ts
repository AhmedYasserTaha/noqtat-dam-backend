import type { Request as HttpRequest } from 'express';
import type { Express, RequestHandler } from 'express';
import type { PostsService } from './posts.service';
import {
  postBodySchema,
  postsQuerySchema,
  reactionSchema
} from './posts.schema';
import { idSchema } from '../requests/requests.schema';
export function mountPosts(
  app: Express,
  auth: RequestHandler,
  service: PostsService
) {
  app.post(
    '/posts',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res
        .status(201)
        .json(
          await service.create(postBodySchema.parse(req.body || {}), req.user)
        );
    }
  );
  app.get(
    '/posts',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.list(postsQuerySchema.parse(req.query), req.user));
    }
  );
  app.get(
    '/posts/:id',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.get(idSchema.parse(req.params).id, req.user));
    }
  );
  app.patch(
    '/posts/:id',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.update(
          idSchema.parse(req.params).id,
          postBodySchema.parse(req.body || {}),
          req.user
        )
      );
    }
  );
  app.delete(
    '/posts/:id',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(await service.remove(idSchema.parse(req.params).id, req.user));
    }
  );
  app.put(
    '/posts/:id/reaction',
    auth,
    async (
      req: HttpRequest<Record<string, string | string[]>, unknown, unknown>,
      res
    ) => {
      res.json(
        await service.react(
          idSchema.parse(req.params).id,
          reactionSchema.parse(req.body || {}).reaction,
          req.user
        )
      );
    }
  );
}
