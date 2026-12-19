import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_POMODORO_PREFERENCES,
  formatPomodoroTime,
  nextPomodoroModeAfterCompletion,
  normalizePomodoroPreferences,
  parsePomodoroPreferences,
  pomodoroModeDurationMs
} from '../src/pomodoro';
import { parseWorkspaceSettings } from '../src/settings';

test('parsePomodoroPreferences mantém o padrão em campos ausentes ou inválidos', () => {
  const partial = parsePomodoroPreferences({ focusMinutes: 50, longBreakEvery: 3 });
  assert.deepEqual(partial.preferences, {
    ...DEFAULT_POMODORO_PREFERENCES,
    focusMinutes: 50,
    longBreakEvery: 3
  });
  assert.deepEqual(partial.issues, []);

  const invalid = parsePomodoroPreferences({
    focusMinutes: 0,
    shortBreakMinutes: 8,
    longBreakMinutes: '15',
    longBreakEvery: 3.5
  });
  assert.deepEqual(invalid.preferences, {
    ...DEFAULT_POMODORO_PREFERENCES,
    shortBreakMinutes: 8
  });
  assert.equal(invalid.issues.length, 3);

  const notObject = parsePomodoroPreferences('25/5/15');
  assert.deepEqual(notObject.preferences, DEFAULT_POMODORO_PREFERENCES);
  assert.equal(notObject.issues.length, 1);
});

test('normalizePomodoroPreferences exige todos os campos dentro dos limites', () => {
  assert.deepEqual(
    normalizePomodoroPreferences({
      focusMinutes: 40,
      shortBreakMinutes: 10,
      longBreakMinutes: 20,
      longBreakEvery: 3
    }),
    { focusMinutes: 40, shortBreakMinutes: 10, longBreakMinutes: 20, longBreakEvery: 3 }
  );
  assert.equal(
    normalizePomodoroPreferences({
      focusMinutes: 40,
      shortBreakMinutes: 10,
      longBreakMinutes: 20
    }),
    null
  );
  assert.equal(
    normalizePomodoroPreferences({
      focusMinutes: 181,
      shortBreakMinutes: 10,
      longBreakMinutes: 20,
      longBreakEvery: 3
    }),
    null
  );
});

test('settings sem Pomodoro continuam válidos e recebem as durações padrão', () => {
  const legacy = parseWorkspaceSettings({ version: 1, theme: 'dark', activeProject: null });
  assert.deepEqual(legacy.settings.pomodoro, DEFAULT_POMODORO_PREFERENCES);
  assert.deepEqual(legacy.issues, []);

  const custom = parseWorkspaceSettings({
    version: 1,
    theme: 'blue',
    activeProject: 'estudos',
    pomodoro: {
      focusMinutes: 45,
      shortBreakMinutes: 10,
      longBreakMinutes: 25,
      longBreakEvery: 3
    }
  });
  assert.deepEqual(custom.settings.pomodoro, {
    focusMinutes: 45,
    shortBreakMinutes: 10,
    longBreakMinutes: 25,
    longBreakEvery: 3
  });
  assert.deepEqual(custom.issues, []);

  const broken = parseWorkspaceSettings({
    version: 1,
    theme: 'dark',
    activeProject: null,
    pomodoro: { focusMinutes: -5 }
  });
  assert.deepEqual(broken.settings.pomodoro, DEFAULT_POMODORO_PREFERENCES);
  assert.equal(broken.issues.length, 1);
});

test('regras de ciclo alternam foco, pausa curta e pausa longa', () => {
  assert.equal(nextPomodoroModeAfterCompletion('focus', 1, 4), 'shortBreak');
  assert.equal(nextPomodoroModeAfterCompletion('focus', 3, 4), 'shortBreak');
  assert.equal(nextPomodoroModeAfterCompletion('focus', 4, 4), 'longBreak');
  assert.equal(nextPomodoroModeAfterCompletion('focus', 8, 4), 'longBreak');
  assert.equal(nextPomodoroModeAfterCompletion('shortBreak', 4, 4), 'focus');
  assert.equal(nextPomodoroModeAfterCompletion('longBreak', 4, 4), 'focus');
});

test('durações, formatação e arredondamento do relógio', () => {
  const preferences = {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    longBreakEvery: 4
  };
  assert.equal(pomodoroModeDurationMs(preferences, 'focus'), 25 * 60_000);
  assert.equal(pomodoroModeDurationMs(preferences, 'shortBreak'), 5 * 60_000);
  assert.equal(pomodoroModeDurationMs(preferences, 'longBreak'), 15 * 60_000);

  assert.equal(formatPomodoroTime(25 * 60_000), '25:00');
  assert.equal(formatPomodoroTime(25 * 60_000 - 200), '25:00');
  assert.equal(formatPomodoroTime(24 * 60_000 + 1_000), '24:01');
  assert.equal(formatPomodoroTime(1), '00:01');
  assert.equal(formatPomodoroTime(0), '00:00');
  assert.equal(formatPomodoroTime(-50), '00:00');
  assert.equal(formatPomodoroTime(Number.NaN), '00:00');
});
