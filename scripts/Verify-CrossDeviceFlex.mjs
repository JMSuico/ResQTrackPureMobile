import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mobileRoot = path.resolve(__dirname, '..');
const tsSourcePath = path.join(mobileRoot, 'src', 'Libs', 'Domain', 'deviceCapabilities.ts');
const tscBinPath = path.join(mobileRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const tempOutDir = path.join(os.tmpdir(), 'resq_flex_test');

const results = [];

const runCheck = (name, fn) => {
  fn();
  results.push(name);
  console.log(`[PASS] ${name}`);
};

const assertFiniteMetrics = (metrics, label) => {
  const numericFields = [
    'width',
    'height',
    'fontScale',
    'fluidXs',
    'fluidSm',
    'fluidBase',
    'fluidTitle',
    'fluidHeader',
    'fluidPad',
    'fluidGap',
    'touchMin',
    'contentMaxWidth',
    'modalMaxWidth',
    'gridColumns',
    'biometricOvalWidth',
    'biometricOvalHeight',
  ];

  for (const field of numericFields) {
    assert.equal(
      typeof metrics[field],
      'number',
      `${label}: expected ${field} to be a number`
    );
    assert.ok(
      Number.isFinite(metrics[field]),
      `${label}: expected ${field} to be finite, got ${metrics[field]}`
    );
    assert.ok(
      metrics[field] > 0,
      `${label}: expected ${field} > 0, got ${metrics[field]}`
    );
  }

  if (metrics.dockMaxWidth !== undefined) {
    assert.ok(
      Number.isFinite(metrics.dockMaxWidth) && metrics.dockMaxWidth > 0,
      `${label}: expected finite positive dockMaxWidth, got ${metrics.dockMaxWidth}`
    );
  }
};

const compileAndLoadDeviceCapabilities = async () => {
  assert.ok(fs.existsSync(tsSourcePath), `Missing source file: ${tsSourcePath}`);
  assert.ok(fs.existsSync(tscBinPath), `Missing local TypeScript compiler: ${tscBinPath}`);

  fs.rmSync(tempOutDir, { recursive: true, force: true });
  fs.mkdirSync(tempOutDir, { recursive: true });

  execFileSync(
    process.execPath,
    [
      tscBinPath,
      tsSourcePath,
      '--outDir',
      tempOutDir,
      '--target',
      'ES2022',
      '--module',
      'ES2022',
      '--moduleResolution',
      'bundler',
      '--strict',
      '--noImplicitAny',
      '--strictNullChecks',
      '--skipLibCheck',
    ],
    { cwd: tempOutDir, stdio: 'pipe' }
  );

  fs.writeFileSync(
    path.join(tempOutDir, 'package.json'),
    JSON.stringify({ type: 'module' }),
    'utf8'
  );

  const compiledJsPath = path.join(tempOutDir, 'deviceCapabilities.js');
  assert.ok(fs.existsSync(compiledJsPath), `Compiled JS not found: ${compiledJsPath}`);

  return import(pathToFileURL(compiledJsPath).href);
};

const main = async () => {
  console.log('================================================================================');
  console.log('  ResQTrackMobileV2 Cross-Device Flex & Manifest Verification');
  console.log('================================================================================');

  try {
    const cap = await compileAndLoadDeviceCapabilities();
    const {
      computeFluidLayout,
      computeTopSafePadding,
      computeBottomSafePadding,
      resolveAndroidApiProfile,
      resolveNextCameraFacing,
    } = cap;

    assert.equal(typeof computeFluidLayout, 'function', 'computeFluidLayout must be exported');
    assert.equal(typeof resolveAndroidApiProfile, 'function', 'resolveAndroidApiProfile must be exported');

    // 1. Small legacy phone (320x568, Android 7/8 API 26)
    runCheck('1. Small legacy phone (320x568, API 26)', () => {
      const m = computeFluidLayout(320, 568);
      assertFiniteMetrics(m, '320x568');
      assert.equal(m.isCompactPhone, true);
      assert.equal(m.isSmallPhone, true);
      assert.equal(m.isTablet, false);
      assert.equal(m.gridColumns, 1);
      assert.ok(m.touchMin >= 42, `Expected touchMin >= 42, got ${m.touchMin}`);
      assert.ok(m.biometricOvalWidth < m.width, 'Oval must fit inside 320px width');

      const api26 = resolveAndroidApiProfile(26);
      assert.equal(api26.sdkInt, 26);
      assert.equal(api26.tier, 'legacy-nougat-oreo');
      assert.equal(api26.supportsNotificationChannels, true);
      assert.equal(api26.requiresNotificationRuntimePermission, false);
      assert.equal(api26.requiresTwoStepBackgroundLocation, false);
    });

    // 2. Standard Android phones (360x800, 390x844, Redmi Note 12 Pro 393x873 API 34, S24 Ultra 412x915 API 35)
    runCheck('2. Standard Android phones (360x800, 390x844, 393x873 API 34, 412x915 API 35)', () => {
      const phones = [
        { name: '360x800', w: 360, h: 800, api: 33 },
        { name: '390x844', w: 390, h: 844, api: 34 },
        { name: 'Redmi Note 12 Pro 393x873', w: 393, h: 873, api: 34 },
        { name: 'Galaxy S24 Ultra 412x915', w: 412, h: 915, api: 35 },
      ];

      for (const p of phones) {
        const m = computeFluidLayout(p.w, p.h);
        assertFiniteMetrics(m, p.name);
        assert.equal(m.isTablet, false, `${p.name}: expected isTablet=false`);
        assert.equal(m.isCompactPhone, false, `${p.name}: expected isCompactPhone=false`);
        assert.ok(m.fluidPad > 0, `${p.name}: expected fluidPad > 0`);
        assert.ok(
          m.biometricOvalWidth < m.width,
          `${p.name}: expected biometricOvalWidth (${m.biometricOvalWidth}) < width (${m.width})`
        );
        assert.ok(m.touchMin >= 44, `${p.name}: expected touchMin >= 44`);
        assert.equal(m.dockMaxWidth, undefined, `${p.name}: phone dockMaxWidth should be undefined`);
      }

      const api34 = resolveAndroidApiProfile(34);
      assert.equal(api34.tier, 'android-13-14');
      assert.equal(api34.requiresNotificationRuntimePermission, true);
      assert.equal(api34.usesEdgeToEdgeByDefault, false);

      const api35 = resolveAndroidApiProfile(35);
      assert.equal(api35.tier, 'android-15-plus');
      assert.equal(api35.usesEdgeToEdgeByDefault, true);
    });

    // 3. Foldable unfolded (674x841 & landscape 841x674) + split-screen (560x841)
    runCheck('3. Foldable unfolded (674x841, 841x674) & split-screen (560x841)', () => {
      const portraitFold = computeFluidLayout(674, 841);
      assertFiniteMetrics(portraitFold, '674x841');
      assert.ok(
        portraitFold.isFoldableOrSplit || portraitFold.isTablet,
        '674x841 must set isFoldableOrSplit or isTablet'
      );
      assert.equal(portraitFold.isTablet, true);
      assert.equal(portraitFold.isPortrait, true);
      assert.ok(portraitFold.gridColumns >= 2, `674x841 expected gridColumns >= 2, got ${portraitFold.gridColumns}`);

      const landscapeFold = computeFluidLayout(841, 674);
      assertFiniteMetrics(landscapeFold, '841x674');
      assert.ok(
        landscapeFold.isFoldableOrSplit || landscapeFold.isTablet,
        '841x674 must set isFoldableOrSplit or isTablet'
      );
      assert.equal(landscapeFold.isTablet, true);
      assert.equal(landscapeFold.isLandscape, true);
      assert.ok(landscapeFold.gridColumns >= 2, `841x674 expected gridColumns >= 2, got ${landscapeFold.gridColumns}`);

      const splitPane = computeFluidLayout(560, 841);
      assertFiniteMetrics(splitPane, '560x841');
      assert.equal(splitPane.isFoldableOrSplit, true);
      assert.ok(splitPane.gridColumns >= 2, `560x841 expected gridColumns >= 2, got ${splitPane.gridColumns}`);
    });

    // 4. Android 7-8" Tablet (600x960, 960x600) & 10"-12.4" Wide Tablet (800x1280, 1280x800, API 35/36)
    runCheck('4. Tablets 7-8" (600x960, 960x600) & 10-12.4" Wide (800x1280, 1280x800, API 35/36)', () => {
      const tab7Portrait = computeFluidLayout(600, 960);
      assertFiniteMetrics(tab7Portrait, '600x960');
      assert.equal(tab7Portrait.isTablet, true);
      assert.ok(tab7Portrait.gridColumns >= 2);
      assert.ok(tab7Portrait.contentMaxWidth > 560);
      assert.equal(typeof tab7Portrait.dockMaxWidth, 'number');

      const tab7Landscape = computeFluidLayout(960, 600);
      assertFiniteMetrics(tab7Landscape, '960x600');
      assert.equal(tab7Landscape.isTablet, true);
      assert.equal(tab7Landscape.isWideTablet, true);
      assert.equal(tab7Landscape.isLandscape, true);
      assert.equal(tab7Landscape.gridColumns, 3);
      assert.ok(tab7Landscape.contentMaxWidth > tab7Portrait.contentMaxWidth);
      assert.ok(tab7Landscape.dockMaxWidth !== undefined && tab7Landscape.dockMaxWidth < tab7Landscape.width);

      const tab10Portrait = computeFluidLayout(800, 1280);
      assertFiniteMetrics(tab10Portrait, '800x1280');
      assert.equal(tab10Portrait.isTablet, true);
      assert.ok(tab10Portrait.gridColumns >= 2);
      assert.ok(tab10Portrait.contentMaxWidth > 560);
      assert.ok(tab10Portrait.dockMaxWidth !== undefined && tab10Portrait.dockMaxWidth < tab10Portrait.width);

      const tab12Wide = computeFluidLayout(1280, 800);
      assertFiniteMetrics(tab12Wide, '1280x800');
      assert.equal(tab12Wide.isTablet, true);
      assert.equal(tab12Wide.isWideTablet, true);
      assert.equal(tab12Wide.gridColumns, 3);
      assert.ok(tab12Wide.contentMaxWidth > tab10Portrait.contentMaxWidth);
      assert.ok(tab12Wide.dockMaxWidth !== undefined && tab12Wide.dockMaxWidth < 1280);

      const api36 = resolveAndroidApiProfile(36);
      assert.equal(api36.tier, 'android-15-plus');
      assert.equal(api36.usesEdgeToEdgeByDefault, true);
      assert.equal(api36.requiresNotificationRuntimePermission, true);
      assert.equal(api36.requiresTwoStepBackgroundLocation, true);
    });

    // 5. Accessibility large font scale (360x800, fontScale=1.6)
    runCheck('5. Accessibility large font scale (360x800, fontScale=1.6)', () => {
      const m = computeFluidLayout(360, 800, 1.6);
      assertFiniteMetrics(m, '360x800@1.6x');
      assert.equal(m.fontScale, 1.6);
      assert.ok(m.touchMin >= 44, `Expected touchMin >= 44 at 1.6x fontScale, got ${m.touchMin}`);
    });

    // 6. Edge / adversarial invalid inputs + API profile matrix
    runCheck('6. Adversarial invalid inputs & Android API 24-37 strategy flags', () => {
      const invalidCases = [
        [0, 568, 1],
        [NaN, 800, 1],
        [390, -100, 1],
        [-50, NaN, NaN],
        [Infinity, -Infinity, 5],
      ];

      for (const [w, h, fsScale] of invalidCases) {
        const m = computeFluidLayout(w, h, fsScale);
        assertFiniteMetrics(m, `invalid(${w},${h},${fsScale})`);
      }

      assert.ok(Number.isFinite(computeTopSafePadding(NaN, NaN, false)));
      assert.ok(Number.isFinite(computeBottomSafePadding(NaN, -5)));
      assert.equal(resolveNextCameraFacing('front'), 'back');
      assert.equal(resolveNextCameraFacing('back'), 'front');

      const apiCases = [
        {
          sdk: NaN,
          expected: {
            sdkInt: 0,
            tier: 'legacy-nougat-oreo',
            requiresNotificationRuntimePermission: false,
            requiresTwoStepBackgroundLocation: false,
            usesEdgeToEdgeByDefault: false,
            usesGranularMediaPermissions: false,
            supportsNotificationChannels: false,
          },
        },
        {
          sdk: 24,
          expected: {
            sdkInt: 24,
            tier: 'legacy-nougat-oreo',
            requiresNotificationRuntimePermission: false,
            requiresTwoStepBackgroundLocation: false,
            usesEdgeToEdgeByDefault: false,
            usesGranularMediaPermissions: false,
            supportsNotificationChannels: false,
          },
        },
        {
          sdk: 28,
          expected: {
            sdkInt: 28,
            tier: 'android-9-pie',
            requiresNotificationRuntimePermission: false,
            requiresTwoStepBackgroundLocation: false,
            usesEdgeToEdgeByDefault: false,
            usesGranularMediaPermissions: false,
            supportsNotificationChannels: true,
          },
        },
        {
          sdk: 29,
          expected: {
            sdkInt: 29,
            tier: 'android-10-12',
            requiresNotificationRuntimePermission: false,
            requiresTwoStepBackgroundLocation: true,
            usesEdgeToEdgeByDefault: false,
            usesGranularMediaPermissions: false,
            supportsNotificationChannels: true,
          },
        },
        {
          sdk: 33,
          expected: {
            sdkInt: 33,
            tier: 'android-13-14',
            requiresNotificationRuntimePermission: true,
            requiresTwoStepBackgroundLocation: true,
            usesEdgeToEdgeByDefault: false,
            usesGranularMediaPermissions: true,
            supportsNotificationChannels: true,
          },
        },
        {
          sdk: 35,
          expected: {
            sdkInt: 35,
            tier: 'android-15-plus',
            requiresNotificationRuntimePermission: true,
            requiresTwoStepBackgroundLocation: true,
            usesEdgeToEdgeByDefault: true,
            usesGranularMediaPermissions: true,
            supportsNotificationChannels: true,
          },
        },
        {
          sdk: 37,
          expected: {
            sdkInt: 37,
            tier: 'android-15-plus',
            requiresNotificationRuntimePermission: true,
            requiresTwoStepBackgroundLocation: true,
            usesEdgeToEdgeByDefault: true,
            usesGranularMediaPermissions: true,
            supportsNotificationChannels: true,
          },
        },
      ];

      for (const tc of apiCases) {
        const profile = resolveAndroidApiProfile(tc.sdk);
        assert.deepEqual(profile, tc.expected, `API mismatch for sdk=${tc.sdk}`);
      }
    });

    // 7. app.json & AndroidManifest.xml cross-device contract checks
    runCheck('7. app.json & AndroidManifest.xml cross-device configuration checks', () => {
      const appJsonPath = path.join(mobileRoot, 'app.json');
      const manifestPath = path.join(mobileRoot, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');

      const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
      assert.equal(appJson?.expo?.orientation, 'default', 'app.json expo.orientation must be "default"');
      assert.ok(
        Array.isArray(appJson?.expo?.plugins) &&
          appJson.expo.plugins.includes('./plugins/withCrossDeviceAndroid'),
        'app.json expo.plugins must include "./plugins/withCrossDeviceAndroid"'
      );

      const manifestXml = fs.readFileSync(manifestPath, 'utf8');
      assert.match(
        manifestXml,
        /android:screenOrientation="unspecified"/,
        'AndroidManifest.xml must allow android:screenOrientation="unspecified"'
      );
      assert.match(
        manifestXml,
        /android:resizeableActivity="true"/,
        'AndroidManifest.xml must enable android:resizeableActivity="true"'
      );

      const optionalFeatures = [
        'android.hardware.camera',
        'android.hardware.camera.any',
        'android.hardware.camera.front',
        'android.hardware.location',
        'android.hardware.location.gps',
        'android.hardware.location.network',
      ];
      for (const feature of optionalFeatures) {
        const escaped = feature.replaceAll('.', '\\.');
        const pattern = new RegExp(
          `<uses-feature[^>]*android:name="${escaped}"[^>]*android:required="false"`,
          'i'
        );
        assert.match(
          manifestXml,
          pattern,
          `AndroidManifest.xml must declare ${feature} with android:required="false"`
        );
      }
    });

    console.log('================================================================================');
    console.log(`  ALL ${results.length} CROSS-DEVICE VERIFICATION CHECKS PASSED`);
    console.log('================================================================================');
  } finally {
    fs.rmSync(tempOutDir, { recursive: true, force: true });
  }
};

main().catch((err) => {
  console.error('================================================================================');
  console.error('  CROSS-DEVICE VERIFICATION FAILED');
  console.error(err);
  console.error('================================================================================');
  process.exit(1);
});
