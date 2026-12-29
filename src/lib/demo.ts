/** Учётные записи демо-стенда. Создаются только при SEED_DEMO=true, на входе показываются только при DEMO_MODE=true. */
export const DEMO_PASSWORD = 'Konvert-2026';
export const DEMO_ACCOUNTS = [
  { email: 'buyer@konvert.example', label: 'Закупщик', hint: 'создаёт тендеры и оценивает' },
  { email: 'supplier1@konvert.example', label: 'Поставщик «Алатау Снаб»', hint: 'подаёт предложения' },
  { email: 'supplier2@konvert.example', label: 'Поставщик «СкладТехника»', hint: 'второй участник' },
  { email: 'approver@konvert.example', label: 'Руководитель закупок', hint: 'утверждает победителя' },
  { email: 'admin@konvert.example', label: 'Администратор', hint: 'проверяет поставщиков' },
];
