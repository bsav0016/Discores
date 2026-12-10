const mockNative = { isSupported: jest.fn(() => true), activate: jest.fn(), updateContext: jest.fn() };
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: () => mockNative,
  EventEmitter: class { addListener() { return { remove() {} }; } },
}));

import { activate, send } from './index';

describe('a phone with no Apple Watch paired', () => {
  it('does not let the native "Device is not paired" error escape from sending', () => {
    mockNative.updateContext.mockImplementation(() => { throw new Error('Device is not paired.'); });
    expect(() => send({ v: 1 })).not.toThrow();
  });

  it('does not let a failed activation escape', () => {
    mockNative.activate.mockImplementation(() => { throw new Error('no session'); });
    expect(() => activate()).not.toThrow();
  });
});
