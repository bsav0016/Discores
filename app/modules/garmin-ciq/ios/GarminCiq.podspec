require 'json'
package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'GarminCiq'
  s.version        = package['version']
  s.summary        = 'Talks to the Discores watch app through the Garmin Connect IQ Mobile SDK'
  s.homepage       = 'https://github.com/bsav0016/Discores'
  s.license        = { :type => 'MIT' }
  s.author         = 'Discores'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  # Only the files that sit directly in this folder. A recursive pattern (**) also picked up the headers INSIDE Garmin's library in
  # Frameworks/, which made the build fail with "'ConnectIQ.h' file not found / could not build module 'GarminCiq'".
  s.source_files   = '*.{h,m,swift}'
  s.exclude_files  = 'Frameworks/**/*'
  # Garmin's library is a DYNAMIC framework, so it must be copied into the app. Declaring it here makes CocoaPods do that
  # (React Native's spm_dependency links it but never embeds it, which crashed the first TestFlight build at launch with
  # "Library not loaded: @rpath/ConnectIQ.framework/ConnectIQ"). Garmin's licence does not let us keep a copy in this repo, so
  # plugins/withGarminFramework.js fetches it into Frameworks/ when the iOS project is generated.
  s.vendored_frameworks = 'Frameworks/ConnectIQ.xcframework'
  # CocoaPods puts every OTHER pod's vendored framework on this pod's search path, but not its own, so `import ConnectIQ` in the
  # Swift file failed with "Unable to resolve module dependency: 'ConnectIQ'". Point at the right slice of the library for a
  # device or for the simulator. (Found with the Mac build check, .github/workflows/ios-build-check.yml.)
  s.pod_target_xcconfig = {
    'FRAMEWORK_SEARCH_PATHS[sdk=iphoneos*]' => '$(inherited) "${PODS_TARGET_SRCROOT}/Frameworks/ConnectIQ.xcframework/ios-arm64"',
    'FRAMEWORK_SEARCH_PATHS[sdk=iphonesimulator*]' => '$(inherited) "${PODS_TARGET_SRCROOT}/Frameworks/ConnectIQ.xcframework/ios-arm64_x86_64-simulator"',
  }
  # Garmin's documentation asks for this linker flag in the app that uses the library (it has Objective-C categories).
  #
  # The app itself imports this pod (through the generated ExpoModulesProvider), and this pod's Swift interface names ConnectIQ,
  # so the app needs the same search path. ${PODS_ROOT} is app/ios/Pods, so ../../ is the app folder.
  s.user_target_xcconfig = {
    'OTHER_LDFLAGS' => '$(inherited) -ObjC',
    'FRAMEWORK_SEARCH_PATHS[sdk=iphoneos*]' => '$(inherited) "${PODS_ROOT}/../../modules/garmin-ciq/ios/Frameworks/ConnectIQ.xcframework/ios-arm64"',
    'FRAMEWORK_SEARCH_PATHS[sdk=iphonesimulator*]' => '$(inherited) "${PODS_ROOT}/../../modules/garmin-ciq/ios/Frameworks/ConnectIQ.xcframework/ios-arm64_x86_64-simulator"',
  }
end
