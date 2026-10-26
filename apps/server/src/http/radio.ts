// Team radio: the clips (proxied from F1's static host and cached) and their transcripts.

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ClipError, isRadioPath, type RadioClips } from '../radio/clips';
import type { RadioService } from '../radio/service';

const MAX_PATHS = 100;

const RequestBody = z.object({
  paths: z.array(z.string().max(200)).max(MAX_PATHS),
  names: z.array(z.string().max(40)).max(100).optional(),
});

export function registerRadio(app: FastifyInstance, clips: RadioClips, radio: RadioService) {
  app.get<{ Querystring: { path?: string } }>('/api/radio', async (req, reply) => {
    const p = req.query.path ?? '';
    if (!isRadioPath(p)) return reply.code(400).send({ error: 'invalid radio path' });
    try {
      const mp3 = await clips.get(p);
      return reply
        .header('cache-control', 'public, max-age=31536000, immutable')
        .type('audio/mpeg')
        .send(mp3);
    } catch (e) {
      if (!(e instanceof ClipError)) throw e;
      return reply.code(e.status === 404 ? 404 : 502).send({ error: e.message });
    }
  });

  // Transcripts of the given clips (comma-separated paths), as far as they exist.
  app.get<{ Querystring: { paths?: string } }>('/api/radio/transcripts', async (req, reply) => {
    const paths = (req.query.paths ?? '').split(',').filter(isRadioPath);
    if (paths.length > MAX_PATHS) return reply.code(400).send({ error: 'too many paths' });
    return { status: radio.status, items: await radio.items(paths) };
  });

  // Asks for transcripts of the given clips, the most urgent first; answers like the GET.
  app.post('/api/radio/transcripts', async (req, reply) => {
    const body = RequestBody.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid request' });
    const paths = body.data.paths.filter(isRadioPath);
    await radio.request(paths, body.data.names ?? []);
    return { status: radio.status, items: await radio.items(paths) };
  });
}
