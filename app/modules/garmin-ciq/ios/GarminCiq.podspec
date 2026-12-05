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
  s.source_files   = '**/*.{h,m,swift}'
  # Garmin's licence does not let us keep their framework in this repo, so the build fetches it from Garmin's own package.
  spm_dependency(s, url: 'https://github.com/garmin/connectiq-companion-app-sdk-ios', requirement: { kind: 'upToNextMajorVersion', minimumVersion: '1.8.0' }, products: ['ConnectIQ'])
end
