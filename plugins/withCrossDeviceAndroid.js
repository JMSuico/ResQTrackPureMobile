const { AndroidConfig, withAndroidManifest } = require("@expo/config-plugins");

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
 * Expo config plugin for cross-device Android compatibility across brands,
 * tablets, and foldables.
 */
function withCrossDeviceAndroid(config) {
  return withAndroidManifest(config, (modConfig) => {
    configureApplicationAndMainActivity(modConfig.modResults);
    return modConfig;
  });
}

module.exports = withCrossDeviceAndroid;
