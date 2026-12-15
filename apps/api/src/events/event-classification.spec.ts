import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { EventScope, EventType } from '@repo/types';
import { CreateEventDto } from './dto/create-event.dto';

describe('event classification', () => {
  const validEvent = {
    name: 'Congreso',
    summary: 'Evento',
    startDate: '2026-01-01T00:00:00Z',
    location: 'UTEQ',
    eventScope: EventScope.INTERNO,
    eventType: EventType.CONGRESO,
    isPrivate: false,
    acceptsProducts: false,
  };

  it('requires a valid scope and type for new events', async () => {
    expect(await validate(plainToInstance(CreateEventDto, validEvent))).toEqual([]);
    const errors = await validate(
      plainToInstance(CreateEventDto, {
        ...validEvent,
        eventScope: 'Congreso',
        eventType: 'Interno',
      }),
    );
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['eventScope', 'eventType']),
    );
    const missing = await validate(
      plainToInstance(CreateEventDto, { ...validEvent, eventType: undefined }),
    );
    expect(missing.map((error) => error.property)).toContain('eventType');
  });
});
