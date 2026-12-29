import Link from 'next/link';
export default function NotFound() {
  return <main className="narrow"><div className="sheet empty"><h1>Страница не найдена</h1><p>Такого адреса нет, или у вашей роли нет к нему доступа.</p><Link className="btn primary" href="/tenders">К списку тендеров</Link></div></main>;
}
