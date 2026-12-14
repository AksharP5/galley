// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "GalleyMobile",
    platforms: [.iOS(.v16)],
    targets: [
        .testTarget(name: "GalleyMobileTests", path: "Tests", resources: [.copy("Resources/reply.html")])
    ]
)
