import { describePosition, parsePinMessage, pinPickerUrl } from './coursePosition';
import { SITE_URL } from './share';

describe('pinPickerUrl', () => {
  it('starts a search from the name and area', () => {
    expect(pinPickerUrl({ name: ' Jacobson Park DGC ', area: 'Lexington, KY' })).toBe(
      `${SITE_URL}courses/pin.html?q=Jacobson%20Park%20DGC%20Lexington%2C%20KY`,
    );
  });

  it('starts from a spot already chosen, so it can be adjusted', () => {
    expect(pinPickerUrl({ name: 'Oak', area: '', position: { lat: 38.04, lng: -84.5 } })).toBe(`${SITE_URL}courses/pin.html?lat=38.04&lng=-84.5&q=Oak`);
  });

  it('has no query for nothing, and ignores an impossible spot', () => {
    expect(pinPickerUrl({ name: '', area: '' })).toBe(`${SITE_URL}courses/pin.html`);
    expect(pinPickerUrl({ name: '', area: '', position: { lat: 95, lng: 0 } })).toBe(`${SITE_URL}courses/pin.html`);
  });
});

describe('parsePinMessage', () => {
  it('reads a chosen spot', () => {
    expect(parsePinMessage('{"lat":37.9871,"lng":-84.4312}')).toEqual({ kind: 'pick', position: { lat: 37.9871, lng: -84.4312 } });
  });

  it('reads a request for the location permission', () => {
    expect(parsePinMessage('{"type":"gps"}')).toEqual({ kind: 'gps' });
  });

  it('refuses anything else', () => {
    expect(parsePinMessage('nope')).toBeNull();
    expect(parsePinMessage('{"lat":"1","lng":"2"}')).toBeNull();
    expect(parsePinMessage('{"lat":91,"lng":0}')).toBeNull();
    expect(parsePinMessage('{"lat":0,"lng":181}')).toBeNull();
    expect(parsePinMessage('null')).toBeNull();
    expect(parsePinMessage(42)).toBeNull();
    expect(parsePinMessage('x'.repeat(600))).toBeNull();
  });
});

describe('describePosition', () => {
  it('shows five decimals', () => {
    expect(describePosition({ lat: 38.040612, lng: -84.503712 })).toBe('38.04061, -84.50371');
  });
});
