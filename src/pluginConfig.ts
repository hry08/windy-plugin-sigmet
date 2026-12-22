import type { ExternalPluginConfig } from '@windy/interfaces';

const config: ExternalPluginConfig = {
    name: 'windy-plugin-sigmet',
    version: '0.1.1',
    icon: '⚠️',
    // Windy requires more than seven characters; the trailing space keeps the displayed name "SIGMETs".
    title: 'SIGMETs ',
    description: 'Global SIGMET advisories on the Windy map.',
    repository: "https://github.com/hry08/windy-plugin-sigmet",
    author: 'hry08',
    desktopUI: 'rhpane',
    desktopWidth: 400,
    mobileUI: 'small',
    routerPath: '/sigmets',
    listenToSingleclick: true,
    private: false,
};

export default config;
