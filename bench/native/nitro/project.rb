require "xcodeproj"

project = Xcodeproj::Project.open("ReactNitro.xcodeproj")
app = project.targets.find { |target| target.name == "ReactNitro" }
tests = project.new_target(:unit_test_bundle, "ReplyTests", :ios, "17.0")
tests.add_dependency(app)
tests.add_file_references([project.new_file("ReplyTests.swift")])
tests.build_configurations.each do |config|
  config.build_settings.update(
    "GENERATE_INFOPLIST_FILE" => "YES",
    "PRODUCT_NAME" => "$(TARGET_NAME)",
    "SWIFT_VERSION" => "5.0",
    "PRODUCT_BUNDLE_IDENTIFIER" => "dev.galley.ReplyTests",
    "TEST_HOST" => "$(BUILT_PRODUCTS_DIR)/ReactNitro.app/ReactNitro",
    "BUNDLE_LOADER" => "$(TEST_HOST)"
  )
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(app, tests, launch_target: true)
scheme.test_action.build_configuration = "Release"
scheme.save_as(project.path, "ReplyTests", true)
