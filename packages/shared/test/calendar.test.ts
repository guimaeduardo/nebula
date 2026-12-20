import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCalendarDays,
  addCalendarEvent,
  addCalendarMonths,
  addPomodoroSession,
  applyCalendarMutation,
  buildMonthGrid,
  buildWeek,
  calendarDailyNotePath,
  calendarDateFromDailyNotePath,
  calendarDateKey,
  createEmptyCalendarFile,
  deleteCalendarEvent,
  isCalendarDateKey,
  isCalendarTime,
  parseCalendarFile,
  startOfCalendarWeek,
  updateCalendarEvent
} from '../src/calendar';

test('calendar: valida datas civis reais e horários', () => {
  assert.equal(isCalendarDateKey('2024-02-29'), true);
  assert.equal(isCalendarDateKey('2023-02-29'), false);
  assert.equal(isCalendarDateKey('2026-13-01'), false);
  assert.equal(isCalendarDateKey('2026-04-31'), false);
  assert.equal(isCalendarDateKey('2026-4-01'), false);
  assert.equal(isCalendarDateKey('texto'), false);

  assert.equal(isCalendarTime('00:00'), true);
  assert.equal(isCalendarTime('23:59'), true);
  assert.equal(isCalendarTime('24:00'), false);
  assert.equal(isCalendarTime('9:30'), false);
});

test('calendar: aritmética de dias, meses e semana sem desvios de fuso', () => {
  assert.equal(addCalendarDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addCalendarDays('2024-02-29', 1), '2024-03-01');
  assert.equal(addCalendarDays('2025-12-31', 1), '2026-01-01');
  assert.equal(addCalendarDays('2026-03-01', -1), '2026-02-28');

  assert.equal(addCalendarMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addCalendarMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addCalendarMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(addCalendarMonths('2026-03-31', -1), '2026-02-28');

  // 2026-12-19 é sábado; a semana começa na segunda-feira.
  assert.equal(startOfCalendarWeek('2026-12-19'), '2026-12-14');
  assert.equal(startOfCalendarWeek('2026-12-14'), '2026-12-14');
  assert.equal(startOfCalendarWeek('2026-12-20'), '2026-12-14');
  assert.deepEqual(buildWeek('2026-12-19'), [
    '2026-12-14',
    '2026-12-15',
    '2026-12-16',
    '2026-12-17',
    '2026-12-18',
    '2026-12-19',
    '2026-12-20'
  ]);
});

test('calendar: grade mensal tem 6 semanas e inclui dias adjacentes', () => {
  const grid = buildMonthGrid('2026-12-10');
  assert.equal(grid.length, 42);
  assert.equal(grid[0], '2026-11-30');
  assert.equal(grid[41], '2027-01-10');
  assert.ok(grid.includes('2026-12-31'));
  assert.throws(() => buildMonthGrid('2026-02-30'));
});

test('calendar: converte instante local e caminho de nota diária', () => {
  assert.equal(calendarDateKey(new Date(2026, 11, 19, 23, 30)), '2026-12-19');
  assert.equal(calendarDailyNotePath('2026-12-19'), 'notas/2026-12-19.md');
  assert.equal(calendarDailyNotePath('2026-02-30'), null);
  assert.equal(calendarDateFromDailyNotePath('notas/2026-12-19.md'), '2026-12-19');
  assert.equal(calendarDateFromDailyNotePath('notas/2026-12-19.MD'), '2026-12-19');
  assert.equal(calendarDateFromDailyNotePath('notas/sub/2026-12-19.md'), null);
  assert.equal(calendarDateFromDailyNotePath('notas/minha-nota.md'), null);
});

test('calendar: parse e mutações CRUD de eventos', () => {
  const empty = createEmptyCalendarFile();
  const added = addCalendarEvent(empty, {
    title: '  Reunião   de equipe ',
    date: '2026-12-20',
    time: '14:30',
    notes: '  Levar proposta  '
  });
  assert.ok(added);
  assert.equal(added.event.title, 'Reunião de equipe');
  assert.equal(added.event.notes, 'Levar proposta');
  assert.equal(addCalendarEvent(empty, { title: '  ', date: '2026-12-20' }), null);
  assert.equal(addCalendarEvent(empty, { title: 'X', date: '2026-02-30' }), null);
  assert.equal(addCalendarEvent(empty, { title: 'X', date: '2026-12-20', time: '25:00' }), null);

  const updated = updateCalendarEvent(added.calendar, added.event.id, {
    title: 'Reunião anual',
    time: null,
    notes: ''
  });
  assert.equal(updated.events[0]?.title, 'Reunião anual');
  assert.equal(updated.events[0]?.time, undefined);
  assert.equal(updated.events[0]?.notes, undefined);
  assert.equal(updateCalendarEvent(updated, added.event.id, { date: '2026-02-30' }), updated);

  const removed = deleteCalendarEvent(updated, added.event.id);
  assert.equal(removed.events.length, 0);
  assert.equal(deleteCalendarEvent(removed, added.event.id), removed);

  const parsed = parseCalendarFile({
    version: 1,
    events: [{ id: 'evt-1', title: 'Evento', date: '2026-12-20' }],
    pomodoroSessions: []
  });
  assert.equal(parsed?.events.length, 1);
  assert.equal(parseCalendarFile({ version: 2, events: [], pomodoroSessions: [] }), null);
  assert.equal(parseCalendarFile({ version: 1, events: [] }), null);
});

test('calendar: sessões de foco são normalizadas e adicionadas', () => {
  const empty = createEmptyCalendarFile();
  const added = addPomodoroSession(empty, {
    date: '2026-12-19',
    completedAt: '2026-12-19T18:20:00.000Z',
    durationMinutes: 25,
    task: { kind: 'kanban-card', path: 'boards/tarefas.kanban.json', cardId: 'card-1', label: 'Backup' }
  });
  assert.ok(added);
  assert.equal(added.session.task?.kind, 'kanban-card');
  assert.equal(
    addPomodoroSession(empty, {
      date: '2026-12-19',
      completedAt: 'inválido',
      durationMinutes: 25,
      task: null
    }),
    null
  );

  const parsed = parseCalendarFile({
    version: 1,
    events: [],
    pomodoroSessions: [
      {
        id: 'pomo-1',
        date: '2026-12-19',
        completedAt: '2026-12-19T18:20:00.000Z',
        durationMinutes: 25,
        task: { kind: 'note', path: 'notas/ideia.md', label: 'Ideia' }
      }
    ]
  });
  assert.equal(parsed?.pomodoroSessions[0]?.task?.label, 'Ideia');
});

test('applyCalendarMutation preserva campos desconhecidos e rejeita JSON inválido', () => {
  const raw = JSON.stringify({
    version: 1,
    cor: 'violeta',
    events: [
      {
        id: 'evt-1',
        title: 'Original',
        date: '2026-12-20',
        time: '09:00',
        extra: 'manter'
      }
    ],
    pomodoroSessions: []
  });

  const next = applyCalendarMutation(raw, (calendar) =>
    updateCalendarEvent(calendar, 'evt-1', {
      title: 'Atualizado',
      time: null
    })
  );
  assert.ok(next);
  const parsedRaw = JSON.parse(next) as {
    cor: string;
    events: Record<string, unknown>[];
  };
  assert.equal(parsedRaw.cor, 'violeta');
  assert.equal(parsedRaw.events[0]?.title, 'Atualizado');
  assert.equal(parsedRaw.events[0]?.extra, 'manter');
  assert.equal('time' in (parsedRaw.events[0] ?? {}), false);
  assert.equal(applyCalendarMutation('{ quebrado', (calendar) => calendar), null);
});
