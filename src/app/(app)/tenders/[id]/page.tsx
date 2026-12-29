import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import * as act from '@/app/actions';
import { Comparison } from '@/components/comparison';
import { ActionForm, RefreshAt } from '@/components/form';
import { Badge, Envelope, Files, More, Steps } from '@/components/ui';
import { dateTime, days, money, months, num, offers, timeLeft, toLocalInput } from '@/lib/format';
import { requireUser } from '@/lib/session';
import * as T from '@/lib/tenders';

type P = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const t = await T.getTender(await requireUser(), Number((await params).id));
  return { title: t?.title ?? 'Не найдено' };
}

const Reason = ({ label, name = 'reason', required = true }: { label: string; name?: string; required?: boolean }) =>
  <label>{label}<textarea name={name} rows={3} required={required} maxLength={2000} /></label>;

export default async function TenderPage({ params }: P) {
  const user = await requireUser();
  const t = await T.getTender(user, Number((await params).id));
  if (!t) notFound();
  const supplier = user.role === 'supplier', owner = user.role === 'buyer' && t.buyer_id === user.id;
  const [items, files, questions, bids, myBid, audit, outcome, count] = await Promise.all([
    T.getItems(t.id), T.getFiles(user, t, null), T.getQuestions(user, t.id), T.getBids(user, t), supplier ? T.getMyBid(user, t.id) : undefined,
    T.getAudit(user, t), supplier ? T.getOutcome(user, t) : undefined, supplier ? 0 : T.countBids(t.id)]);
  const bidFiles = Object.fromEntries(await Promise.all((myBid ? [myBid] : bids).map(async (b) => [b.id, await T.getFiles(user, t, b.id)] as const)));
  const live = t.phase === 'published';
  const winner = bids.find((b) => b.id === t.winner_bid_id);
  const valid = bids.filter((b) => b.score).length;

  return (
    <main>
      {live && <RefreshAt time={t.deadline.getTime()} />}
      <div className="head"><div><h1>{t.title}</h1><p className="muted">Тендер № {t.id}, ведёт {t.buyer_name}</p></div><Badge phase={t.phase} /></div>
      <Steps phase={t.phase} />

      {t.return_note && <p className="notice">Руководитель вернул тендер на оценку: {t.return_note}</p>}
      {t.close_reason && <p className="notice bad">{t.phase === 'failed' ? 'Тендер не состоялся' : 'Тендер отменён'}: {t.close_reason}</p>}
      {outcome && (outcome.won ? <p className="notice good">Ваша компания победила, сумма {money(outcome.total!)}. Закупщик свяжется с вами для подписания договора.</p>
        : <p className="notice">Победитель: {outcome.winner}{outcome.total !== null && `, сумма ${money(outcome.total)}`}.{outcome.rank && ` Ваше место по баллам: ${outcome.rank} из ${outcome.of}.`}</p>)}

      <div className="layout tender">
        <div>
          {!supplier && live && (
            <section className="sheet sealed">
              {count > 0 && <div className="pile">{Array.from({ length: Math.min(count, 5) }, (_, i) => <Envelope key={i} />)}</div>}
              <div><h2>{count ? `Получено: ${offers(count)}` : 'Предложений пока нет'}</h2>
                <p className="muted">Конверты откроются {dateTime(t.deadline)}. До этого участников и цены не видит никто: ни закупщик, ни руководитель, ни администратор.</p></div>
            </section>
          )}
          {!supplier && bids.length > 0 && <Comparison t={t} items={items} bids={bids} files={bidFiles} canChoose={owner && t.phase === 'evaluation'} />}
          {!supplier && t.phase === 'evaluation' && !bids.length && <section className="sheet"><h2>Предложений не поступило</h2><p>Признайте тендер несостоявшимся и объявите новый с другим сроком или условиями.</p></section>}

          {myBid && (
            <section className="sheet">
              <h2>Ваше предложение</h2>
              <div className="sealed">
                <Envelope open={!live || myBid.status !== 'submitted'} />
                <div><p><b>{money(myBid.total)}</b>, поставка за {days(myBid.delivery_days)}, гарантия {months(myBid.warranty_months)}</p>
                  <p className="muted">{myBid.status === 'withdrawn' ? 'Отозвано, в тендере не участвует' : myBid.status === 'rejected' ? `Отклонено: ${myBid.rejection_reason}`
                    : live ? `Запечатано ${dateTime(myBid.submitted_at)}` : `Подано ${dateTime(myBid.submitted_at)}`}</p></div>
              </div>
              {bidFiles[myBid.id]?.length > 0 && <div style={{ marginTop: 16 }}><Files files={bidFiles[myBid.id]} /></div>}
            </section>
          )}

          <section className="sheet">
            <h2>Что нужно</h2>
            <p className="pre">{t.description}</p>
            <dl className="facts">
              <dt>Категория</dt><dd>{t.category}</dd>
              <dt>Место поставки</dt><dd>{t.delivery_place}</dd>
              <dt>Оплата</dt><dd>{t.payment_terms}</dd>
              {t.budget !== null && <><dt>Плановый бюджет</dt><dd>{money(t.budget)} <span className="muted">(поставщики не видят)</span></dd></>}
              <dt>Критерии оценки</dt><dd>цена {t.weight_price} %, срок поставки {t.weight_delivery} %, гарантия {t.weight_warranty} %</dd>
              {files.length > 0 && <><dt>Документы</dt><dd><Files files={files} /></dd></>}
            </dl>
          </section>

          <section className="sheet">
            <h2>Позиции</h2>
            <table className="table"><thead><tr><th>Наименование</th><th className="r">Количество</th></tr></thead>
              <tbody>{items.map((i) => <tr key={i.id}><td>{i.name}</td><td className="r">{num(i.quantity)} {i.unit}</td></tr>)}</tbody></table>
          </section>

          {t.phase !== 'draft' && (
            <section className="sheet">
              <h2>Вопросы и ответы</h2>
              {questions.length ? (
                <ul className="qa">{questions.map((q) => (
                  <li key={q.id}><p className="pre"><b>{q.question}</b></p><p className="muted">{q.mine && supplier ? 'Ваш вопрос, ' : ''}{dateTime(q.created_at)}</p>
                    {q.answer ? <p className="a pre">{q.answer}</p> : owner && live
                      ? <ActionForm action={act.answer.bind(null, q.id)} submit="Ответить всем" kind="secondary"><Reason label="Ответ" name="answer" /></ActionForm>
                      : <p className="muted">Ответа пока нет</p>}</li>))}</ul>
              ) : <p className="muted" style={{ marginBottom: supplier && live ? 16 : 0 }}>Вопросов пока нет.</p>}
              {supplier && live && user.company_status === 'approved' &&
                <ActionForm action={act.ask.bind(null, t.id)} submit="Задать вопрос" kind="secondary" reset><Reason label="Ваш вопрос" name="question" /><p className="muted">Вопрос и ответ увидят все участники. Название вашей компании не показывается.</p></ActionForm>}
            </section>
          )}

          {audit.length > 0 && <section className="sheet"><details><summary>Журнал действий ({audit.length})</summary>
            <ul className="log" style={{ marginTop: 16 }}>{audit.map((a) => <li key={a.id}><span className="muted">{dateTime(a.created_at)}</span><span>{a.action}{a.full_name && <span className="muted">, {a.full_name}</span>}{a.details && <><br /><span className="muted">{a.details}</span></>}</span></li>)}</ul></details></section>}
        </div>

        <aside className="sheet">
          <div className="stackv">
            {live && <div><p className="muted">До конца приёма</p><p className="deadline">{timeLeft(t.deadline)}</p><p className="muted">{dateTime(t.deadline)}</p></div>}

            {t.phase === 'draft' && <><h2>Черновик</h2><p>Приём предложений до {dateTime(t.deadline)}. После публикации условия менять нельзя, можно только продлить срок.</p>
              <ActionForm action={act.publish.bind(null, t.id)} submit="Опубликовать" /><Link href={`/tenders/${t.id}/edit`}>Изменить черновик</Link></>}

            {supplier && live && (user.company_status === 'approved'
              ? <Link className="btn primary" href={`/tenders/${t.id}/bid`}>{myBid?.status === 'submitted' ? 'Изменить предложение' : 'Подать предложение'}</Link>
              : <p>Подавать предложения можно после допуска компании администратором.</p>)}
            {supplier && (t.phase === 'evaluation' || t.phase === 'approval') && <><h2>Приём окончен</h2><p>Компания сравнивает предложения. Когда выберут победителя, вы получите уведомление.</p></>}

            {!supplier && t.phase === 'evaluation' && <><h2>Оценка</h2><p>{owner ? (valid ? 'Сравните предложения и выберите победителя. Выбор утверждает руководитель закупок.' : 'Действующих предложений нет, выбирать не из чего.') : 'Закупщик сравнивает предложения.'}</p></>}

            {!supplier && t.phase === 'approval' && winner && <>
              <h2>Утверждение</h2>
              <div><p>{winner.company_name}</p><p className="deadline">{money(winner.total)}</p><p className="muted">{winner.score!.rank}-е место по баллам, {winner.total <= t.budget! ? `ниже бюджета на ${money(t.budget! - winner.total)}` : `выше бюджета на ${money(winner.total - t.budget!)}`}</p></div>
              {t.award_reason && <p><span className="muted">Обоснование:</span> {t.award_reason}</p>}
              {user.role === 'approver' ? <ActionForm action={act.decide.bind(null, t.id, true)} submit="Утвердить победителя"><p className="muted">Все участники получат уведомление об итогах.</p></ActionForm>
                : <p className="muted">Решение принимает руководитель закупок.</p>}</>}

            {t.phase === 'awarded' && winner && <><h2>Победитель выбран</h2><div><p>{winner.company_name}</p><p className="deadline">{money(winner.total)}</p>
              {winner.total <= t.budget! && <p className="muted">Экономия к бюджету {money(t.budget! - winner.total)}</p>}</div>
              <Link className="btn secondary" href={`/tenders/${t.id}/protocol`}>Открыть протокол</Link></>}
            {supplier && t.phase === 'awarded' && <><h2>Итоги подведены</h2><p>{t.finished_at && dateTime(t.finished_at)}</p></>}
            {(t.phase === 'failed' || t.phase === 'cancelled') && <><h2>Тендер закрыт</h2><p>{t.finished_at && dateTime(t.finished_at)}</p></>}
          </div>

          {supplier && live && myBid?.status === 'submitted' && <More title="Отозвать предложение"><ActionForm action={act.withdraw.bind(null, t.id)} submit="Отозвать" kind="danger"><p>Предложение выйдет из тендера. До конца приёма его можно подать снова.</p></ActionForm></More>}
          {user.role === 'approver' && t.phase === 'approval' && <More title="Вернуть на оценку"><ActionForm action={act.decide.bind(null, t.id, false)} submit="Вернуть закупщику" kind="danger"><Reason label="Что исправить" name="note" /></ActionForm></More>}
          {owner && live && <>
            <More title="Продлить срок"><ActionForm action={act.extend.bind(null, t.id)} submit="Продлить" kind="secondary"><label>Новый срок<input type="datetime-local" name="deadline" defaultValue={toLocalInput(t.deadline)} required /></label></ActionForm></More>
            {process.env.DEMO_MODE === 'true' && <More title="Завершить приём сейчас (демо)"><ActionForm action={act.closeEarly.bind(null, t.id)} submit="Завершить приём" kind="secondary"><p>Только для показа, чтобы не ждать срока. В рабочем режиме этой кнопки нет.</p></ActionForm></More>}
          </>}
          {owner && t.phase === 'evaluation' && <More title="Признать несостоявшимся"><ActionForm action={act.closeTender.bind(null, t.id, 'failed')} submit="Признать несостоявшимся" kind="danger"><Reason label="Причина, её увидят участники" /></ActionForm></More>}
          {owner && (live || t.phase === 'evaluation') && <More title="Отменить тендер"><ActionForm action={act.closeTender.bind(null, t.id, 'cancelled')} submit="Отменить тендер" kind="danger"><Reason label="Причина, её увидят участники" /></ActionForm></More>}
        </aside>
      </div>
    </main>
  );
}
