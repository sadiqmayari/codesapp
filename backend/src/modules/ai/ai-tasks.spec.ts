import {
  AI_TASKS,
  parseTaskSetting,
  serializeTaskSetting,
  taskForFeature,
  validateTaskSetting,
} from './ai-tasks';

describe('ai-tasks', () => {
  it('round-trips a setting', () => {
    const raw = serializeTaskSetting({ model: 'claude-sonnet-5-5', effort: 'medium', backup: 'gpt-4o' });
    expect(raw.length).toBeLessThan(255);
    expect(parseTaskSetting(raw)).toEqual({ model: 'claude-sonnet-5-5', effort: 'medium', backup: 'gpt-4o' });
  });

  it('no model = cleared', () => {
    expect(serializeTaskSetting({ model: null, effort: 'low' })).toBe('');
    expect(parseTaskSetting('')).toEqual({ model: null, effort: null, backup: null });
  });

  it('ignores bad JSON and unknown models', () => {
    expect(parseTaskSetting('{oops').model).toBeNull();
    expect(parseTaskSetting('{"m":"gpt-9"}').model).toBeNull();
    expect(parseTaskSetting('{"m":"gpt-4o","b":"gpt-4o"}').backup).toBeNull();
  });

  it('validates provider limits and backups', () => {
    expect(validateTaskSetting('knowledge', { model: 'gpt-4o' })).toHaveLength(1);
    expect(validateTaskSetting('knowledge', { model: 'claude-haiku-5-5' })).toHaveLength(0);
    expect(validateTaskSetting('copilot', { backup: 'gpt-4o' })).toContain('Pick a model before a backup');
    expect(validateTaskSetting('copilot', { model: 'gpt-4o', backup: 'gpt-4o' })).toContain('Backup must be a different model');
    expect(validateTaskSetting('copilot', { model: 'x' })[0]).toMatch(/Unknown model/);
    expect(validateTaskSetting('copilot', { model: 'gpt-4o', effort: 'max' as never })).toHaveLength(1);
  });

  it('maps legacy features to tasks', () => {
    expect(taskForFeature('suggest_reply')).toBe('copilot');
    expect(taskForFeature('summarize')).toBe('summarize');
    expect(taskForFeature('autoreply')).toBe('agent');
    expect(taskForFeature('growth')).toBe('growth_brief');
    expect(taskForFeature('growth_lab')).toBe('growth_lab_draft');
  });

  it('task keys are unique and every sample is filled', () => {
    expect(new Set(AI_TASKS.map((t) => t.key)).size).toBe(AI_TASKS.length);
    for (const t of AI_TASKS) expect(t.sample.system && t.sample.user).toBeTruthy();
  });
});
