// CSV downloads: UTF-8 with a byte order mark, so spreadsheets read names with accents correctly.

import type { FastifyReply } from 'fastify';

const CSV_BOM = '﻿';

/** Sends CSV text as a file download (`name` is built from slugs, so it needs no quoting). */
export function sendCsv(reply: FastifyReply, name: string, csv: string): FastifyReply {
  return reply
    .header('content-type', 'text/csv; charset=utf-8')
    .header('content-disposition', `attachment; filename="${name}"`)
    .send(CSV_BOM + csv);
}
