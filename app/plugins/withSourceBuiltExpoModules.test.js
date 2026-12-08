jest.mock('expo/config-plugins', () => ({
  withPodfileProperties: (config, action) => {
    action({ ...config, modResults: config.__props });
    return config;
  },
}));
const withSourceBuiltExpoModules = require('./withSourceBuiltExpoModules');

describe('withSourceBuiltExpoModules', () => {
  test('turns prebuilt Expo packages off, and keeps the other Podfile properties', () => {
    const cfg = { __props: { 'expo.jsEngine': 'hermes' } };
    withSourceBuiltExpoModules(cfg);
    expect(cfg.__props.EXPO_USE_PRECOMPILED_MODULES).toBe('false');
    expect(cfg.__props['expo.jsEngine']).toBe('hermes');
  });

  test('wins over an earlier setting', () => {
    const cfg = { __props: { EXPO_USE_PRECOMPILED_MODULES: 'true' } };
    withSourceBuiltExpoModules(cfg);
    expect(cfg.__props.EXPO_USE_PRECOMPILED_MODULES).toBe('false');
  });
});
