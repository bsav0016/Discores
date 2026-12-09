const mockModule = { start: jest.fn(), chooseWatch: jest.fn(), handleUrl: jest.fn(), send: jest.fn(), addListener: jest.fn() };
let mockPresent = true;
jest.mock('../../modules/garmin-ciq', () => ({ __esModule: true, get default() { return mockPresent ? mockModule : null; } }));
jest.mock('react-native', () => ({ Linking: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) } }));

import { asGarminReturn, chooseWatch, sendToWatch, startWatchLink, watchLinkAvailable } from './garminLink';

const ROUND = '3f2b8c1e-5d4a-4e6b-9a7c-0123456789ab';

beforeEach(() => {
  mockPresent = true;
  jest.clearAllMocks();
  mockModule.addListener.mockImplementation(() => ({ remove: jest.fn() }));
});

describe('without the native module (Android, Expo Go, older builds)', () => {
  beforeEach(() => { mockPresent = false; });
  it('does nothing and says so', async () => {
    expect(watchLinkAvailable()).toBe(false);
    expect(chooseWatch()).toBe(false);
    expect(await sendToWatch({ a: 1 })).toBe('unavailable');
    expect(() => startWatchLink(jest.fn())()).not.toThrow();
  });
});

describe('with the native module', () => {
  it('passes only well-formed watch messages on, checked by the same rules as the contract', () => {
    const onMessage = jest.fn();
    startWatchLink(onMessage);
    const handler = mockModule.addListener.mock.calls.find((c) => c[0] === 'onMessage')[1];
    handler({ message: { v: 1, t: 'finish', r: ROUND, at: Math.floor(Date.now() / 1000) } });
    handler({ message: { v: 1, t: 'finish', r: 'bad', at: 1 } });
    handler({ message: 'junk' });
    handler(undefined);
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it('turns a failed send into a result instead of throwing', async () => {
    mockModule.send.mockRejectedValueOnce(new Error('x'));
    expect(await sendToWatch({})).toBe('failed');
    mockModule.send.mockResolvedValueOnce('sent');
    expect(await sendToWatch({})).toBe('sent');
  });

  it('starts the Garmin library only when the link is first used, and only once, with our scheme', () => {
    const remove = jest.fn();
    mockModule.addListener.mockImplementation(() => ({ remove }));
    // a fresh copy of the module, since earlier tests have already started the link in this one
    let fresh: typeof import('./garminLink') = undefined as never;
    jest.isolateModules(() => { fresh = require('./garminLink'); });
    expect(mockModule.start).not.toHaveBeenCalled();   // importing and checking availability start nothing
    fresh.watchLinkAvailable();
    expect(mockModule.start).not.toHaveBeenCalled();
    const stop = fresh.startWatchLink(jest.fn());
    fresh.ensureLink();
    fresh.startWatchLink(jest.fn())();
    expect(mockModule.start).toHaveBeenCalledTimes(1);
    expect(mockModule.start).toHaveBeenCalledWith('discores-ciq');
    stop();
    expect(remove).toHaveBeenCalledTimes(4);
  });
});

describe('the return link from Garmin Connect', () => {
  it('is given our scheme, whichever scheme it arrived with, and other links are left alone', () => {
    const query = '?ciqApp=Connect&d0ID=1&d0Model=v%C3%ADvoactive%204S';
    expect(asGarminReturn(`discores:///device-select-resp${query}`)).toBe(`discores-ciq://device-select-resp${query}`);
    expect(asGarminReturn(`discores-ciq://device-select-resp${query}`)).toBe(`discores-ciq://device-select-resp${query}`);
    expect(asGarminReturn('discores://friend/ABC123')).toBe('discores://friend/ABC123');
  });
});
