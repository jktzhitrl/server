// swift-tools-version:5.9
import PackageDescription

// KeeperCore: plattformunabhängiger Kern der App (Datenmodell, Trainingslogik,
// Bibliotheken, Speicherung, Export). Enthält bewusst kein SwiftUI/HealthKit,
// damit die Logik auch per `swift test` auf macOS oder Linux geprüft werden kann.
let package = Package(
    name: "KeeperCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "KeeperCore", targets: ["KeeperCore"])
    ],
    targets: [
        .target(name: "KeeperCore"),
        .testTarget(name: "KeeperCoreTests", dependencies: ["KeeperCore"])
    ]
)
