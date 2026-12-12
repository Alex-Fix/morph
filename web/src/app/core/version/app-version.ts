import pkg from '../../../../package.json';

/** The app version, taken from web/package.json so there is one place to bump it. Sent with stats and shown in the UI. */
export const APP_VERSION_VALUE: string = pkg.version;
