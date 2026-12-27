import { version } from '../../../../package.json';

/** The app version, taken from web/package.json so there is one place to bump it. Sent with stats and shown in the UI. The named import keeps the rest of the file out of the app. */
export const APP_VERSION_VALUE: string = version;
