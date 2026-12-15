/* eslint-disable @typescript-eslint/no-require-imports */
const migrateEventScope = require('../../scripts/migrate-event-scope');

describe('event scope migration', () => {
  it('renames only legacy scope fields without assigning a category', async () => {
    const events = {
      countDocuments: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 2 }),
    };

    await expect(migrateEventScope(events)).resolves.toEqual({ modifiedCount: 2 });
    expect(events.updateMany).toHaveBeenCalledWith(
      { type: { $in: ['Interno', 'Externo'] }, eventScope: { $exists: false } },
      { $rename: { type: 'eventScope' } },
    );
  });

  it('does not modify records when scope data is invalid or conflicting', async () => {
    const events = {
      countDocuments: jest.fn().mockResolvedValue(1),
      updateMany: jest.fn(),
    };

    await expect(migrateEventScope(events)).rejects.toThrow('1 events');
    expect(events.updateMany).not.toHaveBeenCalled();
  });
});
