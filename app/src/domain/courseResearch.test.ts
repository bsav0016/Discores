import { offerResearchedPars, shapeResearch } from './courseResearch';

const rows = [
  { kind: 'website', url: 'https://town.example/disc-golf' },
  { kind: 'map', url: 'https://town.example/map.pdf' },
  { kind: 'pars', pars: [3, 3, 4], source_urls: ['https://www.town.example/card', 'https://town.example/other', 'https://metrix.example/c/1'] },
];

describe('shapeResearch', () => {
  it('keeps the website, the map and the pars with the sites they came from', () => {
    const r = shapeResearch(rows)!;
    expect(r.website).toBe('https://town.example/disc-golf');
    expect(r.map).toBe('https://town.example/map.pdf');
    expect(r.pars).toEqual([3, 3, 4]);
    expect(r.parsSources).toEqual(['town.example', 'metrix.example']);
  });

  it('drops links that are not https, and pars that are not usable', () => {
    expect(shapeResearch([{ kind: 'website', url: 'http://town.example/' }])).toBeNull();
    expect(shapeResearch([{ kind: 'website', url: 'javascript:alert(1)' }])).toBeNull();
    expect(shapeResearch([{ kind: 'pars', pars: [3, 9, 3], source_urls: [] }])).toBeNull();
    expect(shapeResearch([{ kind: 'pars', pars: [], source_urls: [] }])).toBeNull();
    expect(shapeResearch([{ kind: 'map', url: 'https://a.example/x' }, { kind: 'website', url: 'ftp://a' }])!.website).toBeNull();
  });

  it('gives null for nothing, and copes with odd input', () => {
    expect(shapeResearch([])).toBeNull();
    expect(shapeResearch(null)).toBeNull();
    expect(shapeResearch([null, 5, { kind: 'x' }])).toBeNull();
  });
});

describe('offerResearchedPars', () => {
  const r = shapeResearch(rows);
  it('offers researched pars only while players have not confirmed the course pars', () => {
    expect(offerResearchedPars(r, false)).toEqual([3, 3, 4]);
    expect(offerResearchedPars(r, true)).toBeNull();
    expect(offerResearchedPars(null, false)).toBeNull();
    expect(offerResearchedPars(shapeResearch([{ kind: 'website', url: 'https://a.example/' }]), false)).toBeNull();
  });
});
