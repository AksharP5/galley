require "xcodeproj"

project = Xcodeproj::Project.open("T3Code.xcodeproj")
app = project.targets.find { |target| target.name == "T3Code" }
tests = project.new_target(:unit_test_bundle, "GalleyNative", :ios, "18.0")
tests.add_dependency(app)
tests.add_file_references([project.new_file("ThreadTests.swift")])
tests.build_configurations.each do |config|
  config.build_settings.update(
    "GENERATE_INFOPLIST_FILE" => "YES",
    "SWIFT_VERSION" => "5.0",
    "PRODUCT_BUNDLE_IDENTIFIER" => "dev.galley.ThreadTests",
    "PRODUCT_NAME" => "$(TARGET_NAME)",
    "TEST_HOST" => "$(BUILT_PRODUCTS_DIR)/T3Code.app/T3Code",
    "BUNDLE_LOADER" => "$(TEST_HOST)"
  )
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(app, tests, launch_target: true)
scheme.test_action.build_configuration = "Release"
scheme.save_as(project.path, "GalleyNative", true)
