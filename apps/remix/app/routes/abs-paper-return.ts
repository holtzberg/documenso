import { returnPaperLease } from '@documenso/lib/server-only/envelope/return-paper-lease';

import type { Route } from './+types/abs-paper-return';

export async function action({ request }: Route.ActionArgs) {
  const token = request.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1];
  const result = token ? await returnPaperLease(request, token) : 'unavailable';
  return Response.json(
    { result },
    {
      headers: { 'Cache-Control': 'no-store' },
      status: result === 'received' ? 200 : result === 'limited' ? 429 : result === 'invalid' ? 422 : 403,
    },
  );
}
