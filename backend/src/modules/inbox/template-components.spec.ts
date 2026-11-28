import { buildHeaderBody, templateNeeds } from './template-components';

const content = (components: unknown[]) => ({ components });

describe('templateNeeds', () => {
  it('reads body + text header placeholders', () => {
    const n = templateNeeds(
      content([
        { type: 'HEADER', format: 'TEXT', text: 'Hi {{1}}' },
        { type: 'BODY', text: 'Order {{1}} ships {{2}}' },
      ]),
    );
    expect(n).toMatchObject({ bodyCount: 2, headerFormat: 'TEXT', headerTextCount: 1 });
  });
  it('reads a media header example', () => {
    const n = templateNeeds(
      content([{ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['https://x.example/a.jpg'] } }]),
    );
    expect(n.headerFormat).toBe('IMAGE');
    expect(n.headerExample).toBe('https://x.example/a.jpg');
  });
});

describe('buildHeaderBody', () => {
  it('builds an image header with the given link', () => {
    const r = buildHeaderBody(content([{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hi {{1}}' }]), {
      variables: { '1': 'Ali' },
      headerMediaUrl: 'https://cdn.example/p.jpg',
    });
    expect(r.missing).toEqual([]);
    expect(r.components[0]).toEqual({
      type: 'header',
      parameters: [{ type: 'image', image: { link: 'https://cdn.example/p.jpg' } }],
    });
    expect(r.components[1]).toEqual({ type: 'body', parameters: [{ type: 'text', text: 'Ali' }] });
  });
  it('falls back to the example image', () => {
    const r = buildHeaderBody(
      content([{ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['https://x.example/a.jpg'] } }]),
      { variables: {} },
    );
    expect(r.missing).toEqual([]);
  });
  it('reports missing values', () => {
    const r = buildHeaderBody(content([{ type: 'BODY', text: '{{1}} and {{2}}' }]), { variables: { '1': 'x' } });
    expect(r.missing).toEqual(['body {{2}}']);
  });
  it('sends body values in placeholder order, ignoring extras', () => {
    const r = buildHeaderBody(content([{ type: 'BODY', text: '{{1}} {{2}}' }]), {
      variables: { '2': 'b', '1': 'a', '3': 'extra' },
    });
    expect(r.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] },
    ]);
  });
  it('keeps legacy templates without stored text working', () => {
    const r = buildHeaderBody(content([]), { variables: { '1': 'a' } });
    expect(r.components).toEqual([{ type: 'body', parameters: [{ type: 'text', text: 'a' }] }]);
  });
});
