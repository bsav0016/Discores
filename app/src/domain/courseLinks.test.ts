import { courseMapLinks, totalPar } from './courseLinks';

describe('courseMapLinks', () => {
  it('searches by name and area, adding "disc golf" when the name does not say it', () => {
    const l = courseMapLinks('Jacobson Park', 'Lexington, KY');
    expect(l.google).toBe('https://www.google.com/maps/search/?api=1&query=Jacobson%20Park%20disc%20golf%20Lexington%2C%20KY');
    expect(l.apple).toBe('https://maps.apple.com/?q=Jacobson%20Park%20disc%20golf%20Lexington%2C%20KY');
  });

  it('does not repeat disc golf when the name already says it', () => {
    expect(courseMapLinks('Maple Hill Disc Golf Course', 'Raleigh, NC').google).not.toContain('disc%20golf%20Raleigh');
    expect(courseMapLinks('Oak DGC', null).google).toBe('https://www.google.com/maps/search/?api=1&query=Oak%20DGC');
    expect(courseMapLinks('Pine Frolf', 'Reno, NV').apple).toBe('https://maps.apple.com/?q=Pine%20Frolf%20Reno%2C%20NV');
  });

  it('encodes odd characters', () => {
    expect(courseMapLinks('A&B "Park"', null).google).toContain('A%26B%20%22Park%22');
  });
});

describe('totalPar', () => {
  it('adds the pars', () => {
    expect(totalPar([3, 4, 3, 5])).toBe(15);
    expect(totalPar([])).toBe(0);
  });
});
