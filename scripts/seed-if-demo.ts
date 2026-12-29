/** Для Vercel: там нет команды запуска контейнера, поэтому данные добавляются при сборке. */
if (process.env.SEED_DEMO === 'true') await import('./seed.ts');
else console.log('SEED_DEMO не равно true, демо-данные не добавляются.');

export {};
