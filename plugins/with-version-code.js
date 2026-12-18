// versionCode = minutes since 2024-01-01 UTC, the scheme JoyoRogo uses: it rises with every build, needs no manual bump
// and stays below Play's 2100000000 cap for thousands of years. WLOB_VERSION_CODE (or -PwlobVersionCode) pins it,
// which scripts/build-release.sh does so the file name and the build agree.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// wlob-version-code';

const DEFINITION = `${MARKER}
def wlobVersionCode = (findProperty('wlobVersionCode') ?: System.getenv('WLOB_VERSION_CODE') ?: ((System.currentTimeMillis().intdiv(1000L) - 1704067200L).intdiv(60L)).toString()).toInteger()
`;

function applyVersionCode(gradle) {
  if (gradle.includes(MARKER)) return gradle;
  let out = gradle.replace(/^android \{/m, `${DEFINITION}\nandroid {`);
  out = out.replace(/^(\s*)versionCode \d+/m, '$1versionCode wlobVersionCode');
  if (!out.includes('versionCode wlobVersionCode')) {
    throw new Error('with-version-code: app/build.gradle layout changed; versionCode not applied');
  }
  return out;
}

module.exports = function withVersionCode(config) {
  return withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = applyVersionCode(cfg.modResults.contents);
    return cfg;
  });
};
