const { withAppBuildGradle } = require('expo/config-plugins');

const verification = `
def verifyReleaseFirebase = tasks.register('verifyReleaseFirebase') {
    doLast {
        def configFile = file('google-services.json')
        if (!configFile.isFile()) {
            throw new GradleException('Restore the production Firebase config with npm run fetch:google-services.')
        }
        def config = new groovy.json.JsonSlurper().parse(configFile)
        def info = config.project_info
        def app = config.client?.find { it.client_info?.android_client_info?.package_name == 'com.adnaan.cliffhanger' }
        if (info?.project_id != 'cliffhanger-anime-tracker' ||
            info?.project_number?.toString() != '105149376492' ||
            app?.client_info?.mobilesdk_app_id != '1:105149376492:android:65f7a868388ad90e0e82c9' ||
            !app?.api_key?.any { it.current_key }) {
            throw new GradleException('Release Firebase config does not match Cliffhanger. Run npm run fetch:google-services -- --force.')
        }
    }
}
tasks.matching { it.name == 'preReleaseBuild' || it.name == 'processReleaseGoogleServices' }.configureEach {
    dependsOn(verifyReleaseFirebase)
}
`;

module.exports = (config) => withAppBuildGradle(config, (mod) => {
  if (!mod.modResults.contents.includes("tasks.register('verifyReleaseFirebase')")) {
    mod.modResults.contents += verification;
  }
  return mod;
});
