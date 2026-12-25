const {
  AndroidConfig,
  withAndroidManifest,
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require("@expo/config-plugins");

const OPTIONAL_HARDWARE_FEATURES = [
  "android.hardware.camera",
  "android.hardware.camera.any",
  "android.hardware.camera.front",
  "android.hardware.camera.autofocus",
  "android.hardware.camera.flash",
  "android.hardware.location",
  "android.hardware.location.gps",
  "android.hardware.location.network",
  "android.hardware.telephony",
  "android.hardware.fingerprint",
];

/**
 * Upserts optional <uses-feature android:required="false"/> entries so devices
 * without every sensor (e.g. Wi-Fi tablets, foldables) can still install.
 */
function upsertOptionalUsesFeatures(manifest) {
  if (!Array.isArray(manifest["uses-feature"])) {
    manifest["uses-feature"] = [];
  }

  const features = manifest["uses-feature"];
  for (const featureName of OPTIONAL_HARDWARE_FEATURES) {
    const existing = features.find(
      (item) => item && item.$ && item.$["android:name"] === featureName
    );
    if (existing) {
      existing.$["android:required"] = "false";
    } else {
      features.push({
        $: {
          "android:name": featureName,
          "android:required": "false",
        },
      });
    }
  }
}

/**
 * Ensures <application> and .MainActivity allow multi-window, RTL, and
 * unrestricted orientation across phones, tablets, and foldables (API 24–37+).
 */
function configureApplicationAndMainActivity(androidManifest) {
  const manifest = androidManifest.manifest;
  if (!manifest) return;

  upsertOptionalUsesFeatures(manifest);

  const mainApplication =
    AndroidConfig.Manifest.getMainApplication(androidManifest) ||
    (Array.isArray(manifest.application) ? manifest.application[0] : null);

  if (mainApplication) {
    mainApplication.$ = mainApplication.$ || {};
    mainApplication.$["android:resizeableActivity"] = "true";
    mainApplication.$["android:supportsRtl"] = "true";

    const activities = Array.isArray(mainApplication.activity)
      ? mainApplication.activity
      : [];
    const mainActivity =
      AndroidConfig.Manifest.getMainActivity(androidManifest) ||
      activities.find(
        (activity) =>
          activity && activity.$ && activity.$["android:name"] === ".MainActivity"
      );

    if (mainActivity) {
      mainActivity.$ = mainActivity.$ || {};
      mainActivity.$["android:screenOrientation"] = "unspecified";
      mainActivity.$["android:resizeableActivity"] = "true";
    }
  }
}

/**
 * Injects Windows-safe short CMake staging & object-path limits into android/app/build.gradle
 * so Ninja never hits 260-char MAX_PATH errors under OneDrive/Windows after prebuild --clean.
 */
function configureShortCMakeBuildGradle(contents) {
  let next = contents;

  if (!next.includes("CMAKE_OBJECT_PATH_MAX")) {
    next = next.replace(
      /(defaultConfig\s*\{[\s\S]*?versionName\s+"[^"]+")/,
      `$1\n        externalNativeBuild {\n            cmake {\n                arguments "-DCMAKE_OBJECT_PATH_MAX=80"\n            }\n        }`
    );
  }

  if (!next.includes("buildStagingDirectory")) {
    next = next.replace(
      /(androidResources\s*\{[\s\S]*?\n\s*\})/,
      `$1\n    if (System.getProperty("os.name").toLowerCase().contains("win")) {\n        externalNativeBuild {\n            cmake {\n                buildStagingDirectory = file("C:/_r/c")\n            }\n        }\n    }`
    );
  }

  return next;
}

/**
 * Configures short CMake staging directories and object-path hashing across all
 * Android library subprojects (such as :react-native-reanimated) on Windows so
 * Ninja never hits 260-char MAX_PATH mkdir failures inside node_modules/.cxx.
 */
function configureSubprojectsShortCMake(contents) {
  if (contents.includes("RESQ_SHORT_CMAKE_SUBPROJECTS")) {
    return contents;
  }

  const block = [
    "",
    "// RESQ_SHORT_CMAKE_SUBPROJECTS: keep Windows CMake/Ninja paths under MAX_PATH",
    "subprojects { subproject ->",
    "  if (System.getProperty(\"os.name\").toLowerCase().contains(\"win\")) {",
    "    subproject.plugins.withId(\"com.android.library\") {",
    "      def shortName = subproject.name.replaceAll(\"[^A-Za-z0-9]\", \"\")",
    "      if (shortName.length() > 14) { shortName = shortName.substring(0, 14) }",
    "      subproject.android {",
    "        defaultConfig {",
    "          externalNativeBuild {",
    "            cmake {",
    "              arguments \"-DCMAKE_OBJECT_PATH_MAX=80\"",
    "            }",
    "          }",
    "        }",
    "        externalNativeBuild {",
    "          cmake {",
    "            buildStagingDirectory = file(\"C:/_r/s/\" + shortName)",
    "          }",
    "        }",
    "      }",
    "    }",
    "  }",
    "}",
  ].join("\n");

  return contents + block + "\n";
}

/**
 * Ensures Gradle daemon heap, caching, and parallel workers are tuned for fast native builds.
 */
function configureFastGradleProperties(propertiesList) {
  const desired = {
    "org.gradle.jvmargs": "-Xmx4096m -XX:MaxMetaspaceSize=1024m",
    "org.gradle.caching": "true",
    "org.gradle.parallel": "true",
  };

  for (const [key, value] of Object.entries(desired)) {
    const existing = propertiesList.find(
      (item) => item.type === "property" && item.key === key
    );
    if (existing) {
      existing.value = value;
    } else {
      propertiesList.push({ type: "property", key, value });
    }
  }
  return propertiesList;
}

/**
 * Expo config plugin for cross-device Android compatibility across brands,
 * tablets, and foldables, plus Windows-safe fast CMake/Gradle build settings.
 */
function withCrossDeviceAndroid(config) {
  let nextConfig = withAndroidManifest(config, (modConfig) => {
    configureApplicationAndMainActivity(modConfig.modResults);
    return modConfig;
  });

  nextConfig = withAppBuildGradle(nextConfig, (modConfig) => {
    if (modConfig.modResults.language === "groovy") {
      modConfig.modResults.contents = configureShortCMakeBuildGradle(
        modConfig.modResults.contents
      );
    }
    return modConfig;
  });

  nextConfig = withProjectBuildGradle(nextConfig, (modConfig) => {
    if (modConfig.modResults.language === "groovy") {
      modConfig.modResults.contents = configureSubprojectsShortCMake(
        modConfig.modResults.contents
      );
    }
    return modConfig;
  });

  nextConfig = withGradleProperties(nextConfig, (modConfig) => {
    modConfig.modResults = configureFastGradleProperties(modConfig.modResults);
    return modConfig;
  });

  return nextConfig;
}

module.exports = withCrossDeviceAndroid;
