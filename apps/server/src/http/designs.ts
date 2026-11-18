// Custom designs the server offers: the .css files an admin puts in the designs folder
// (DATA_DIR/designs), each checked as the browser checks an upload (checkCustomDesign: nothing
// that loads from elsewhere). A design that fails the check is listed with why, so whoever put it
// there can see it, and never served.

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  checkCustomDesign,
  CUSTOM_DESIGN_ID,
  type CustomDesignError,
  type CustomDesignMeta,
} from '@gapline/core';
import type { FastifyInstance } from 'fastify';
import type { Logger } from '../log';

export interface ServerDesign extends CustomDesignMeta {
  /** From the file name, without .css. */
  id: string;
  bytes: number;
  /** Why it can't be used. */
  error?: CustomDesignError;
}

/** At most this many designs are listed: the folder is for a handful an admin chose. */
const MAX_DESIGNS = 100;

async function readDesign(
  dir: string,
  id: string,
): Promise<{ css: string; design: ServerDesign } | undefined> {
  if (!CUSTOM_DESIGN_ID.test(id)) return undefined;
  let css: string;
  try {
    css = await fs.readFile(path.join(dir, `${id}.css`), 'utf8');
  } catch {
    return undefined;
  }
  const check = checkCustomDesign(css);
  return {
    css,
    design: { id, bytes: Buffer.byteLength(css), ...check.meta, ...(check.ok ? {} : { error: check.error }) },
  };
}

export async function listDesigns(dir: string): Promise<ServerDesign[]> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const ids = names
    .filter((n) => n.endsWith('.css'))
    .map((n) => n.slice(0, -4))
    .filter((id) => CUSTOM_DESIGN_ID.test(id))
    .sort()
    .slice(0, MAX_DESIGNS);
  const read = await Promise.all(ids.map((id) => readDesign(dir, id)));
  return read.flatMap((r) => (r ? [r.design] : []));
}

export function registerDesigns(app: FastifyInstance, deps: { dir: string; log: Logger }): void {
  app.get('/api/designs', async (_req, reply) => {
    reply.header('cache-control', 'no-cache');
    return { designs: await listDesigns(deps.dir) };
  });

  app.get<{ Params: { id: string } }>('/api/designs/:id', async (req, reply) => {
    const id = req.params.id.replace(/\.css$/, '');
    const read = await readDesign(deps.dir, id);
    if (!read) return reply.code(404).send({ error: 'no such design' });
    if (read.design.error) {
      deps.log.warn({ design: id, reason: read.design.error }, 'custom design refused');
      return reply.code(422).send({ error: read.design.error });
    }
    return reply
      .header('content-type', 'text/css; charset=utf-8')
      .header('x-content-type-options', 'nosniff')
      .header('cache-control', 'no-cache')
      .send(read.css);
  });
}
