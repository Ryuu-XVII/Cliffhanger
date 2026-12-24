const { AndroidConfig, withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

const KEY = 'EXDevMenuShowFloatingActionButton';

/**
 * Hides the developer client's floating gear, which sits exactly on the app's
 * own header buttons. Shake the phone (or Ctrl+M) for the menu; its "Tools
 * button" switch brings the gear back. Release builds never contain it.
 */
module.exports = (config) => {
  const android = withAndroidManifest(config, (mod) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, KEY, 'false');
    return mod;
  });
  return withInfoPlist(android, (mod) => {
    mod.modResults[KEY] = false;
    return mod;
  });
};
