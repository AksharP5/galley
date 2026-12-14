# A hosted test needs a foreground UIApplication for WebKit frame callbacks.
require "xcodeproj"

project = Xcodeproj::Project.new("GalleyMobile.xcodeproj")
app = project.new_target(:application, "GalleyMobile", :ios, "16.0")
tests = project.new_target(:unit_test_bundle, "ReplyTests", :ios, "16.0")
tests.add_dependency(app)
app.add_file_references([project.new_file("App.swift")])
tests.add_file_references([project.new_file("Tests/ReplyTests.swift")])
tests.resources_build_phase.add_file_reference(project.new_file("Tests/Resources/reply.html"))

[app, tests].each do |target|
  target.build_configurations.each do |config|
    config.build_settings.update(
      "GENERATE_INFOPLIST_FILE" => "YES",
      "SWIFT_VERSION" => "5.0",
      "PRODUCT_BUNDLE_IDENTIFIER" => "dev.galley.#{target.name}",
      "TARGETED_DEVICE_FAMILY" => "1"
    )
  end
end
tests.build_configurations.each do |config|
  config.build_settings["TEST_HOST"] = "$(BUILT_PRODUCTS_DIR)/GalleyMobile.app/GalleyMobile"
  config.build_settings["BUNDLE_LOADER"] = "$(TEST_HOST)"
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(app, tests, launch_target: true)
scheme.save_as(project.path, "GalleyMobile", true)
