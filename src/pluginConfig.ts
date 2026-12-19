import type { ExternalPluginConfig } from '@windy/interfaces';

const config: ExternalPluginConfig = {
    name: 'windy-plugin-sigmet',
    version: '0.1.0',
    icon: '⚠️',
    // Windy requires more than seven characters; the trailing space keeps the displayed name "SIGMETs".
    title: 'SIGMETs ',
    description: 'Global SIGMET advisories on the Windy map.',
    author: 'SIGMETs contributors',
    desktopUI: 'rhpane',
    desktopWidth: 400,
    mobileUI: 'small',
    routerPath: '/sigmets',
    listenToSingleclick: true,
    private: true,
};

export default config;
