import { currentUser } from '@/lib/session';
import { readFile } from '@/lib/tenders';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const file = user && (await readFile(user, Number((await params).id)));
  if (!file) return new Response('Файл не найден или недоступен', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  // всегда скачивание: чужой файл не должен открываться как страница нашего сайта
  return new Response(new Uint8Array(file.data), { headers: {
    'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
  } });
}
