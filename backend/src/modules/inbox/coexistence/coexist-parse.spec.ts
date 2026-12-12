import { historyStatus, isCoexistField, parseCoexistChange } from './coexist-parse';

const meta = { display_phone_number: '15550001111', phone_number_id: 'PN1' };

describe('coexist-parse', () => {
  it('ignores other fields', () => {
    expect(isCoexistField('messages')).toBe(false);
    expect(parseCoexistChange({ field: 'messages', value: { metadata: meta } })).toBeNull();
  });

  it('parses a text echo sent from the phone app', () => {
    const ev = parseCoexistChange({
      field: 'smb_message_echoes',
      value: {
        messaging_product: 'whatsapp',
        metadata: meta,
        contacts: [{ wa_id: '923001234567', profile: { name: 'Ali' } }],
        message_echoes: [
          { from: '15550001111', to: '923001234567', id: 'wamid.E1', timestamp: '1765500000', type: 'text', text: { body: 'Hi from phone' } },
          { from: '15550001111', to: '923001234567', id: 'wamid.R', timestamp: '1765500001', type: 'reaction', reaction: { emoji: '👍' } },
        ],
      },
    })!;
    expect(ev.phoneNumberId).toBe('PN1');
    expect(ev.messages).toHaveLength(1);
    expect(ev.messages[0]).toMatchObject({
      id: 'wamid.E1',
      customer: '923001234567',
      direction: 'outbound',
      kind: 'text',
      text: 'Hi from phone',
      at: 1765500000000,
    });
    expect(ev.names.get('923001234567')).toBe('Ali');
  });

  it('parses an image echo with caption', () => {
    const ev = parseCoexistChange({
      field: 'smb_message_echoes',
      value: {
        metadata: meta,
        message_echoes: [{ to: '+92 300 1234567', id: 'wamid.I', timestamp: 1765500000, type: 'image', image: { id: 'MID', caption: 'look' } }],
      },
    })!;
    expect(ev.messages[0]).toMatchObject({ customer: '923001234567', kind: 'image', mediaId: 'MID', text: 'look' });
  });

  it('parses history threads with direction + status, and progress', () => {
    const ev = parseCoexistChange({
      field: 'history',
      value: {
        metadata: meta,
        history: [
          {
            metadata: { phase: 0, chunk_order: 1, progress: 55 },
            threads: [
              {
                id: '923001234567',
                context: { wa_id: '923001234567', username: 'Sara' },
                messages: [
                  { from: '923001234567', id: 'h1', timestamp: '1760000000', type: 'text', text: { body: 'price?' }, history_context: { status: 'READ' } },
                  { from: '15550001111', id: 'h2', timestamp: '1760000100', type: 'text', text: { body: 'Rs 999' }, history_context: { status: 'delivered' } },
                  { from: '923001234567', id: 'h3', timestamp: '1760000200', type: 'media_placeholder' },
                ],
              },
            ],
          },
        ],
      },
    })!;
    expect(ev.progress).toBe(55);
    expect(ev.messages.map((m) => [m.id, m.direction, m.status])).toEqual([
      ['h1', 'inbound', 'read'],
      ['h2', 'outbound', 'delivered'],
      ['h3', 'inbound', null],
    ]);
    expect(ev.messages[2].text).toContain('Media');
    expect(ev.names.get('923001234567')).toBe('Sara');
  });

  it('flags a declined history share', () => {
    const ev = parseCoexistChange({
      field: 'history',
      value: { metadata: meta, history: [{ errors: [{ code: 2593109, title: 'declined' }] }] },
    })!;
    expect(ev.declined).toBe(true);
    expect(ev.messages).toHaveLength(0);
  });

  it('parses contact sync add/remove', () => {
    const ev = parseCoexistChange({
      field: 'smb_app_state_sync',
      value: {
        metadata: meta,
        state_sync: [
          { type: 'contact', contact: { full_name: 'Bilal Khan', phone_number: '923331112222' }, action: 'add' },
          { type: 'contact', contact: { first_name: 'Old', phone_number: '923339998888' }, action: 'remove' },
          { type: 'contact', contact: { full_name: 'No phone' }, action: 'add' },
        ],
      },
    })!;
    expect(ev.contacts).toEqual([
      { phone: '923331112222', name: 'Bilal Khan', action: 'add' },
      { phone: '923339998888', name: 'Old', action: 'remove' },
    ]);
  });

  it('maps history status', () => {
    expect(historyStatus('read')).toBe('read');
    expect(historyStatus('played')).toBe('read');
    expect(historyStatus('delivered')).toBe('delivered');
    expect(historyStatus('error')).toBe('failed');
    expect(historyStatus(null)).toBe('sent');
  });
});
