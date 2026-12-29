'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="narrow"><div className="sheet empty"><h1>Не удалось выполнить действие</h1><p>Проверьте соединение и попробуйте ещё раз. Размер файлов вместе должен быть до 4 МБ.</p><button className="btn primary" onClick={reset}>Повторить</button></div></main>;
}
