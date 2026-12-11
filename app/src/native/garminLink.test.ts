const mockModule = { start: jest.fn(), chooseWatch: jest.fn(), handleUrl: jest.fn(), send: jest.fn(), addListener: jest.fn(), status: jest.fn() };
let mockPresent = true;
jest.mock('../../modules/garmin-ciq', () => ({ __esModule: true, get default() { return mockPresent ? mockModule : null; } }));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, Linking: { addEventListener: jest.fn(() => ({ remove: jest.fn() })) } }));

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
    expect(remove).toHaveBeenCalledTimes(6);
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

describe('whether the phone has a watch chosen (the Connect to my watch button)', () => {
  const fresh = () => {
    let link: typeof import('./garminLink') = undefined as never;
    jest.isolateModules(() => { link = require('./garminLink'); });
    return link;
  };

  it('has none on iOS until Garmin Connect has answered', () => {
    expect(fresh().getConnection()).toEqual({ state: 'none', name: null });
  });

  it('knows the watch a build that remembers it restored at start', () => {
    mockModule.status.mockReturnValue({ known: true, name: 'vívoactive 4S', connected: false });
    const link = fresh();
    link.ensureLink();
    expect(link.getConnection()).toEqual({ state: 'known', name: 'vívoactive 4S' });
  });

  it('stays at none when the build remembers no watch, and copes with a build that has no status()', () => {
    mockModule.status.mockReturnValue({ known: false, name: '', connected: false });
    const link = fresh();
    link.ensureLink();
    expect(link.getConnection().state).toBe('none');
    mockModule.status.mockImplementation(() => { throw new Error('no such function'); });
    expect(() => fresh().ensureLink()).not.toThrow();
  });

  it('knows the watch once Garmin Connect has returned it, and tells whoever is listening', () => {
    const link = fresh();
    const seen: string[] = [];
    link.onConnection((c) => seen.push(c.state));
    mockModule.addListener.mockImplementation((event: string, fn: (e: unknown) => void) => {
      if (event === 'onDevice') fn({ name: 'vívoactive 4S' });
      return { remove: jest.fn() };
    });
    link.startWatchLink(jest.fn());
    expect(link.getConnection()).toEqual({ state: 'known', name: 'vívoactive 4S' });
    expect(seen).toEqual(['known']);
  });

  it('goes back to none when a send says there is no watch, and to known when one is sent', async () => {
    const link = fresh();
    mockModule.send.mockResolvedValueOnce('sent');
    await link.sendToWatch({});
    expect(link.getConnection().state).toBe('known');
    mockModule.send.mockResolvedValueOnce('no-watch');
    await link.sendToWatch({});
    expect(link.getConnection().state).toBe('none');
  });
});
