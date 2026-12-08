import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const tauri = resolve(import.meta.dirname, '../../src-tauri');
const read = (path) => readFileSync(join(tauri, path), 'utf8');
const environmentOverride = (gradle, name) =>
  new RegExp(
    String.raw`val (\w+) = providers\.environmentVariable\("${name}"\)\.orNull\s*\?\.takeIf \{ it\.isNotEmpty\(\) \}`
  ).exec(gradle)?.[1];

test('the Android package, JNI exports and Tauri identifier stay on the v1 identity', () => {
  const { identifier } = JSON.parse(read('tauri.android.conf.json'));
  assert.equal(identifier, 'moe.sable.client');
  const sources = `gen/android/app/src/main/java/${identifier.replaceAll('.', '/')}`;
  assert.ok(read(`${sources}/MainActivity.kt`).startsWith(`package ${identifier}\n`));
  assert.ok(
    existsSync(join(tauri, `gen/android/buildSrc/src/main/java/${identifier.replaceAll('.', '/')}`))
  );
  assert.match(read('gen/android/app/build.gradle.kts'), new RegExp(`namespace = "${identifier}"`));
  assert.ok(
    read('gen/android/app/src/main/res/xml/shortcuts.xml').includes(`"${identifier}.MainActivity"`)
  );
  const mobile = read('src/mobile.rs');
  assert.ok(mobile.includes(`Java_${identifier.replaceAll('.', '_')}_MainActivity`));
  assert.ok(!/Java_moe_sable_next_|moe\/sable\/next\//.test(mobile));
});

test('every Android package ID has a Firebase client', () => {
  const firebase = JSON.parse(read('gen/android/app/google-services.json')).client.map(
    (client) => client.client_info.android_client_info.package_name
  );
  for (const packageName of [
    'moe.sable.client',
    'moe.sable.client.debug',
    'moe.sable.next.nightly',
  ]) {
    assert.ok(firebase.includes(packageName), `google-services.json lacks ${packageName}`);
  }
});

test('the environment can install the app under another ID and name, never another namespace', () => {
  const gradle = read('gen/android/app/build.gradle.kts');
  const applicationId = environmentOverride(gradle, 'SABLE_ANDROID_APPLICATION_ID');
  const appName = environmentOverride(gradle, 'SABLE_ANDROID_APP_NAME');
  assert.ok(applicationId, 'build.gradle.kts does not read SABLE_ANDROID_APPLICATION_ID');
  assert.ok(appName, 'build.gradle.kts does not read SABLE_ANDROID_APP_NAME');

  assert.match(
    gradle,
    new RegExp(
      String.raw`applicationId = ${applicationId}\s*\?: if \(buildFlavor == "nightly"\) "moe\.sable\.next\.nightly" else "moe\.sable\.client"\n`
    )
  );
  assert.match(
    gradle,
    new RegExp(String.raw`val appName = ${appName} \?: when \(buildFlavor\) \{`)
  );
  for (const resource of ['app_name', 'main_activity_title']) {
    assert.ok(gradle.includes(`resValue("string", "${resource}", appName)`), resource);
  }
  assert.match(gradle, /\n {4}namespace = "moe\.sable\.client"\n/);
  assert.match(gradle, /getByName\("debug"\) \{\s*applicationIdSuffix = "\.debug"\n/);
});

test('an application ID Android would refuse fails the Gradle configuration', () => {
  const gradle = read('gen/android/app/build.gradle.kts');
  const applicationId = environmentOverride(gradle, 'SABLE_ANDROID_APPLICATION_ID');
  const [, pattern] =
    new RegExp(
      String.raw`val ${applicationId} = [^\n]+\n\s*\?\.takeIf \{ it\.isNotEmpty\(\) \}\n\s*\?\.also \{ id ->\n\s*require\(Regex\("""(.+)"""\)\.matches\(id\)\) \{\n\s*"SABLE_ANDROID_APPLICATION_ID `
    ).exec(gradle) ?? [];
  assert.ok(pattern, 'SABLE_ANDROID_APPLICATION_ID is not checked with a message naming it');

  const accepted = new RegExp(`^(?:${pattern})$`);
  for (const id of ['org.kalysto.sable', 'moe.sable.client', 'a.b', 'Org.K4lysto_.S_1']) {
    assert.ok(accepted.test(id), `${id} is refused`);
  }
  for (const id of [
    'sable',
    'org.kalysto-sable',
    'org.1sable',
    'org._sable',
    'org..sable',
    '.org.sable',
    'org.sable.',
    'org.sable ',
    'org.sablé',
  ]) {
    assert.ok(!accepted.test(id), `${id} is accepted`);
  }
});

test('the Android build tells how to install under another ID and name', () => {
  const { status, stdout } = spawnSync(
    process.execPath,
    [resolve(import.meta.dirname, 'android.mjs'), '--help'],
    { encoding: 'utf8' }
  );
  assert.equal(status, 0);
  assert.match(stdout, /SABLE_ANDROID_APPLICATION_ID/);
  assert.match(stdout, /SABLE_ANDROID_APP_NAME/);
});
