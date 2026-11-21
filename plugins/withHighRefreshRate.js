const { withMainActivity } = require('expo/config-plugins');

const onCreate = '    super.onCreate(null)';
const request = '    requestPreferredRefreshRate()';
const implementation = `
  @Suppress("DEPRECATION")
  private fun requestPreferredRefreshRate() {
    val preferred = if (Build.VERSION.SDK_INT >= 34) {
      120f
    } else {
      val display = windowManager.defaultDisplay
      val current = display.mode
      display.supportedModes
        .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
        .filter { it.refreshRate <= 121f }
        .maxOfOrNull { it.refreshRate } ?: 0f
    }
    if (preferred > 60f) {
      window.attributes = window.attributes.apply { preferredRefreshRate = preferred }
    }
  }
`;

module.exports = (config) => withMainActivity(config, (mod) => {
  const { contents, language } = mod.modResults;
  if (contents.includes(request)) return mod;
  const anchor = onCreate + '\n  }';
  const normalized = contents.replace(/\r\n/g, '\n');
  if (language !== 'kt' || !normalized.includes(anchor)) {
    throw new Error('The Expo MainActivity template changed. Update withHighRefreshRate.');
  }
  mod.modResults.contents = normalized.replace(anchor, `${onCreate}\n${request}\n  }\n${implementation}`);
  return mod;
});
