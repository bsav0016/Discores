require 'json'
package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'DiscoresWatchLink'
  s.version        = package['version']
  s.summary        = 'Sends the current round to the Apple Watch app and relays its scores back'
  s.homepage       = 'https://github.com/bsav0016/Discores'
  s.license        = { :type => 'MIT' }
  s.author         = 'Discores'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  # Not named WatchConnectivity: a pod with that name hides Apple's own WatchConnectivity framework from `import WatchConnectivity`
  # in the Swift file ("cannot find type 'WCSession' in scope"). The JavaScript name is set in the module itself and is unchanged.
  # Without this file CocoaPods never builds the module, and the app crashed on the round screen with
  # "Cannot find native module 'WatchConnectivity'". (Found with the Mac simulator flow, .github/workflows/ios-sim-flow.yml.)
  s.source_files   = '*.{h,m,swift}'
end
